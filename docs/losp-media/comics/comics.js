import { loadCatalog, escapeHtml, formatDate, setMessage } from '../shared.js';
import { addLocalComic, createOptimizedCbz, deleteLocalBook, getLocalCover, listLocalBooks, updateLocalBook } from './store.js';
import { ComicReader } from './reader.js';

const library = document.querySelector('#library-grid');
const message = document.querySelector('#message');
const search = document.querySelector('#search');
const filter = document.querySelector('#filter');
const sort = document.querySelector('#sort');
const grouping = document.querySelector('#grouping');
const collectionFilter = document.querySelector('#collection-filter');
const categoryFilter = document.querySelector('#category-filter');
const countLabel = document.querySelector('#library-count');
const fileInput = document.querySelector('#comic-files');
const importButton = document.querySelector('#import-button');
const metadataDialog = document.querySelector('#metadata-dialog');
const metadataForm = document.querySelector('#metadata-form');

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
  close: document.querySelector('#close-reader'),
  bookmark: document.querySelector('#bookmark'),
  bookmarkList: document.querySelector('#bookmark-list'),
  zoomIn: document.querySelector('#zoom-in'),
  zoomOut: document.querySelector('#zoom-out'),
  zoomReset: document.querySelector('#zoom-reset'),
  orientation: document.querySelector('#orientation'),
  toc: document.querySelector('#reader-toc')
}, { onProgress: updateReaderCard });

const DEMO_COMICS = [{
  id: 'demo-pepper-carrot-e01',
  kind: 'comic',
  title: 'Pepper&Carrot · La potion de vol',
  description: 'Épisode 1 · 3 pages · David Revoy · CC BY 4.0',
  filename: 'PepperCarrot-E01-pages',
  language: 'en',
  category: 'Webcomic libre',
  collection: 'Démonstrations',
  series: 'Pepper&Carrot',
  volume: '1',
  issue: '1',
  authors: ['David Revoy'],
  characters: ['Pepper', 'Carrot'],
  universe: 'Hereva',
  publicationDate: '2014-05-10',
  readingOrder: 'Pepper&Carrot 1',
  visibility: 'group',
  createdAt: '2014-05-10T00:00:00.000Z',
  updatedAt: '2014-05-10T00:00:00.000Z',
  coverUrl: 'https://www.peppercarrot.com/0_sources/ep01_Potion-of-Flight/low-res/en_Pepper-and-Carrot_by-David-Revoy_E01P01.jpg',
  sourceUrl: 'https://www.peppercarrot.com/en/webcomic-sources/ep01_Potion-of-Flight.html',
  sourceCredit: 'Pepper&Carrot, Episode 1 “The Potion of Flight”. Art and scenario: David Revoy. English proofreading: Amireeti and Alex Gryson. Hereva universe: created by David Revoy; lead maintainer Craig Maloney; writers Craig Maloney, Nicolas Artance, Scribblemaniac and Valvin; correctors Alex Gryson, CGand, Hali, Marno van der Maas, Moini and Willem Sonke. CC BY 4.0.',
  demoPages: [
    'https://www.peppercarrot.com/0_sources/ep01_Potion-of-Flight/low-res/en_Pepper-and-Carrot_by-David-Revoy_E01P01.jpg',
    'https://www.peppercarrot.com/0_sources/ep01_Potion-of-Flight/low-res/en_Pepper-and-Carrot_by-David-Revoy_E01P02.jpg',
    'https://www.peppercarrot.com/0_sources/ep01_Potion-of-Flight/low-res/en_Pepper-and-Carrot_by-David-Revoy_E01P03.jpg'
  ]
}];

let items = [];
let localBooks = [];
let coverObserver = null;
let coverUrls = [];
let preparedExportUrl = '';
let openMetadataBook = null;
const favoritesKey = 'losp-media:favorites:comic';

