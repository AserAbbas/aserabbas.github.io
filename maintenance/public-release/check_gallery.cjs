// Dependency-free unit checks of gallery request ordering and state recovery.
// Includes a proportion/viewport geometry model; actual browser playback is a
// separate review. The model exercises the real script and checks unequal-ratio
// frame and contain rectangles rather than only opacity or selected state.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(process.argv.includes('--root') ? process.argv[process.argv.indexOf('--root') + 1] : '.');
const source = fs.readFileSync(path.join(root, 'script.js'), 'utf8');
const section = source.slice(source.indexOf('const lightbox ='), source.indexOf('\nconst publicationItems ='));
const imageCSS = fs.readFileSync(path.join(root, 'image-media.css'), 'utf8');
const polishCSS = fs.readFileSync(path.join(root, 'site-upgrades.css'), 'utf8');

function siteGalleries() {
  const decode = value => value.replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  const galleries = [];
  const visit = directory => {
    for (const file of fs.readdirSync(directory, { withFileTypes: true })) {
      const absolute = path.join(directory, file.name);
      const relative = path.relative(root, absolute).replace(/\\/g, '/');
      if (relative.startsWith('previews/') || relative.startsWith('software/sripple/')) continue;
      if (file.isDirectory()) { visit(absolute); continue; }
      if (!file.name.endsWith('.html')) continue;
      const html = fs.readFileSync(absolute, 'utf8');
      for (const [tag] of html.matchAll(/<div\b[^>]*\bclass="image-gallery\b[^>]*>/g)) {
        const attrs = Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [key, decode(value)]));
        galleries.push({ route: relative, caption: attrs['data-caption'], classes: attrs.class, images: JSON.parse(attrs['data-images']), sizes: JSON.parse(attrs['data-image-sizes']) });
      }
    }
  };
  visit(root);
  return galleries;
}

