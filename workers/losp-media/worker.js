import { verifiedAccessIdentity } from './access.js';
import { inspectZipFile } from './zip-index.js';
import { chooseStorageProvider, defaultStorageProvider, storageProvider, storageProviders } from './storage-manager.js';

const MAX_CATALOG_PAGE = 100;
const MAX_MEDIA_STORAGE_BYTES = 3900000000;
const MAX_UPLOAD_BYTES = MAX_MEDIA_STORAGE_BYTES;
const MAX_PART_BYTES = 64 * 1024 * 1024;
const MAX_PARTS = 10000;
const MAX_COMIC_USER_STATE_BYTES = 512 * 1024;
const MAX_INFOGRAPHIC_USER_STATE_BYTES = 512 * 1024;
const MAX_PORTAL_CONFIG_BYTES = 64 * 1024;
const decoder = new TextDecoder();

function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}

function adminEmails(env) {
  return new Set(String(env.MEDIA_ADMIN_EMAILS || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean));
}

function validId(value) {
  return /^[a-f0-9-]{36}$/i.test(value);
}

function safeText(value, maxLength) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

const DEFAULT_PORTAL_TILES = [
  { id: 'studio', title: 'Studio', description: 'Créez des infographies et des guides visuels.', image: './assets/tile-studio.svg', href: 'https://losp-studio-preview.deliriousfan7.workers.dev/', order: 1, enabled: true, visibilityCondition: 'all' },
  { id: 'infographics', title: 'Infographies', description: 'Retrouvez les guides stratégiques du groupement.', image: './assets/tile-infographics.svg', href: './infographics/', order: 2, enabled: true, visibilityCondition: 'all' },
  { id: 'comics', title: 'Comics', description: 'Explorez la bibliothèque numérique LoSP Comics.', image: './assets/tile-comics.svg', href: './comics/', order: 3, enabled: true, visibilityCondition: 'all' },
  { id: 'videos', title: 'Vidéos', description: 'Consultez les tutoriels et communications LoSP.', image: './assets/tile-video.svg', href: './videos/', order: 4, enabled: true, visibilityCondition: 'all' }
];

function safePortalHref(value) {
  const href = safeText(value, 400);
  if (/^(?:\.\/|\.\.\/|\/(?!\/))[^\s"'<>\\]*$/.test(href)) return href;
  try {
    const url = new URL(href);
    if (url.protocol === 'https:' && url.hostname.endsWith('.workers.dev')) return url.toString();
  } catch {}
  return '';
}

function safePortalImage(value, fallback) {
  const image = safeText(value, 240);
  if (/^\/api\/media\/[a-f0-9-]{36}$/i.test(image)) return image;
  return /^\.\/assets\/[A-Za-z0-9._/-]+$/.test(image) && !image.split('/').includes('..') ? image : fallback;
}

function sanitizePortalConfig(value) {
  const rows = Array.isArray(value?.tiles) ? value.tiles : [];
  const byId = new Map(rows.filter(row => row && typeof row === 'object').map(row => [safeText(row.id, 40), row]));
  const tiles = DEFAULT_PORTAL_TILES.map(defaultTile => {
    const row = byId.get(defaultTile.id) || {};
    const title = safeText(row.title, 80) || defaultTile.title;
    const href = safePortalHref(row.href) || defaultTile.href;
    const visibilityCondition = ['all', 'admins'].includes(row.visibilityCondition) ? row.visibilityCondition : defaultTile.visibilityCondition;
    const order = Number(row.order);
    return {
      id: defaultTile.id,
      title,
      description: safeText(row.description, 240) || defaultTile.description,
      image: safePortalImage(row.image, defaultTile.image),
      href,
      order: Number.isInteger(order) && order >= 0 && order <= 99 ? order : defaultTile.order,
      enabled: row.enabled !== false,
      visibilityCondition
    };
  });
  return { version: 1, tiles: tiles.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)) };
}

async function readPortalConfig(env) {
  const object = await env.MEDIA_BUCKET.get('portal/config.json');
  if (!object) return sanitizePortalConfig({ tiles: DEFAULT_PORTAL_TILES });
  try { return sanitizePortalConfig(await object.json()); }
  catch { return sanitizePortalConfig({ tiles: DEFAULT_PORTAL_TILES }); }
}

function portalConfigForUser(config, isAdmin) {
  return { version: 1, tiles: config.tiles.filter(tile => tile.enabled && (tile.visibilityCondition !== 'admins' || isAdmin)) };
}

function safeStreamPath(value) {
  if (typeof value !== 'string') return '';
  let normalized = value.replaceAll(String.fromCharCode(92), '/');
  while (normalized.startsWith('/')) normalized = normalized.slice(1);
  const segments = normalized.split('/').filter(Boolean);
  if (!segments.length || segments.length > 16 || segments.some(part =>
    part === '.' || part === '..' || part.length > 120 ||
    Array.from(part).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127))) return '';
  const result = segments.join('/');
  return result.length <= 240 ? result : '';
}

function safeList(value, maxItems = 40) {
  const values = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
  return [...new Set(values.map(item => safeText(item, 100)).filter(Boolean))].slice(0, maxItems);
}

function safeDuration(value) { const duration = Number(value); return Number.isFinite(duration) && duration > 0 && duration <= 86400 ? Math.floor(duration) : 0; }

function videoDeliveryReady(record) {
  if (record?.streamPath) return ['application/vnd.apple.mpegurl', 'application/dash+xml'].includes(record.contentType);
  return /\.(mp4|m4v)$/i.test(String(record?.filename || ''));
}

function safeChapters(value) {
  return (Array.isArray(value) ? value : []).slice(0, 60).map(chapter => {
    const time = Number(chapter && chapter.time);
    const label = safeText(chapter && chapter.label, 120);
    return Number.isFinite(time) && time >= 0 && time <= 86400 && label
      ? { time: Math.floor(time), label }
      : null;
  }).filter(Boolean).sort((a, b) => a.time - b.time);
}

