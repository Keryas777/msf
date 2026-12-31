import { loadCatalog, escapeHtml, formatDate, setMessage } from '../shared.js';
import { ComicReader } from './reader.js';

const library = document.querySelector('#library-grid');
const continueSection = document.querySelector('#continue-section');
const continueGrid = document.querySelector('#continue-grid');
const newSection = document.querySelector('#new-section');
const newGrid = document.querySelector('#new-grid');
const favoritesSection = document.querySelector('#favorites-section');
const favoritesGrid = document.querySelector('#favorites-grid');
const message = document.querySelector('#message');
const search = document.querySelector('#search');
const filter = document.querySelector('#filter');
const sort = document.querySelector('#sort');
const grouping = document.querySelector('#grouping');
const collectionFilter = document.querySelector('#collection-filter');
const categoryFilter = document.querySelector('#category-filter');
const universeFilter = document.querySelector('#universe-filter');
const countLabel = document.querySelector('#library-count');
const adminLink = document.querySelector('#admin-link');
const nextIssueButton = document.querySelector('#next-issue');

const reader = new ComicReader({
  dialog: document.querySelector('#reader'),
  shell: document.querySelector('.reader-shell'),
  surface: document.querySelector('#reader-surface'),
  title: document.querySelector('#reader-title'),
  context: document.querySelector('#reader-context'),
  credit: document.querySelector('#reader-credit'),
  status: document.querySelector('#reader-status'),
  slider: document.querySelector('#page-slider'),
  label: document.querySelector('#page-label'),
  prev: document.querySelector('#prev'),
  next: document.querySelector('#next'),
  mode: document.querySelector('#mode'),
  scroll: document.querySelector('#scroll-mode'),
  direction: document.querySelector('#direction'),
  controlsToggle: document.querySelector('#controls-toggle'),
  close: document.querySelector('#close-reader'),
  bookmark: document.querySelector('#bookmark'),
  bookmarkList: document.querySelector('#bookmark-list'),
  zoomIn: document.querySelector('#zoom-in'),
  zoomOut: document.querySelector('#zoom-out'),
  zoomReset: document.querySelector('#zoom-reset'),
  orientation: document.querySelector('#orientation'),
  toc: document.querySelector('#reader-toc')
}, { onProgress: updateReaderCard });

let items = [];
let userState = { version: 1, favorites: [], progress: {}, bookmarks: {} };
let stateTimer = 0;
let stateWrite = Promise.resolve();
let stateErrorShown = false;
let stateApiAvailable = false;
let stateBaseline = { version: 1, favorites: [], progress: {}, bookmarks: {} };
let stateReconnectInFlight = false;
let coverObserver = null;
let detailItem = null;
let detailRequest = 0;

const stateEndpoint = '/api/comics/me/state';
const favoriteKey = 'losp-media:favorites:comic';

function readProgress(id) {
  const value = userState.progress[id];
  return value && typeof value === 'object' ? Math.max(0, Number(value.page) || 0) : -1;
}

function isFavorite(id) { return userState.favorites.includes(id); }
function isRead(id) { return Boolean(userState.progress[id]?.completed); }
function hasProgress(id) { return Object.prototype.hasOwnProperty.call(userState.progress, id); }

function copyState(state) {
  try {
    return JSON.parse(JSON.stringify({
      version: 1,
      favorites: Array.isArray(state?.favorites) ? state.favorites : [],
      progress: state?.progress && typeof state.progress === 'object' ? state.progress : {},
      bookmarks: state?.bookmarks && typeof state.bookmarks === 'object' ? state.bookmarks : {}
    }));
  } catch {
    return { version: 1, favorites: [], progress: {}, bookmarks: {} };
  }
}

function sameStateValue(left, right) {
  return JSON.stringify(left === undefined ? null : left) === JSON.stringify(right === undefined ? null : right);
}

