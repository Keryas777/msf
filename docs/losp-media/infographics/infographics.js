import { loadCatalog, escapeHtml, setMessage } from '../shared.js';
import { setupMediaNavigation, revealAdminLinks } from '../navigation.js';

const library = document.querySelector('#library');
setupMediaNavigation();
revealAdminLinks('.infographic-admin');
const message = document.querySelector('#message');
const search = document.querySelector('#search');
const filters = {
  mode: document.querySelector('#mode-filter'),
  event: document.querySelector('#event-filter'),
  difficulty: document.querySelector('#difficulty-filter'),
  season: document.querySelector('#season-filter')
};
const favoritesButton = document.querySelector('#favorites-filter');
const count = document.querySelector('#result-count');
const viewer = document.querySelector('#viewer');
const viewerScroll = document.querySelector('#viewer-scroll');
const viewerImage = document.querySelector('#viewer-image');
const viewerPdf = document.querySelector('#viewer-pdf');
let items = [];
let favorites = new Set();
let onlyFavorites = false;
let currentItem = null;
let scale = 1;

async function api(url, init) {
  const response = await fetch(url, Object.assign({ credentials: 'same-origin' }, init || {}));
  if (!response.ok) {
    let detail = '';
    try { detail = (await response.json()).error || ''; } catch {}
    throw new Error(detail || 'Erreur ' + response.status);
  }
  return response.status === 204 ? null : response.json();
}

function mediaUrl(id) { return '/api/media/' + encodeURIComponent(id); }

async function loadFavorites() {
  try {
    const data = await api('/api/infographics/me/state');
    favorites = new Set(Array.isArray(data.state?.favorites) ? data.state.favorites : []);
  } catch {
    try { favorites = new Set(JSON.parse(localStorage.getItem('losp-media:infographic-favorites') || '[]')); } catch { favorites = new Set(); }
  }
}

async function saveFavorites() {
  try {
    const data = await api('/api/infographics/me/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state: { version: 1, favorites: [...favorites] } })
    });
    favorites = new Set(data.state?.favorites || []);
    localStorage.removeItem('losp-media:infographic-favorites');
  } catch {
    try { localStorage.setItem('losp-media:infographic-favorites', JSON.stringify([...favorites])); } catch {}
  }
}

