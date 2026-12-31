import { loadCatalog, escapeHtml } from '../../shared.js';
import { addLocalComic, createOptimizedCbz, getLocalCover } from '../store.js';
import { ComicReader } from '../reader.js';

const app = document.querySelector('#admin-app');
const status = document.querySelector('#admin-status');
const filesInput = document.querySelector('#files');
const queueNode = document.querySelector('#queue');
const queueCount = document.querySelector('#queue-count');
const uploadButton = document.querySelector('#upload-all');
const clearButton = document.querySelector('#clear-queue');
const progressText = document.querySelector('#upload-text');
const progressWrap = document.querySelector('#progress-wrap');
const progressBar = document.querySelector('#progress');
const catalogNode = document.querySelector('#catalog');
const editDialog = document.querySelector('#edit-dialog');
const editForm = document.querySelector('#edit-form');
const PART_SIZE = 8 * 1024 * 1024;
const MAX_COVER_EDGE = 1400;
let queue = [];
let catalog = [];
let activeUploads = false;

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
});

function apiError(message) {
  status.textContent = message;
  status.classList.add('error');
  status.hidden = false;
}

function notify(message) {
  status.textContent = message;
  status.classList.remove('error');
  status.hidden = false;
}

async function api(url, init = {}) {
  const response = await fetch(url, Object.assign({ credentials: 'same-origin', cache: 'no-store' }, init));
  if (!response.ok) {
    let code = '';
    try { code = (await response.json()).error || ''; } catch {}
    throw new Error(code || 'Erreur ' + response.status);
  }
  return response.status === 204 ? null : response.json();
}

function formatBytes(bytes) {
  const units = ['o', 'Ko', 'Mo', 'Go'];
  let value = Number(bytes) || 0;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) { value /= 1000; unit++; }
  return value.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' ' + units[unit];
}

function extension(name) {
  return String(name).split('.').pop().toLowerCase();
}

