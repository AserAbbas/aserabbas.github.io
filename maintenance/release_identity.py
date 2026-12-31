"""Byte identities for a reviewed candidate; hashes are not independent origin proof."""
from pathlib import Path, PurePosixPath
import argparse
import hashlib
import json
import subprocess

SCHEMA = 1


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=True).encode('utf8')).hexdigest()


def file_record(path):
    data = Path(path).read_bytes()
    return {'sha256': hashlib.sha256(data).hexdigest(), 'bytes': len(data)}


def safe_path(value):
    if not isinstance(value, str) or not value or '\\' in value or ':' in value:
        raise ValueError('Expected a relative POSIX file path')
    path = PurePosixPath(value)
    if path.is_absolute() or any(part in ('', '.', '..') for part in value.split('/')):
        raise ValueError('Unsafe file path: ' + value)
    return value


def checked_path(root, value):
    path = Path(root) / safe_path(value)
    if not path.resolve().is_relative_to(Path(root).resolve()):
        raise ValueError('File escapes its root: ' + value)
    if path.is_symlink() or any(parent.is_symlink() for parent in path.parents if parent != Path(root).parent):
        raise ValueError('Symlinks are not allowed in release files: ' + value)
    return path


def tree_manifest(root):
    root = Path(root).resolve()
    if not root.is_dir():
        raise ValueError('Static root does not exist: ' + str(root))
    files = {}
    for path in sorted(root.rglob('*')):
        if path.is_symlink():
            raise ValueError('Symlink in static output: ' + str(path))
        if path.is_file():
            files[safe_path(path.relative_to(root).as_posix())] = file_record(path)
    if not files:
        raise ValueError('Static output is empty')
    return {'files': files, 'tree_sha256': digest(files)}


def source_identity(root):
    root = Path(root).resolve()
    def git(*args):
        return subprocess.check_output(['git', '-C', str(root), *args])
    head = git('rev-parse', 'HEAD').decode('ascii').strip()
    dirty = git('status', '--porcelain=v1', '--untracked-files=no').decode('utf8', errors='replace').splitlines()
    files = {}
    for raw in git('ls-files', '-z').split(b'\0'):
        if not raw:
            continue
        name = raw.decode('utf8')
        path = checked_path(root, name)
        files[name] = file_record(path) if path.is_file() else {'missing': True}
    untracked = {}
    for raw in git('ls-files', '--others', '--exclude-standard', '-z').split(b'\0'):
        if raw:
            name = raw.decode('utf8')
            untracked[name] = file_record(checked_path(root, name))
    identity = {'commit': head, 'dirty_tracked': dirty, 'tracked_files_sha256': digest(files),
                'untracked_files': untracked}
    identity['identity_sha256'] = digest(identity)
    return identity


def capture(source, output, baseline=None):
    return {'schema_version': SCHEMA, 'source': source_identity(source),
            'baseline_sha256': file_record(baseline)['sha256'] if baseline else None,
            'output': tree_manifest(output)}


def verify_review(report, source, output, baseline):
    """Require the same source, baseline and complete output that passed checks."""
    data = json.loads(Path(report).read_text(encoding='utf8')) if not isinstance(report, dict) else report
    if not data.get('release_ready') or not data.get('identity_unchanged'):
        raise ValueError('Report is not a passed, byte-bound release review')
    expected = data.get('release_identity')
    actual = capture(source, output, baseline)
    if expected != actual:
        changed = [name for name in actual if actual[name] != (expected or {}).get(name)]
        raise ValueError('Reviewed candidate changed: ' + ', '.join(changed))
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=['verify'])
    parser.add_argument('--report', type=Path, required=True)
    parser.add_argument('--source', type=Path, required=True)
    parser.add_argument('--root', type=Path, required=True)
    parser.add_argument('--baseline', type=Path, required=True)
    args = parser.parse_args()
    try:
        data = verify_review(args.report, args.source, args.root, args.baseline)
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        parser.exit(1, str(error) + '\n')
    print(json.dumps({'status': 'passed', 'tree_sha256': data['release_identity']['output']['tree_sha256']}))


if __name__ == '__main__':
    main()
