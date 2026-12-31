const IMAGE_TYPES = new Map([
  ['jpg', 'image/jpeg'], ['jpeg', 'image/jpeg'], ['png', 'image/png'],
  ['webp', 'image/webp'], ['gif', 'image/gif'], ['avif', 'image/avif'], ['svg', 'image/svg+xml']
]);

const textDecoder = new TextDecoder('utf-8', { fatal: false });
const read16 = (view, offset) => view.getUint16(offset, true);
const read32 = (view, offset) => view.getUint32(offset, true);

function imageType(name) {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : IMAGE_TYPES.get(name.slice(dot + 1).toLowerCase()) || '';
}

export async function inspectZipFile(file) {
  if (!file || typeof file.slice !== 'function' || !Number.isSafeInteger(file.size)) {
    throw new TypeError('Sélectionnez une archive CBZ valide.');
  }
  if (file.size < 22 || file.size > 0xffffffff) {
    throw new Error('Cette archive ZIP est trop petite ou utilise ZIP64 (> 4 Gio).');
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
    throw new Error('Les archives ZIP64 ne sont pas encore prises en charge.');
  }
  if (count > 20000 || directorySize > 64 * 1024 * 1024 || directoryOffset + directorySize > file.size) {
    throw new Error('Le répertoire de cette archive dépasse les limites de lecture.');
  }
  const directory = new Uint8Array(await file.slice(directoryOffset, directoryOffset + directorySize).arrayBuffer());
  const view = new DataView(directory.buffer, directory.byteOffset, directory.byteLength);
  const pages = [];
  let at = 0;
  for (let n = 0; n < count; n++) {
    if (at + 46 > directory.length || read32(view, at) !== 0x02014b50) {
      throw new Error('Entrée de répertoire ZIP illisible.');
    }
    const flags = read16(view, at + 8);
    const method = read16(view, at + 10);
    const compressedSize = read32(view, at + 20);
    const uncompressedSize = read32(view, at + 24);
    const nameLength = read16(view, at + 28);
    const extraLength = read16(view, at + 30);
    const commentLength = read16(view, at + 32);
    const localOffset = read32(view, at + 42);
    const endAt = at + 46 + nameLength + extraLength + commentLength;
    if (endAt > directory.length || localOffset + 30 > file.size) throw new Error('Entrée ZIP tronquée.');
    const name = textDecoder.decode(directory.subarray(at + 46, at + 46 + nameLength));
    const mimeType = imageType(name);
    if (mimeType && !name.endsWith('/')) {
      if (flags & 1) throw new Error('Les pages chiffrées par mot de passe ne sont pas prises en charge.');
      if (method !== 0 && method !== 8) throw new Error('Méthode ZIP non prise en charge : ' + method);
      const header = new Uint8Array(await file.slice(localOffset, localOffset + 30).arrayBuffer());
      const localView = new DataView(header.buffer, header.byteOffset, header.byteLength);
      if (read32(localView, 0) !== 0x04034b50) throw new Error('En-tête de page ZIP invalide.');
      const localNameLength = read16(localView, 26);
      const localExtraLength = read16(localView, 28);
      const offset = localOffset + 30 + localNameLength + localExtraLength;
      if (offset + compressedSize > file.size) throw new Error('Données de page ZIP tronquées.');
      pages.push({ name, offset, compressedSize, uncompressedSize, method, mimeType });
    }
    at = endAt;
  }
  pages.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
  if (!pages.length) throw new Error('Aucune page JPEG, PNG, WebP, GIF ou AVIF trouvée dans le CBZ.');
  return pages;
}