function optionValues(field) {
  return [...new Set(items.map(item => String(item[field] || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
}

function fillFilter(select, field, label) {
  const selected = select.value;
  select.innerHTML = '<option value="">' + label + '</option>' + optionValues(field).map(value => '<option value="' + escapeHtml(value) + '">' + escapeHtml(value) + '</option>').join('');
  if (optionValues(field).includes(selected)) select.value = selected;
}

function matches(item) {
  const q = search.value.trim().toLocaleLowerCase('fr');
  const searchable = [item.title, item.description, item.mode, item.event, item.difficulty, item.week, item.season, item.collection, item.category, ...(item.authors || [])].join(' ').toLocaleLowerCase('fr');
  return (!q || searchable.includes(q)) &&
    (!filters.mode.value || item.mode === filters.mode.value) &&
    (!filters.event.value || item.event === filters.event.value) &&
    (!filters.difficulty.value || item.difficulty === filters.difficulty.value) &&
    (!filters.season.value || item.season === filters.season.value) &&
    (!onlyFavorites || favorites.has(item.id));
}

function metadataTags(item) {
  return [item.mode, item.event, item.difficulty, item.week && 'Semaine ' + item.week, item.season && 'Saison ' + item.season, item.version && 'v' + item.version]
    .filter(Boolean).slice(0, 5).map(value => '<span>' + escapeHtml(value) + '</span>').join('');
}

function render() {
  const visible = items.filter(matches);
  count.textContent = visible.length + (visible.length === 1 ? ' guide' : ' guides');
  library.replaceChildren();
  if (!visible.length) {
    library.innerHTML = '<div class="empty-state"><strong>Aucun guide trouvé</strong>Modifiez votre recherche ou vos filtres.</div>';
    return;
  }
  for (const item of visible) {
    const card = document.createElement('article');
    card.className = 'infographic-card';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'infographic-open';
    button.setAttribute('aria-label', 'Ouvrir ' + item.title);
    const cover = document.createElement('span');
    cover.className = 'infographic-cover' + (item.contentType === 'application/pdf' ? ' pdf' : '');
    if (item.thumbnailId || item.contentType !== 'application/pdf') {
      const img = document.createElement('img');
      img.src = mediaUrl(item.thumbnailId || item.id);
      img.alt = '';
      img.loading = 'lazy';
      cover.append(img);
    } else {
      const stamp = document.createElement('span');
      stamp.className = 'pdf-stamp';
      stamp.textContent = 'GUIDE PDF';
      cover.append(stamp);
    }
    const copy = document.createElement('span');
    copy.className = 'infographic-card-copy';
    copy.innerHTML = '<h2>' + escapeHtml(item.title) + '</h2><p>' + escapeHtml(item.description || '') + '</p><span class="infographic-tags">' + metadataTags(item) + '</span><p class="infographic-author">' + escapeHtml((item.authors || []).join(' · ')) + '</p>';
    button.append(cover, copy);
    button.addEventListener('click', () => openItem(item));
    card.append(button);
    const fav = document.createElement('button');
    fav.type = 'button';
    fav.className = 'infographic-favorite';
    fav.setAttribute('aria-label', favorites.has(item.id) ? 'Retirer des favoris' : 'Ajouter aux favoris');
    fav.setAttribute('aria-pressed', String(favorites.has(item.id)));
    fav.textContent = favorites.has(item.id) ? '♥' : '♡';
    fav.addEventListener('click', async event => {
      event.stopPropagation();
      if (favorites.has(item.id)) favorites.delete(item.id); else favorites.add(item.id);
      render();
      await saveFavorites();
    });
    card.append(fav);
    library.append(card);
  }
}

function setScale(value) {
  scale = Math.max(0.5, Math.min(4, value));
  viewerImage.style.transform = 'scale(' + scale + ')';
  viewerImage.style.marginBottom = scale > 1 ? (viewerImage.clientHeight * (scale - 1)) + 'px' : '0';
}

function openItem(item) {
  currentItem = item;
  scale = 1;
  document.querySelector('#viewer-title').textContent = item.title;
  document.querySelector('#viewer-kicker').textContent = [item.mode, item.event, item.difficulty].filter(Boolean).join(' · ');
  document.querySelector('#viewer-description').textContent = item.description || '';
  document.querySelector('#viewer-version').textContent = item.version ? 'Version ' + item.version : '';
  const related = document.querySelector('#related-video');
  if (item.relatedVideoId) {
    related.href = '../videos/?id=' + encodeURIComponent(item.relatedVideoId);
    related.hidden = false;
  } else {
    related.hidden = true;
    related.removeAttribute('href');
  }
  viewerImage.hidden = true;
  viewerPdf.hidden = true;
  viewerImage.removeAttribute('src');
  viewerPdf.removeAttribute('src');
  if (item.contentType === 'application/pdf') {
    viewerPdf.hidden = false;
    viewerPdf.src = mediaUrl(item.id) + '#toolbar=1&navpanes=0&view=FitH';
  } else {
    viewerImage.hidden = false;
    viewerImage.src = mediaUrl(item.id);
    viewerImage.alt = item.title;
    setScale(1);
  }
  const url = new URL(location.href);
  url.searchParams.set('id', item.id);
  history.replaceState(null, '', url);
  viewer.showModal();
}

function closeViewer() {
  viewer.close();
  viewerImage.removeAttribute('src');
  viewerPdf.removeAttribute('src');
  const url = new URL(location.href);
  url.searchParams.delete('id');
  history.replaceState(null, '', url);
}

document.querySelector('#close-viewer').addEventListener('click', closeViewer);
viewer.addEventListener('click', event => { if (event.target === viewer) closeViewer(); });
document.querySelector('#zoom-in').addEventListener('click', () => setScale(scale + 0.25));
document.querySelector('#zoom-out').addEventListener('click', () => setScale(scale - 0.25));
document.querySelector('#zoom-reset').addEventListener('click', () => setScale(1));
document.querySelector('#fullscreen').addEventListener('click', async () => {
  const target = viewerScroll;
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (target.requestFullscreen) await target.requestFullscreen();
    else if (target.webkitRequestFullscreen) target.webkitRequestFullscreen();
  } catch {}
});
document.querySelector('#share').addEventListener('click', async () => {
  if (!currentItem) return;
  const url = new URL(location.href);
  url.searchParams.set('id', currentItem.id);
  try {
    if (navigator.share) await navigator.share({ title: currentItem.title, url: url.toString() });
    else if (navigator.clipboard) await navigator.clipboard.writeText(url.toString());
    else setMessage(message, 'Copiez ce lien depuis la barre d’adresse.');
  } catch {}
});

let pointers = new Map(), pinchStart = 0, scaleStart = 1;
viewerImage.addEventListener('pointerdown', event => {
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  viewerImage.setPointerCapture?.(event.pointerId);
  if (pointers.size === 2) {
    const points = [...pointers.values()];
    pinchStart = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
    scaleStart = scale;
  }
});
viewerImage.addEventListener('pointermove', event => {
  if (!pointers.has(event.pointerId)) return;
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (pointers.size === 2 && pinchStart > 0) {
    const points = [...pointers.values()];
    setScale(scaleStart * Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) / pinchStart);
  }
});
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) viewerImage.addEventListener(name, event => {
  pointers.delete(event.pointerId);
  if (pointers.size < 2) pinchStart = 0;
});
viewerScroll.addEventListener('wheel', event => {
  if (!event.ctrlKey || viewerImage.hidden) return;
  event.preventDefault();
  setScale(scale + (event.deltaY < 0 ? 0.12 : -0.12));
}, { passive: false });

for (const [field, select] of Object.entries(filters)) select.addEventListener('change', render);
search.addEventListener('input', render);
favoritesButton.addEventListener('click', () => {
  onlyFavorites = !onlyFavorites;
  favoritesButton.setAttribute('aria-pressed', String(onlyFavorites));
  favoritesButton.textContent = onlyFavorites ? '♥ Favoris' : '♡ Favoris';
  render();
});
document.querySelector('#clear-filters').addEventListener('click', () => {
  search.value = '';
  Object.values(filters).forEach(select => { select.value = ''; });
  onlyFavorites = false;
  favoritesButton.setAttribute('aria-pressed', 'false');
  favoritesButton.textContent = '♡ Favoris';
  render();
});
window.addEventListener('keydown', event => {
  if (event.key === 'Escape' && viewer.open) closeViewer();
});

async function start() {
  try {
    [items] = await Promise.all([loadCatalog('infographic'), loadFavorites()]);
    for (const [field, label] of [['mode', 'Tous les modes'], ['event', 'Tous les événements'], ['difficulty', 'Toutes les difficultés'], ['season', 'Toutes les saisons']]) {
      fillFilter(filters[field], field, label);
    }
    render();
    const id = new URL(location.href).searchParams.get('id');
    if (id) {
      const item = items.find(row => row.id === id);
      if (item) openItem(item);
    }
  } catch (cause) {
    setMessage(message, cause.message || 'Impossible de charger la bibliothèque.', true);
  }
}

start();