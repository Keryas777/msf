const DB_NAME = 'losp-comics-library';
const DB_VERSION = 1;
const MAX_DOCUMENT_BYTES = 250 * 1024 * 1024;
const IMAGE_TYPES = new Map([
  ['jpg', 'image/jpeg'], ['jpeg', 'image/jpeg'], ['png', 'image/png'],
  ['webp', 'image/webp'], ['gif', 'image/gif'], ['avif', 'image/avif'], ['svg', 'image/svg+xml']
]);

let dbPromise;
function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('Le stockage local de cette bibliothèque n’est pas disponible dans ce navigateur.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('books')) db.createObjectStore('books', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('pages')) {
        const pages = db.createObjectStore('pages', { keyPath: ['bookId', 'path'] });
        pages.createIndex('bookId', 'bookId', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Impossible d’ouvrir la bibliothèque locale.'));
  });
  return dbPromise;
}

function requestStore(name, mode, action) {
  return openDb().then(db => new Promise((resolve, reject) => {
    const transaction = db.transaction(name, mode);
    const request = action(transaction.objectStore(name));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Écriture locale impossible.'));
    transaction.onabort = () => reject(transaction.error || new Error('Opération locale annulée.'));
  }));
}

export async function listLocalBooks() {
  return requestStore('books', 'readonly', store => store.getAll());
}

export async function updateLocalBook(id, patch) {
  const book = await requestStore('books', 'readonly', store => store.get(id));
  if (!book) throw new Error('Ce comic local a été supprimé.');
  const updated = Object.assign({}, book, patch, { updatedAt: new Date().toISOString() });
  await requestStore('books', 'readwrite', store => store.put(updated));
  return updated;
}

export async function deleteLocalBook(id) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const transaction = db.transaction(['books', 'pages'], 'readwrite');
    transaction.objectStore('books').delete(id);
    const index = transaction.objectStore('pages').index('bookId');
    const cursor = index.openCursor(IDBKeyRange.only(id));
    cursor.onsuccess = () => {
      const value = cursor.result;
      if (!value) return;
      value.delete();
      value.continue();
    };
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error || new Error('Suppression locale impossible.'));
    transaction.onabort = () => reject(transaction.error || new Error('Suppression locale annulée.'));
  });
}

export async function getLocalPage(bookId, path) {
  const record = await requestStore('pages', 'readonly', store => store.get([bookId, path]));
  return record ? record.blob : null;
}

function extension(name) {
  const match = String(name).toLowerCase().match(/\.([a-z0-9]+)$/);
  return match ? match[1] : '';
}

function cleanTitle(name) {
  return String(name).replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Nouveau comic';
}

function zipImageType(name) {
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '';
  return IMAGE_TYPES.get(ext) || '';
}

const read16 = (view, offset) => view.getUint16(offset, true);
const read32 = (view, offset) => view.getUint32(offset, true);