function mergeOfflineState(remote, baseline, current) {
  const merged = copyState(remote);
  const baseFavorites = new Set(baseline.favorites || []);
  const localFavorites = new Set(current.favorites || []);
  const mergedFavorites = new Set(merged.favorites || []);
  for (const id of new Set([...baseFavorites, ...localFavorites])) {
    if (baseFavorites.has(id) === localFavorites.has(id)) continue;
    if (localFavorites.has(id)) mergedFavorites.add(id);
    else mergedFavorites.delete(id);
  }
  merged.favorites = [...mergedFavorites].slice(0, 500);
  for (const key of ['progress', 'bookmarks']) {
    const before = baseline[key] || {};
    const local = current[key] || {};
    const target = merged[key] || (merged[key] = {});
    for (const id of new Set([...Object.keys(before), ...Object.keys(local)])) {
      if (sameStateValue(before[id], local[id])) continue;
      if (Object.prototype.hasOwnProperty.call(local, id)) target[id] = local[id];
      else delete target[id];
    }
  }
  return merged;
}

function displayDate(item) {
  const value = item.publicationDate || item.createdAt || item.updatedAt;
  return value ? formatDate(value) : '';
}

function sortByIssue(a, b) {
  return String(a.series || '').localeCompare(String(b.series || ''), 'fr', { sensitivity: 'base' }) ||
    String(a.volume || '').localeCompare(String(b.volume || ''), 'fr', { numeric: true }) ||
    String(a.readingOrder || '').localeCompare(String(b.readingOrder || ''), 'fr', { numeric: true, sensitivity: 'base' }) ||
    String(a.issue || '').localeCompare(String(b.issue || ''), 'fr', { numeric: true });
}

function searchText(item) {
  return [item.title, item.description, item.filename, item.series, item.volume, item.issue, item.category, item.collection, item.universe,
    ...(item.authors || []), ...(item.illustrators || []), ...(item.characters || [])].join(' ').toLocaleLowerCase('fr');
}

function sortedRows(rows) {
  return rows.sort((a, b) => {
    if (sort.value === 'title') return String(a.title).localeCompare(String(b.title), 'fr', { sensitivity: 'base' });
    if (sort.value === 'series') return sortByIssue(a, b);
    if (sort.value === 'progress') return Number(hasProgress(b.id)) - Number(hasProgress(a.id)) || sortByIssue(a, b);
    return String(b.publicationDate || b.createdAt || b.updatedAt || '').localeCompare(String(a.publicationDate || a.createdAt || a.updatedAt || '')) ||
      String(a.title).localeCompare(String(b.title), 'fr', { sensitivity: 'base' });
  });
}

function cardHtml(item) {
  const progress = userState.progress[item.id];
  const page = readProgress(item.id);
  const knownPages = Number(progress?.pageCount) || Number(item.pageCount) || 0;
  const percent = progress?.completed ? 100 : knownPages && page >= 0 ? Math.min(99, Math.round((page + 1) / knownPages * 100)) : 0;
  const meta = [item.series, item.issue ? 'N° ' + item.issue : '', progress?.completed ? 'LU' : hasProgress(item.id) ? 'Page ' + (page + 1) : ''].filter(Boolean).slice(0, 3);
  const title = escapeHtml(item.title || 'Comic sans titre');
  return '<article class="comic-card" data-card="' + escapeHtml(item.id) + '">' +
    '<button class="comic-open" type="button" data-open="' + escapeHtml(item.id) + '" aria-label="Ouvrir la fiche de ' + title + '">' +
      '<div class="comic-poster"><div class="poster-fallback" aria-hidden="true"><span>▧</span></div><img alt="" hidden data-cover="' + escapeHtml(item.id) + '"></div>' +
      '<div class="comic-copy"><h3>' + title + '</h3><div class="comic-meta-line">' + meta.map(value => '<span>' + escapeHtml(value) + '</span>').join('') + '</div><div class="comic-progress" aria-label="Progression ' + percent + '%"><span style="width:' + percent + '%"></span></div></div>' +
    '</button>' +
    '<button class="comic-fav" type="button" data-favorite="' + escapeHtml(item.id) + '" aria-label="' + (isFavorite(item.id) ? 'Retirer des favoris' : 'Ajouter aux favoris') + '" aria-pressed="' + String(isFavorite(item.id)) + '">' + (isFavorite(item.id) ? '★' : '☆') + '</button></article>';
}
function metadataRow(label, value) {
  const text = Array.isArray(value) ? value.filter(Boolean).join(', ') : String(value || '').trim();
  return text ? '<div class="comic-detail-meta-row"><dt>' + escapeHtml(label) + '</dt><dd>' + escapeHtml(text) + '</dd></div>' : '';
}