function element() {
  return {
    attrs: {}, dataset: {}, listeners: {}, children: [], textContent: '', hidden: false,
    style: { setProperty(key, value) { this[key] = value; }, removeProperty(key) { delete this[key]; } },
    classList: { add() {} },
    setAttribute(key, value) { this.attrs[key] = value; },
    getAttribute(key) { return this.attrs[key] ?? null; },
    removeAttribute(key) { delete this.attrs[key]; if (key === 'sizes' || key === 'srcset') this[key] = ''; },
    addEventListener(key, callback) { this.listeners[key] = callback; },
    append(child) { this.children.push(child); child.parent = this; },
    remove() { if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); },
    cloneNode() { const copy = element(); for (const key of ['src', 'width', 'height', 'srcset', 'sizes']) copy[key] = this[key]; return copy; },
    focus() {},
    animate() { return { finished: new Promise(() => {}), cancel() {} }; },
  };
}
function fixture(caption = 'Awards, colleagues, and academic visits', reduced = false, extraClasses = '', responsive = false, geometry = {}) {
  const pending = [];
  const sizes = geometry.sizes || [[400, 300], [300, 500], [800, 400]];
  const images = geometry.images || ['one.webp', 'two.webp', 'three.webp'];
  const image = element(); image.src = '/' + images[0]; [image.width, image.height] = sizes[0];
  const main = element(); const count = element(); count.textContent = '1 / 3';
  // The generated HTML already supplies the first image's frame ratio.
  main.style.setProperty('--gallery-ratio', `${sizes[0][0]}/${sizes[0][1]}`);
  const controls = element(); const prev = element(); const next = element(); const enlarge = element();
  const thumbs = images.map((_, index) => { const button = element(); button.dataset = { galleryIndex: String(index) }; button.setAttribute('aria-pressed', String(index === 0)); return button; });
  const lookup = { '.gallery-main img': image, '.gallery-main': main, '.gallery-controls': controls, '[data-gallery-count]': count, '[data-gallery-prev]': prev, '[data-gallery-next]': next, '[data-gallery-enlarge]': enlarge, '.gallery-thumbs': element() };
  const gallery = element();
  gallery.dataset = { caption, images: JSON.stringify(images), imageSizes: JSON.stringify(sizes) };
  if (responsive) gallery.dataset.imageRenditions = JSON.stringify(['one', 'two', 'three'].map(name => ({ src: `/${name}-960.webp`, srcset: `/${name}-480.webp 480w, /${name}-960.webp 960w`, sizes: '(max-width: 720px) 100vw, 960px' })));
  gallery.querySelector = selector => lookup[selector];
  gallery.querySelectorAll = () => thumbs;
  gallery.matches = () => Boolean(extraClasses);
  const lightbox = element(); lightbox.open = false;
  lightbox.querySelector = () => element();
  lightbox.showModal = () => { lightbox.open = true; };
  const lightboxImage = element();
  Object.defineProperty(lightboxImage, 'src', { set(value) { this.attrs.src = value; }, get() { return this.attrs.src; } });
  const ids = { 'image-lightbox': lightbox, 'lightbox-image': lightboxImage, 'lightbox-caption': element(), 'lightbox-count': element() };
  const media = { matches: reduced, addEventListener(key, callback) { this.change = callback; } };
  const timers = new Map(); let timerId = 0;
  const context = vm.createContext({
    document: { getElementById: id => ids[id], querySelectorAll: () => [gallery], createElement: () => element() },
    window: { matchMedia: () => media },
    Image: class { decode() { return new Promise((resolve, reject) => pending.push({ resolve, reject, src: this.src, srcset: this.srcset, sizes: this.sizes })); } },
    setTimeout(callback) { timers.set(++timerId, callback); return timerId; },
    clearTimeout(id) { timers.delete(id); },
  });
  vm.runInContext(section + '\nglobalThis.api = { showGalleryImage, galleryState };', context);
  const frameRect = () => {
    const width = geometry.width || 600;
    const viewportHeight = geometry.viewportHeight || 900;
    const [w, h] = main.style['--gallery-ratio'].split('/').map(Number);
    // Model the maintained image-media.css aspect-ratio and viewport caps.
    const maxHeight = width <= 600 ? Math.min(540, .68 * viewportHeight) : Math.min(640, .72 * viewportHeight);
    return { width, height: Math.min(width * h / w, maxHeight) };
  };
  const photoRect = (photo = image) => {
    const frame = frameRect();
    const scale = Math.min(frame.width / photo.width, frame.height / photo.height);
    const width = photo.width * scale; const height = photo.height * scale;
    return { width, height, x: (frame.width - width) / 2, y: (frame.height - height) / 2 };
  };
  return { ...context.api, gallery, image, main, count, thumbs, pending, prev, next, enlarge, lightbox, lightboxImage, ids, media, timers,
    frameRect, photoRect,
    state: () => context.api.galleryState.get(gallery),
    flush: async () => { await Promise.resolve(); await Promise.resolve(); },
  };
}

