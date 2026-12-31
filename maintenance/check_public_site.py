"""Check public static links, fragments, assets, metadata and the tool catalogue.

Runs without third-party packages, both locally and in the public repository.
"""
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit,unquote
import argparse,collections,json,re,sys,xml.etree.ElementTree as ET

class Page(HTMLParser):
    def __init__(self):
        super().__init__();self.ids=set();self.urls=[];self.meta=collections.Counter();self.canonicals=[];self.scripts=[];self.capture=None;self.jsonld=[];self.duplicate_ids=[]
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if a.get('id'):
            if a['id'] in self.ids:self.duplicate_ids.append(a['id'])
            self.ids.add(a['id'])
        key='href' if tag in ('a','link') else 'src' if tag in ('img','script','iframe','source') else None
        if key and a.get(key):self.urls.append((tag,a[key]))
        if tag=='meta':self.meta[a.get('name',a.get('property','')).lower()]+=1
        if tag=='link' and a.get('rel')=='canonical':self.canonicals.append(a.get('href'))
        if tag=='script':
            self.capture=[]
            self.script_type=a.get('type')
    def handle_endtag(self,tag):
        if tag=='script' and self.capture is not None:
            text=''.join(self.capture);self.scripts.append(text)
            if self.script_type=='application/ld+json':self.jsonld.append(json.loads(text))
            self.capture=None
    def handle_data(self,data):
        if self.capture is not None:self.capture.append(data)

def check(root):
    pages={};failures=[];legacy=[];refs=0
    software=root/'software/index.html'
    if software.is_file():
        text=software.read_text(encoding='utf8')
        required=['/assets/sripple.svg','https://pypi.org/project/sripple/',
                  'https://github.com/AserAbbas/SRipple',
                  '/software/sripple/docs/Preview.html',
                  '/software/sripple/docs/Decomposition-preview.html',
                  '/software/sripple/METHODS.html','10.5281/zenodo.25410572']
        for value in required:
            if value not in text:failures.append('software/index.html: missing SRipple resource '+value)
    for file in sorted(root.rglob('*.html')):
        if any(x in ('.git','node_modules') for x in file.relative_to(root).parts):continue
        html=file.read_text(encoding='utf8');page=Page()
        try:page.feed(html)
        except Exception as e:failures.append(str(file)+': '+str(e));continue
        pages[file.resolve()]=page
        name=file.relative_to(root).as_posix()
        redirect=bool(re.search(r'http-equiv=["\']refresh',html,re.I)) or name=='about/index.html'
        if not name.startswith('software/sripple/') and not redirect:
            for meta in ('description','og:title','og:description','og:image','twitter:card'):
                if page.meta[meta]!=1:failures.append(name+': expected one '+meta)
            if len(page.canonicals)!=1:failures.append(name+': canonical URL missing or duplicated')
            if not page.jsonld:failures.append(name+': structured data missing')
            if page.duplicate_ids:failures.append(name+': duplicate IDs '+','.join(page.duplicate_ids[:4]))
            if name.endswith('/demo.html') and 'course-example-copy' not in page.ids:failures.append(name+': share control missing')
    for file,page in pages.items():
        name=file.relative_to(root.resolve()).as_posix()
        for tag,url in page.urls:
            u=urlsplit(url)
            if u.scheme and u.scheme not in ('http','https'):continue
            if u.netloc and u.netloc not in ('www.aserabbas.com','aserabbas.com'):continue
            if not u.path:target=file
            else:target=(root/unquote(u.path).lstrip('/')) if u.path.startswith('/') else file.parent/unquote(u.path)
            target=target.resolve()
            try:target.relative_to(root.resolve())
            except ValueError:failures.append(name+': link leaves static root '+url);continue
            if target.is_dir():target=target/'index.html'
            if not target.exists():
                # Existing MkDocs documentation contains optional links to source
                # Markdown files. Report those separately from website navigation.
                if name.startswith('software/sripple/') and target.suffix in ('.md','.ipynb'):legacy.append(name+': '+url);continue
                failures.append(name+': missing '+url);continue
            refs+=1
            if u.fragment and target.suffix=='.html' and target.resolve() in pages:
                fragment=unquote(u.fragment)
                if fragment.startswith(('example=',':~:text=')):continue
                if fragment not in pages[target.resolve()].ids:
                    # MkDocs deep links can use text-fragment suffixes.
                    fragment=fragment.split(':~:text=')[0]
                    if fragment and fragment not in pages[target.resolve()].ids:failures.append(name+': missing fragment '+url)
    sitemap=root/'sitemap.xml'
    if not sitemap.is_file():failures.append('sitemap.xml missing')
    else:
        ns={'s':'http://www.sitemaps.org/schemas/sitemap/0.9'}
        urls=[e.text for e in ET.parse(sitemap).findall('s:url/s:loc',ns)]
        if len(urls)!=len(set(urls)):failures.append('Duplicate sitemap URLs')
        if any('/demo.html' in u or u.endswith('/404.html') for u in urls):failures.append('Standalone demos or 404 included in sitemap')
    if not (root/'robots.txt').is_file():failures.append('robots.txt missing')
    print(json.dumps({'pages':len(pages),'local_links_and_assets':refs,'optional_documentation_source_links':len(legacy),'failures':len(failures)},indent=2))
    for error in failures[:70]:print(error)
    return failures

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--root',type=Path,default=Path('.'));args=parser.parse_args()
    raise SystemExit(bool(check(args.root.resolve())))