function renderDetail(item) {
  if (!item) return;
  const progress = userState.progress[item.id];
  document.querySelector('#detail-title').textContent = item.title || 'Comic sans titre';
  const summary = document.querySelector('#detail-summary');
  summary.textContent = item.description || '';
  summary.hidden = !String(item.description || '').trim();
  const knownPages = Number(item.pageCount) || Number(progress?.pageCount) || 0;
  const meta = [
    metadataRow('Série', item.series),
    metadataRow('Volume', item.volume),
    metadataRow('Numéro', item.issue),
    metadataRow('Collection', item.collection),
    metadataRow('Univers', item.universe),
    metadataRow('Auteur', item.authors),
    metadataRow('Illustration', item.illustrators),
    metadataRow('Publication', item.publicationDate ? displayDate({ publicationDate: item.publicationDate }) : ''),
    metadataRow('Pages', knownPages ? String(knownPages) : '')
  ].filter(Boolean);
  document.querySelector('#detail-metadata').innerHTML = meta.join('');
  const progressNode = document.querySelector('#detail-progress');
  if (hasProgress(item.id)) {
    const page = Math.max(0, readProgress(item.id)) + 1;
    progressNode.textContent = progress?.completed ? 'Lecture terminée' : 'Page ' + page + (knownPages ? ' sur ' + knownPages : '');
    progressNode.hidden = false;
  } else progressNode.hidden = true;
  const favorite = document.querySelector('#detail-favorite');
  favorite.setAttribute('aria-pressed', String(isFavorite(item.id)));
  favorite.textContent = isFavorite(item.id) ? '★ Favori' : '☆ Favori';
  document.querySelector('#detail-read').innerHTML = (progress?.completed ? 'Relire' : hasProgress(item.id) ? 'Reprendre' : 'Lire') + ' <span>→</span>';
  const cover = document.querySelector('#detail-cover');
  const placeholder = document.querySelector('#detail-cover-placeholder');
  cover.hidden = true;
  placeholder.hidden = false;
  cover.removeAttribute('src');
  if (item.thumbnailId) {
    cover.onload = () => { cover.hidden = false; placeholder.hidden = true; };
    cover.onerror = () => { cover.hidden = true; placeholder.hidden = false; };
    cover.src = '/api/media/' + encodeURIComponent(item.thumbnailId);
  }
}

async function showDetails(item) {
  if (!item) return;
  detailItem = item;
  const dialog = document.querySelector('#comic-details');
  renderDetail(item);
  if (!dialog.open) dialog.showModal();
  const request = ++detailRequest;
  if (!Number(item.pageCount) && /\.(?:cbz|zip)$/i.test(String(item.filename || ''))) {
    try {
      const response = await fetch('/api/comics/' + encodeURIComponent(item.id) + '/index', { credentials: 'same-origin' });
      if (!response.ok) return;
      const index = await response.json();
      const count = Array.isArray(index.pages) ? index.pages.length : 0;
      if (request === detailRequest && detailItem?.id === item.id && count > 0) {
        item.pageCount = count;
        renderDetail(item);
      }
    } catch {}
  }
}

function observeCovers(rows, root = library) {
  const images = [...root.querySelectorAll('[data-cover]')];
  const apply = image => {
    const item = rows.find(row => row.id === image.dataset.cover);
    if (!item || !image.isConnected || !item.thumbnailId) return;
    image.onload = () => {
      image.hidden = false;
      const fallback = image.parentElement.querySelector('.poster-fallback');
      if (fallback) fallback.hidden = true;
    };
    image.onerror = () => { image.hidden = true; };
    image.src = '/api/media/' + encodeURIComponent(item.thumbnailId);
  };
  if ('IntersectionObserver' in window) {
    if (!coverObserver) coverObserver = new IntersectionObserver(entries => entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      coverObserver.unobserve(entry.target);
      apply(entry.target);
    }), { rootMargin: '220px' });
    images.forEach(image => coverObserver.observe(image));
  } else images.forEach(apply);
}

function toggleFavorite(id) {
  if (!id) return;
  const values = new Set(userState.favorites);
  if (values.has(id)) values.delete(id); else values.add(id);
  userState.favorites = [...values];
  scheduleStateSave();
  draw();
  if (detailItem && detailItem.id === id) renderDetail(detailItem);
}