function readProgress(id) {
  try {
    const raw = localStorage.getItem('losp-media:comic:' + id);
    if (!raw) return 0;
    try {
      const value = JSON.parse(raw);
      return value && typeof value === 'object' ? Math.max(0, Number(value.page) || 0) : Math.max(0, Number(value) || 0);
    } catch { return Math.max(0, Number(raw) || 0); }
  } catch { return 0; }
}

function favorites() {
  try {
    const value = JSON.parse(localStorage.getItem(favoritesKey) || '[]');
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}

function isFavorite(id) { return favorites().includes(id); }

function toggleFavorite(id) {
  const values = new Set(favorites());
  if (values.has(id)) values.delete(id); else values.add(id);
  try { localStorage.setItem(favoritesKey, JSON.stringify([...values])); } catch {}
}

function displayDate(item) {
  const value = item.publicationDate || item.createdAt || item.updatedAt;
  return value ? formatDate(value) : '';
}

function sizeLabel(value) {
  let amount = Number(value) || 0;
  const units = ['o', 'Ko', 'Mo', 'Go'];
  let index = 0;
  while (amount >= 1000 && index < units.length - 1) { amount /= 1000; index += 1; }
  return amount.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' ' + units[index];
}

function searchText(item) {
  return [
    item.title, item.description, item.filename, item.series, item.volume,
    item.issue, item.category, item.collection, item.universe,
    ...(item.authors || []), ...(item.characters || [])
  ].join(' ').toLocaleLowerCase('fr');
}

function sortItems(rows) {
  return rows.sort((a, b) => {
    if (sort.value === 'title') return String(a.title).localeCompare(String(b.title), 'fr', { sensitivity: 'base' });
    if (sort.value === 'series') {
      return String(a.series || a.title).localeCompare(String(b.series || b.title), 'fr', { sensitivity: 'base' }) ||
        String(a.volume || '').localeCompare(String(b.volume || ''), 'fr', { numeric: true }) ||
        String(a.issue || '').localeCompare(String(b.issue || ''), 'fr', { numeric: true });
    }
    if (sort.value === 'progress') return readProgress(b.id) - readProgress(a.id);
    return String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''));
  });
}

function updateFilterOptions() {
  const setOptions = (select, property, firstLabel) => {
    const current = select.value;
    const values = [...new Set(items.map(item => String(item[property] || '').trim()).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }));
    select.replaceChildren(new Option(firstLabel, ''));
    values.forEach(value => select.add(new Option(value, value)));
    if (values.includes(current)) select.value = current;
  };
  setOptions(collectionFilter, 'collection', 'Toutes les collections');
  setOptions(categoryFilter, 'category', 'Toutes les catégories');
}