function baseTitle(name) {
  return String(name).replace(/\.[^.]+$/, '').replace(/[_.-]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Nouveau numéro';
}

function renderQueue() {
  queueCount.textContent = queue.length + (queue.length === 1 ? ' fichier' : ' fichiers');
  uploadButton.disabled = !queue.length || activeUploads;
  clearButton.disabled = !queue.length || activeUploads;
  if (!queue.length) {
    queueNode.innerHTML = '<div class="admin-queue-empty">La sélection de fichiers apparaît ici.</div>';
    return;
  }
  queueNode.innerHTML = queue.map((item, index) => {
    const ext = extension(item.file.name).toUpperCase();
    return '<div class="queue-item" data-index="' + index + '">' +
      '<div class="queue-file"><strong>' + escapeHtml(item.file.name) + '</strong><small>' + ext + ' · ' + formatBytes(item.file.size) + '</small></div>' +
      '<input class="queue-title" aria-label="Titre de ' + escapeHtml(item.file.name) + '" value="' + escapeHtml(item.title) + '">' +
      '<input class="queue-issue" aria-label="Numéro de ' + escapeHtml(item.file.name) + '" placeholder="N°" value="' + escapeHtml(item.issue) + '">' +
      '<input class="queue-order" aria-label="Ordre de lecture de ' + escapeHtml(item.file.name) + '" placeholder="Ordre" value="' + escapeHtml(item.readingOrder) + '">' +
      '<button class="queue-remove" type="button" data-remove="' + index + '" aria-label="Retirer ' + escapeHtml(item.file.name) + '">×</button></div>';
  }).join('');
}

function addFiles(files) {
  const supported = new Set(['cbz', 'zip', 'cbr', 'cb7', '7z', 'pdf', 'epub']);
  for (const file of files) {
    if (!supported.has(extension(file.name))) continue;
    if (queue.some(row => row.file.name === file.name && row.file.size === file.size && row.file.lastModified === file.lastModified)) continue;
    queue.push({ file, title: baseTitle(file.name), issue: '', readingOrder: '' });
  }
  renderQueue();
}

queueNode.addEventListener('input', event => {
  const row = event.target.closest('.queue-item');
  if (!row) return;
  const item = queue[Number(row.dataset.index)];
  if (event.target.classList.contains('queue-title')) item.title = event.target.value;
  if (event.target.classList.contains('queue-issue')) item.issue = event.target.value;
  if (event.target.classList.contains('queue-order')) item.readingOrder = event.target.value;
});

queueNode.addEventListener('click', event => {
  const button = event.target.closest('[data-remove]');
  if (!button || activeUploads) return;
  queue.splice(Number(button.dataset.remove), 1);
  renderQueue();
});

filesInput.addEventListener('change', () => {
  addFiles(filesInput.files);
  filesInput.value = '';
});

clearButton.addEventListener('click', () => {
  queue = [];
  renderQueue();
});

function commaList(value) {
  return String(value || '').split(',').map(part => part.trim()).filter(Boolean);
}

function globalMetadata(item, book) {
  return {
    kind: 'comic',
    title: String(item.title || baseTitle(item.file.name)).trim(),
    description: document.querySelector('#description').value.trim(),
    language: document.querySelector('#language').value.trim() || 'fr',
    collection: document.querySelector('#collection').value.trim(),
    category: document.querySelector('#category').value.trim(),
    series: document.querySelector('#series').value.trim(),
    volume: document.querySelector('#volume').value.trim(),
    issue: String(item.issue || '').trim(),
    authors: commaList(document.querySelector('#authors').value),
    illustrators: commaList(document.querySelector('#illustrators').value),
    characters: [],
    universe: document.querySelector('#universe').value.trim(),
    publicationDate: document.querySelector('#publication-date').value,
    pageCount: Math.max(0, Number(book?.pageCount) || (Array.isArray(book?.pages) ? book.pages.length : 0)),
    readingOrder: String(item.readingOrder || '').trim(),
    visibility: 'admins'
  };
}

function profileOptions() {
  const selected = document.querySelector('#profile').value;
  return {
    name: selected,
    maxEdge: selected === 'high' ? 3600 : selected === 'storage' ? 1600 : 2400,
    quality: selected === 'high' ? 0.96 : selected === 'storage' ? 0.84 : 0.9,
    recompress: selected !== 'original'
  };
}

async function localBook(file, onProgress = () => {}) {
  const book = await addLocalComic(file, (text, value) => {
    progressText.textContent = text;
    progressBar.style.width = Math.min(100, Math.max(0, Number(value) || 0)) + '%';
  });
  return book;
}

async function buildUploadFile(file) {
  const ext = extension(file.name);
  const profile = profileOptions();
  if (['pdf', 'epub'].includes(ext)) {
    return { file, book: { local: true, id: 'preview-' + crypto.randomUUID(), kind: 'comic', format: ext, title: baseTitle(file.name), filename: file.name, file }, transformed: false };
  }
  if (['cbz', 'zip'].includes(ext) && profile.name === 'original') {
    const book = await localBook(file);
    return { file, book, transformed: false };
  }
  const book = await localBook(file);
  const output = await createOptimizedCbz(book, (text, value) => {
    progressText.textContent = text;
    progressBar.style.width = Math.min(100, Math.max(0, Number(value) || 0)) + '%';
  }, { maxEdge: profile.maxEdge, quality: profile.quality, recompress: profile.recompress });
  const clean = baseTitle(file.name).replace(/\.(cbr|cb7|7z|zip|cbz)$/i, '');
  return {
    file: new File([output], clean + '-LoSP.cbz', { type: 'application/vnd.comicbook+zip', lastModified: Date.now() }),
    book,
    transformed: true
  };
}

async function transfer(file, metadata, onProgress) {
  const chunks = Math.ceil(file.size / PART_SIZE);
  if (!chunks || chunks > 10000) throw new Error('Ce fichier dépasse la limite de transfert en blocs.');
  const created = await api('/api/admin/uploads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(Object.assign({}, metadata, { filename: file.name, size: file.size }))
  });
  const parts = [];
  try {
    for (let index = 0; index < chunks; index++) {
      const partNumber = index + 1;
      const chunk = file.slice(index * PART_SIZE, Math.min(file.size, (index + 1) * PART_SIZE));
      onProgress('Transfert · bloc ' + partNumber + '/' + chunks, Math.round((index / chunks) * 92));
      const part = await api('/api/admin/uploads/' + encodeURIComponent(created.id) + '/parts/' + partNumber, {
        method: 'PUT',
        headers: { 'Content-Length': String(chunk.size) },
        body: chunk
      });
      parts.push({ partNumber: part.partNumber, etag: part.etag });
    }
    onProgress('Vérification et publication privée…', 96);
    const completed = await api('/api/admin/uploads/' + encodeURIComponent(created.id) + '/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ parts })
    });
    onProgress('Import terminé.', 100);
    return completed.item;
  } catch (error) {
    try { await api('/api/admin/uploads/' + encodeURIComponent(created.id), { method: 'DELETE' }); } catch {}
    throw error;
  }
}