function bindCards(container, rows) {
  container.querySelectorAll('[data-open]').forEach(button => button.addEventListener('click', () =>
    showDetails(rows.find(item => item.id === button.dataset.open))));
  container.querySelectorAll('[data-favorite]').forEach(button => button.addEventListener('click', event => {
    event.stopPropagation();
    toggleFavorite(button.dataset.favorite);
  }));
}
function drawShelf(container, section, rows) {
  section.hidden = !rows.length;
  container.innerHTML = rows.length ? rows.map(cardHtml).join('') : '';
  if (rows.length) {
    bindCards(container, rows);
    observeCovers(rows, container);
  }
}

function draw() {
  if (coverObserver) coverObserver.disconnect();
  coverObserver = null;
  const query = search.value.trim().toLocaleLowerCase('fr');
  const publicItems = items.filter(item => item.visibility !== 'admins');
  let visible = publicItems.filter(item => {
    if (query && !searchText(item).includes(query)) return false;
    const progress = hasProgress(item.id);
    if (filter.value === 'favorites' && !isFavorite(item.id)) return false;
    if (filter.value === 'continue' && (!progress || isRead(item.id))) return false;
    if (filter.value === 'unread' && isRead(item.id)) return false;
    if (filter.value === 'read' && !isRead(item.id)) return false;
    if (collectionFilter.value && item.collection !== collectionFilter.value) return false;
    if (universeFilter.value && item.universe !== universeFilter.value) return false;
    if (categoryFilter.value && item.category !== categoryFilter.value) return false;
    return true;
  });
  visible = sortedRows(visible);
  countLabel.textContent = visible.length + (visible.length > 1 ? ' titres' : ' titre');
  drawShelf(continueGrid, continueSection, sortedRows(publicItems.filter(item => hasProgress(item.id) && !isRead(item.id))).slice(0, 10));
  drawShelf(newGrid, newSection, sortedRows([...publicItems]).slice(0, 10));
  drawShelf(favoritesGrid, favoritesSection, sortedRows(publicItems.filter(item => isFavorite(item.id))).slice(0, 10));
  if (!visible.length) {
    library.innerHTML = '<div class="empty-state"><strong>' + (items.length ? 'Aucun résultat dans cette sélection' : 'La collection attend son premier numéro') + '</strong>' +
      (items.length ? 'Modifiez la recherche ou les filtres.' : 'Les prochains comics publiés par LoSP apparaîtront ici.') + '</div>';
    return;
  }
  if (grouping.value !== 'flat') {
    const field = grouping.value;
    const emptyLabel = field === 'series' ? 'Séries diverses' : field === 'collection' ? 'Sans collection' : 'Univers divers';
    const groups = new Map();
    visible.forEach(item => {
      const name = String(item[field] || '').trim() || emptyLabel;
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(item);
    });
    library.innerHTML = [...groups].map(([name, rows]) =>
      '<section class="comic-shelf"><h3 class="shelf-title">' + escapeHtml(name) + ' <small>' + rows.length + (rows.length > 1 ? ' numéros' : ' numéro') + '</small></h3><div class="comic-grid">' + rows.map(cardHtml).join('') + '</div></section>'
    ).join('');
  } else {
    library.innerHTML = '<div class="comic-grid">' + visible.map(cardHtml).join('') + '</div>';
  }
  bindCards(library, visible);
  observeCovers(visible);
}

function refreshFilters() {
  const fill = (element, values, placeholder) => {
    const selected = element.value;
    const unique = [...new Set(values.filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), 'fr', { sensitivity: 'base' }));
    element.replaceChildren(new Option(placeholder, ''));
    unique.forEach(value => element.add(new Option(value, value)));
    if (unique.includes(selected)) element.value = selected;
  };
  fill(collectionFilter, items.map(item => item.collection), 'Toutes les collections');
  fill(categoryFilter, items.map(item => item.category), 'Toutes les catégories');
  fill(universeFilter, items.map(item => item.universe), 'Tous les univers');
}

function syncReaderKeys(id) {
  try {
    if (userState.progress[id]) localStorage.setItem('losp-media:comic:' + id, JSON.stringify({
      page: userState.progress[id].page || 0,
      cfi: userState.progress[id].cfi || ''
    }));
    localStorage.setItem('losp-media:comic:bookmarks:' + id, JSON.stringify(userState.bookmarks[id] || []));
    localStorage.setItem(favoriteKey, JSON.stringify(userState.favorites));
  } catch {}
}