function safeDate(value) {
  const date = safeText(value, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '';
}

function fileKind(filename, kind) {
  const ext = filename.toLowerCase().split('.').pop();
  const comics = ['cbz', 'zip', 'pdf', 'epub'];
  const videos = ['mp4', 'm4v', 'webm', 'mov', 'mkv', 'avi', 'mpg', 'mpeg', 'mts', 'm2ts', 'ts', 'flv', 'wmv', '3gp', 'ogv', 'm3u8', 'mpd'];
  const audio = ['m4a', 'mp3', 'wav', 'aac', 'ogg', 'opus'];
  const subtitles = ['vtt'];
  const thumbnails = ['jpg', 'jpeg', 'png', 'webp'];
  const infographics = ['jpg', 'jpeg', 'png', 'webp', 'pdf'];
  const streamSegments = ['m3u8', 'mpd', 'm4s', 'mp4', 'm4v', 'm4a', 'ts', 'aac', 'mp3', 'ac3', 'ec3', 'ogg', 'webm', 'vtt', 'ttml', 'xml', 'bin', 'key', 'jpg', 'jpeg', 'png', 'webp'];
  return kind === 'comic' ? comics.includes(ext) :
    kind === 'video' ? videos.includes(ext) :
    kind === 'audio' ? audio.includes(ext) :
    kind === 'subtitle' ? subtitles.includes(ext) :
    kind === 'thumbnail' ? thumbnails.includes(ext) :
    kind === 'infographic' ? infographics.includes(ext) :
    kind === 'stream-segment' && streamSegments.includes(ext);
}

function contentType(filename, kind) {
  const ext = filename.toLowerCase().split('.').pop();
  const types = {
    cbz: 'application/vnd.comicbook+zip', zip: 'application/zip',
    cbr: 'application/vnd.comicbook-rar', cb7: 'application/x-cb7',
    pdf: 'application/pdf', epub: 'application/epub+zip',
    mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime',
    mkv: 'video/x-matroska', webm: 'video/webm', avi: 'video/x-msvideo',
    mpg: 'video/mpeg', mpeg: 'video/mpeg', mts: 'video/mp2t', m2ts: 'video/mp2t', ts: 'video/mp2t',
    flv: 'video/x-flv', wmv: 'video/x-ms-wmv', '3gp': 'video/3gpp', ogv: 'video/ogg',
    m4a: 'audio/mp4', mp3: 'audio/mpeg', aac: 'audio/aac',
    ogg: 'audio/ogg', opus: 'audio/ogg; codecs=opus', wav: 'audio/wav',
    m3u8: 'application/vnd.apple.mpegurl', mpd: 'application/dash+xml',
    m4s: 'video/iso.segment', ac3: 'audio/ac3', ec3: 'audio/eac3',
    ttml: 'application/ttml+xml', xml: 'application/xml', bin: 'application/octet-stream',
    key: 'application/octet-stream', vtt: 'text/vtt; charset=utf-8',
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp'
  };
  return types[ext] || 'application/octet-stream';
}

async function readJson(request, maxBytes = 16000) {
  const length = Number(request.headers.get('Content-Length') || 0);
  if (length > maxBytes) throw Object.assign(new Error('body-too-large'), { status: 413 });
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > maxBytes) {
    throw Object.assign(new Error('body-too-large'), { status: 413 });
  }
  try { return JSON.parse(text); }
  catch { throw Object.assign(new Error('invalid-json'), { status: 400 }); }
}

function recordKey(id) {
  return 'catalog/' + id + '.json';
}

function streamAssetRecordKey(id) {
  return 'stream-assets/' + id + '.json';
}

function recordStorageKey(record) {
  return record?.__recordKey || (record?.kind === 'stream-segment'
    ? streamAssetRecordKey(record.id)
    : recordKey(record.id));
}

function uploadKey(id) {
  return 'uploads/' + id + '.json';
}

async function readRecord(bucket, id) {
  for (const key of [recordKey(id), streamAssetRecordKey(id)]) {
    const object = await bucket.get(key);
    if (!object) continue;
    try {
      const record = await object.json();
      if (!record || typeof record !== 'object') continue;
      Object.defineProperty(record, '__recordKey', { value: key, configurable: true });
      return record;
    } catch {}
  }
  return null;
}

async function comicUserStateKey(email) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(email).trim().toLowerCase())));
  const hash = Array.from(digest, value => value.toString(16).padStart(2, '0')).join('');
  return 'user-state/comics/' + hash + '.json';
}

async function infographicUserStateKey(email) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(email).trim().toLowerCase())));
  const hash = Array.from(digest, value => value.toString(16).padStart(2, '0')).join('');
  return 'user-state/infographics/' + hash + '.json';
}

async function sanitizeInfographicUserState(bucket, value, isAdmin) {
  const input = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const favorites = Array.isArray(input.favorites) ? input.favorites : [];
  const ids = [...new Set(favorites.filter(validId))].slice(0, 500);
  const allowed = await Promise.all(ids.map(async id => {
    const record = await readRecord(bucket, id);
    return record?.kind === 'infographic' && await canViewMedia(bucket, record, isAdmin) ? id : null;
  }));
  return { version: 1, favorites: allowed.filter(Boolean) };
}

async function sanitizeComicUserState(bucket, value, isAdmin) {
  const input = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const favorites = Array.isArray(input.favorites) ? input.favorites : [];
  const progress = input.progress && typeof input.progress === 'object' && !Array.isArray(input.progress) ? input.progress : {};
  const bookmarks = input.bookmarks && typeof input.bookmarks === 'object' && !Array.isArray(input.bookmarks) ? input.bookmarks : {};
  const ids = [...new Set([
    ...favorites,
    ...Object.keys(progress),
    ...Object.keys(bookmarks)
  ].filter(validId))].slice(0, 500);
  const accessible = new Set();
  await Promise.all(ids.map(async id => {
    const record = await readRecord(bucket, id);
    if (record?.kind === 'comic' && await canViewMedia(bucket, record, isAdmin)) accessible.add(id);
  }));
  const clean = { version: 1, favorites: [], progress: {}, bookmarks: {} };
  clean.favorites = [...new Set(favorites.filter(id => accessible.has(id)))].slice(0, 500);
  for (const id of ids) {
    if (!accessible.has(id)) continue;
    const row = progress[id];
    if (row && typeof row === 'object' && !Array.isArray(row)) {
      const page = Number(row.page);
      const pageCount = Number(row.pageCount);
      if (Number.isSafeInteger(page) && page >= 0 && page <= 100000) {
        clean.progress[id] = {
          page,
          pageCount: Number.isSafeInteger(pageCount) && pageCount > 0 && pageCount <= 100000 ? pageCount : 0,
          cfi: safeText(row.cfi, 6000),
          completed: Boolean(row.completed)
        };
      }
    }
    const rows = bookmarks[id];
    if (Array.isArray(rows)) {
      clean.bookmarks[id] = rows.slice(0, 100).flatMap(bookmark => {
        if (!bookmark || typeof bookmark !== 'object' || Array.isArray(bookmark)) return [];
        const page = Number(bookmark.page);
        if (!Number.isSafeInteger(page) || page < 0 || page > 100000) return [];
        return [{
          page,
          cfi: safeText(bookmark.cfi, 6000),
          title: safeText(bookmark.title, 120)
        }];
      });
    }
  }
  return clean;
}