async function optimizeCover(blob) {
  if (!blob) return null;
  let image;
  let objectUrl = '';
  try {
    if (typeof createImageBitmap === 'function') image = await createImageBitmap(blob);
    if (!image) {
      objectUrl = URL.createObjectURL(blob);
      const element = new Image();
      element.src = objectUrl;
      await element.decode();
      image = element;
    }
    const width = image.width || image.naturalWidth;
    const height = image.height || image.naturalHeight;
    if (!width || !height) return blob;
    const scale = Math.min(1, MAX_COVER_EDGE / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) return blob;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const output = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.86));
    return output && output.size < blob.size ? output : blob;
  } catch { return blob; }
  finally {
    if (image && typeof image.close === 'function') image.close();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

async function uploadCover(itemId, blob, label = 'Couverture') {
  if (!blob) return null;
  const optimized = await optimizeCover(blob);
  const mime = optimized.type || 'image/jpeg';
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const file = new File([optimized], 'cover-' + itemId + '.' + ext, { type: mime });
  return transfer(file, {
    kind: 'thumbnail',
    parentId: itemId,
    title: label,
    language: document.querySelector('#language').value.trim() || 'fr'
  }, () => {});
}

async function extractCover(book, sourceFile) {
  if (book?.pages?.length || book?.pagePaths?.length) return getLocalCover(book);
  const ext = extension(sourceFile.name);
  if (ext === 'pdf') {
    const version = '6.5.438';
    const pdfjs = await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@' + version + '/build/pdf.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@' + version + '/build/pdf.worker.mjs';
    const pdfDocument = await pdfjs.getDocument({ data: await sourceFile.arrayBuffer() }).promise;
    try {
      const page = await pdfDocument.getPage(1);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(1.5, MAX_COVER_EDGE / Math.max(base.width, base.height));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.ceil(viewport.width));
      canvas.height = Math.max(1, Math.ceil(viewport.height));
      const context = canvas.getContext('2d', { alpha: false });
      if (!context) return null;
      await page.render({ canvasContext: context, viewport }).promise;
      return await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    } finally {
      await pdfDocument.destroy();
    }
  }
  if (ext === 'epub') {
    if (!window.ePub) {
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://cdn.jsdelivr.net/npm/epubjs@0.3.93/dist/epub.min.js';
        script.onload = resolve;
        script.onerror = () => reject(new Error('Le moteur EPUB est indisponible.'));
        document.head.append(script);
      });
    }
    const book = window.ePub(sourceFile);
    try {
      await book.ready;
      if (typeof book.coverUrl !== 'function') return null;
      const url = await book.coverUrl();
      if (!url) return null;
      try {
        const response = await fetch(url);
        return response.ok ? await response.blob() : null;
      } finally {
        if (url.startsWith('blob:')) URL.revokeObjectURL(url);
      }
    } finally {
      try { book.destroy(); } catch {}
    }
  }
  return null;
}

