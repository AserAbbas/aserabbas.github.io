// Portable checks against built output; no authoring inputs are needed.
// The small DOM fixture checks filter behavior; real rendering is checked separately.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const dist = path.resolve(process.argv.includes('--root') ? process.argv[process.argv.indexOf('--root') + 1] : path.join(__dirname, '../..'));
const decode = value => value.replaceAll('&amp;', '&').replaceAll('&quot;', '"').replaceAll('&#x27;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>');
const attrs = tag => Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(match => [match[1], decode(match[2])]));
const home = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const research = fs.readFileSync(path.join(dist, 'research/index.html'), 'utf8');
const publications = fs.readFileSync(path.join(dist, 'publications/index.html'), 'utf8');
const news = fs.readFileSync(path.join(dist, 'news/index.html'), 'utf8');
const text = html => decode(html.replace(/<[^>]+>/g, '')).trim();
const expectedNews = new Map([
  ['The Champlin Foundation funds TERRA', 'The Champlin Foundation funds TERRA ($120,000)'],
  ['A plenary talk at DFI51', 'Plenary talk at DFI51 in Orlando'],
  ['NSF funds DAMPED', 'NSF funds DAMPED ($881,768)'],
]);
const archive = [...news.matchAll(/<article\b[^>]*class="news-entry"[^>]*>[\s\S]*?<\/article>/g)].map(match => ({ id: attrs(match[0].split('>')[0]).id, title: text(match[0].match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/)[1]) }));
const newsRows = [...home.matchAll(/<a\b[^>]*class="news-row"[^>]*>[\s\S]*?<\/a>/g)];
assert.equal(newsRows.length, expectedNews.size);
for (const [row] of newsRows) {
  const title = text(row.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/)[1]);
  const target = archive.filter(entry => entry.title === expectedNews.get(title));
  assert.equal(target.length, 1, `unique archive target for ${title}`);
  assert.equal(attrs(row.split('>')[0]).href, `/news/#${target[0].id}`, `direct news anchor for ${title}`);
}
const allNews = home.match(/<a\b[^>]*>All news<\/a>/)[0];
const overview = new URL(attrs(allNews).href, 'https://www.aserabbas.com/');
assert.equal(overview.pathname.replace(/\/$/, ''), '/news');
assert.equal(overview.hash, '', 'All news keeps its general overview');
const cards = [...home.matchAll(/<article class="research-item[^\"]*"[\s\S]*?<\/article>/g)].map(match => match[0]);
assert.equal(cards.length, 2);
for (const [index, topic] of ['seismic', 'foundations'].entries()) assert.match(cards[index], new RegExp(`href="/research/#${topic}">Explore this research`));
const rows = [...home.matchAll(/<a class="project-row"[\s\S]*?<\/a>/g)].map(match => match[0]);
for (const [index, target] of ['champlain', 'usu', 'aamu'].entries()) assert.match(rows[index], new RegExp(`href="/projects/#${target}"`));
for (const topic of ['seismic', 'foundations']) assert.ok(research.includes(`/publications/?category=journal&amp;topic=${topic}`));
for (const course of ['deep-foundations', 'geotechnical-earthquake-engineering', 'in-situ-site-characterization', 'soil-mechanics-laboratory']) assert.ok(fs.readFileSync(path.join(dist, 'teaching', course, 'index.html'), 'utf8').includes('href="/teaching/#courses">All courses'));
assert.ok(publications.includes('Journal research area'));
assert.ok(publications.includes('Area filter applies to journal articles.'));
const records = [...publications.matchAll(/<article\b[^>]*class="publication-item"[^>]*>/g)].map(match => attrs(match[0]));
assert.equal(records.length, 40, 'preserved publication records');
const topicOptions = [...publications.match(/<select id="publication-topic"[^>]*>([\s\S]*?)<\/select>/)[1].matchAll(/value="([^"]+)"/g)].map(match => match[1]);
assert.deepEqual(topicOptions, ['all', 'seismic', 'foundations']);
assert.equal(records.find(item => item.id === 'publication-j9')['data-publication-topics'], '', 'composite paper remains in all-journal results');
const scriptFile = process.argv.includes('--script') ? path.resolve(process.argv[process.argv.indexOf('--script') + 1]) : path.join(dist, 'script.js');
const source = fs.readFileSync(scriptFile, 'utf8');
assert.ok(source.includes('const publicationItems =') && source.includes('\nconst newsButtons ='), 'built publication filter exists');
const script = source.slice(source.indexOf('const publicationItems ='), source.indexOf('\nconst newsButtons ='));
function control(value = '') { return { value, disabled: false, listeners: {}, attrs: {}, addEventListener(event, callback) { this.listeners[event] = callback; }, setAttribute(key, value) { this.attrs[key] = value; } }; }
function fixture(query) {
  const items = records.map(record => ({ id: record.id, hidden: false, textContent: record['data-search'], dataset: { kind: record['data-kind'], year: record['data-year'], search: record['data-search'], publicationTopics: record['data-publication-topics'] } }));
  const categories = [...publications.matchAll(/data-publication-filter="([^"]+)"/g)].map(match => ({ ...control(), dataset: { publicationFilter: match[1] } }));
  const search = control(); const year = control('all'); year.options = [...new Set(['all', ...items.map(item => item.dataset.year)])].map(value => ({ value }));
  const topic = control('all'); topic.options = topicOptions.map(value => ({ value }));
  const clear = control(); const count = control(); const empty = control();
  const ids = { 'publication-search': search, 'publication-year': year, 'publication-topic': topic, 'publication-clear': clear, 'publication-count': count, 'publication-empty': empty };
  const groups = [...new Set(items.map(item => item.dataset.kind))].map(kind => ({ querySelectorAll: () => items.filter(item => item.dataset.kind === kind), querySelector: () => control() }));
  const location = { href: `https://www.aserabbas.com/publications/${query}`, search: query };
  const context = vm.createContext({ document: { querySelectorAll: selector => selector === '.publication-item' ? items : selector === '[data-publication-filter]' ? categories : groups, getElementById: id => ids[id] }, location, URL, URLSearchParams, history: { replaceState(_, __, address) { const url = new URL(address, location.href); location.href = url.href; location.search = url.search; } } });
  vm.runInContext(script, context);
  return { items, search, year, topic, clear, count, empty, location, visible: () => items.filter(item => !item.hidden), chooseCategory(kind) { categories.find(button => button.dataset.publicationFilter === kind).listeners.click(); } };
}
let test = fixture('?category=journal&topic=seismic');
assert.equal(test.visible().length, 5); assert.equal(test.topic.disabled, false);
test.search.value = 'Beamforming'; test.search.listeners.input(); assert.deepEqual(test.visible().map(item => item.id), ['publication-j14']);
test.search.value = ''; test.year.value = '2024'; test.year.listeners.change(); assert.equal(test.visible().length, 2);
test.search.value = 'does not exist'; test.search.listeners.input(); assert.equal(test.visible().length, 0); assert.equal(test.empty.hidden, false);
test.clear.listeners.click(); assert.equal(test.visible().length, records.length); assert.equal(test.search.value, ''); assert.equal(test.year.value, 'all'); assert.equal(test.topic.value, 'all'); assert.equal(test.topic.disabled, true); assert.equal(test.location.search, '');
test = fixture('?category=journal&topic=foundations'); assert.equal(test.visible().length, 8);
test.chooseCategory('datasets'); assert.equal(test.topic.value, 'all'); assert.equal(test.topic.disabled, true); assert.equal(new URL(test.location.href).searchParams.has('topic'), false); assert.equal(test.visible().length, records.filter(item => item['data-kind'] === 'datasets').length);
test.chooseCategory('journal'); assert.equal(test.visible().length, 14); assert.ok(test.visible().some(item => item.id === 'publication-j9'));
test.topic.value = 'seismic'; test.topic.listeners.change(); assert.equal(test.visible().length, 5);
test = fixture('?category=journal&topic=unknown'); assert.equal(test.visible().length, 14);
test = fixture('?category=datasets&topic=seismic'); assert.equal(test.topic.value, 'all'); assert.equal(test.visible().length, 4);
const attenuationIds = ['publication-j14', 'publication-r5'];
for (const query of ['Abbas attenuation', 'attenuation Abbas', '  aBBas   ATTENUATION  ']) {
  test = fixture(''); test.search.value = query; test.search.listeners.input();
  assert.deepEqual(test.visible().map(item => item.id), attenuationIds, `all words anywhere: ${query}`);
  assert.equal(new URL(test.location.href).searchParams.get('q'), query.trim(), 'query retained in shareable URL');
  assert.equal(test.count.textContent, '2 entries');
  test.chooseCategory('journal'); assert.deepEqual(test.visible().map(item => item.id), ['publication-j14']);
  test.chooseCategory('all'); assert.deepEqual(test.visible().map(item => item.id), attenuationIds);
  test.search.value += ' not-a-publication'; test.search.listeners.input(); assert.equal(test.visible().length, 0); assert.equal(test.empty.hidden, false);
  test.clear.listeners.click(); assert.equal(test.visible().length, records.length); assert.equal(test.location.search, '');
}
test = fixture('?q=attenuation%20Abbas'); assert.deepEqual(test.visible().map(item => item.id), attenuationIds); assert.equal(test.search.value, 'attenuation Abbas');
test = fixture('?category=journal&topic=seismic&year=2025&q=Abbas%20attenuation');
assert.deepEqual(test.visible().map(item => item.id), ['publication-j14']);
const parameters = new URL(test.location.href).searchParams;
for (const [key, value] of [['category', 'journal'], ['topic', 'seismic'], ['year', '2025'], ['q', 'Abbas attenuation']]) assert.equal(parameters.get(key), value);
test = fixture('?q=%20%20%20'); assert.equal(test.visible().length, records.length); assert.equal(test.location.search, '');
console.log(`PASS: built navigation and filter; 3 exact Home news anchors, All news overview, ${records.length} preserved records; multiword AND search, reordered words/case/spaces, URL q, combined topic/category/year, no-results recovery and reset.`);