async function storageUsage(env) {
  const configured = storageProviders(env);
  const rows = configured.map(provider => ({
    id: provider.id,
    name: provider.name,
    driver: provider.driver,
    quotaBytes: provider.quotaBytes,
    maxFileBytes: provider.maxFileBytes,
    quotaGroup: provider.quotaGroup,
    quotaGroupBytes: provider.quotaGroupBytes,
    freeOnly: provider.freeOnly,
    enabled: provider.enabled,
    connected: provider.connected,
    location: provider.location || '',
    supportsRange: provider.supportsRange === true,
    supportsResumableUpload: provider.supportsResumableUpload === true,
    rangeTestStatus: provider.rangeTestStatus || 'not-tested',
    videoQualityQualified: provider.videoQualityQualified === true,
    eligibleKinds: provider.eligibleKinds || [],
    deliveryPath: provider.deliveryPath || '',
    directUrls: provider.directUrls === true,
    probeStatus: provider.connected ? 'pending' : 'not-configured',
    usedBytes: 0,
    reservedBytes: 0
  }));
  for (const provider of configured) {
    if (!provider.connected) continue;
    let mediaCursor;
    try {
      do {
        const page = await provider.list({ prefix: 'media/', limit: 1000, cursor: mediaCursor });
        const row = rows.find(item => item.id === provider.id);
        if (row) row.usedBytes += page.objects.reduce((sum, item) => sum + (Number(item.size) || 0), 0);
        mediaCursor = page.truncated ? page.cursor : undefined;
      } while (mediaCursor);
      const row = rows.find(item => item.id === provider.id);
      if (row) row.probeStatus = 'ok';
    } catch {
      const row = rows.find(item => item.id === provider.id);
      if (row) { row.connected = false; row.probeStatus = 'failed'; row.usedBytes = 0; }
    }
  }
  const fallbackId = rows.find(row => row.id === 'r2-eu')?.id || rows.find(row => row.connected && row.enabled)?.id;
  let uploadCursor;
  do {
    const page = await env.MEDIA_BUCKET.list({ prefix: 'uploads/', limit: 1000, cursor: uploadCursor });
    const sessions = await Promise.all(page.objects.map(async item => {
      const object = await env.MEDIA_BUCKET.get(item.key);
      if (!object) return null;
      try {
        const session = await object.json();
        if (session.expiresAt <= Date.now()) return null;
        return { id: session.storageProvider || fallbackId, size: Number(session.expectedSize) || 0 };
      } catch { return null; }
    }));
    for (const session of sessions) {
      const row = session && rows.find(item => item.id === session.id && item.connected && item.enabled);
      if (row) row.reservedBytes += session.size;
    }
    uploadCursor = page.truncated ? page.cursor : undefined;
  } while (uploadCursor);
  const accountedRows = rows.filter(row => row.connected && row.freeOnly);
  const quotaGroups = new Map();
  for (const row of rows.filter(item => item.freeOnly)) {
    const group = quotaGroups.get(row.quotaGroup) || {
      quotaBytes: row.quotaGroupBytes,
      usedBytes: 0,
      reservedBytes: 0,
      blocked: false
    };
    if (!row.connected || !row.enabled) group.blocked = true;
    quotaGroups.set(row.quotaGroup, group);
  }
  for (const row of accountedRows) {
    const group = quotaGroups.get(row.quotaGroup);
    if (!group) continue;
    group.usedBytes += row.usedBytes;
    group.reservedBytes += row.reservedBytes;
  }
  for (const row of rows) {
    const group = quotaGroups.get(row.quotaGroup);
    const providerRemaining = Math.max(0, row.quotaBytes - row.usedBytes - row.reservedBytes);
    const groupRemaining = group && !group.blocked
      ? Math.max(0, group.quotaBytes - group.usedBytes - group.reservedBytes)
      : 0;
    row.availableBytes = row.connected && row.enabled && row.freeOnly
      ? Math.min(providerRemaining, groupRemaining)
      : 0;
  }
  const usedBytes = accountedRows.reduce((sum, row) => sum + row.usedBytes, 0);
  const reservedBytes = accountedRows.reduce((sum, row) => sum + row.reservedBytes, 0);
  const limitBytes = [...quotaGroups.values()]
    .filter(group => !group.blocked)
    .reduce((sum, group) => sum + group.quotaBytes, 0);
  return {
    usedBytes,
    reservedBytes,
    limitBytes,
    allocationPolicy: 'least-utilized-free-capacity',
    providers: rows.map(row => ({
      ...row,
      status: !row.enabled ? 'disabled' : row.connected ? 'connected' : 'disconnected',
      supportsRange: row.supportsRange,
      supportsResumableUpload: row.supportsResumableUpload
    }))
  };
}

async function writeRecord(bucket, record) {
  await bucket.put(record.kind === 'stream-segment' ? streamAssetRecordKey(record.id) : recordKey(record.id), JSON.stringify(record), {
    httpMetadata: { contentType: 'application/json; charset=utf-8', cacheControl: 'private, no-store' }
  });
}

async function profileVideoStateKey(email) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(email).trim().toLowerCase()));
  const hash = [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, '0')).join('');
  return 'profiles/' + hash + '/video-state.json';
}

function profileIds(value, limit) {
  return [...new Set((Array.isArray(value) ? value : []).filter(validId))].slice(0, limit);
}

function profileProgress(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const rows = {};
  for (const [id, entry] of Object.entries(value).slice(0, 200)) {
    if (!validId(id)) continue;
    const seconds = Number(entry && typeof entry === 'object' ? entry.seconds : entry);
    const updatedAt = Number(entry && typeof entry === 'object' ? entry.updatedAt : 0);
    if (!Number.isFinite(seconds) || seconds < 0 || seconds > 86400) continue;
    rows[id] = { seconds: Math.floor(seconds), updatedAt: Number.isFinite(updatedAt) && updatedAt > 0 ? Math.floor(updatedAt) : 0 };
  }
  return rows;
}

async function visibleVideoIds(bucket, ids, isAdmin) {
  const checks = await Promise.all(ids.map(async id => {
    const record = await readRecord(bucket, id);
    return record?.kind === 'video' && canView(record, isAdmin) ? id : null;
  }));
  return checks.filter(Boolean);
}

async function normalizedProfileVideoState(bucket, value, isAdmin) {
  const favorites = await visibleVideoIds(bucket, profileIds(value.favorites, 200), isAdmin);
  const history = await visibleVideoIds(bucket, profileIds(value.history, 100), isAdmin);
  const sourceProgress = profileProgress(value.progress);
  const progressIds = await visibleVideoIds(bucket, Object.keys(sourceProgress), isAdmin);
  const progress = Object.fromEntries(progressIds.map(id => [id, sourceProgress[id]]));
  return { version: 1, favorites, history, progress, updatedAt: value.updatedAt || '' };
}

async function readProfileVideoState(env, email, isAdmin) {
  const key = await profileVideoStateKey(email);
  const object = await env.MEDIA_BUCKET.get(key);
  if (!object) return { version: 1, favorites: [], history: [], progress: {}, updatedAt: '' };
  try { return await normalizedProfileVideoState(env.MEDIA_BUCKET, await object.json(), isAdmin); }
  catch { return { version: 1, favorites: [], history: [], progress: {}, updatedAt: '' }; }
}

async function writeProfileVideoState(env, email, isAdmin, value) {
  const state = await normalizedProfileVideoState(env.MEDIA_BUCKET, value || {}, isAdmin);
  state.updatedAt = new Date().toISOString();
  await env.MEDIA_BUCKET.put(await profileVideoStateKey(email), JSON.stringify(state), {
    httpMetadata: { contentType: 'application/json; charset=utf-8', cacheControl: 'private, no-store' }
  });
  return state;
}