(async () => {
  let test = fixture();
  test.next.listeners.click();
  assert.equal(test.image.src, '/one.webp', 'keep preceding photograph while decoding');
  assert.equal(test.count.textContent, '1 / 3');
  assert.equal(test.image.width, 400, 'do not change proportions while pending');
  assert.equal(test.thumbs[0].attrs['aria-pressed'], 'true');
  test.next.listeners.click();
  assert.equal(test.pending[1].src, '/three.webp', 'rapid next uses requested index');
  test.pending[1].resolve(); await test.flush();
  assert.equal(test.image.src, '/three.webp');
  assert.equal(test.count.textContent, '3 / 3');
  assert.equal(test.image.width, 800); assert.equal(test.image.height, 400);
  assert.equal(test.main.children.length, 1, 'one outgoing overlay starts after decode');
  test.pending[0].resolve(); await test.flush();
  assert.equal(test.image.src, '/three.webp', 'stale successful decode cannot replace latest choice');
  test.showGalleryImage(test.gallery, 1);
  assert.equal(test.main.children.length, 0, 'new request cancels old overlay');
  test.pending[2].reject(new Error('unavailable')); await test.flush();
  assert.equal(test.image.src, '/three.webp');
  assert.equal(test.state().pending, false);
  assert.equal(test.state().requestedIndex, 2);
  assert.match(test.state().status.textContent, /could not load/);
  assert.equal(test.gallery.attrs['aria-busy'], 'false');
  test.showGalleryImage(test.gallery, 1); test.pending[3].resolve(); await test.flush();
  assert.equal(test.image.src, '/two.webp', 'retry recovers');
  assert.equal(test.state().status.hidden, true);
  for (const callback of [...test.timers.values()]) callback();
  assert.equal(test.main.children.length, 0, 'completed crossfade leaves no overlay');

  test = fixture();
  test.showGalleryImage(test.gallery, 1);
  test.enlarge.listeners.click({ currentTarget: test.enlarge });
  assert.equal(test.lightboxImage.src, '/one.webp', 'open during pending request shows committed image');
  assert.match(test.ids['lightbox-count'].textContent, /^1 \/ 3.*Loading image 2/);
  test.showGalleryImage(test.gallery, 2);
  test.pending[0].reject(new Error('stale failure')); await test.flush();
  assert.match(test.state().status.textContent, /Loading image 3/);
  test.pending[1].resolve(); await test.flush();
  assert.equal(test.lightboxImage.src, '/three.webp');
  assert.equal(test.ids['lightbox-count'].textContent, '3 / 3');
  assert.equal(test.thumbs[2].attrs['aria-pressed'], 'true');

  test = fixture();
  test.showGalleryImage(test.gallery, 1);
  test.showGalleryImage(test.gallery, 0);
  test.pending[0].resolve(); await test.flush();
  assert.equal(test.image.src, '/one.webp', 'returning to current slide cancels earlier pending request');
  assert.equal(test.state().status.hidden, true);

  test = fixture();
  test.prev.listeners.click();
  assert.equal(test.pending[0].src, '/three.webp', 'previous wraps from first to last requested slide');
  test.thumbs[1].listeners.click();
  test.next.listeners.click();
  assert.equal(test.pending[2].src, '/three.webp', 'next after thumbnail uses thumbnail request rather than committed index');
  test.pending[2].resolve(); await test.flush();
  test.pending[1].resolve(); test.pending[0].resolve(); await test.flush();
  assert.equal(test.image.src, '/three.webp', 'latest request wins across previous, thumbnail and next');

  test = fixture('Awards, colleagues, and academic visits', true);
  test.showGalleryImage(test.gallery, 1); test.pending[0].resolve(); await test.flush();
  assert.equal(test.image.src, '/two.webp');
  assert.equal(test.main.children.length, 0, 'reduced motion commits without fade');
  test = fixture(); test.showGalleryImage(test.gallery, 1); test.pending[0].resolve(); await test.flush();
  test.media.change({ matches: true });
  assert.equal(test.main.children.length, 0, 'changing reduced motion cancels an active fade');

  for (const [caption, extraClasses] of [
    ['Technical schematic', ''],
    ['Utah State University: projects and fieldwork', ''],
    ['Awards, colleagues, and academic visits', 'diagram-gallery'],
  ]) {
    test = fixture(caption, false, extraClasses);
    test.showGalleryImage(test.gallery, 1);
    assert.equal(test.image.src, '/two.webp', 'unapproved/technical gallery remains instant');
    assert.equal(test.pending.length, 0);
  }
  for (const caption of ['Workshops and research training', 'University of Rhode Island: projects and fieldwork', 'Engineering projects: site investigations, foundations, and infrastructure']) {
    test = fixture(caption); test.showGalleryImage(test.gallery, 1);
    assert.equal(test.pending.length, 1, 'each approved photo gallery uses decoded transition');
  }
  test = fixture('Awards, colleagues, and academic visits', false, '', true);
  test.showGalleryImage(test.gallery, 1);
  assert.equal(test.pending[0].src, '/two-960.webp', 'preload display fallback, never original');
  assert.match(test.pending[0].srcset, /two-480.webp 480w/);
  assert.equal(test.pending[0].sizes, '(max-width: 720px) 100vw, 960px', 'decode uses the displayed responsive selection');
  test.showGalleryImage(test.gallery, 2);
  test.pending[1].resolve(); await test.flush();
  assert.equal(test.image.src, '/three-960.webp');
  assert.match(test.image.srcset, /three-480.webp 480w/);
  assert.equal(test.image.sizes, test.pending[1].sizes);
  assert.equal(test.image.dataset.originalSrc, '/three.webp');
  test.pending[0].resolve(); await test.flush();
  assert.equal(test.image.src, '/three-960.webp', 'late responsive decode cannot replace the selected rendition');
  assert.match(test.image.srcset, /three-480.webp 480w/, 'late decode cannot leave mismatched srcset');
  test.enlarge.listeners.click({ currentTarget: test.enlarge });
  assert.equal(test.lightboxImage.src, '/three.webp', 'full-size lightbox always uses the original');
  test.state().renditions[1] = { src: '/two.webp', srcset: '', sizes: '' };
  test.showGalleryImage(test.gallery, 1); test.pending[2].resolve(); await test.flush();
  assert.equal(test.image.src, '/two.webp');
  assert.equal(test.image.srcset, '', 'native-small fallback clears the preceding responsive source set');
  assert.equal(test.image.sizes, '', 'native-small fallback clears preceding sizing metadata');

  // Regression: a 4:3 -> portrait -> 2:1 sequence previously changed the frame
  // on commit and refitted the outgoing layer in a single rendered step.
  for (const width of [325, 720, 1120]) {
    test = fixture('Awards, colleagues, and academic visits', false, '', false, { width, viewportHeight: 844 });
    const frame = test.frameRect();
    for (const index of [1, 2, 0]) {
      const outgoing = test.photoRect();
      test.showGalleryImage(test.gallery, index);
      assert.deepEqual(test.frameRect(), frame, 'pending unequal-ratio image preserves frame');
      test.pending.at(-1).resolve(); await test.flush();
      assert.deepEqual(test.frameRect(), frame, 'unequal-ratio commit preserves frame and controls position');
      assert.deepEqual(test.photoRect(test.main.children[0]), outgoing, 'outgoing photo keeps its exact fitted geometry throughout fade');
      const full = test.photoRect();
      assert.ok(full.width <= frame.width && full.height <= frame.height && full.x >= 0 && full.y >= 0, 'full new image remains inside stable frame');
      assert.ok(Math.abs(full.width / full.height - test.image.width / test.image.height) < 1e-12, 'contain preserves original proportions');
      for (const callback of [...test.timers.values()]) callback();
      assert.deepEqual(test.frameRect(), frame, 'fade completion cannot move frame');
    }
  }

  const galleries = siteGalleries();
  const multiple = galleries.filter(gallery => gallery.images.length > 1);
  assert.equal(multiple.length, 17, 'coverage must include every current multi-slide gallery');
  assert.equal(galleries.length - multiple.length, 3, 'three news single-image exceptions retained');
  let animated = 0;
  for (const gallery of multiple) {
    const technical = /\b(?:diagram|screenshot)-gallery\b/.test(gallery.classes);
    test = fixture(gallery.caption, false, technical ? gallery.classes : '', false, { images: gallery.images, sizes: gallery.sizes, width: 720 });
    const frame = test.frameRect();
    if (test.state().isPhoto) animated++;
    for (let index = 1; index < gallery.images.length; index++) {
      test.showGalleryImage(test.gallery, index);
      if (test.state().isPhoto) { test.pending.at(-1).resolve(); await test.flush(); }
      assert.deepEqual(test.frameRect(), frame, `${gallery.route}: ${gallery.caption} slide ${index + 1} has stable first-slide frame`);
      assert.equal(test.image.width, gallery.sizes[index][0]);
      assert.equal(test.image.height, gallery.sizes[index][1]);
      const full = test.photoRect();
      assert.ok(full.width <= frame.width + 1e-9 && full.height <= frame.height + 1e-9, 'every slide remains fully contained');
    }
  }
  assert.equal(animated, 4, 'animation remains limited to the same four photo galleries');
  assert.match(imageCSS, /aspect-ratio:var\(--gallery-ratio, 3\/2\);max-height:min\(640px,72svh\)/, 'desktop responsive frame cap retained');
  assert.match(imageCSS, /max-height:min\(540px,68svh\)/, 'phone responsive frame cap retained');
  assert.match(imageCSS, /#seismic \.gallery-main\{[^}]*aspect-ratio:auto/, 'seismic desktop special sizing remains authoritative');
  assert.match(polishCSS, /\.gallery-photo-outgoing\{[^}]*object-fit:contain/, 'outgoing photo remains complete');
  console.log('PASS: request ordering/failure/retry, responsive sources and original lightbox, reduced motion, stable unequal-ratio geometry at 325/720/1120px, unchanged outgoing fitted geometry, all17 multi-slide galleries and three single-image exceptions, four-photo animation allowlist.');
})().catch(error => { console.error(error); process.exitCode = 1; });