export async function inspectLocalZip(file) {
  if (!file || typeof file.slice !== 'function' || !Number.isSafeInteger(file.size) || file.size < 22 || file.size > 0xffffffff) {
    throw new Error('Cette archive CBZ est vide ou utilise ZIP64 (> 4 Gio).');
  }
  const tailStart = Math.max(0, file.size - 65557);
  const tail = new Uint8Array(await file.slice(tailStart, file.size).arrayBuffer());
  const tailView = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  let end = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (read32(tailView, i) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new Error('Fin de répertoire ZIP introuvable.');
  const count = read16(tailView, end + 10);
  const directorySize = read32(tailView, end + 12);
  const directoryOffset = read32(tailView, end + 16);
  if (count === 0xffff || directorySize === 0xffffffff || directoryOffset === 0xffffffff) {
    throw new Error('Les archives ZIP64 ne sont pas encore prises en charge pour les comics locaux.');
  }
  if (count > 20000 || directorySize > 64 * 1024 * 1024 || directoryOffset + directorySize > file.size) {
    throw new Error('Le répertoire de cette archive dépasse les limites de lecture.');
  }
  const directory = new Uint8Array(await file.slice(directoryOffset, directoryOffset + directorySize).arrayBuffer());
  const view = new DataView(directory.buffer, directory.byteOffset, directory.byteLength);
  const decoder = new TextDecoder('utf-8', { fatal: false });
  const pages = [];
  let at = 0;
  for (let n = 0; n < count; n++) {
    if (at + 46 > directory.length || read32(view, at) !== 0x02014b50) throw new Error('Entrée de répertoire ZIP illisible.');
    const flags = read16(view, at + 8);
    const method = read16(view, at + 10);
    const compressedSize = read32(view, at + 20);
    const uncompressedSize = read32(view, at + 24);
    const nameLength = read16(view, at + 28);
    const extraLength = read16(view, at + 30);
    const commentLength = read16(view, at + 32);
    const localOffset = read32(view, at + 42);
    const entryEnd = at + 46 + nameLength + extraLength + commentLength;
    if (entryEnd > directory.length || localOffset + 30 > file.size) throw new Error('Entrée ZIP tronquée.');
    const name = decoder.decode(directory.subarray(at + 46, at + 46 + nameLength));
    const mimeType = zipImageType(name);
    if (mimeType && !name.endsWith('/')) {
      if (flags & 1) throw new Error('Les pages chiffrées par mot de passe ne sont pas prises en charge.');
      if (method !== 0 && method !== 8) throw new Error('Méthode ZIP non prise en charge : ' + method);
      const header = new Uint8Array(await file.slice(localOffset, localOffset + 30).arrayBuffer());
      const localView = new DataView(header.buffer, header.byteOffset, header.byteLength);
      if (read32(localView, 0) !== 0x04034b50) throw new Error('En-tête de page ZIP invalide.');
      const offset = localOffset + 30 + read16(localView, 26) + read16(localView, 28);
      if (offset + compressedSize > file.size) throw new Error('Données de page ZIP tronquées.');
      pages.push({ name, offset, compressedSize, uncompressedSize, method, mimeType });
    }
    at = entryEnd;
  }
  pages.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
  if (!pages.length) throw new Error('Aucune page image reconnue dans le CBZ.');
  return pages;
}

export async function loadPageBlob(item, page) {
  if (page.path && item.local) {
    const blob = await getLocalPage(item.id, page.path);
    if (!blob) throw new Error('Une planche extraite est introuvable sur cet appareil.');
    return blob;
  }
  if (!Number.isSafeInteger(page.offset) || !Number.isSafeInteger(page.compressedSize)) {
    throw new Error('Référence de page invalide.');
  }
  let bytes;
  if (item.local) {
    bytes = await item.file.slice(page.offset, page.offset + page.compressedSize).arrayBuffer();
  } else {
    const response = await fetch('/api/media/' + encodeURIComponent(item.id), {
      credentials: 'same-origin',
      headers: { Range: 'bytes=' + page.offset + '-' + (page.offset + page.compressedSize - 1) }
    });
    if (!response.ok && response.status !== 206) throw new Error('Impossible de charger cette page.');
    bytes = await response.arrayBuffer();
  }
  if (page.method === 0) return new Blob([bytes], { type: page.mimeType });
  if (!('DecompressionStream' in window)) {
    throw new Error('La décompression de ce CBZ n’est pas disponible dans ce navigateur.');
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const blob = await new Response(stream).blob();
  return new Blob([blob], { type: page.mimeType });
}

function extractCompressed(file, bookId, onProgress) {
  return new Promise((resolve, reject) => {
    let worker;
    try {
      worker = new Worker(new URL('./archive-worker.js', import.meta.url), { type: 'module' });
    } catch {
      reject(new Error('Le décompresseur local ne peut pas démarrer dans ce navigateur.'));
      return;
    }
    let finished = false;
    const finish = (error, value) => {
      if (finished) return;
      finished = true;
      worker.terminate();
      if (error) reject(error); else resolve(value);
    };
    worker.onmessage = async event => {
      const message = event.data || {};
      if (message.type === 'progress') {
        onProgress(message.text, message.value);
        return;
      }
      if (message.type === 'file') {
        try {
          const blob = new Blob([message.buffer], { type: message.mimeType });
          await requestStore('pages', 'readwrite', store => store.put({
            bookId, path: message.path, mimeType: message.mimeType, blob
          }));
          worker.postMessage({ type: 'ack', sequence: message.sequence });
        } catch (error) {
          finish(error instanceof Error ? error : new Error('Stockage local insuffisant.'));
        }
        return;
      }
      if (message.type === 'complete') finish(null, message.paths || []);
      if (message.type === 'error') finish(new Error(message.message || 'Archive impossible à ouvrir.'));
    };
    worker.onerror = () => finish(new Error('Le décompresseur local a rencontré une erreur.'));
    worker.postMessage({ type: 'extract', file });
  });
}

export async function addLocalComic(file, onProgress = () => {}) {
  const format = extension(file.name);
  const supported = new Set(['cbz', 'zip', 'cbr', 'cb7', '7z', 'pdf', 'epub']);
  if (!supported.has(format)) throw new Error('Format non pris en charge. Choisissez un CBZ, CBR, CB7, PDF ou EPUB.');
  const id = 'device-' + crypto.randomUUID();
  const book = {
    id,
    local: true,
    kind: 'comic',
    format: format === '7z' ? 'cb7' : format,
    filename: file.name,
    title: cleanTitle(file.name),
    description: 'Import local · ' + format.toUpperCase(),
    series: '',
    volume: '',
    issue: '',
    collection: 'Sur cet appareil',
    category: 'Import personnel',
    authors: [],
    characters: [],
    universe: '',
    readingOrder: '',
    size: file.size,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  if (format === 'cbr' || format === 'cb7' || format === '7z') {
    onProgress('Ouverture locale de ' + file.name + '…', 2);
    book.pagePaths = await extractCompressed(file, id, onProgress);
    if (!book.pagePaths.length) {
      await deleteLocalBook(id).catch(() => {});
      throw new Error('Aucune planche trouvée dans cette archive.');
    }
    book.pageCount = book.pagePaths.length;
  } else if (format === 'cbz' || format === 'zip') {
    book.pages = await inspectLocalZip(file);
    book.pageCount = book.pages.length;
    book.file = file;
  } else {
    if (file.size > MAX_DOCUMENT_BYTES) throw new Error('Ce PDF ou EPUB dépasse 250 Mo. Réduisez le fichier avant de l’importer sur cet appareil.');
    book.file = file;
  }
  await requestStore('books', 'readwrite', store => store.put(book));
  onProgress('Ajouté à la bibliothèque de cet appareil.', 100);
  return book;
}

export async function getLocalCover(book) {
  if (book.pagePaths && book.pagePaths.length) return getLocalPage(book.id, book.pagePaths[0]);
  if (book.pages && book.pages.length && book.file) return loadPageBlob(book, book.pages[0]);
  return null;
}

const OPTIMIZED_CBZ_MAX_BYTES = 256 * 1024 * 1024;
const OPTIMIZED_CBZ_MAX_PAGES = 2500;
const OPTIMIZED_CBZ_CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let value = n;
    for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[n] = value >>> 0;
  }
  return table;
})();

