const LIBARCHIVE_MODULE = 'https://cdn.jsdelivr.net/npm/libarchive-wasm@1.2.0/+esm';
const LIBARCHIVE_WASM = 'https://cdn.jsdelivr.net/npm/libarchive-wasm@1.2.0/dist/libarchive.wasm';
const IMAGE_EXTENSIONS = /\.(jpe?g|png|webp|gif|avif)$/i;
const MAX_ARCHIVE_BYTES = 192 * 1024 * 1024;
const MAX_PAGES = 2500;
const MAX_PAGE_BYTES = 32 * 1024 * 1024;
const MAX_TOTAL_PAGE_BYTES = 512 * 1024 * 1024;
let sequence = 0;
const acknowledgements = new Map();

self.addEventListener('message', event => {
  const message = event.data || {};
  if (message.type === 'ack') {
    const resolve = acknowledgements.get(message.sequence);
    if (resolve) {
      acknowledgements.delete(message.sequence);
      resolve();
    }
    return;
  }
  if (message.type === 'extract') extract(message.file);
});

function sendFile(path, mimeType, bytes) {
  const id = ++sequence;
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  self.postMessage({ type: 'file', sequence: id, path, mimeType, buffer }, [buffer]);
  return new Promise(resolve => acknowledgements.set(id, resolve));
}

function mimeFor(path) {
  const ext = path.split('.').pop().toLowerCase();
  return ({
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
    webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', svg: 'image/svg+xml'
  })[ext] || 'application/octet-stream';
}

async function extract(file) {
  let reader;
  try {
    if (!file || file.size > MAX_ARCHIVE_BYTES) {
      throw new Error('Cette archive dépasse 192 Mo. Sur iPhone/iPad, ouvrez une édition CBZ ou réduisez le fichier avant import.');
    }
    self.postMessage({ type: 'progress', text: 'Préparation du décompresseur local…', value: 4 });
    const archiveModule = await import(LIBARCHIVE_MODULE);
    const wasm = await archiveModule.libarchiveWasm({
      locateFile: () => LIBARCHIVE_WASM
    });
    const data = await file.arrayBuffer();
    reader = new archiveModule.ArchiveReader(wasm, new Int8Array(data));
    if (reader.hasEncryptedData()) {
      throw new Error('Cette archive est protégée par mot de passe. Les archives chiffrées ne sont pas prises en charge.');
    }
    const paths = [];
    let pageCount = 0;
    let seen = 0;
    let totalPageBytes = 0;
    for (const entry of reader.entries()) {
      seen += 1;
      if (seen > 5000) throw new Error('Cette archive contient plus de 5 000 éléments.');
      if (entry.getFiletype() !== 'File') continue;
      const path = String(entry.getPathname() || '').replace(/\\/g, '/');
      if (!path || path.startsWith('/') || path.split('/').includes('..')) {
        entry.skipData();
        continue;
      }
      const size = Number(entry.getSize()) || 0;
      if (!IMAGE_EXTENSIONS.test(path) || !size || size > MAX_PAGE_BYTES) {
        entry.skipData();
        continue;
      }
      pageCount += 1;
      if (pageCount > MAX_PAGES) throw new Error('Cette archive contient plus de 2 500 planches.');
      if (totalPageBytes + size > MAX_TOTAL_PAGE_BYTES) throw new Error('Les planches décompressées dépassent 512 Mo. Réduisez l’archive avant import.');
      totalPageBytes += size;
      const bytes = entry.readData();
      if (!bytes || !bytes.byteLength) continue;
      await sendFile(path, mimeFor(path), bytes);
      paths.push(path);
      self.postMessage({
        type: 'progress',
        text: 'Extraction locale · ' + pageCount + ' planche' + (pageCount > 1 ? 's' : '') + '…',
        value: Math.min(94, 8 + Math.round(pageCount / MAX_PAGES * 86))
      });
    }
    paths.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
    if (!paths.length) throw new Error('Aucune planche image reconnue dans cette archive.');
    self.postMessage({ type: 'complete', paths });
  } catch (error) {
    self.postMessage({ type: 'error', message: error instanceof Error ? error.message : 'Archive impossible à ouvrir.' });
  } finally {
    try { reader?.free(); } catch {}
  }
}