async function uploadQueuedItem(item) {
  const file = item.file;
  progressText.textContent = 'Préparation de ' + file.name + '…';
  progressBar.style.width = '1%';
  const built = await buildUploadFile(file);
  const metadata = globalMetadata(item, built.book);
  const uploaded = await transfer(built.file, metadata, (text, value) => {
    progressText.textContent = text;
    progressBar.style.width = Math.min(100, Math.max(0, Number(value) || 0)) + '%';
  });
  let coverMessage = '';
  try {
    const cover = await extractCover(built.book, file);
    if (cover) await uploadCover(uploaded.id, cover);
  } catch (error) {
    coverMessage = ' La couverture automatique n’a pas pu être ajoutée (' + error.message + ').';
  }
  return { uploaded, coverMessage, transformed: built.transformed, sourceSize: file.size, outputSize: built.file.size };
}

uploadButton.addEventListener('click', async () => {
  if (!queue.length || activeUploads) return;
  activeUploads = true;
  renderQueue();
  progressWrap.hidden = false;
  const remaining = [];
  const completed = [];
  const work = [...queue];
  for (let index = 0; index < work.length; index++) {
    const item = work[index];
    try {
      const result = await uploadQueuedItem(item);
      completed.push(result);
      const ratio = result.sourceSize ? Math.round((1 - result.outputSize / result.sourceSize) * 100) : 0;
      const saving = result.transformed ? (ratio >= 0 ? ratio + '% économisés · ' + formatBytes(result.outputSize) + ' au lieu de ' + formatBytes(result.sourceSize) : Math.abs(ratio) + '% de plus · ' + formatBytes(result.outputSize) + ' au lieu de ' + formatBytes(result.sourceSize)) : 'source conservée · ' + formatBytes(result.sourceSize);
      progressText.textContent = item.title + ' · ' + saving + '.' + result.coverMessage;
      await refreshCatalog();
    } catch (error) {
      remaining.push(item);
      progressText.textContent = item.file.name + ' : ' + error.message;
    }
  }
  queue = remaining;
  activeUploads = false;
  renderQueue();
  progressBar.style.width = '100%';
  if (completed.length) notify(completed.length + (completed.length === 1 ? ' comic préparé.' : ' comics préparés.') + ' Les numéros restent privés jusqu’à publication.');
});

async function previewItem(item, isLocal = false) {
  const value = isLocal ? item : Object.assign({}, item, { local: false });
  await reader.open(value);
}

function coverMarkup(item) {
  if (item.thumbnailId) return '<img src="/api/media/' + encodeURIComponent(item.thumbnailId) + '" alt="" loading="lazy">';
  return '<span>' + escapeHtml((item.series || item.title || 'LOSP').slice(0, 24)) + '</span>';
}

function publicationMarkup(item) {
  const meta = [item.series, item.volume ? 'Vol. ' + item.volume : '', item.issue ? 'N° ' + item.issue : ''].filter(Boolean).join(' · ');
  const isPublic = item.visibility !== 'admins';
  return '<article class="admin-publication" data-id="' + escapeHtml(item.id) + '">' +
    '<div class="admin-cover">' + coverMarkup(item) + '</div>' +
    '<div class="admin-publication-copy"><h3>' + escapeHtml(item.title || 'Comic sans titre') + '</h3><p>' + escapeHtml(meta || item.filename || 'Numéro LoSP') + '<br>' + formatBytes(item.size) + '</p>' +
    '<span class="admin-state ' + (isPublic ? 'is-public' : '') + '">' + (isPublic ? 'Publié' : 'Privé · administration') + '</span></div>' +
    '<div class="admin-publication-actions">' +
      '<button type="button" data-preview="' + escapeHtml(item.id) + '">Prévisualiser</button>' +
      '<button type="button" data-edit="' + escapeHtml(item.id) + '">Métadonnées</button>' +
      '<button type="button" class="publish-action ' + (isPublic ? 'is-public' : '') + '" data-publish="' + escapeHtml(item.id) + '">' + (isPublic ? 'Dépublier' : 'Publier') + '</button>' +
      '<button type="button" data-cover="' + escapeHtml(item.id) + '">Couverture</button>' +
      '<button type="button" data-delete="' + escapeHtml(item.id) + '">Supprimer</button>' +
    '</div></article>';
}

function renderCatalog() {
  if (!catalog.length) {
    catalogNode.innerHTML = '<p class="admin-empty">Aucun comic n’est encore enregistré dans le catalogue central.</p>';
    return;
  }
  catalogNode.innerHTML = [...catalog].sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))).map(publicationMarkup).join('');
}