function serializeReaderData(id) {
  let progress = userState.progress[id] || {};
  let bookmarks = userState.bookmarks[id] || [];
  try {
    const rawProgress = JSON.parse(localStorage.getItem('losp-media:comic:' + id) || 'null');
    if (rawProgress && typeof rawProgress === 'object') progress = Object.assign({}, progress, rawProgress);
    const rawBookmarks = JSON.parse(localStorage.getItem('losp-media:comic:bookmarks:' + id) || '[]');
    if (Array.isArray(rawBookmarks)) bookmarks = rawBookmarks;
  } catch {}
  userState.progress[id] = Object.assign({}, progress, {
    page: Math.max(0, Number(reader.pageIndex) || 0),
    pageCount: Math.max(0, Number(reader.pageCount) || 0),
    cfi: String(progress.cfi || ''),
    completed: Number(reader.pageCount) > 0 && Number(reader.pageIndex) >= Number(reader.pageCount) - 1
  });
  userState.bookmarks[id] = (Array.isArray(bookmarks) ? bookmarks : []).slice(0, 100).map(row => ({
    page: Math.max(0, Number(row.page) || 0),
    cfi: String(row.cfi || '').slice(0, 6000),
    title: String(row.title || '').slice(0, 120)
  }));
}

function scheduleStateSave() {
  try { localStorage.setItem(favoriteKey, JSON.stringify(userState.favorites)); } catch {}
  if (!stateApiAvailable || JSON.stringify(copyState(userState)) === JSON.stringify(copyState(stateBaseline))) return;
  clearTimeout(stateTimer);
  stateTimer = setTimeout(() => {
    const snapshot = copyState(userState);
    const body = JSON.stringify({ state: snapshot });
    stateWrite = stateWrite.catch(() => {}).then(async () => {
      const response = await fetch(stateEndpoint, {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body
      });
      if (!response.ok) throw new Error('Synchronisation de lecture indisponible.');
      stateBaseline = snapshot;
      stateErrorShown = false;
    }).catch(() => {
      if (!stateErrorShown) {
        setMessage(message, 'La lecture reste disponible, mais la synchronisation ne répond pas.', true);
        stateErrorShown = true;
      }
    });
  }, 400);
}

function updateReaderCard() {
  if (!reader.item || !document.querySelector('#reader').open) return;
  serializeReaderData(reader.item.id);
  syncReaderKeys(reader.item.id);
  scheduleStateSave();
  const next = nextIssue(reader.item);
  nextIssueButton.hidden = !next;
  nextIssueButton.onclick = next ? async () => {
    serializeReaderData(reader.item.id);
    scheduleStateSave();
    document.querySelector('#reader').close();
    await openItem(next);
  } : null;
}

function nextIssue(item) {
  const series = items.filter(row => row.visibility !== 'admins' && row.series && row.series === item.series).sort(sortByIssue);
  const index = series.findIndex(row => row.id === item.id);
  return index >= 0 ? series[index + 1] || null : null;
}

async function openItem(item, { startAtStart = false } = {}) {
  if (!item) return;
  nextIssueButton.hidden = true;
  await reader.open(item, { startAtStart });
}

function loadLocalState() {
  const local = { version: 1, favorites: [], progress: {}, bookmarks: {} };
  try {
    const favorites = JSON.parse(localStorage.getItem(favoriteKey) || '[]');
    if (Array.isArray(favorites)) local.favorites = [...new Set(favorites.filter(id => typeof id === 'string'))].slice(0, 500);
  } catch {}
  for (const item of items) {
    try {
      const progress = JSON.parse(localStorage.getItem('losp-media:comic:' + item.id) || 'null');
      const bookmarks = JSON.parse(localStorage.getItem('losp-media:comic:bookmarks:' + item.id) || '[]');
      if (progress && typeof progress === 'object') local.progress[item.id] = progress;
      if (Array.isArray(bookmarks)) local.bookmarks[item.id] = bookmarks.slice(0, 100);
    } catch {}
  }
  userState = local;
}

