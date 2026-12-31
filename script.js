const menuButton = document.querySelector('.menu-toggle');
const navigation = document.querySelector('#main-nav');
function closeMenu() {
  menuButton?.setAttribute('aria-expanded', 'false');
  navigation?.classList.remove('is-open');
}
menuButton?.addEventListener('click', () => {
  const expanded = menuButton.getAttribute('aria-expanded') === 'true';
  menuButton.setAttribute('aria-expanded', String(!expanded));
  navigation.classList.toggle('is-open', !expanded);
});
navigation?.querySelectorAll('a').forEach(link => link.addEventListener('click', closeMenu));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menuButton?.getAttribute('aria-expanded') === 'true') {
    closeMenu(); menuButton.focus();
  }
});
window.matchMedia('(min-width: 1101px)').addEventListener('change', event => { if (event.matches) closeMenu(); });
const year = document.getElementById('year');
if (year) year.textContent = new Date().getFullYear();

// Create the embedded video player only after a visitor chooses to play it.
document.querySelectorAll('[data-video]').forEach(player => {
  player.querySelector('button')?.addEventListener('click', () => {
    const frame = document.createElement('iframe');
    frame.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(player.dataset.video)}?autoplay=1&rel=0&playsinline=1`;
    frame.title = player.dataset.videoTitle;
    frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    frame.allowFullscreen = true;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    player.replaceChildren(frame);
    frame.focus();
  }, { once: true });
});

// Maintained here; site_upgrade.py and maintenance/build_visual_polish.py copy
// this complete shared script to dist/script.js. Technical galleries stay instant.
const lightbox = document.getElementById('image-lightbox');
let currentGallery = null;
let lightboxOpener = null;
const galleryState = new WeakMap();
const photoGalleryCaptions = new Set([
  'Awards, colleagues, and academic visits',
  'Workshops and research training',
  'University of Rhode Island: projects and fieldwork',
  'Engineering projects: site investigations, foundations, and infrastructure'
]);
const galleryReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const photoFadeDuration = 170;

function galleryCount(state) {
  return `${state.index + 1} / ${state.images.length}`;
}
function galleryStatus(gallery, message = '') {
  const state = galleryState.get(gallery);
  state.status.textContent = message;
  state.status.hidden = !message;
  gallery.setAttribute('aria-busy', String(Boolean(message && state.pending)));
  if (currentGallery === gallery && lightbox?.open) {
    document.getElementById('lightbox-count').textContent = galleryCount(state) + (message ? ` · ${message}` : '');
  }
}
function clearGalleryFade(state) {
  if (!state.fade) return;
  clearTimeout(state.fade.timer);
  state.fade.animation?.cancel();
  state.fade.image.style.removeProperty('opacity');
  state.fade.overlay.remove();
  state.fade = null;
}
function fadeGalleryPhoto(gallery, oldImage) {
  const state = galleryState.get(gallery);
  const image = gallery.querySelector('.gallery-main img');
  if (galleryReducedMotion.matches || typeof image.animate !== 'function') return;
  // The decoded new image is the real slide. A presentational copy of the old
  // photo covers it briefly, using contain so both photographs remain complete.
  oldImage.className = 'gallery-photo-outgoing';
  oldImage.alt = '';
  oldImage.removeAttribute('id');
  oldImage.removeAttribute('loading');
  oldImage.setAttribute('aria-hidden', 'true');
  gallery.querySelector('.gallery-main').append(oldImage);
  const animation = oldImage.animate([{ opacity: 1 }, { opacity: 0 }], { duration: photoFadeDuration, easing: 'ease-out', fill: 'forwards' });
  const fade = { animation, overlay: oldImage, image, timer: null };
  state.fade = fade;
  // Also clean up in browsers that never settle Animation.finished (e.g. a
  // background tab); a subsequent request always removes the overlay first.
  const finish = () => { if (state.fade === fade) clearGalleryFade(state); };
  fade.timer = setTimeout(finish, photoFadeDuration + 40);
  animation.finished.then(finish, finish);
}
function commitGalleryImage(gallery, index, shouldFade = false) {
  const state = galleryState.get(gallery);
  clearGalleryFade(state);
  const image = gallery.querySelector('.gallery-main img');
  const oldImage = shouldFade ? image.cloneNode(false) : null;
  state.index = index;
  const size = state.sizes[index];
  const delivery = state.renditions[index];
  // Set the matching responsive metadata together before the fallback source.
  // The lightbox continues to use state.images, the full original files.
  if (delivery.srcset) {
    image.sizes = delivery.sizes;
    image.srcset = delivery.srcset;
  } else {
    image.removeAttribute('sizes');
    image.removeAttribute('srcset');
  }
  image.dataset.originalSrc = '/' + state.images[index];
  image.src = delivery.src;
  image.width = size[0];
  image.height = size[1];
  image.alt = `${gallery.dataset.caption}, image ${index + 1} of ${state.images.length}`;
  gallery.querySelector('[data-gallery-count]').textContent = galleryCount(state);
  gallery.querySelectorAll('[data-gallery-index]').forEach(button => button.setAttribute('aria-pressed', String(Number(button.dataset.galleryIndex) === index)));
  if (currentGallery === gallery && lightbox?.open) updateLightbox();
  if (oldImage) fadeGalleryPhoto(gallery, oldImage);
}
function decodeGalleryImage(delivery) {
  const pendingImage = new Image();
  pendingImage.decoding = 'async';
  if (delivery.srcset) {
    pendingImage.sizes = delivery.sizes;
    pendingImage.srcset = delivery.srcset;
  }
  if (typeof pendingImage.decode === 'function') {
    pendingImage.src = delivery.src;
    return pendingImage.decode();
  }
  return new Promise((resolve, reject) => {
    pendingImage.onload = resolve;
    pendingImage.onerror = reject;
    pendingImage.src = delivery.src;
  });
}
async function showGalleryImage(gallery, index) {
  if (!gallery) return;
  const state = galleryState.get(gallery);
  index = ((index % state.images.length) + state.images.length) % state.images.length;
  state.requestedIndex = index;
  const request = ++state.request;
  clearGalleryFade(state);
  if (!state.isPhoto) {
    commitGalleryImage(gallery, index);
    return;
  }
  if (index === state.index) {
    state.pending = false;
    galleryStatus(gallery);
    return;
  }
  state.pending = true;
  galleryStatus(gallery, `Loading image ${index + 1}…`);
  try {
    await decodeGalleryImage(state.renditions[index]);
    if (request !== state.request) return;
    state.pending = false;
    galleryStatus(gallery);
    commitGalleryImage(gallery, index, true);
  } catch {
    if (request !== state.request) return;
    state.pending = false;
    state.requestedIndex = state.index;
    galleryStatus(gallery, `Image ${index + 1} could not load. The previous image is still shown. Try again.`);
  }
}
function updateLightbox() {
  const state = galleryState.get(currentGallery);
  const image = document.getElementById('lightbox-image');
  const source = '/' + state.images[state.index];
  if (image.getAttribute('src') !== source) image.src = source;
  image.width = state.sizes[state.index][0];
  image.height = state.sizes[state.index][1];
  image.alt = `${currentGallery.dataset.caption}, image ${state.index + 1}`;
  document.getElementById('lightbox-caption').textContent = currentGallery.dataset.caption;
  document.getElementById('lightbox-count').textContent = galleryCount(state) + (state.status.textContent ? ` · ${state.status.textContent}` : '');
}
document.querySelectorAll('.image-gallery').forEach(gallery => {
  const images = JSON.parse(gallery.dataset.images);
  const sizes = JSON.parse(gallery.dataset.imageSizes);
  // Keep the approved first-slide frame throughout navigation. Each full image
  // fits inside it, so unequal proportions never move the controls or refit the
  // outgoing photo when a decoded replacement starts its fade.
  gallery.querySelector('.gallery-main').style.setProperty('--gallery-ratio', `${sizes[0][0]}/${sizes[0][1]}`);
  const renditions = gallery.dataset.imageRenditions ? JSON.parse(gallery.dataset.imageRenditions) : images.map(path => ({ src: '/' + path, srcset: '', sizes: '' }));
  const status = document.createElement('span');
  status.className = 'gallery-load-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.hidden = true;
  gallery.querySelector('.gallery-controls').append(status);
  const isPhoto = photoGalleryCaptions.has(gallery.dataset.caption) && !gallery.matches('.diagram-gallery, .screenshot-gallery');
  galleryState.set(gallery, { images, sizes, renditions, index: 0, requestedIndex: 0, request: 0, pending: false, status, isPhoto, fade: null });
  if (isPhoto) gallery.classList.add('photo-gallery-polish');
  const step = delta => showGalleryImage(gallery, galleryState.get(gallery).requestedIndex + delta);
  gallery.querySelector('[data-gallery-prev]').addEventListener('click', () => step(-1));
  gallery.querySelector('[data-gallery-next]').addEventListener('click', () => step(1));
  gallery.querySelectorAll('[data-gallery-index]').forEach(button => button.addEventListener('click', () => showGalleryImage(gallery, Number(button.dataset.galleryIndex))));
  const openImage = event => {
    if (!lightbox) return;
    currentGallery = gallery; lightboxOpener = event.currentTarget;
    updateLightbox(); lightbox.showModal();
  };
  gallery.querySelector('.gallery-main').addEventListener('click', openImage);
  gallery.querySelector('[data-gallery-enlarge]').addEventListener('click', openImage);
  if (images.length === 1) {
    gallery.querySelector('[data-gallery-prev]').hidden = true;
    gallery.querySelector('[data-gallery-next]').hidden = true;
    gallery.querySelector('[data-gallery-count]').hidden = true;
    gallery.querySelector('.gallery-thumbs').hidden = true;
  }
});
galleryReducedMotion.addEventListener('change', event => {
  if (event.matches) document.querySelectorAll('.image-gallery').forEach(gallery => clearGalleryFade(galleryState.get(gallery)));
});
lightbox?.querySelector('[data-lightbox-close]').addEventListener('click', () => lightbox.close());
lightbox?.querySelector('[data-lightbox-prev]').addEventListener('click', () => showGalleryImage(currentGallery, galleryState.get(currentGallery).requestedIndex - 1));
lightbox?.querySelector('[data-lightbox-next]').addEventListener('click', () => showGalleryImage(currentGallery, galleryState.get(currentGallery).requestedIndex + 1));
lightbox?.addEventListener('close', () => lightboxOpener?.focus());
lightbox?.addEventListener('click', event => {
  if (event.target !== lightbox) return;
  const box = lightbox.getBoundingClientRect();
  if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) lightbox.close();
});
lightbox?.addEventListener('keydown', event => {
  if (!currentGallery) return;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    showGalleryImage(currentGallery, galleryState.get(currentGallery).requestedIndex + (event.key === 'ArrowLeft' ? -1 : 1));
  }
});

const publicationItems = [...document.querySelectorAll('.publication-item')];
if (publicationItems.length) {
  const search = document.getElementById('publication-search');
  const yearSelect = document.getElementById('publication-year');
  const topicSelect = document.getElementById('publication-topic');
  const clearButton = document.getElementById('publication-clear');
  const parameters = new URLSearchParams(location.search);
  search.value = parameters.get('q') || '';
  if ([...yearSelect.options].some(option => option.value === parameters.get('year'))) yearSelect.value = parameters.get('year');
  const categoryButtons = [...document.querySelectorAll('[data-publication-filter]')];
  let category = parameters.get('category') || 'all';
  if (!categoryButtons.some(button => button.dataset.publicationFilter === category)) category = 'all';
  if (topicSelect && [...topicSelect.options].some(option => option.value === parameters.get('topic'))) topicSelect.value = parameters.get('topic');
  const filter = () => {
    if (topicSelect) {
      topicSelect.disabled = category !== 'journal';
      if (topicSelect.disabled) topicSelect.value = 'all';
    }
    const topic = topicSelect?.value || 'all';
    const terms = search.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean); let count = 0;
    publicationItems.forEach(item => {
      const searchable = (item.dataset.search || item.textContent).toLocaleLowerCase();
      const matches = (category === 'all' || item.dataset.kind === category) && (topic === 'all' || (item.dataset.publicationTopics || '').split(' ').includes(topic)) && (yearSelect.value === 'all' || item.dataset.year === yearSelect.value) && terms.every(term => searchable.includes(term));
      item.hidden = !matches; if (matches) count++;
    });
    document.querySelectorAll('[data-publication-group]').forEach(group => {
      const visible = [...group.querySelectorAll('.publication-item')].filter(item => !item.hidden).length;
      group.hidden = visible === 0;
      group.querySelector('.publication-group-heading > span').textContent = `${visible} ${visible === 1 ? 'entry' : 'entries'}`;
    });
    categoryButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.publicationFilter === category)));
    document.getElementById('publication-count').textContent = `${count} ${count === 1 ? 'entry' : 'entries'}`;
    document.getElementById('publication-empty').hidden = count !== 0;
    const address = new URL(location.href);
    for (const [key, value] of [['category', category], ['topic', topic], ['year', yearSelect.value], ['q', search.value.trim()]]) {
      if (value && value !== 'all') address.searchParams.set(key, value); else address.searchParams.delete(key);
    }
    history.replaceState(null, '', address.pathname + address.search + address.hash);
  };
  categoryButtons.forEach(button => button.addEventListener('click', () => { category = button.dataset.publicationFilter; filter(); }));
  search.addEventListener('input', filter); yearSelect.addEventListener('change', filter);
  topicSelect?.addEventListener('change', filter);
  clearButton?.addEventListener('click', () => { category = 'all'; search.value = ''; yearSelect.value = 'all'; if (topicSelect) topicSelect.value = 'all'; filter(); });
  filter();
}
const newsButtons = [...document.querySelectorAll('[data-news-year]')];
newsButtons.forEach(button => button.addEventListener('click', () => {
  newsButtons.forEach(other => other.setAttribute('aria-pressed', String(other === button)));
  document.querySelectorAll('[data-news-entry]').forEach(entry => { entry.hidden = button.dataset.newsYear !== 'all' && entry.dataset.year !== button.dataset.newsYear; });
}));