async function refreshCatalog() {
  try {
    catalog = (await loadCatalog('comic')).filter(item => item.kind === 'comic');
    renderCatalog();
  } catch (error) {
    catalogNode.innerHTML = '<p class="admin-empty">Catalogue indisponible : ' + escapeHtml(error.message) + '</p>';
  }
}

function editItem(item) {
  const form = editForm;
  form.dataset.id = item.id;
  for (const key of ['title', 'series', 'volume', 'issue', 'readingOrder', 'collection', 'category', 'language', 'publicationDate', 'description', 'universe', 'pageCount']) {
    const control = form.elements.namedItem(key);
    if (control) control.value = item[key] || '';
  }
  form.elements.namedItem('authors').value = (item.authors || []).join(', ');
  form.elements.namedItem('illustrators').value = (item.illustrators || []).join(', ');
  form.elements.namedItem('characters').value = (item.characters || []).join(', ');
  editDialog.showModal();
}

editForm.addEventListener('submit', async event => {
  event.preventDefault();
  const data = new FormData(editForm);
  const body = Object.fromEntries(data.entries());
  body.authors = commaList(body.authors);
  body.illustrators = commaList(body.illustrators);
  body.characters = commaList(body.characters);
  body.pageCount = Number(body.pageCount) || 0;
  try {
    await api('/api/admin/media/' + encodeURIComponent(editForm.dataset.id), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    editDialog.close();
    await refreshCatalog();
    notify('Métadonnées enregistrées.');
  } catch (error) { apiError('Modification impossible : ' + error.message); }
});

document.querySelector('#edit-close').addEventListener('click', () => editDialog.close());

catalogNode.addEventListener('click', async event => {
  const button = event.target.closest('button');
  if (!button) return;
  const item = catalog.find(row => row.id === (button.dataset.preview || button.dataset.edit || button.dataset.publish || button.dataset.delete || button.dataset.cover));
  if (!item) return;
  if (button.dataset.preview) {
    await previewItem(item);
  } else if (button.dataset.edit) {
    editItem(item);
  } else if (button.dataset.publish) {
    const visibility = item.visibility === 'admins' ? 'group' : 'admins';
    try {
      await api('/api/admin/media/' + encodeURIComponent(item.id), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visibility })
      });
      await refreshCatalog();
      notify(visibility === 'group' ? 'Numéro publié dans le catalogue LoSP.' : 'Numéro dépublié et réservé à l’administration.');
    } catch (error) { apiError('Publication impossible : ' + error.message); }
  } else if (button.dataset.delete) {
    if (!confirm('Supprimer définitivement « ' + item.title + ' » du stockage LoSP ?')) return;
    try {
      await api('/api/admin/media/' + encodeURIComponent(item.id), { method: 'DELETE' });
      await refreshCatalog();
      notify('Numéro supprimé.');
    } catch (error) { apiError('Suppression impossible : ' + error.message); }
  } else if (button.dataset.cover) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.jpg,.jpeg,.png,.webp';
    input.onchange = async () => {
      const file = input.files[0];
      if (!file) return;
      try {
        await uploadCover(item.id, file, 'Couverture');
        await refreshCatalog();
        notify('Couverture ajoutée.');
      } catch (error) { apiError('Couverture impossible à envoyer : ' + error.message); }
    };
    input.click();
  }
});

document.querySelector('#refresh').addEventListener('click', refreshCatalog);

async function authorize() {
  try {
    const result = await api('/api/admin/storage');
    app.hidden = false;
    status.hidden = true;
    if (result && result.error) throw new Error(result.error);
    await refreshCatalog();
  } catch (error) {
    app.hidden = true;
    status.textContent = error.message === 'admin-required'
      ? 'Cet espace est réservé aux administrateurs LoSP.'
      : 'Droits d’administration requis. Vérification du Worker impossible : ' + error.message;
    status.classList.add('error');
    status.hidden = false;
  }
}

uploadButton.disabled = true;
renderQueue();
authorize();