function cardHtml(item) {
  const progress = readProgress(item.id);
  const knownPages = Number(item.pageCount) || (Array.isArray(item.pages) ? item.pages.length : 0);
  const percent = knownPages ? Math.min(100, Math.round((progress + 1) / knownPages * 100)) : (progress ? 20 : 0);
  const meta = [item.series, item.volume ? 'Vol. ' + item.volume : '', item.issue ? 'N° ' + item.issue : ''].filter(Boolean);
  const title = escapeHtml(item.title || 'Comic sans titre');
  const creator = escapeHtml((item.authors || []).join(', ') || item.description || (item.local ? sizeLabel(item.size) : 'Ouvrir dans le lecteur LoSP'));
  const isLocal = Boolean(item.local);
  const canExportCbz = isLocal && ['cbz', 'zip', 'cbr', 'cb7'].includes(item.format) && ((item.pages?.length || 0) > 0 || (item.pagePaths?.length || 0) > 0);
  const ribbon = isLocal ? 'SUR CET APPAREIL' : escapeHtml(item.category || 'COMIC');
  const progressText = progress ? 'Page ' + (progress + 1) : displayDate(item);
  return '<article class="comic-card" data-card="' + escapeHtml(item.id) + '">' +
    '<button class="comic-open" type="button" data-open="' + escapeHtml(item.id) + '" aria-label="Lire ' + title + '">' +
      '<div class="comic-poster"><span class="comic-ribbon">' + ribbon + '</span><div class="poster-fallback"><b>' + escapeHtml(String(item.series || item.title || 'L').slice(0, 12).toUpperCase()) + '</b><span>' + escapeHtml(item.issue ? 'N° ' + item.issue : (item.format ? item.format.toUpperCase() : 'LOSP EDITION')) + '</span></div><img alt="" hidden data-cover="' + escapeHtml(item.id) + '"></div>' +
      '<div class="comic-copy"><h3>' + title + '</h3><p>' + creator + '</p><div class="comic-meta-line">' + meta.map(value => '<span>' + escapeHtml(value) + '</span>').join('') + '<span>' + escapeHtml(progressText || (item.format || '').toUpperCase()) + '</span></div><div class="comic-progress" aria-label="Progression ' + percent + '%"><span style="width:' + percent + '%"></span></div></div>' +
    '</button>' +
    '<button class="comic-fav" type="button" data-favorite="' + escapeHtml(item.id) + '" aria-label="' + (isFavorite(item.id) ? 'Retirer des favoris' : 'Ajouter aux favoris') + '" aria-pressed="' + String(isFavorite(item.id)) + '">' + (isFavorite(item.id) ? '★' : '☆') + '</button>' +
    '<div class="comic-card-actions"><button class="comic-card-action" data-read="' + escapeHtml(item.id) + '" type="button">' + (progress ? 'Reprendre' : 'Lire') + '</button>' +
      (isLocal ? (canExportCbz ? '<button class="comic-card-action" data-export="' + escapeHtml(item.id) + '" type="button" title="Créer une copie CBZ optimisée" aria-label="Créer une copie CBZ optimisée">CBZ</button>' : '') + '<button class="comic-card-action" data-edit="' + escapeHtml(item.id) + '" type="button">Fiche</button><button class="comic-card-action" data-delete="' + escapeHtml(item.id) + '" type="button" aria-label="Retirer de cet appareil">Retirer</button>' : '') +
    '</div></article>';
}

