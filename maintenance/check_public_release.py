"""Seal selected reviewed bytes, verify public exports, and stage only that payload.

The manifest is a trusted review contract, not independent proof of provenance.
Preparation uses private source; verification/staging need only stdlib and public files.
"""
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit
import argparse
import hashlib
import json
import re
import shutil
import subprocess

from release_identity import checked_path, digest, file_record, safe_path, tree_manifest, verify_review

SCHEMA = 1
PRIVATE_ROOTS = {'dist', 'previews', 'review-assets', 'course-drafts', 'course-materials',
                 'public-content', 'outputs', '.codex', '.openai', '__pycache__', 'node_modules'}
REPO_SUPPORT = {'.git', '.github', 'maintenance', 'README.md'}
SHARED = {'script.js': 'script', 'site-upgrades.css': 'site-upgrades'}
SUPPORT_SOURCES = {
    'maintenance/release_identity.py': 'maintenance/release_identity.py',
    'maintenance/check_public_release.py': 'maintenance/check_public_release.py',
    'maintenance/check_public_site.py': 'maintenance/check_public_site.py',
    'maintenance/public-release/check_gallery.cjs': 'maintenance/public-release/check_gallery.cjs',
    'maintenance/public-release/check_navigation.cjs': 'maintenance/public-release/check_navigation.cjs',
    '.github/workflows/pages.yml': 'maintenance/public-release/pages.yml',
}


def public_path(name):
    safe_path(name)
    return name.split('/')[0] not in PRIVATE_ROOTS | REPO_SUPPORT


class Page(HTMLParser):
    def __init__(self):
        super().__init__(); self.references = []; self.blocks = []; self.capture = None; self.frames = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag in ('script', 'link'):
            value = attrs.get('src' if tag == 'script' else 'href')
            if value: self.references.append(value)
        if 'srcdoc' in attrs: self.frames.append(attrs['srcdoc'])
        if tag == 'script': self.capture = []

    def handle_data(self, text):
        if self.capture is not None: self.capture.append(text)

    def handle_endtag(self, tag):
        if tag == 'script' and self.capture is not None:
            code = ''.join(self.capture).replace('\r\n', '\n')
            if code.strip(): self.blocks.append(hashlib.sha256(code.encode('utf8')).hexdigest())
            self.capture = None


def scripts(text):
    page = Page(); page.feed(text)
    for frame in page.frames: page.blocks.extend(scripts(frame))
    return page.blocks


def read_manifest(path):
    data = json.loads(Path(path).read_text(encoding='utf8'))
    if data.get('schema_version') != SCHEMA or not data.get('files'):
        raise ValueError('Invalid or empty public release manifest')
    for name, record in data['files'].items():
        if not public_path(name): raise ValueError('Non-public path in release manifest: ' + name)
        if set(record) != {'sha256', 'bytes'} or not re.fullmatch('[a-f0-9]{64}', record['sha256']) or type(record['bytes']) is not int or record['bytes'] < 0:
            raise ValueError('Invalid byte record: ' + name)
    if digest(data['files']) != data.get('payload_tree_sha256'):
        raise ValueError('Manifest payload digest does not match its file records')
    return data


def prepare(report, source, baseline, output, preserved, selection):
    source = Path(source).resolve(); dist = source / 'dist'
    review = verify_review(report, source, dist, baseline)
    if Path(output).resolve().is_relative_to(dist): raise ValueError('Keep release manifest outside dist')
    identity = review['release_identity']
    selected = json.loads(Path(selection).read_text(encoding='utf8'))
    if set(selected) != {'paths'} or not isinstance(selected['paths'], list) or not selected['paths'] or len(selected['paths']) != len(set(selected['paths'])):
        raise ValueError('Selection must contain one nonempty, unique paths list')
    files = {}
    for name in selected['paths']:
        if not public_path(name): raise ValueError('Non-public selected path: ' + name)
        if name not in identity['output']['files']: raise ValueError('Selected file was not reviewed: ' + name)
        files[name] = identity['output']['files'][name]
    # Preserve the established Pages marker from the public baseline, not a new value.
    marker = checked_path(preserved, '.nojekyll')
    if not marker.is_file(): raise ValueError('Public baseline .nojekyll must be supplied and preserved')
    if marker.read_bytes() != b'': raise ValueError('Only the established empty .nojekyll marker is approved')
    files['.nojekyll'] = file_record(marker)
    public_content = json.loads((source / 'public-content.json').read_text(encoding='utf8'))
    demos = {}
    for record in public_content['files']:
        name = record['path']
        if name.endswith('/demo.html'):
            if name not in files: raise ValueError('Selected release omits an approved demo: ' + name)
            demos[name] = scripts(checked_path(source / 'public-content', name).read_text(encoding='utf8'))
    responsive = json.loads((source / 'responsive-images.json').read_text(encoding='utf8'))
    originals = {name: record['source_sha256'] for name, record in responsive['images'].items() if record.get('status') == 'ok' and public_path(name)}
    data = {'schema_version': SCHEMA,
            'candidate': {'source_commit': identity['source']['commit'], 'source_identity_sha256': identity['source']['identity_sha256'],
                          'baseline_sha256': identity['baseline_sha256'], 'review_report_sha256': file_record(report)['sha256'],
                          'dist_tree_sha256': identity['output']['tree_sha256']},
            'files': files, 'payload_tree_sha256': digest(files),
            'support_files': {name: file_record(checked_path(source, source_name)) for name, source_name in SUPPORT_SOURCES.items()},
            'required_resources': json.loads((source / 'maintenance/required-resources.json').read_text(encoding='utf8')),
            'protected_original_images': originals, 'approved_demo_script_hashes': demos,
            'trust_limit': 'Matches a trusted reviewed manifest; hashes alone do not prove source origin or approval.'}
    # Check the positive contracts against reviewed dist, with the preserved marker.
    failures = positive_checks(dist, data)
    if failures: raise ValueError('\n'.join(failures))
    Path(output).parent.mkdir(parents=True, exist_ok=True)
    Path(output).write_text(json.dumps(data, indent=2, sort_keys=True) + '\n', encoding='utf8')
    return data


