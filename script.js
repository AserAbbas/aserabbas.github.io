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

const lightbox = document.getElementById('image-lightbox');
let currentGallery = null;
let lightboxOpener = null;
const galleryState = new WeakMap();
function showGalleryImage(gallery, index) {
  const state = galleryState.get(gallery);
  state.index = (index + state.images.length) % state.images.length;
  const image = gallery.querySelector('.gallery-main img');
  image.src = '/' + state.images[state.index];
  const size = state.sizes[state.index];
  image.width = size[0];
  image.height = size[1];
  gallery.querySelector('.gallery-main').style.setProperty('--gallery-ratio', `${size[0]}/${size[1]}`);
  image.alt = `${gallery.dataset.caption}, image ${state.index + 1} of ${state.images.length}`;
  gallery.querySelector('[data-gallery-count]').textContent = `${state.index + 1} / ${state.images.length}`;
  gallery.querySelectorAll('[data-gallery-index]').forEach(button => button.setAttribute('aria-pressed', String(Number(button.dataset.galleryIndex) === state.index)));
  if (currentGallery === gallery && lightbox?.open) updateLightbox();
}
function updateLightbox() {
  const state = galleryState.get(currentGallery);
  const image = document.getElementById('lightbox-image');
  image.src = '/' + state.images[state.index];
  image.width = state.sizes[state.index][0];
  image.height = state.sizes[state.index][1];
  image.alt = `${currentGallery.dataset.caption}, image ${state.index + 1}`;
  document.getElementById('lightbox-caption').textContent = currentGallery.dataset.caption;
  document.getElementById('lightbox-count').textContent = `${state.index + 1} / ${state.images.length}`;
}
document.querySelectorAll('.image-gallery').forEach(gallery => {
  const images = JSON.parse(gallery.dataset.images);
  const sizes = JSON.parse(gallery.dataset.imageSizes);
  galleryState.set(gallery, { images, sizes, index: 0 });
  gallery.querySelector('[data-gallery-prev]').addEventListener('click', () => showGalleryImage(gallery, galleryState.get(gallery).index - 1));
  gallery.querySelector('[data-gallery-next]').addEventListener('click', () => showGalleryImage(gallery, galleryState.get(gallery).index + 1));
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
lightbox?.querySelector('[data-lightbox-close]').addEventListener('click', () => lightbox.close());
lightbox?.querySelector('[data-lightbox-prev]').addEventListener('click', () => showGalleryImage(currentGallery, galleryState.get(currentGallery).index - 1));
lightbox?.querySelector('[data-lightbox-next]').addEventListener('click', () => showGalleryImage(currentGallery, galleryState.get(currentGallery).index + 1));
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
    showGalleryImage(currentGallery, galleryState.get(currentGallery).index + (event.key === 'ArrowLeft' ? -1 : 1));
  }
});

const publicationItems = [...document.querySelectorAll('.publication-item')];
if (publicationItems.length) {
  const search = document.getElementById('publication-search');
  const yearSelect = document.getElementById('publication-year');
  search.value = new URLSearchParams(location.search).get('q') || '';
  const categoryButtons = [...document.querySelectorAll('[data-publication-filter]')];
  let category = new URLSearchParams(location.search).get('category') || 'all';
  if (!categoryButtons.some(button => button.dataset.publicationFilter === category)) category = 'all';
  const filter = () => {
    const query = search.value.trim().toLocaleLowerCase(); let count = 0;
    publicationItems.forEach(item => {
      const matches = (category === 'all' || item.dataset.kind === category) && (yearSelect.value === 'all' || item.dataset.year === yearSelect.value) && (item.dataset.search || item.textContent).toLocaleLowerCase().includes(query);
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
  };
  categoryButtons.forEach(button => button.addEventListener('click', () => { category = button.dataset.publicationFilter; filter(); }));
  search.addEventListener('input', filter); yearSelect.addEventListener('change', filter); filter();
}
const newsButtons = [...document.querySelectorAll('[data-news-year]')];
newsButtons.forEach(button => button.addEventListener('click', () => {
  newsButtons.forEach(other => other.setAttribute('aria-pressed', String(other === button)));
  document.querySelectorAll('[data-news-entry]').forEach(entry => { entry.hidden = button.dataset.newsYear !== 'all' && entry.dataset.year !== button.dataset.newsYear; });
}));
