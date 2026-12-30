const DB_NAME = 'losp-comics-library';
const DB_VERSION = 1;
const MAX_DOCUMENT_BYTES = 250 * 1024 * 1024;
const IMAGE_TYPES = new Map([
  ['jpg', 'image/jpeg'], ['jpeg', 'image/jpeg'], ['png', 'image/png'],
  ['webp', 'image/webp'], ['gif', 'image/gif'], ['avif', 'image/avif']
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