def positive_checks(root, data):
    root = Path(root).resolve(); failures = []
    for name, values in data.get('required_resources', {}).items():
        path = checked_path(root, name)
        if not path.is_file(): failures.append('Required page missing: ' + name); continue
        text = path.read_text(encoding='utf8')
        for value in values:
            if value not in text: failures.append(name + ': required resource missing: ' + value)
    for name, expected in data.get('protected_original_images', {}).items():
        path = checked_path(root, name)
        if not path.is_file() or file_record(path)['sha256'] != expected:
            failures.append('Protected original image absent or changed: ' + name)
    for name, expected in data.get('approved_demo_script_hashes', {}).items():
        path = checked_path(root, name)
        actual = scripts(path.read_text(encoding='utf8')) if path.is_file() else []
        if any(value not in actual for value in expected): failures.append('Approved demo script absent or changed: ' + name)
    current = {}
    for name, stem in SHARED.items():
        path = root / name
        if not path.is_file(): failures.append('Shared asset missing: ' + name); continue
        version = file_record(path)['sha256'][:12]
        hashed = stem + '.' + version + path.suffix
        current[name] = hashed
        if not (root / hashed).is_file() or file_record(root / hashed) != file_record(path):
            failures.append('Shared hash filename/content parity failed: ' + hashed)
    # Earlier immutable URLs remain checkable without requiring current parity.
    for name in data['files']:
        match = re.fullmatch(r'(script|site-upgrades)\.([a-f0-9]{12})\.(js|css)', name)
        if match and (root / name).is_file() and file_record(root / name)['sha256'][:12] != match[2]:
            failures.append('Immutable asset name disagrees with bytes: ' + name)
        if not name.endswith('.html') or name.startswith('software/sripple/'): continue
        path = root / name
        if not path.is_file(): continue
        page = Page(); page.feed(path.read_text(encoding='utf8'))
        for value in page.references:
            url = urlsplit(value)
            if url.scheme or url.netloc: continue
            asset = Path(url.path).name
            for base, stem in SHARED.items():
                if re.fullmatch(re.escape(stem) + r'(?:\.[a-f0-9]{8,64})?' + re.escape(Path(base).suffix), asset):
                    if asset != current.get(base) or url.query: failures.append(name + ': stale shared reference ' + value)
    return failures


def verify(root, manifest, exact=False):
    root = Path(root).resolve(); data = read_manifest(manifest) if not isinstance(manifest, dict) else manifest
    failures = []
    for name, expected in data['files'].items():
        path = checked_path(root, name)
        if not path.is_file(): failures.append('Missing reviewed payload file: ' + name)
        elif file_record(path) != expected: failures.append('Reviewed bytes changed: ' + name)
    if not exact:
        for name, expected in data.get('support_files', {}).items():
            if name.split('/')[0] not in {'.github', 'maintenance'}: raise ValueError('Invalid support file: ' + name)
            path = checked_path(root, name)
            if not path.is_file() or file_record(path) != expected: failures.append('Reviewed release support changed: ' + name)
    actual = set()
    for path in root.rglob('*'):
        name = path.relative_to(root).as_posix(); first = name.split('/')[0]
        if first == '.git': continue
        if path.is_symlink(): failures.append('Release symlink rejected: ' + name); continue
        if not path.is_file(): continue
        if exact or first not in REPO_SUPPORT: actual.add(name)
    for name in sorted(actual - set(data['files'])): failures.append('Unreviewed file outside release payload: ' + name)
    failures.extend(positive_checks(root, data))
    return failures


def stage(root, manifest, output):
    root = Path(root).resolve(); output = Path(output).resolve(); data = read_manifest(manifest)
    if output == root or root.is_relative_to(output): raise ValueError('Staging output cannot contain the public checkout')
    if output.exists() and any(output.iterdir()): raise ValueError('Staging directory must be absent or empty')
    failures = verify(root, data)
    if failures: raise ValueError('\n'.join(failures))
    output.mkdir(parents=True, exist_ok=True)
    for name in sorted(data['files']):
        target = checked_path(output, name); target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(checked_path(root, name), target)
    failures = verify(output, data, exact=True)
    if failures: raise ValueError('\n'.join(failures))
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='command', required=True)
    seal = sub.add_parser('prepare')
    for name in ('report', 'source-root', 'baseline', 'output', 'preserve-root', 'selection'): seal.add_argument('--' + name, type=Path, required=True)
    for name in ('verify', 'stage'):
        cmd = sub.add_parser(name); cmd.add_argument('--root', type=Path, required=True); cmd.add_argument('--manifest', type=Path, required=True)
        if name == 'verify': cmd.add_argument('--exact', action='store_true')
        else: cmd.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    try:
        if args.command == 'prepare': data = prepare(args.report, args.source_root, args.baseline, args.output, args.preserve_root, args.selection)
        elif args.command == 'stage': data = stage(args.root, args.manifest, args.output)
        else:
            data = read_manifest(args.manifest); failures = verify(args.root, data, args.exact)
            if failures: raise ValueError('\n'.join(failures))
        print(json.dumps({'status': 'passed', 'payload_files': len(data['files']), 'payload_tree_sha256': data['payload_tree_sha256']}))
    except (ValueError, OSError, KeyError, subprocess.CalledProcessError) as error:
        parser.exit(1, str(error) + '\n')


if __name__ == '__main__': main()