function optimizedCbzCrc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = OPTIMIZED_CBZ_CRC_TABLE[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function optimizedCbzLocalHeader(name, size, crc) {
  const header = new Uint8Array(30 + name.length);
  const view = new DataView(header.buffer);
  view.setUint32(0, 0x04034b50, true);
  view.setUint16(4, 20, true);
  view.setUint16(6, 0x0800, true);
  view.setUint16(8, 0, true);
  view.setUint16(10, 0, true);
  view.setUint16(12, 0x21, true);
  view.setUint32(14, crc, true);
  view.setUint32(18, size, true);
  view.setUint32(22, size, true);
  view.setUint16(26, name.length, true);
  view.setUint16(28, 0, true);
  header.set(name, 30);
  return header;
}

function optimizedCbzCentralHeader(name, size, crc, offset) {
  const header = new Uint8Array(46 + name.length);
  const view = new DataView(header.buffer);
  view.setUint32(0, 0x02014b50, true);
  view.setUint16(4, 20, true);
  view.setUint16(6, 20, true);
  view.setUint16(8, 0x0800, true);
  view.setUint16(10, 0, true);
  view.setUint16(12, 0, true);
  view.setUint16(14, 0x21, true);
  view.setUint32(16, crc, true);
  view.setUint32(20, size, true);
  view.setUint32(24, size, true);
  view.setUint16(28, name.length, true);
  view.setUint16(30, 0, true);
  view.setUint16(32, 0, true);
  view.setUint16(34, 0, true);
  view.setUint16(36, 0, true);
  view.setUint32(38, 0, true);
  view.setUint32(42, offset, true);
  header.set(name, 46);
  return header;
}

async function optimizedComicImage(blob, maxEdge, quality) {
  let drawable = null;
  let fallbackUrl = '';
  try {
    if (typeof createImageBitmap === 'function') {
      try { drawable = await createImageBitmap(blob); } catch {}
    }
    if (!drawable) {
      fallbackUrl = URL.createObjectURL(blob);
      const image = new Image();
      image.src = fallbackUrl;
      await image.decode();
      drawable = image;
    }
    const width = drawable.width || drawable.naturalWidth;
    const height = drawable.height || drawable.naturalHeight;
    if (!width || !height) return null;
    const scale = Math.min(1, maxEdge / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) return null;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(drawable, 0, 0, canvas.width, canvas.height);
    const encoded = await Promise.all(['image/webp', 'image/jpeg'].map(type => new Promise(resolve => {
      canvas.toBlob(value => resolve(value && value.type === type ? value : null), type, quality);
    })));
    const optimized = encoded.filter(Boolean).sort((a, b) => a.size - b.size)[0];
    return optimized && optimized.size < blob.size ? optimized : null;
  } catch {
    return null;
  } finally {
    if (drawable && typeof drawable.close === 'function') drawable.close();
    if (fallbackUrl) URL.revokeObjectURL(fallbackUrl);
  }
}

function optimizedCbzExtension(page, blob, converted) {
  if (converted) {
    if (blob.type === 'image/webp') return 'webp';
    if (blob.type === 'image/png') return 'png';
    return 'jpg';
  }
  const name = typeof page === 'string' ? page : String(page?.name || page?.path || '');
  const match = name.match(/\.([a-z0-9]+)$/i);
  if (match) return match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
  const mimeExtension = String(blob.type || '').split('/')[1] || 'bin';
  return mimeExtension === 'jpeg' ? 'jpg' : mimeExtension;
}

export async function createOptimizedCbz(book, onProgress = () => {}, options = {}) {
  if (!book?.local || !['cbz', 'zip', 'cbr', 'cb7'].includes(book.format)) {
    throw new Error('La conversion en CBZ concerne les archives comics importées sur cet appareil.');
  }
  const pages = Array.isArray(book.pagePaths) && book.pagePaths.length
    ? book.pagePaths.map(path => ({ path }))
    : book.pages;
  if (!Array.isArray(pages) || !pages.length) throw new Error('Aucune planche locale à convertir.');
  if (pages.length > OPTIMIZED_CBZ_MAX_PAGES) throw new Error('Cette archive dépasse 2 500 planches.');
  const maxEdge = Math.max(800, Math.min(4000, Number(options.maxEdge) || 2400));
  const quality = Math.max(0.75, Math.min(0.98, Number(options.quality) || 0.9));
  const encoder = new TextEncoder();
  const zipParts = [];
  const centralParts = [];
  let offset = 0;
  let imageBytes = 0;

  for (let index = 0; index < pages.length; index++) {
    onProgress('Optimisation locale des planches ' + (index + 1) + '/' + pages.length + '…', Math.round(index / pages.length * 100));
    const pageRef = pages[index];
    const blob = await loadPageBlob(book, pageRef);
    if (!blob) throw new Error('Une planche est introuvable sur cet appareil.');
    const optimized = options.recompress === false ? null : await optimizedComicImage(blob, maxEdge, quality);
    const output = optimized || blob;
    const data = new Uint8Array(await output.arrayBuffer());
    imageBytes += data.length;
    if (imageBytes > OPTIMIZED_CBZ_MAX_BYTES) {
      throw new Error('La copie optimisée dépasserait 256 Mo. L’original reste intact.');
    }
    const extension = optimizedCbzExtension(pageRef, blob, Boolean(optimized));
    const name = encoder.encode(String(index + 1).padStart(5, '0') + '.' + extension);
    const crc = optimizedCbzCrc32(data);
    const localOffset = offset;
    const localHeader = optimizedCbzLocalHeader(name, data.length, crc);
    zipParts.push(localHeader, data);
    offset += localHeader.length + data.length;
    centralParts.push(optimizedCbzCentralHeader(name, data.length, crc, localOffset));
  }

  const centralSize = centralParts.reduce((total, part) => total + part.length, 0);
  if (offset > 0xffffffff || centralSize > 0xffffffff) throw new Error('Cette copie dépasse la limite ZIP classique.');
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(4, 0, true);
  endView.setUint16(6, 0, true);
  endView.setUint16(8, pages.length, true);
  endView.setUint16(10, pages.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, offset, true);
  endView.setUint16(20, 0, true);
  onProgress('Archive CBZ optimisée prête.', 100);
  return new Blob([...zipParts, ...centralParts, end], { type: 'application/vnd.comicbook+zip' });
}