function publicRecord(record) {
  const result = {
    id: record.id,
    kind: record.kind,
    title: record.title,
    description: record.description,
    filename: record.filename,
    contentType: record.contentType,
    size: record.size,
    thumbnailId: record.thumbnailId || '',
    language: record.language,
    visibility: record.visibility,
    collection: record.collection || '',
    category: record.category || '',
    series: record.series || '',
    volume: record.volume || '',
    issue: record.issue || '',
    authors: record.authors || [],
    characters: record.characters || [],
    universe: record.universe || '',
    publicationDate: record.publicationDate || '',
    readingOrder: record.readingOrder || '',
    createdAt: record.createdAt,
    updatedAt: record.updatedAt
  };
  if (record.kind === 'infographic') {
    result.mode = record.mode || '';
    result.event = record.event || '';
    result.difficulty = record.difficulty || '';
    result.week = record.week || '';
    result.season = record.season || '';
    result.version = record.version || '1';
    result.archived = Boolean(record.archived);
    result.relatedVideoId = record.relatedVideoId || '';
  }
  if (record.kind === 'video') {
    result.duration = safeDuration(record.duration);
    result.chapters = safeChapters(record.chapters);
    result.audioTracks = Array.isArray(record.audioTracks) ? record.audioTracks.map(track => ({
      id: track.id, label: track.label, language: track.language
    })) : [];
    result.subtitles = Array.isArray(record.subtitles) ? record.subtitles.map(track => ({
      id: track.id, label: track.label, language: track.language, format: track.format
    })) : [];
    result.streamingFormat = record.streamPath
      ? (record.contentType === 'application/vnd.apple.mpegurl' ? 'hls' : 'dash')
      : 'file';
    result.streamAssets = Array.isArray(record.streamAssets) ? record.streamAssets.map(asset => ({
      id: asset.id, path: asset.path
    })) : [];
  }
  return result;
}

function canView(record, isAdmin) {
  return record && (record.visibility !== 'admins' || isAdmin);
}

async function listCatalog(bucket, url, isAdmin) {
  const requested = Number(url.searchParams.get('limit') || 40);
  const limit = Number.isInteger(requested) ? Math.min(MAX_CATALOG_PAGE, Math.max(1, requested)) : 40;
  const cursor = url.searchParams.get('cursor') || undefined;
  const kind = url.searchParams.get('kind');
  if (kind && !['comic', 'video', 'infographic'].includes(kind)) {
    return json({ error: 'invalid-kind' }, 400);
  }
  const page = await bucket.list({ prefix: 'catalog/', limit, cursor });
  const records = await Promise.all(page.objects.map(async item => {
    const object = await bucket.get(item.key);
    if (!object) return null;
    try { return await object.json(); } catch { return null; }
  }));
  const items = records.filter(record => record && canView(record, isAdmin) && (isAdmin || !record.archived) && (kind ? record.kind === kind : ['comic', 'video', 'infographic'].includes(record.kind)))
    .map(publicRecord);
  return json({ items, cursor: page.truncated ? page.cursor : null, truncated: page.truncated });
}

async function createUpload(request, env, email) {
  const body = await readJson(request);
  const kind = ['comic', 'video', 'audio', 'subtitle', 'thumbnail', 'infographic', 'stream-segment'].includes(body.kind) ? body.kind : '';
  const filename = safeText(body.filename, 240);
  const title = safeText(body.title, 160);
  const size = Number(body.size);
  const parentId = ['audio', 'subtitle', 'thumbnail', 'stream-segment'].includes(kind) ? safeText(body.parentId, 64) : '';
  const parent = parentId && validId(parentId) ? await readRecord(env.MEDIA_BUCKET, parentId) : null;
  const validParent = kind === 'thumbnail'
    ? parent && ['comic', 'video', 'infographic'].includes(parent.kind)
    : ['audio', 'subtitle', 'stream-segment'].includes(kind) ? parent && parent.kind === 'video' : true;
  const relatedVideoId = kind === 'infographic' ? safeText(body.relatedVideoId, 64) : '';
  const relatedVideo = relatedVideoId && validId(relatedVideoId) ? await readRecord(env.MEDIA_BUCKET, relatedVideoId) : null;
  const streamPath = kind === 'stream-segment'
    ? safeStreamPath(body.streamPath || filename)
    : kind === 'video' && ['m3u8', 'mpd'].includes(filename.toLowerCase().split('.').pop())
      ? safeStreamPath(body.streamPath || filename) : '';
  const visibility = parent ? parent.visibility : body.visibility === 'admins' ? 'admins' : 'group';
  if (!kind || !filename || !title || !fileKind(filename, kind) ||
      (kind === 'stream-segment' && !streamPath) ||
      (kind === 'video' && ['m3u8', 'mpd'].includes(filename.toLowerCase().split('.').pop()) && !streamPath) ||
      !Number.isSafeInteger(size) || size <= 0 || size > MAX_UPLOAD_BYTES ||
      !validParent || (relatedVideoId && (!relatedVideo || relatedVideo.kind !== 'video'))) {
    return json({ error: 'invalid-media-metadata' }, 400);
  }
  if (kind === 'video' && visibility === 'group' &&
      !videoDeliveryReady({ filename, streamPath, contentType: contentType(filename, kind) })) {
    return json({ error: 'video-not-prepared-for-publication' }, 409);
  }
  const usage = await storageUsage(env);
  const providerConfig = chooseStorageProvider(usage.providers, size, kind);
  const remainingBytes = Math.max(0, usage.limitBytes - usage.usedBytes - usage.reservedBytes);
  if (!providerConfig) {
    return json({ error: 'media-storage-quota-exceeded', remainingBytes, limitBytes: usage.limitBytes }, 507);
  }
  const provider = storageProvider(env, providerConfig.id);
  if (!provider) return json({ error: 'media-storage-provider-unavailable' }, 503);
  const id = crypto.randomUUID();
  const key = 'media/' + id + '/original';
  const record = {
    id,
    key,
    storageProvider: provider.id,
    kind,
    title,
    description: safeText(body.description, 2000),
    filename,
    contentType: contentType(filename, kind),
    size,
    language: safeText(body.language, 16) || 'und',
    collection: safeText(body.collection, 120),
    category: safeText(body.category, 80),
    series: safeText(body.series, 120),
    volume: safeText(body.volume, 32),
    issue: safeText(body.issue, 32),
    authors: safeList(body.authors),
    characters: safeList(body.characters),
    universe: safeText(body.universe, 80),
    publicationDate: safeDate(body.publicationDate),
    readingOrder: safeText(body.readingOrder, 120),
    mode: kind === 'infographic' ? safeText(body.mode, 80) : '',
    event: kind === 'infographic' ? safeText(body.event, 120) : '',
    difficulty: kind === 'infographic' ? safeText(body.difficulty, 80) : '',
    week: kind === 'infographic' ? safeText(body.week, 32) : '',
    season: kind === 'infographic' ? safeText(body.season, 80) : '',
    version: kind === 'infographic' ? safeText(body.version, 32) || '1' : '',
    archived: kind === 'infographic' ? body.archived === true : false,
    relatedVideoId: relatedVideo ? relatedVideo.id : '',
    duration: kind === 'video' ? safeDuration(body.duration) : 0,
    chapters: kind === 'video' ? safeChapters(body.chapters) : [],
    streamPath,
    streamAssets: kind === 'video' ? [] : undefined,
    visibility,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  if (parent) record.parentId = parent.id;
  const upload = await provider.createMultipartUpload(key, {
    httpMetadata: { contentType: record.contentType, contentDisposition: 'inline' }
  });
  const session = {
    id,
    key,
    uploadId: upload.uploadId,
    storageProvider: provider.id,
    ownerEmail: email,
    expectedSize: size,
    record,
    expiresAt: Date.now() + 24 * 60 * 60 * 1000
  };
  try {
    await env.MEDIA_BUCKET.put(uploadKey(id), JSON.stringify(session), {
      httpMetadata: { contentType: 'application/json; charset=utf-8' }
    });
  } catch (error) {
    await upload.abort();
    throw error;
  }
  return json({ id, uploadId: upload.uploadId, partSize: 8 * 1024 * 1024, maxPartSize: MAX_PART_BYTES }, 201);
}

async function getUploadSession(bucket, id, email) {
  const object = await bucket.get(uploadKey(id));
  if (!object) return null;
  let session;
  try { session = await object.json(); } catch { return null; }
  if (session.ownerEmail !== email || session.expiresAt <= Date.now()) return null;
  return session;
}

async function uploadPart(request, env, id, partNumber, email) {
  if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > MAX_PARTS || !request.body) {
    return json({ error: 'invalid-part' }, 400);
  }
  const length = Number(request.headers.get('Content-Length'));
  if (!Number.isSafeInteger(length) || length <= 0 || length > MAX_PART_BYTES) {
    return json({ error: 'invalid-part-size' }, 413);
  }
  const session = await getUploadSession(env.MEDIA_BUCKET, id, email);
  if (!session) return json({ error: 'upload-not-found-or-expired' }, 404);
  const provider = session.storageProvider ? storageProvider(env, session.storageProvider) : (storageProvider(env, 'r2-eu') || defaultStorageProvider(env));
  if (!provider) return json({ error: 'media-storage-provider-unavailable' }, 503);
  const upload = provider.resumeMultipartUpload(session.key, session.uploadId);
  try {
    const part = await upload.uploadPart(partNumber, request.body);
    return json({ partNumber: part.partNumber, etag: part.etag });
  } catch {
    return json({ error: 'part-upload-failed' }, 400);
  }
}