function draw() {
  if (coverObserver) coverObserver.disconnect();
  coverObserver = null;
  coverUrls.forEach(url => URL.revokeObjectURL(url));
  coverUrls = [];
  const query = search.value.trim().toLocaleLowerCase('fr');
  let visible = items.filter(item => {
    if (query && !searchText(item).includes(query)) return false;
    if (filter.value === 'favorites' && !isFavorite(item.id)) return false;
    if (filter.value === 'continue' && !readProgress(item.id)) return false;
    if (filter.value === 'device' && !item.local) return false;
    if (collectionFilter.value && item.collection !== collectionFilter.value) return false;
    if (categoryFilter.value && item.category !== categoryFilter.value) return false;
    return true;
  });
  visible = sortItems(visible);
  countLabel.textContent = visible.length + (visible.length > 1 ? ' titres' : ' titre');
  if (!visible.length) {
    library.innerHTML = '<div class="empty-state"><strong>' + (items.length ? 'Aucun résultat dans cette sélection' : 'La collection attend son premier numéro') + '</strong>' +
      (items.length ? 'Modifiez la recherche ou les filtres pour retrouver un comic.' : 'Ajoutez vos fichiers depuis cet appareil ou ouvrez la démonstration libre Pepper&Carrot.') + '</div>';
    return;
  }
  if (grouping.value === 'series') {
    const groups = new Map();
    visible.forEach(item => {
      const name = item.series || item.collection || 'À classer';
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(item);
    });
    library.innerHTML = [...groups].map(([name, rows]) =>
      '<section class="comic-shelf"><h3 class="shelf-title">' + escapeHtml(name) + ' <small>' + rows.length + (rows.length > 1 ? ' numéros' : ' numéro') + '</small></h3><div class="comic-grid">' + rows.map(cardHtml).join('') + '</div></section>'
    ).join('');
  } else {
    library.innerHTML = '<div class="comic-grid">' + visible.map(cardHtml).join('') + '</div>';
  }
  library.querySelectorAll('[data-open],[data-read]').forEach(button => {
    button.addEventListener('click', () => openItem(items.find(item => item.id === button.dataset.open || item.id === button.dataset.read)));
  });
  library.querySelectorAll('[data-favorite]').forEach(button => {
    button.addEventListener('click', event => {
      event.stopPropagation();
      toggleFavorite(button.dataset.favorite);
      draw();
    });
  });
  library.querySelectorAll('[data-edit]').forEach(button => button.addEventListener('click', () => editLocal(items.find(item => item.id === button.dataset.edit))));
  library.querySelectorAll('[data-delete]').forEach(button => button.addEventListener('click', () => removeLocal(items.find(item => item.id === button.dataset.delete))));
  library.querySelectorAll('[data-export]').forEach(button => button.addEventListener('click', async event => {
    event.stopPropagation();
    const item = items.find(row => row.id === button.dataset.export);
    if (!item) return;
    button.disabled = true;
    button.textContent = '…';
    message.textContent = 'Préparation de la copie CBZ sur cet appareil…';
    try {
      const blob = await createOptimizedCbz(item, (text, percent) => {
        message.textContent = text;
        button.textContent = percent >= 100 ? 'CBZ' : percent + '%';
      });
      if (preparedExportUrl) URL.revokeObjectURL(preparedExportUrl);
      const url = URL.createObjectURL(blob);
      preparedExportUrl = url;
      const base = (item.filename || item.title || 'comic').replace(/\\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'comic';
      const link = document.createElement('a');
      link.href = url;
      link.download = base + '-optimise.cbz';
      link.textContent = 'Enregistrer la copie CBZ';
      link.addEventListener('click', () => setTimeout(() => {
        URL.revokeObjectURL(url);
        if (preparedExportUrl === url) preparedExportUrl = '';
      }, 60000), { once: true });
      message.textContent = 'Copie optimisée prête, l’original est conservé. ';
      message.appendChild(link);
    } catch (error) {
      message.textContent = error instanceof Error ? error.message : 'Conversion locale impossible.';
    } finally {
      button.disabled = false;
      button.textContent = 'CBZ';
    }
  }));
  observeCovers(visible);
}

function observeCovers(rows) {
  const images = [...library.querySelectorAll('[data-cover]')];
  const apply = async image => {
    const item = rows.find(row => row.id === image.dataset.cover);
    if (!item || !image.isConnected) return;
    try {
      let url = '';
      if (item.thumbnailId) url = '/api/media/' + encodeURIComponent(item.thumbnailId);
      else if (item.coverUrl) url = item.coverUrl;
      else if (item.local) {
        const blob = await getLocalCover(item);
        if (!blob) return;
        url = URL.createObjectURL(blob);
        coverUrls.push(url);
      }
      if (!url || !image.isConnected) return;
      image.onload = () => {
        image.hidden = false;
        const fallback = image.parentElement.querySelector('.poster-fallback');
        if (fallback) fallback.hidden = true;
      };
      image.onerror = () => {
        image.hidden = true;
      };
      image.src = url;
    } catch {}
  };
  if ('IntersectionObserver' in window) {
    coverObserver = new IntersectionObserver(entries => entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      coverObserver.unobserve(entry.target);
      apply(entry.target);
    }), { rootMargin: '220px' });
    images.forEach(image => coverObserver.observe(image));
  } else images.forEach(apply);
}

async function openItem(item) {
  if (!item) return;
  await reader.open(item);
}

function updateReaderCard() {
  if (document.querySelector('#reader').open) return;
  draw();
}

function editLocal(item) {
  if (!item || !item.local) return;
  openMetadataBook = item;
  metadataForm.dataset.id = item.id;
  const values = {
    title: item.title || '',
    series: item.series || '',
    collection: item.collection || '',
    volume: item.volume || '',
    issue: item.issue || '',
    category: item.category || '',
    universe: item.universe || '',
    authors: (item.authors || []).join(', '),
    characters: (item.characters || []).join(', '),
    readingOrder: item.readingOrder || ''
  };
  Object.entries(values).forEach(([key, value]) => {
    const input = document.querySelector('#meta-' + key);
    if (input) input.value = value;
  });
  metadataDialog.showModal();
}