function applyState(state) {
  if (!state || typeof state !== 'object') return;
  userState = {
    version: 1,
    favorites: Array.isArray(state.favorites) ? [...new Set(state.favorites.filter(id => typeof id === 'string'))].slice(0, 500) : [],
    progress: state.progress && typeof state.progress === 'object' ? state.progress : {},
    bookmarks: state.bookmarks && typeof state.bookmarks === 'object' ? state.bookmarks : {}
  };
  new Set([...Object.keys(userState.progress), ...Object.keys(userState.bookmarks)]).forEach(id => syncReaderKeys(id));
  try { localStorage.setItem(favoriteKey, JSON.stringify(userState.favorites)); } catch {}
}

async function loadState() {
  const response = await fetch(stateEndpoint, { credentials: 'same-origin', cache: 'no-store' });
  if (!response.ok) throw new Error('État de lecture indisponible.');
  const result = await response.json();
  applyState(result.state);
  stateBaseline = copyState(userState);
  stateApiAvailable = true;
}

async function restoreStateSync() {
  if (stateApiAvailable) {
    scheduleStateSave();
    return;
  }
  if (stateReconnectInFlight) return;
  stateReconnectInFlight = true;
  try {
    const baseline = copyState(stateBaseline);
    const response = await fetch(stateEndpoint, { credentials: 'same-origin', cache: 'no-store' });
    if (!response.ok) return;
    const local = copyState(userState);
    const result = await response.json();
    applyState(result.state);
    const remote = copyState(userState);
    stateBaseline = remote;
    userState = mergeOfflineState(remote, baseline, local);
    stateApiAvailable = true;
    stateErrorShown = false;
    const ids = new Set([
      ...Object.keys(userState.progress),
      ...Object.keys(userState.bookmarks),
      ...Object.keys(remote.progress),
      ...Object.keys(remote.bookmarks)
    ]);
    ids.forEach(syncReaderKeys);
    try { localStorage.setItem(favoriteKey, JSON.stringify(userState.favorites)); } catch {}
    scheduleStateSave();
    draw();
  } catch {
    // Keep the device copy and retry on the next online or foreground event.
  } finally {
    stateReconnectInFlight = false;
  }
}

async function checkAdmin() {
  try {
    const response = await fetch('/api/admin/storage', { credentials: 'same-origin', cache: 'no-store' });
    adminLink.hidden = !response.ok;
  } catch { adminLink.hidden = true; }
}

function bindFilters() {
  [search, filter, sort, grouping, collectionFilter, universeFilter, categoryFilter].forEach(element => element.addEventListener('input', draw));
  [filter, sort, grouping, collectionFilter, universeFilter, categoryFilter].forEach(element => element.addEventListener('change', draw));
}

async function refresh() {
  bindFilters();
  await checkAdmin();
  const results = await Promise.allSettled([loadCatalog('comic'), loadState()]);
  const catalogResult = results[0];
  const stateResult = results[1];
  if (catalogResult.status === 'fulfilled') {
    items = catalogResult.value.filter(item => item.visibility !== 'admins');
    refreshFilters();
  } else {
    items = [];
    setMessage(message, 'Le catalogue LoSP Comics est momentanément indisponible.', true);
  }
  if (stateResult.status === 'rejected') {
    loadLocalState();
    stateBaseline = copyState(userState);
    setMessage(message, 'La progression est conservée sur cet appareil. La synchronisation entre appareils sera active quand le service commun sera disponible.', true);
  } else if (items.length) {
    setMessage(message, '');
  }
  draw();
}

document.querySelector('#back-button')?.addEventListener('click', () => {
  const referrer = document.referrer;
  if (referrer && new URL(referrer, location.href).origin === location.origin) history.back();
  else location.assign('https://keryas777.github.io/msf/');
});

document.querySelector('#detail-close').addEventListener('click', () => document.querySelector('#comic-details').close());
document.querySelector('#comic-details').addEventListener('close', () => { detailItem = null; detailRequest++; });
document.querySelector('#detail-favorite').addEventListener('click', () => {
  if (detailItem) toggleFavorite(detailItem.id);
});
document.querySelector('#detail-read').addEventListener('click', async () => {
  if (!detailItem) return;
  const item = detailItem;
  const startAtStart = isRead(item.id);
  document.querySelector('#comic-details').close();
  await openItem(item, { startAtStart });
});

window.addEventListener('online', restoreStateSync);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) restoreStateSync();
});

refresh();