async function completeUpload(request, env, id, email) {
  const session = await getUploadSession(env.MEDIA_BUCKET, id, email);
  if (!session) return json({ error: 'upload-not-found-or-expired' }, 404);
  const provider = session.storageProvider ? storageProvider(env, session.storageProvider) : (storageProvider(env, 'r2-eu') || defaultStorageProvider(env));
  if (!provider) return json({ error: 'media-storage-provider-unavailable' }, 503);
  const targetProvider = provider;
  const body = await readJson(request, 128 * 1024);
  if (!Array.isArray(body.parts) || body.parts.length < 1 || body.parts.length > MAX_PARTS) {
    return json({ error: 'invalid-parts' }, 400);
  }
  const seen = new Set();
  const parts = [];
  for (const row of body.parts) {
    const partNumber = Number(row?.partNumber);
    const etag = safeText(row?.etag, 256);
    if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > MAX_PARTS ||
        !etag || seen.has(partNumber)) return json({ error: 'invalid-parts' }, 400);
    seen.add(partNumber);
    parts.push({ partNumber, etag });
  }
  parts.sort((a, b) => a.partNumber - b.partNumber);
  const upload = targetProvider.resumeMultipartUpload(session.key, session.uploadId);
  let object;
  try { object = await upload.complete(parts); }
  catch { return json({ error: 'upload-completion-failed' }, 400); }
  if (object.size !== session.expectedSize) {
    await targetProvider.delete(session.key);
    await env.MEDIA_BUCKET.delete(uploadKey(id));
    return json({ error: 'uploaded-size-mismatch' }, 400);
  }
  session.record.size = object.size;
  session.record.etag = object.httpEtag;
  session.record.updatedAt = new Date().toISOString();
  try {
    session.record.storageProvider = session.storageProvider || provider.id;
    await writeRecord(env.MEDIA_BUCKET, session.record);
    if (session.record.parentId) {
      const parent = await readRecord(env.MEDIA_BUCKET, session.record.parentId);
      if (!parent) throw new Error('parent-media-missing');
      if (session.record.kind === 'thumbnail') {
        if (!['comic', 'video', 'infographic'].includes(parent.kind)) throw new Error('parent-media-missing');
        const previousId = parent.thumbnailId;
        parent.thumbnailId = session.record.id;
        parent.updatedAt = new Date().toISOString();
        await writeRecord(env.MEDIA_BUCKET, parent);
        if (previousId && previousId !== session.record.id) {
          const previous = await readRecord(env.MEDIA_BUCKET, previousId);
          if (previous) await deleteMedia(env, previous);
        }
      } else {
        if (parent.kind !== 'video') throw new Error('parent-video-missing');
        if (session.record.kind === 'stream-segment') {
          const previous = (Array.isArray(parent.streamAssets) ? parent.streamAssets : [])
            .find(asset => asset.path === session.record.streamPath && asset.id !== session.record.id);
          parent.streamAssets = (Array.isArray(parent.streamAssets) ? parent.streamAssets : [])
            .filter(asset => asset.path !== session.record.streamPath && asset.id !== session.record.id)
            .concat({ id: session.record.id, path: session.record.streamPath });
          parent.updatedAt = new Date().toISOString();
          await writeRecord(env.MEDIA_BUCKET, parent);
          if (previous) {
            const oldAsset = await readRecord(env.MEDIA_BUCKET, previous.id);
            if (oldAsset) await deleteMedia(env, oldAsset);
          }
        } else {
          const field = session.record.kind === 'audio' ? 'audioTracks' : 'subtitles';
          const tracks = Array.isArray(parent[field]) ? parent[field] : [];
          parent[field] = tracks.filter(track => track.id !== session.record.id).concat({
            id: session.record.id,
            label: session.record.title,
            language: session.record.language,
            format: session.record.kind === 'subtitle' ? 'vtt' : undefined
          });
          parent.updatedAt = new Date().toISOString();
          await writeRecord(env.MEDIA_BUCKET, parent);
        }
      }
    }
    await env.MEDIA_BUCKET.delete(uploadKey(id));
  } catch {
    await targetProvider.delete(session.key);
    await env.MEDIA_BUCKET.delete(recordStorageKey(session.record));
    if (session.record.kind === 'stream-segment') await env.MEDIA_BUCKET.delete(recordKey(session.record.id));
    await env.MEDIA_BUCKET.delete(uploadKey(id));
    return json({ error: 'catalog-write-failed' }, 503);
  }
  return json({ item: publicRecord(session.record) }, 201);
}

async function abortUpload(env, id, email) {
  const session = await getUploadSession(env.MEDIA_BUCKET, id, email);
  if (!session) return json({ error: 'upload-not-found-or-expired' }, 404);
  const provider = session.storageProvider ? storageProvider(env, session.storageProvider) : (storageProvider(env, 'r2-eu') || defaultStorageProvider(env));
  if (provider) {
    try { await provider.resumeMultipartUpload(session.key, session.uploadId).abort(); } catch {}
  }
  await env.MEDIA_BUCKET.delete(uploadKey(id));
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'private, no-store' } });
}

function remoteArchive(bucket, key, size) {
  return {
    size,
    slice(start, end) {
      const offset = Math.max(0, Math.floor(start));
      const length = Math.max(0, Math.min(size, Math.floor(end)) - offset);
      return {
        async arrayBuffer() {
          if (!length) return new ArrayBuffer(0);
          const object = await bucket.get(key, { range: { offset, length } });
          if (!object) throw new Error('archive-range-missing');
          return object.arrayBuffer();
        }
      };
    }
  };
}