async function removeLocal(item) {
  if (!item || !item.local || !confirm('Retirer « ' + item.title + ' » et ses pages de cet appareil ?')) return;
  try {
    await deleteLocalBook(item.id);
    localBooks = localBooks.filter(book => book.id !== item.id);
    items = items.filter(row => row.id !== item.id);
    draw();
    setMessage(message, 'Le comic et ses pages ont été retirés de cet appareil.');
  } catch (error) {
    setMessage(message, error.message || 'Suppression locale impossible.', true);
  }
}

async function refresh() {
  setMessage(message, 'Chargement de la collection…');
  const [remoteResult, localResult] = await Promise.allSettled([loadCatalog('comic'), listLocalBooks()]);
  const remoteRows = remoteResult.status === 'fulfilled' ? remoteResult.value : [];
  localBooks = localResult.status === 'fulfilled' ? localResult.value : [];
  items = remoteRows.concat(localBooks, DEMO_COMICS);
  updateFilterOptions();
  draw();
  if (remoteResult.status === 'rejected') {
    setMessage(message, 'Collection en ligne indisponible. Les comics de cet appareil et la démonstration restent accessibles.', true);
  } else if (localResult.status === 'rejected') {
    setMessage(message, 'Le stockage local ne répond pas. Les comics de la collection LoSP restent accessibles.', true);
  } else {
    setMessage(message, '');
  }
}

async function importFiles(files) {
  const selected = [...files];
  if (!selected.length) return;
  importButton.disabled = true;
  let completed = 0;
  for (const file of selected) {
    setMessage(message, 'Import de ' + file.name + '…');
    try {
      const book = await addLocalComic(file, (text, value) => {
        setMessage(message, text + ' · ' + Math.round(value) + '%');
      });
      localBooks.push(book);
      completed += 1;
    } catch (error) {
      setMessage(message, 'Import interrompu pour ' + file.name + ' : ' + (error.message || 'erreur inconnue'), true);
    }
  }
  fileInput.value = '';
  importButton.disabled = false;
  items = items.filter(item => !item.local).concat(localBooks, DEMO_COMICS);
  updateFilterOptions();
  draw();
  if (completed) setMessage(message, completed + (completed > 1 ? ' comics ajoutés' : ' comic ajouté') + ' à la bibliothèque de cet appareil.');
}

importButton.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => importFiles(fileInput.files));
search.addEventListener('input', draw);
filter.addEventListener('change', draw);
sort.addEventListener('change', draw);
grouping.addEventListener('change', draw);
collectionFilter.addEventListener('change', draw);
categoryFilter.addEventListener('change', draw);

metadataForm.addEventListener('submit', async event => {
  event.preventDefault();
  const id = metadataForm.dataset.id;
  if (!id) return;
  const text = selector => document.querySelector(selector).value.trim();
  const split = selector => text(selector).split(',').map(value => value.trim()).filter(Boolean);
  const patch = {
    title: text('#meta-title'),
    series: text('#meta-series'),
    collection: text('#meta-collection'),
    volume: text('#meta-volume'),
    issue: text('#meta-issue'),
    category: text('#meta-category'),
    universe: text('#meta-universe'),
    authors: split('#meta-authors'),
    characters: split('#meta-characters'),
    readingOrder: text('#meta-order')
  };
  try {
    const updated = await updateLocalBook(id, patch);
    localBooks = localBooks.map(book => book.id === id ? updated : book);
    items = items.map(book => book.id === id ? updated : book);
    metadataDialog.close();
    updateFilterOptions();
    draw();
  } catch (error) {
    setMessage(message, error.message || 'Enregistrement de la fiche impossible.', true);
  }
});
document.querySelector('#meta-close').addEventListener('click', () => metadataDialog.close());
document.querySelector('#meta-cancel').addEventListener('click', () => metadataDialog.close());
document.querySelector('#reader').addEventListener('close', () => draw());

refresh();