async function comicIndex(env, record) {
  if (record.kind !== 'comic' || !/\.(cbz|zip)$/i.test(record.filename)) {
    return json({ error: 'cbz-index-unavailable' }, 415);
  }
  try {
    const provider = record.storageProvider ? storageProvider(env, record.storageProvider) : (storageProvider(env, 'r2-eu') || defaultStorageProvider(env));
    if (!provider) return json({ error: 'media-storage-provider-unavailable' }, 503);
    const pages = await inspectZipFile(remoteArchive(provider, record.key, record.size));
    return json({ id: record.id, title: record.title, pages });
  } catch {
    return json({ error: 'cbz-index-invalid' }, 422);
  }
}

function resolveManifestReference(record, reference) {
  const clean = String(reference || '').trim();
  if (!clean || /^[a-z][a-z0-9+.-]*:/i.test(clean) || clean.startsWith('//') || clean.startsWith('#')) return '';
  const suffixAt = clean.search(/[?#]/);
  const pathname = suffixAt < 0 ? clean : clean.slice(0, suffixAt);
  const suffix = suffixAt < 0 ? '' : clean.slice(suffixAt);
  const trailingSlash = pathname.endsWith('/');
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { decoded = pathname; }
  const base = String(record.streamPath || '').split('/').slice(0, -1);
  const parts = decoded.startsWith('/') ? [] : base;
  for (const segment of decoded.split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') {
      if (!parts.length) return '';
      parts.pop();
    } else parts.push(segment);
  }
  const path = safeStreamPath(parts.join('/'));
  if (!path) return '';
  const encoded = path.split('/').map(part => encodeURIComponent(part).replace(/%24/gi, String.fromCharCode(36))).join('/');
  return '/api/media/' + encodeURIComponent(record.parentId || record.id) + '/stream/' + encoded + (trailingSlash ? '/' : '') + suffix;
}

async function adaptiveManifest(request, env, record) {
  const provider = record.storageProvider ? storageProvider(env, record.storageProvider) : (storageProvider(env, 'r2-eu') || defaultStorageProvider(env));
  if (!provider) return new Response('Media storage unavailable', { status: 503, headers: { 'Cache-Control': 'private, no-store' } });
  const object = await provider.get(record.key);
  if (!object) return new Response('Not found', { status: 404 });
  let body;
  try { body = await object.text(); } catch { return new Response('Manifest unavailable', { status: 422 }); }
  if (record.contentType === 'application/vnd.apple.mpegurl') {
    body = body.split(/\r?\n/).map(line => {
      if (!line.trim()) return line;
      if (line.trim().startsWith('#')) {
        return line.replace(/URI=(["'])(.*?)\1/g, (all, quote, uri) => {
          const routed = resolveManifestReference(record, uri);
          return routed ? 'URI=' + quote + routed + quote : all;
        });
      }
      const routed = resolveManifestReference(record, line.trim());
      return routed ? line.replace(line.trim(), routed) : line;
    }).join('\n');
  } else {
    body = body.replace(/((?:media|initialization|sourceURL)\s*=\s*)(["'])(.*?)\2/gi,
      (all, prefix, quote, uri) => {
        const routed = resolveManifestReference(record, uri);
        return routed ? prefix + quote + routed + quote : all;
      }).replace(/(<BaseURL\b[^>]*>)([^<]+)(<\/BaseURL>)/gi,
      (all, open, uri, close) => {
        const routed = resolveManifestReference(record, uri);
        return routed ? open + routed + close : all;
      });
  }
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('Content-Type', record.contentType);
  headers.set('Content-Disposition', 'inline');
  headers.set('Cache-Control', 'private, no-store');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Accept-Ranges', 'none');
  if (request.method === 'HEAD') return new Response(null, { headers });
  return new Response(body, { headers });
}

async function streamAsset(request, env, parent, encodedPath) {
  let path;
  try { path = encodedPath.split('/').map(decodeURIComponent).join('/'); } catch { return new Response('Not found', { status: 404 }); }
  path = safeStreamPath(path);
  if (!path) return new Response('Not found', { status: 404 });
  const entry = (Array.isArray(parent.streamAssets) ? parent.streamAssets : []).find(asset => asset.path === path);
  if (!entry || !validId(entry.id)) return new Response('Not found', { status: 404 });
  const record = await readRecord(env.MEDIA_BUCKET, entry.id);
  if (!record || record.kind !== 'stream-segment' || record.parentId !== parent.id) {
    return new Response('Not found', { status: 404 });
  }
  return mediaObject(request, env, record);
}

async function mediaObject(request, env, record) {
  if (record.streamPath && (record.kind === 'video' || (record.kind === 'stream-segment' && (record.contentType === 'application/vnd.apple.mpegurl' || record.contentType === 'application/dash+xml')))) return adaptiveManifest(request, env, record);
  const range = request.headers.has('If-Range') ? undefined : request.headers;
  const provider = record.storageProvider ? storageProvider(env, record.storageProvider) : (storageProvider(env, 'r2-eu') || defaultStorageProvider(env));
  if (!provider) return new Response('Media storage unavailable', { status: 503, headers: { 'Cache-Control': 'private, no-store' } });
  let object;
  try {
    object = request.method === 'HEAD'
      ? await provider.head(record.key)
      : await provider.get(record.key, range ? { range } : undefined);
  }
  catch (error) {
    if (error instanceof Error && error.message.endsWith('(10039)')) {
      const head = await provider.head(record.key);
      if (!head) return new Response('Not found', { status: 404 });
      return new Response('Range not satisfiable', {
        status: 416,
        headers: { 'Content-Range': 'bytes */' + head.size, 'Cache-Control': 'private, no-store' }
      });
    }
    throw error;
  }
  if (!object) return new Response('Not found', { status: 404 });
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('Content-Type', record.contentType || 'application/octet-stream');
  headers.set('Content-Disposition', 'inline');
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Cache-Control', 'private, no-store');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('ETag', object.httpEtag);
  const byteRange = object.range;
  if (byteRange && typeof byteRange.offset === 'number' &&
      typeof byteRange.length === 'number' && byteRange.length > 0 && byteRange.length < object.size) {
    headers.set('Content-Range', 'bytes ' + byteRange.offset + '-' +
      (byteRange.offset + byteRange.length - 1) + '/' + object.size);
    if (request.method === 'HEAD') return new Response(null, { status: 206, headers });
    return new Response(object.body, { status: 206, headers });
  }
  headers.set('Content-Length', String(object.size));
  if (request.method === 'HEAD') return new Response(null, { headers });
  return new Response(object.body, { headers });
}

async function canViewMedia(bucket, record, isAdmin) {
  if (!canView(record, isAdmin) || (record.kind === 'infographic' && record.archived && !isAdmin)) return false;
  if (!record.parentId) return true;
  const parent = await readRecord(bucket, record.parentId);
  return Boolean(parent && ['video', 'comic', 'infographic'].includes(parent.kind) && canView(parent, isAdmin) && !(parent.kind === 'infographic' && parent.archived && !isAdmin));
}

async function syncAssetVisibility(bucket, record) {
  const tracks = [...(record.audioTracks || []), ...(record.subtitles || []), ...(record.streamAssets || []), ...(record.thumbnailId ? [{ id: record.thumbnailId }] : [])];
  for (const track of tracks) {
    const asset = await readRecord(bucket, track.id);
    if (!asset) continue;
    asset.visibility = record.visibility;
    asset.updatedAt = new Date().toISOString();
    await writeRecord(bucket, asset);
    if (asset.kind === 'stream-segment' && asset.__recordKey === recordKey(asset.id)) {
      await bucket.delete(recordKey(asset.id));
    }
  }
}

async function deleteMedia(env, record) {
  const catalogBucket = env.MEDIA_BUCKET;
  const providerFor = item => item?.storageProvider
    ? storageProvider(env, item.storageProvider)
    : (storageProvider(env, 'r2-eu') || defaultStorageProvider(env));
  if (record.kind === 'video' || record.kind === 'comic' || record.kind === 'infographic') {
    const childIds = record.kind === 'video' ? [...(record.audioTracks || []), ...(record.subtitles || []), ...(record.streamAssets || [])].map(track => track.id) : [];
    if (record.thumbnailId) childIds.push(record.thumbnailId);
    for (const childId of childIds) {
      const asset = await readRecord(catalogBucket, childId);
      if (asset) {
        const childProvider = providerFor(asset);
        if (!childProvider) throw new Error('media-storage-provider-unavailable');
        await childProvider.delete(asset.key);
      }
      await catalogBucket.delete(recordStorageKey(asset || { id: childId, kind: 'stream-segment' }));
      if (asset?.kind === 'stream-segment') await catalogBucket.delete(recordKey(childId));
    }
  }
  if (record.parentId) {
    const parent = await readRecord(catalogBucket, record.parentId);
    if (parent) {
      parent.audioTracks = (parent.audioTracks || []).filter(track => track.id !== record.id);
      parent.subtitles = (parent.subtitles || []).filter(track => track.id !== record.id);
      parent.streamAssets = (parent.streamAssets || []).filter(asset => asset.id !== record.id);
      if (parent.thumbnailId === record.id) parent.thumbnailId = '';
      parent.updatedAt = new Date().toISOString();
      await writeRecord(catalogBucket, parent);
    }
  }
  const provider = providerFor(record);
  if (!provider) throw new Error('media-storage-provider-unavailable');
  await provider.delete(record.key);
  if (record.sourceKey && record.sourceKey !== record.key) await provider.delete(record.sourceKey);
  await catalogBucket.delete(recordStorageKey(record));
  if (record.kind === 'stream-segment') await catalogBucket.delete(recordKey(record.id));
}

export function createMediaWorker({ verifyIdentity = verifiedAccessIdentity } = {}) {
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      const isApi = url.pathname.startsWith('/api/');
      let email;
      try { email = await verifyIdentity(request, env); } catch { email = null; }
      if (!email) return isApi ? json({ error: 'authentication-required' }, 401) :
        new Response('Authentication required', { status: 401, headers: { 'Cache-Control': 'private, no-store' } });
      email = String(email).trim().toLowerCase();
      const isAdmin = adminEmails(env).has(email);
      let decodedPath = url.pathname;
      try { decodedPath = decodeURIComponent(url.pathname); } catch {}
      const isAdminAsset = decodedPath.split('/').some(segment => segment.toLowerCase() === 'admin');

      if (!isApi) {
        if (isAdminAsset && !isAdmin) {
          return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
        }
        if ((request.method === 'GET' || request.method === 'HEAD') && env.ASSETS) return env.ASSETS.fetch(request);
        return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
      }
      if (request.method === 'GET' && url.pathname === '/api/health') {
        return json({ service: 'losp-media', status: 'ready', apiVersion: 1 });
      }
      if (request.method === 'GET' && url.pathname === '/api/catalog') {
        return listCatalog(env.MEDIA_BUCKET, url, isAdmin);
      }
      if (request.method === 'GET' && url.pathname === '/api/user/video-state') {
        return json(await readProfileVideoState(env, email, isAdmin));
      }
      if (request.method === 'PUT' && url.pathname === '/api/user/video-state') {
        const body = await readJson(request, 65536);
        return json(await writeProfileVideoState(env, email, isAdmin, body));
      }
      if (request.method === 'GET' && url.pathname === '/api/admin/portal/config') {
        if (!isAdmin) return json({ error: 'admin-required' }, 403);
        return json(await readPortalConfig(env));
      }
      if (request.method === 'GET' && url.pathname === '/api/portal/config') {
        return json(portalConfigForUser(await readPortalConfig(env), isAdmin));
      }
      if (request.method === 'PUT' && url.pathname === '/api/admin/portal/config') {
        if (!isAdmin) return json({ error: 'admin-required' }, 403);
        let body;
        try { body = await readJson(request, MAX_PORTAL_CONFIG_BYTES); }
        catch (error) { return json({ error: error.message || 'invalid-config' }, error.status || 400); }
        const config = sanitizePortalConfig(body);
        await env.MEDIA_BUCKET.put('portal/config.json', JSON.stringify(config), {
          httpMetadata: { contentType: 'application/json; charset=utf-8', cacheControl: 'private, no-store' }
        });
        return json(config);
      }
      if (url.pathname === '/api/infographics/me/state' && (request.method === 'GET' || request.method === 'PUT')) {
        const key = await infographicUserStateKey(email);
        if (request.method === 'GET') {
          const object = await env.MEDIA_BUCKET.get(key);
          if (!object) return json({ state: { version: 1, favorites: [] } });
          try { return json({ state: await sanitizeInfographicUserState(env.MEDIA_BUCKET, await object.json(), isAdmin) }); }
          catch { return json({ state: { version: 1, favorites: [] } }); }
        }
        let body;
        try { body = await readJson(request, MAX_INFOGRAPHIC_USER_STATE_BYTES); }
        catch (error) { return json({ error: error.message || 'invalid-state' }, error.status || 400); }
        if (!body || !body.state || typeof body.state !== 'object' || Array.isArray(body.state)) {
          return json({ error: 'invalid-infographic-state' }, 400);
        }
        const state = await sanitizeInfographicUserState(env.MEDIA_BUCKET, body.state, isAdmin);
        await env.MEDIA_BUCKET.put(key, JSON.stringify(state), {
          httpMetadata: { contentType: 'application/json; charset=utf-8', cacheControl: 'private, no-store' }
        });
        return json({ state });
      }
      if (url.pathname === '/api/comics/me/state' && (request.method === 'GET' || request.method === 'PUT')) {
        const key = await comicUserStateKey(email);
        if (request.method === 'GET') {
          const object = await env.MEDIA_BUCKET.get(key);
          if (!object) return json({ state: { version: 1, favorites: [], progress: {}, bookmarks: {} } });
          try {
            const saved = await object.json();
            return json({ state: await sanitizeComicUserState(env.MEDIA_BUCKET, saved, isAdmin) });
          } catch {
            return json({ state: { version: 1, favorites: [], progress: {}, bookmarks: {} } });
          }
        }
        let body;
        try { body = await readJson(request, MAX_COMIC_USER_STATE_BYTES); }
        catch (error) { return json({ error: error.message || 'invalid-state' }, error.status || 400); }
        if (!body || !body.state || typeof body.state !== 'object' || Array.isArray(body.state)) {
          return json({ error: 'invalid-comic-state' }, 400);
        }
        const state = await sanitizeComicUserState(env.MEDIA_BUCKET, body.state, isAdmin);
        await env.MEDIA_BUCKET.put(key, JSON.stringify(state), {
          httpMetadata: { contentType: 'application/json; charset=utf-8', cacheControl: 'private, no-store' }
        });
        return json({ state });
      }
      if (request.method === 'GET' && url.pathname === '/api/admin/storage') {
        if (!isAdmin) return json({ error: 'admin-required' }, 403);
        return json(await storageUsage(env));
      }
      const comicIndexMatch = url.pathname.match(/^\/api\/comics\/([a-f0-9-]{36})\/index$/i);
      if (comicIndexMatch && request.method === 'GET') {
        const record = await readRecord(env.MEDIA_BUCKET, comicIndexMatch[1]);
        if (!canView(record, isAdmin)) return json({ error: 'media-not-found' }, 404);
        return comicIndex(env, record);
      }
      const streamPrefix = '/api/media/';
      const streamMarker = '/stream/';
      const streamIndex = url.pathname.indexOf(streamMarker, streamPrefix.length);
      if (url.pathname.startsWith(streamPrefix) && streamIndex > streamPrefix.length &&
          (request.method === 'GET' || request.method === 'HEAD')) {
        const parentId = url.pathname.slice(streamPrefix.length, streamIndex);
        const streamPath = url.pathname.slice(streamIndex + streamMarker.length);
        if (validId(parentId) && streamPath) {
          const parent = await readRecord(env.MEDIA_BUCKET, parentId);
          if (!await canViewMedia(env.MEDIA_BUCKET, parent, isAdmin) || parent.kind !== 'video') {
            return json({ error: 'media-not-found' }, 404);
          }
          return streamAsset(request, env, parent, streamPath);
        }
      }
      const mediaMatch = url.pathname.match(/^\/api\/media\/([a-f0-9-]{36})$/i);
      if (mediaMatch && (request.method === 'GET' || request.method === 'HEAD')) {
        const record = await readRecord(env.MEDIA_BUCKET, mediaMatch[1]);
        if (!await canViewMedia(env.MEDIA_BUCKET, record, isAdmin)) return json({ error: 'media-not-found' }, 404);
        return mediaObject(request, env, record);
      }
      if (url.pathname === '/api/admin/uploads' && request.method === 'POST') {
        if (!isAdmin) return json({ error: 'admin-required' }, 403);
        return createUpload(request, env, email);
      }
      const partMatch = url.pathname.match(/^\/api\/admin\/uploads\/([a-f0-9-]{36})\/parts\/([0-9]+)$/i);
      if (partMatch && request.method === 'PUT') {
        if (!isAdmin) return json({ error: 'admin-required' }, 403);
        return uploadPart(request, env, partMatch[1], Number(partMatch[2]), email);
      }
      const completeMatch = url.pathname.match(/^\/api\/admin\/uploads\/([a-f0-9-]{36})\/complete$/i);
      if (completeMatch && request.method === 'POST') {
        if (!isAdmin) return json({ error: 'admin-required' }, 403);
        return completeUpload(request, env, completeMatch[1], email);
      }
      const abortMatch = url.pathname.match(/^\/api\/admin\/uploads\/([a-f0-9-]{36})$/i);
      if (abortMatch && request.method === 'DELETE') {
        if (!isAdmin) return json({ error: 'admin-required' }, 403);
        return abortUpload(env, abortMatch[1], email);
      }
      const adminMediaMatch = url.pathname.match(/^\/api\/admin\/media\/([a-f0-9-]{36})$/i);
      if (adminMediaMatch && (request.method === 'PATCH' || request.method === 'DELETE')) {
        if (!isAdmin) return json({ error: 'admin-required' }, 403);
        const record = await readRecord(env.MEDIA_BUCKET, adminMediaMatch[1]);
        if (!record) return json({ error: 'media-not-found' }, 404);
        if (request.method === 'DELETE') {
          await deleteMedia(env, record);
          return new Response(null, { status: 204, headers: { 'Cache-Control': 'private, no-store' } });
        }
        const body = await readJson(request);
        if (body.title !== undefined) record.title = safeText(body.title, 160);
        if (body.description !== undefined) record.description = safeText(body.description, 2000);
        if (body.language !== undefined) record.language = safeText(body.language, 16) || 'und';
        if (body.collection !== undefined) record.collection = safeText(body.collection, 120);
        if (body.category !== undefined) record.category = safeText(body.category, 80);
        if (body.series !== undefined) record.series = safeText(body.series, 120);
        if (body.volume !== undefined) record.volume = safeText(body.volume, 32);
        if (body.issue !== undefined) record.issue = safeText(body.issue, 32);
        if (body.authors !== undefined) record.authors = safeList(body.authors);
        if (body.characters !== undefined) record.characters = safeList(body.characters);
        if (body.universe !== undefined) record.universe = safeText(body.universe, 80);
        if (body.publicationDate !== undefined) record.publicationDate = safeDate(body.publicationDate);
        if (body.readingOrder !== undefined) record.readingOrder = safeText(body.readingOrder, 120);
        if (body.mode !== undefined && record.kind === 'infographic') record.mode = safeText(body.mode, 80);
        if (body.event !== undefined && record.kind === 'infographic') record.event = safeText(body.event, 120);
        if (body.difficulty !== undefined && record.kind === 'infographic') record.difficulty = safeText(body.difficulty, 80);
        if (body.week !== undefined && record.kind === 'infographic') record.week = safeText(body.week, 32);
        if (body.season !== undefined && record.kind === 'infographic') record.season = safeText(body.season, 80);
        if (body.version !== undefined && record.kind === 'infographic') record.version = safeText(body.version, 32) || '1';
        if (body.archived !== undefined && record.kind === 'infographic') record.archived = body.archived === true;
        if (body.relatedVideoId !== undefined && record.kind === 'infographic') {
          const relatedVideoId = safeText(body.relatedVideoId, 64);
          const relatedVideo = relatedVideoId && validId(relatedVideoId) ? await readRecord(env.MEDIA_BUCKET, relatedVideoId) : null;
          if (relatedVideoId && (!relatedVideo || relatedVideo.kind !== 'video')) return json({ error: 'related-video-not-found' }, 400);
          record.relatedVideoId = relatedVideo ? relatedVideo.id : '';
        }
        if (body.duration !== undefined && record.kind === 'video') record.duration = safeDuration(body.duration);
        if (body.chapters !== undefined && record.kind === 'video') record.chapters = safeChapters(body.chapters);
        if (body.visibility !== undefined) {
          const nextVisibility = body.visibility === 'admins' ? 'admins' : 'group';
          if (record.kind === 'video' && nextVisibility === 'group' &&
              record.visibility !== 'group' && !videoDeliveryReady(record)) {
            return json({ error: 'video-not-prepared-for-publication' }, 409);
          }
          record.visibility = nextVisibility;
        }
        if (!record.title) return json({ error: 'title-required' }, 400);
        record.updatedAt = new Date().toISOString();
        await writeRecord(env.MEDIA_BUCKET, record);
        if (record.kind === 'video') await syncAssetVisibility(env.MEDIA_BUCKET, record);
        return json({ item: publicRecord(record) });
      }
      return json({ error: 'not-found' }, 404);
    }
  };
}

export default createMediaWorker();
