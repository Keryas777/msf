import test from 'node:test';
import assert from 'node:assert/strict';
import { createMediaWorker } from '../workers/losp-media/worker.js';

const owner = 'owner@example.test';
const viewer = 'viewer@example.test';

function r2Object(record, bodyBytes = record.bytes) {
  const bytes = bodyBytes || new Uint8Array();
  return {
    key: record.key,
    size: record.bytes?.length ?? record.size ?? bytes.length,
    httpEtag: record.etag || '"test-etag"',
    httpMetadata: record.httpMetadata || {},
    customMetadata: record.customMetadata || {},
    range: record.range,
    body: new Blob([bytes]).stream(),
    writeHttpMetadata(headers) {
      if (this.httpMetadata.contentType) headers.set('Content-Type', this.httpMetadata.contentType);
      if (this.httpMetadata.cacheControl) headers.set('Cache-Control', this.httpMetadata.cacheControl);
    },
    async arrayBuffer() { return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength); },
    async json() { return JSON.parse(new TextDecoder().decode(bytes)); }
  };
}

class FakeBucket {
  constructor() {
    this.objects = new Map();
    this.uploads = new Map();
    this.nextUpload = 0;
    this.rangeReads = [];
  }
  async put(key, value, options = {}) {
    const bytes = value instanceof Uint8Array ? value : new TextEncoder().encode(String(value));
    const record = { key, bytes, size: bytes.length, httpMetadata: options.httpMetadata || {}, customMetadata: options.customMetadata || {} };
    this.objects.set(key, record);
    return r2Object(record);
  }
  async get(key, options = {}) {
    const record = this.objects.get(key);
    if (!record) return null;
    const rangeHeaders = options.range instanceof Headers ? options.range : null;
    if (options.range && typeof options.range.offset === 'number' && typeof options.range.length === 'number') {
      const start = options.range.offset;
      const bytes = record.bytes.slice(start, start + options.range.length);
      this.rangeReads.push({ key, offset: start, length: bytes.length });
      if (!bytes.length) throw new Error('invalid range (10039)');
      return { ...r2Object(record, bytes), range: { offset: start, length: bytes.length } };
    }
    if (rangeHeaders?.has('Range')) {
      const match = rangeHeaders.get('Range').match(/^bytes=(\d+)-(\d*)$/);
      if (match) {
        const start = Number(match[1]);
        const end = match[2] ? Math.min(Number(match[2]), record.bytes.length - 1) : record.bytes.length - 1;
        if (start >= record.bytes.length || end < start) throw new Error('invalid range (10039)');
        const bytes = record.bytes.slice(start, end + 1);
        return { ...r2Object(record, bytes), range: { offset: start, length: bytes.length } };
      }
    }
    return r2Object(record);
  }
  async head(key) {
    const record = this.objects.get(key);
    return record ? r2Object(record) : null;
  }
  async list({ prefix = '', limit = 100, cursor } = {}) {
    const keys = [...this.objects.keys()].filter(key => key.startsWith(prefix)).sort();
    const start = cursor ? Number(cursor) : 0;
    const selected = keys.slice(start, start + limit);
    const truncated = start + limit < keys.length;
    return {
      objects: selected.map(key => {
        const record = this.objects.get(key);
        return { key, size: record.size, uploaded: new Date(0), httpMetadata: record.httpMetadata, customMetadata: record.customMetadata };
      }),
      truncated,
      cursor: truncated ? String(start + limit) : undefined
    };
  }
  async delete(key) { this.objects.delete(key); }
  async createMultipartUpload(key, options = {}) {
    const bucket = this;
    const uploadId = 'upload-' + (++this.nextUpload);
    this.uploads.set(uploadId, { key, options, parts: new Map() });
    return {
      key,
      uploadId,
      async abort() { bucket.uploads.delete(uploadId); }
    };
  }
  resumeMultipartUpload(key, uploadId) {
    const bucket = this;
    const row = this.uploads.get(uploadId);
    if (!row || row.key !== key) throw new Error('upload missing');
    return {
      key,
      uploadId,
      async uploadPart(partNumber, body) {
        const bytes = new Uint8Array(await new Response(body).arrayBuffer());
        row.parts.set(partNumber, bytes);
        return { partNumber, etag: 'etag-' + partNumber };
      },
      async complete(parts) {
        const ordered = parts.map(part => row.parts.get(part.partNumber));
        if (ordered.some(part => !part)) throw new Error('missing part');
        const bytes = new Uint8Array(ordered.reduce((size, part) => size + part.length, 0));
        let offset = 0;
        for (const part of ordered) { bytes.set(part, offset); offset += part.length; }
        const record = {
          key,
          bytes,
          size: bytes.length,
          etag: '"completed"',
          httpMetadata: row.options.httpMetadata || {},
          customMetadata: row.options.customMetadata || {}
        };
        bucket.objects.set(key, record);
        bucket.uploads.delete(uploadId);
        return r2Object(record);
      },
      async abort() { bucket.uploads.delete(uploadId); }
    };
  }
}

function zipOneImage() {
  const name = Buffer.from('Page 1.jpg');
  const payload = Buffer.alloc(70 * 1024, 7);
  const local = Buffer.alloc(30 + name.length + payload.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt32LE(payload.length, 18);
  local.writeUInt32LE(payload.length, 22);
  local.writeUInt16LE(name.length, 26);
  name.copy(local, 30);
  payload.copy(local, 30 + name.length);
  const central = Buffer.alloc(46 + name.length);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt32LE(payload.length, 20);
  central.writeUInt32LE(payload.length, 24);
  central.writeUInt16LE(name.length, 28);
  name.copy(central, 46);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(local.length, 16);
  return Buffer.concat([local, central, end]);
}

function harness({ identity = owner } = {}) {
  const bucket = new FakeBucket();
  const worker = createMediaWorker({ verifyIdentity: async () => identity });
  const env = { MEDIA_BUCKET: bucket, MEDIA_ADMIN_EMAILS: owner + ',', ASSETS: { fetch: async () => new Response('app') } };
  const call = (path, init = {}) => worker.fetch(new Request('https://media.example' + path, init), env);
  return { bucket, call };
}

function sharedHarness() {
  const bucket = new FakeBucket();
  const env = { MEDIA_BUCKET: bucket, MEDIA_ADMIN_EMAILS: owner + ',', ASSETS: { fetch: async () => new Response('app') } };
  const createCall = identity => {
    const worker = createMediaWorker({ verifyIdentity: async () => identity });
    return (path, init = {}) => worker.fetch(new Request('https://media.example' + path, init), env);
  };
  return {
    bucket,
    admin: { call: createCall(owner) },
    member: { call: createCall(viewer) }
  };
}

test('requests without a verified Cloudflare Access identity are rejected', async () => {
  const bucket = new FakeBucket();
  const worker = createMediaWorker({ verifyIdentity: async () => null });
  const response = await worker.fetch(new Request('https://media.example/api/catalog'), { MEDIA_BUCKET: bucket });
  assert.equal(response.status, 401);
});

test('viewers can read the group catalog but cannot create uploads', async () => {
  const { call } = harness({ identity: viewer });
  const catalog = await call('/api/catalog');
  assert.equal(catalog.status, 200);
  const upload = await call('/api/admin/uploads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'video', filename: 'guide.mp4', title: 'Guide', size: 12 })
  });
  assert.equal(upload.status, 403);
});

test('video viewing state is isolated by Access identity and filters private media', async () => {
  const bucket = new FakeBucket();
  const env = { MEDIA_BUCKET: bucket, MEDIA_ADMIN_EMAILS: owner };
  const publicId = '12345678-1234-1234-1234-123456789abc';
  const privateId = '22345678-1234-1234-1234-123456789abc';
  await bucket.put('catalog/' + publicId + '.json', JSON.stringify({
    id: publicId, kind: 'video', title: 'Published', visibility: 'group'
  }));
  await bucket.put('catalog/' + privateId + '.json', JSON.stringify({
    id: privateId, kind: 'video', title: 'Draft', visibility: 'admins'
  }));
  const viewerWorker = createMediaWorker({ verifyIdentity: async () => viewer });
  const viewerCall = (path, init = {}) => viewerWorker.fetch(new Request('https://media.example' + path, init), env);
  const saved = await viewerCall('/api/user/video-state', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      favorites: [publicId, privateId],
      history: [privateId, publicId],
      progress: { [publicId]: { seconds: 42, updatedAt: 100 }, [privateId]: { seconds: 18, updatedAt: 100 } }
    })
  });
  assert.equal(saved.status, 200);
  const state = await saved.json();
  assert.deepEqual(state.favorites, [publicId]);
  assert.deepEqual(state.history, [publicId]);
  assert.deepEqual(Object.keys(state.progress), [publicId]);
  const viewerRead = await (await viewerCall('/api/user/video-state')).json();
  assert.deepEqual(viewerRead.favorites, [publicId]);

  const ownerWorker = createMediaWorker({ verifyIdentity: async () => owner });
  const ownerCall = (path, init = {}) => ownerWorker.fetch(new Request('https://media.example' + path, init), env);
  const ownerState = await (await ownerCall('/api/user/video-state')).json();
  assert.deepEqual(ownerState.favorites, []);
  assert.deepEqual(ownerState.history, []);
  assert.deepEqual(ownerState.progress, {});
});

test('owner can complete a multipart upload and video supports byte-range playback', async () => {
  const { call } = harness();
  const created = await call('/api/admin/uploads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      kind: 'video',
      filename: 'guide.mp4',
      title: 'Guide de test',
      description: 'Présentation',
      language: 'fr',
      contentType: 'video/mp4',
      visibility: 'group',
      chapters: [{ time: 12, label: 'Combat' }, { time: 0, label: 'Introduction' }],
      duration: 93,
      size: 6
    })
  });
  assert.equal(created.status, 201);
  const { id } = await created.json();
  const part = await call('/api/admin/uploads/' + id + '/parts/1', {
    method: 'PUT',
    headers: { 'Content-Length': '6' },
    body: 'abcdef'
  });
  assert.equal(part.status, 200);
  const { etag } = await part.json();
  const completed = await call('/api/admin/uploads/' + id + '/complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ parts: [{ partNumber: 1, etag }] })
  });
  const completedText = await completed.text();
  assert.equal(completed.status, 201, completedText);
  const media = await call('/api/media/' + id, { headers: { Range: 'bytes=1-3' } });
  assert.equal(media.status, 206);
  assert.equal(media.headers.get('Content-Range'), 'bytes 1-3/6');
  assert.equal(await media.text(), 'bcd');
  assert.equal(media.headers.get('Content-Type'), 'video/mp4');
  const catalogResponse = await call('/api/catalog?kind=video');
  const catalog = await catalogResponse.json();
  assert.deepEqual(catalog.items[0].chapters, [{ time: 0, label: 'Introduction' }, { time: 12, label: 'Combat' }]);
  assert.equal(catalog.items[0].duration, 93);
});

test('reports storage usage and rejects uploads above the free-capacity guard', async () => {
  const { bucket, call } = harness();
  const usageResponse = await call('/api/admin/storage');
  assert.equal(usageResponse.status, 200);
  const usage = await usageResponse.json();
  assert.equal(usage.usedBytes, 0);
  assert.equal(usage.reservedBytes, 0);
  assert.equal(usage.limitBytes, 3900000000);
  assert.deepEqual(usage.providers.map(provider => ({
    id: provider.id,
    name: provider.name,
    driver: provider.driver,
    quotaBytes: provider.quotaBytes,
    maxFileBytes: provider.maxFileBytes,
    freeOnly: provider.freeOnly,
    enabled: provider.enabled,
    connected: provider.connected,
    usedBytes: provider.usedBytes,
    reservedBytes: provider.reservedBytes,
    availableBytes: provider.availableBytes,
    status: provider.status,
    supportsRange: provider.supportsRange,
    supportsResumableUpload: provider.supportsResumableUpload
  })), [{
    id: 'r2-eu',
    name: 'Cloudflare R2 · Europe',
    driver: 'r2',
    quotaBytes: 3900000000,
    maxFileBytes: 3900000000,
    freeOnly: true,
    enabled: true,
    connected: true,
    usedBytes: 0,
    reservedBytes: 0,
    availableBytes: 3900000000,
    status: 'connected',
    supportsRange: true,
    supportsResumableUpload: true
  }]);
  bucket.objects.set('media/existing/original', {
    key: 'media/existing/original',
    size: 3900000000,
    bytes: new Uint8Array()
  });
  const denied = await call('/api/admin/uploads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'video', filename: 'guide.mp4', title: 'Guide', size: 1 })
  });
  assert.equal(denied.status, 507);
  assert.equal((await denied.json()).error, 'media-storage-quota-exceeded');
  const viewerCall = createMediaWorker({ verifyIdentity: async () => viewer });
  const privateUsage = await viewerCall.fetch(new Request('https://media.example/api/admin/storage'), {
    MEDIA_BUCKET: bucket,
    MEDIA_ADMIN_EMAILS: owner
  });
  assert.equal(privateUsage.status, 403);
});

test('allocates uploads to the connected provider with the most free capacity', async () => {
  const primary = new FakeBucket();
  const secondary = new FakeBucket();
  primary.objects.set('media/occupied/original', {
    key: 'media/occupied/original',
    size: 800,
    bytes: new Uint8Array(800)
  });
  const worker = createMediaWorker({ verifyIdentity: async () => owner });
  const env = {
    MEDIA_BUCKET: primary,
    MEDIA_BUCKET_SECONDARY: secondary,
    MEDIA_ADMIN_EMAILS: owner,
    MEDIA_STORAGE_PROVIDERS: JSON.stringify([
      { id: 'r2-main', name: 'R2 principal', driver: 'r2', binding: 'MEDIA_BUCKET', quotaBytes: 1000, maxFileBytes: 1000, quotaGroup: 'r2-main-account', quotaGroupBytes: 1000, freeOnly: true, enabled: true, priority: 1 },
      { id: 'r2-secondary', name: 'R2 secondaire', driver: 'r2', binding: 'MEDIA_BUCKET_SECONDARY', quotaBytes: 1000, maxFileBytes: 1000, quotaGroup: 'r2-secondary-account', quotaGroupBytes: 1000, freeOnly: true, enabled: true, priority: 1 }
    ])
  };
  const call = (path, init = {}) => worker.fetch(new Request('https://media.example' + path, init), env);
  const started = await call('/api/admin/uploads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'video', filename: 'guide.mp4', title: 'Guide', size: 500 })
  });
  assert.equal(started.status, 201);
  const upload = await started.json();
  assert.equal(primary.uploads.size, 0);
  assert.equal(secondary.uploads.size, 1);
  const storedSession = await primary.get('uploads/' + upload.id + '.json');
  assert.equal((await storedSession.json()).storageProvider, 'r2-secondary');
  const usage = await (await call('/api/admin/storage')).json();
  assert.equal(usage.usedBytes, 800);
  assert.equal(usage.reservedBytes, 500);
  assert.equal(usage.limitBytes, 2000);
  assert.equal(usage.providers.find(provider => provider.id === 'r2-secondary').reservedBytes, 500);
  const partResponse = await call('/api/admin/uploads/' + upload.id + '/parts/1', {
    method: 'PUT',
    headers: { 'Content-Length': '500' },
    body: new Uint8Array(500).fill(7)
  });
  assert.equal(partResponse.status, 200);
  const part = await partResponse.json();
  const complete = await call('/api/admin/uploads/' + upload.id + '/complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ parts: [part] })
  });
  assert.equal(complete.status, 201);
  const catalog = await (await call('/api/catalog?kind=video')).json();
  assert.equal(catalog.items.length, 1);
  assert.equal(Object.hasOwn(catalog.items[0], 'storageProvider'), false);
  const storedRecord = await primary.get('catalog/' + upload.id + '.json');
  assert.equal((await storedRecord.json()).storageProvider, 'r2-secondary');
  const media = await call('/api/media/' + upload.id, { headers: { Range: 'bytes=10-19' } });
  assert.equal(media.status, 206);
  assert.equal(media.headers.get('Content-Range'), 'bytes 10-19/500');
  assert.equal((await media.arrayBuffer()).byteLength, 10);
  const finalUsage = await (await call('/api/admin/storage')).json();
  assert.equal(finalUsage.usedBytes, 1300);
  assert.equal(finalUsage.reservedBytes, 0);
  assert.equal(finalUsage.providers.find(provider => provider.id === 'r2-secondary').usedBytes, 500);
});

test('does not count the same free quota twice across provider bindings', async () => {
  const primary = new FakeBucket();
  const secondary = new FakeBucket();
  primary.objects.set('media/occupied/original', {
    key: 'media/occupied/original',
    size: 800,
    bytes: new Uint8Array(800)
  });
  const worker = createMediaWorker({ verifyIdentity: async () => owner });
  const env = {
    MEDIA_BUCKET: primary,
    MEDIA_BUCKET_SECONDARY: secondary,
    MEDIA_ADMIN_EMAILS: owner,
    MEDIA_STORAGE_PROVIDERS: JSON.stringify([
      { id: 'r2-main', name: 'R2 principal', driver: 'r2', binding: 'MEDIA_BUCKET', quotaBytes: 1000, maxFileBytes: 1000, quotaGroup: 'r2-account', quotaGroupBytes: 1000, freeOnly: true, enabled: true, priority: 1 },
      { id: 'r2-secondary', name: 'R2 secondaire', driver: 'r2', binding: 'MEDIA_BUCKET_SECONDARY', quotaBytes: 1000, maxFileBytes: 1000, quotaGroup: 'r2-account', quotaGroupBytes: 1000, freeOnly: true, enabled: true, priority: 1 }
    ])
  };
  const call = (path, init = {}) => worker.fetch(new Request('https://media.example' + path, init), env);
  const usage = await (await call('/api/admin/storage')).json();
  assert.equal(usage.limitBytes, 1000);
  assert.equal(usage.usedBytes, 800);
  const denied = await call('/api/admin/uploads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'video', filename: 'guide.mp4', title: 'Guide', size: 500 })
  });
  assert.equal(denied.status, 507);
  assert.equal((await denied.json()).remainingBytes, 200);
  assert.equal(secondary.uploads.size, 0);
});

test('fails closed when a provider in a shared free quota group is disconnected', async () => {
  const primary = new FakeBucket();
  const worker = createMediaWorker({ verifyIdentity: async () => owner });
  const env = {
    MEDIA_BUCKET: primary,
    MEDIA_ADMIN_EMAILS: owner,
    MEDIA_STORAGE_PROVIDERS: JSON.stringify([
      { id: 'r2-main', name: 'R2 principal', driver: 'r2', binding: 'MEDIA_BUCKET', quotaBytes: 1000, maxFileBytes: 1000, quotaGroup: 'r2-account', quotaGroupBytes: 1000, freeOnly: true, enabled: true, priority: 1 },
      { id: 'r2-secondary', name: 'R2 secondaire', driver: 'r2', binding: 'MEDIA_BUCKET_SECONDARY', quotaBytes: 1000, maxFileBytes: 1000, quotaGroup: 'r2-account', quotaGroupBytes: 1000, freeOnly: true, enabled: true, priority: 1 }
    ])
  };
  const call = (path, init = {}) => worker.fetch(new Request('https://media.example' + path, init), env);
  const usage = await (await call('/api/admin/storage')).json();
  assert.equal(usage.limitBytes, 0);
  assert.equal(usage.providers.find(provider => provider.id === 'r2-secondary').status, 'disconnected');
  const denied = await call('/api/admin/uploads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'video', filename: 'guide.mp4', title: 'Guide', size: 1 })
  });
  assert.equal(denied.status, 507);
});

test('accepts administrator video sources for preprocessing', async () => {
  const { call } = harness();
  for (const filename of ['guide.mp4', 'guide.mov', 'guide.mkv', 'guide.avi', 'guide.mts', 'guide.webm']) {
    const response = await call('/api/admin/uploads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'video', filename, title: 'Source test', size: 12, visibility: 'admins' })
    });
    assert.equal(response.status, 201, filename);
  }
});

test('rejects formats not accepted by the remote upload API', async () => {
  const { call } = harness();
  for (const [kind, filename] of [
    ['comic', 'issue.cbr'],
    ['video', 'guide.m4a'],
    ['audio', 'guide.flac']
  ]) {
    const response = await call('/api/admin/uploads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, filename, title: 'Unsupported test', size: 12 })
    });
    assert.equal(response.status, 400, filename);
  }
});

test('comic index reads the CBZ directory through R2 byte ranges', async () => {
  const { bucket, call } = harness();
  const id = '12345678-1234-1234-1234-123456789abc';
  const bytes = zipOneImage();
  await bucket.put('media/' + id + '/original', new Uint8Array(bytes));
  await bucket.put('catalog/' + id + '.json', JSON.stringify({
    id, key: 'media/' + id + '/original', kind: 'comic', filename: 'sample.cbz',
    title: 'Sample', visibility: 'group', size: bytes.length
  }));
  const response = await call('/api/comics/' + id + '/index');
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.pages.length, 1);
  assert.equal(body.pages[0].name, 'Page 1.jpg');
  assert.ok(bucket.rangeReads.length >= 3);
  assert.ok(bucket.rangeReads.every(range => range.length < bytes.length));
});

test('invalid range requests return 416 with the full object size', async () => {
  const { bucket, call } = harness();
  await bucket.put('media/12345678-1234-1234-1234-123456789abc/original', 'abc');
  await bucket.put('catalog/12345678-1234-1234-1234-123456789abc.json', JSON.stringify({
    id: '12345678-1234-1234-1234-123456789abc',
    key: 'media/12345678-1234-1234-1234-123456789abc/original',
    kind: 'video',
    title: 'Guide',
    visibility: 'group',
    contentType: 'video/mp4'
  }));
  const response = await call('/api/media/12345678-1234-1234-1234-123456789abc', {
    headers: { Range: 'bytes=9-20' }
  });
  assert.equal(response.status, 416);
  assert.equal(response.headers.get('Content-Range'), 'bytes */3');
});

test('requires prepared video delivery before group publication', async () => {
  const { bucket, call } = harness();
  const rawSource = await call('/api/admin/uploads', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'video', filename: 'source.mkv', title: 'Source', size: 12, visibility: 'group' })
  });
  assert.equal(rawSource.status, 409);
  assert.equal((await rawSource.json()).error, 'video-not-prepared-for-publication');
  const id = '12345678-1234-1234-1234-123456789abc';
  await bucket.put('catalog/' + id + '.json', JSON.stringify({
    id, key: 'media/' + id + '/original', kind: 'video', filename: 'source.mkv',
    title: 'Source', visibility: 'admins', contentType: 'video/x-matroska'
  }));
  const blocked = await call('/api/admin/media/' + id, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visibility: 'group' })
  });
  assert.equal(blocked.status, 409);
  assert.equal((await blocked.json()).error, 'video-not-prepared-for-publication');

  await bucket.put('catalog/' + id + '.json', JSON.stringify({
    id, key: 'media/' + id + '/manifest', kind: 'video', filename: 'master.m3u8',
    title: 'Prepared', visibility: 'admins', contentType: 'application/vnd.apple.mpegurl',
    streamPath: 'master.m3u8', streamAssets: []
  }));
  const published = await call('/api/admin/media/' + id, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visibility: 'group' })
  });
  assert.equal(published.status, 200);

  await bucket.put('catalog/' + id + '.json', JSON.stringify({
    id, key: 'media/' + id + '/original', kind: 'video', filename: 'optimized.mp4',
    title: 'Prepared MP4', visibility: 'admins', contentType: 'video/mp4'
  }));
  const publishedMp4 = await call('/api/admin/media/' + id, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visibility: 'group' })
  });
  assert.equal(publishedMp4.status, 200);
});

test('video audio and subtitle assets follow the parent visibility', async () => {
  const { bucket, call } = harness();
  const id = '12345678-1234-1234-1234-123456789abc';
  await bucket.put('media/' + id + '/original', 'video-bytes');
  await bucket.put('media/' + id + '/source-original', 'source-video-bytes');
  await bucket.put('catalog/' + id + '.json', JSON.stringify({
    id, key: 'media/' + id + '/original', sourceKey: 'media/' + id + '/source-original',
    kind: 'video', filename: 'guide.mp4', title: 'Guide',
    visibility: 'group', size: 11, audioTracks: [], subtitles: []
  }));
  async function attach(kind, filename, title, language, bytes) {
    const created = await call('/api/admin/uploads', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, parentId: id, filename, title, language, size: bytes.length })
    });
    assert.equal(created.status, 201);
    const uploadId = (await created.json()).id;
    const part = await call('/api/admin/uploads/' + uploadId + '/parts/1', {
      method: 'PUT', headers: { 'Content-Length': String(bytes.length) }, body: bytes
    });
    assert.equal(part.status, 200);
    const { etag } = await part.json();
    const completed = await call('/api/admin/uploads/' + uploadId + '/complete', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ parts: [{ partNumber: 1, etag }] })
    });
    assert.equal(completed.status, 201);
    return uploadId;
  }
  const frenchAudioId = await attach('audio', 'guide-fr.m4a', 'Français', 'fr', 'audio-fr');
  const englishAudioId = await attach('audio', 'guide-en.wav', 'English', 'en', 'audio-en');
  const frenchSubtitleId = await attach('subtitle', 'guide-fr.vtt', 'Français', 'fr', 'WEBVTT');
  const englishSubtitleId = await attach('subtitle', 'guide-en.vtt', 'English', 'en', 'WEBVTT');
  const thumbnailId = await attach('thumbnail', 'guide-cover.webp', 'Cover', 'und', 'image');
  const streamAssetId = await attach('stream-segment', 'hls/seg000.ts', 'hls/seg000.ts', 'und', 'ts-segment');
  const parent = await (await bucket.get('catalog/' + id + '.json')).json();
  assert.deepEqual(parent.audioTracks.map(track => track.language), ['fr', 'en']);
  assert.deepEqual(parent.subtitles.map(track => track.language), ['fr', 'en']);
  assert.equal(parent.audioTracks[0].id, frenchAudioId);
  assert.equal(parent.audioTracks[1].id, englishAudioId);
  assert.equal(parent.subtitles[0].id, frenchSubtitleId);
  assert.equal(parent.subtitles[1].id, englishSubtitleId);
  assert.equal(parent.thumbnailId, thumbnailId);
  assert.deepEqual(parent.streamAssets, [{ id: streamAssetId, path: 'hls/seg000.ts' }]);
  assert.equal(await bucket.get('catalog/' + streamAssetId + '.json'), null);
  assert.ok(await bucket.get('stream-assets/' + streamAssetId + '.json'));
  const viewerWorker = createMediaWorker({ verifyIdentity: async () => viewer });
  const viewerCall = path => viewerWorker.fetch(new Request('https://media.example' + path), {
    MEDIA_BUCKET: bucket, MEDIA_ADMIN_EMAILS: owner
  });
  const frenchAudio = await viewerCall('/api/media/' + frenchAudioId);
  const englishAudio = await viewerCall('/api/media/' + englishAudioId);
  assert.equal(frenchAudio.status, 200);
  assert.equal(frenchAudio.headers.get('Content-Type'), 'audio/mp4');
  assert.equal(englishAudio.status, 200);
  assert.equal(englishAudio.headers.get('Content-Type'), 'audio/wav');
  assert.equal((await viewerCall('/api/media/' + thumbnailId)).status, 200);
  const streamSegment = await viewerCall('/api/media/' + id + '/stream/hls/seg000.ts');
  assert.equal(streamSegment.status, 200);
  assert.equal(streamSegment.headers.get('Content-Type'), 'video/mp2t');
  assert.equal(await streamSegment.text(), 'ts-segment');
  const privateParent = await call('/api/admin/media/' + id, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ visibility: 'admins' })
  });
  assert.equal(privateParent.status, 200);
  assert.equal((await viewerCall('/api/media/' + frenchAudioId)).status, 404);
  assert.equal((await viewerCall('/api/media/' + englishAudioId)).status, 404);
  assert.equal((await viewerCall('/api/media/' + frenchSubtitleId)).status, 404);
  assert.equal((await viewerCall('/api/media/' + englishSubtitleId)).status, 404);
  assert.equal((await viewerCall('/api/media/' + thumbnailId)).status, 404);
  assert.equal((await viewerCall('/api/media/' + id + '/stream/hls/seg000.ts')).status, 404);
  const removed = await call('/api/admin/media/' + id, { method: 'DELETE' });
  assert.equal(removed.status, 204);
  assert.equal(await bucket.get('stream-assets/' + streamAssetId + '.json'), null);
  assert.equal(await bucket.get('media/' + id + '/source-original'), null);
});

test('comic covers inherit access and are removed with their parent comic', async () => {
  const { bucket, call } = harness();
  const id = '12345678-1234-1234-1234-123456789abc';
  await bucket.put('media/' + id + '/original', 'cbz-bytes');
  await bucket.put('catalog/' + id + '.json', JSON.stringify({
    id, key: 'media/' + id + '/original', kind: 'comic', filename: 'issue.cbz',
    title: 'Issue', visibility: 'group', size: 9
  }));
  const created = await call('/api/admin/uploads', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'thumbnail', parentId: id, filename: 'cover.jpg', title: 'Cover', size: 5 })
  });
  assert.equal(created.status, 201);
  const thumbnailId = (await created.json()).id;
  const part = await call('/api/admin/uploads/' + thumbnailId + '/parts/1', {
    method: 'PUT', headers: { 'Content-Length': '5' }, body: 'cover'
  });
  const { etag } = await part.json();
  const completed = await call('/api/admin/uploads/' + thumbnailId + '/complete', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ parts: [{ partNumber: 1, etag }] })
  });
  assert.equal(completed.status, 201);
  const comic = await (await bucket.get('catalog/' + id + '.json')).json();
  assert.equal(comic.thumbnailId, thumbnailId);
  const removed = await call('/api/admin/media/' + id, { method: 'DELETE' });
  assert.equal(removed.status, 204);
  assert.equal(await bucket.get('media/' + thumbnailId + '/original'), null);
});

test('admin-only media is hidden from viewers and metadata can be edited by an owner', async () => {
  const { bucket } = harness();
  const id = '12345678-1234-1234-1234-123456789abc';
  await bucket.put('catalog/' + id + '.json', JSON.stringify({
    id, key: 'media/' + id + '/original', kind: 'comic', title: 'Secret',
    description: '', visibility: 'admins', contentType: 'application/zip', size: 1
  }));
  const viewerCall = createMediaWorker({ verifyIdentity: async () => viewer });
  const hidden = await viewerCall.fetch(new Request('https://media.example/api/media/' + id), {
    MEDIA_BUCKET: bucket, MEDIA_ADMIN_EMAILS: owner
  });
  assert.equal(hidden.status, 404);
  const ownerWorker = createMediaWorker({ verifyIdentity: async () => owner });
  const ownerCall = (path, init = {}) => ownerWorker.fetch(new Request('https://media.example' + path, init), {
    MEDIA_BUCKET: bucket, MEDIA_ADMIN_EMAILS: owner
  });
  const updated = await ownerCall('/api/admin/media/' + id, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Updated', visibility: 'group' })
  });
  assert.equal(updated.status, 200);
  assert.equal((await updated.json()).item.title, 'Updated');
});

test('portal tile settings are editable only by an administrator and visibility is enforced by the Worker', async () => {
  const { admin, member } = sharedHarness();
  const defaults = await member.call('/api/portal/config');
  const defaultTiles = (await defaults.json()).tiles;
  assert.equal(defaultTiles.length, 4);
  assert.equal(defaultTiles.find(tile => tile.id === 'studio').title, 'Studio');

  const denied = await member.call('/api/admin/portal/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tiles: [] })
  });
  assert.equal(denied.status, 403);
  const deniedRead = await member.call('/api/admin/portal/config');
  assert.equal(deniedRead.status, 403);

  const saved = await admin.call('/api/admin/portal/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tiles: [
      { id: 'comics', title: 'Archives graphiques', description: 'Accès réservé.', image: './assets/tile-comics.svg', href: '//external.example/path', order: 4, enabled: false, visibilityCondition: 'admins' }
    ] })
  });
  assert.equal(saved.status, 200);
  const visible = await member.call('/api/portal/config');
  const tiles = (await visible.json()).tiles;
  assert.equal(tiles.some(tile => tile.id === 'comics'), false);
  assert.equal(tiles.find(tile => tile.id === 'infographics').href, './infographics/');
  const adminConfig = await admin.call('/api/admin/portal/config');
  const adminTiles = (await adminConfig.json()).tiles;
  const comicsTile = adminTiles.find(tile => tile.id === 'comics');
  assert.equal(comicsTile.href, './comics/');
  assert.equal(comicsTile.enabled, false);

  const restored = await admin.call('/api/admin/portal/config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tiles: [{ ...comicsTile, enabled: true }] })
  });
  assert.equal(restored.status, 200);
  const restoredConfig = await admin.call('/api/admin/portal/config');
  assert.equal((await restoredConfig.json()).tiles.find(tile => tile.id === 'comics').enabled, true);
});

test('infographics upload, metadata, favorites, and archived access use the shared protected catalog', async () => {
  const { admin, member } = sharedHarness();
  const created = await admin.call('/api/admin/uploads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      kind: 'infographic', filename: 'raid-guide.png', title: 'Guide de raid',
      description: 'Positionnement de l’équipe.', mode: 'Raid', event: 'Nexus',
      difficulty: 'Difficulté 2', week: '3', season: '2026', version: '1',
      authors: ['LoSP'], visibility: 'group', size: 6
    })
  });
  assert.equal(created.status, 201);
  const { id } = await created.json();
  const part = await admin.call('/api/admin/uploads/' + id + '/parts/1', {
    method: 'PUT', headers: { 'Content-Length': '6' }, body: 'abcdef'
  });
  assert.equal(part.status, 200);
  const { etag } = await part.json();
  const completed = await admin.call('/api/admin/uploads/' + id + '/complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ parts: [{ partNumber: 1, etag }] })
  });
  assert.equal(completed.status, 201);

  const catalog = await member.call('/api/catalog?kind=infographic');
  const item = (await catalog.json()).items.find(row => row.id === id);
  const centralCatalog = await member.call('/api/catalog');
  assert.ok((await centralCatalog.json()).items.some(row => row.id === id));
  assert.equal(item.mode, 'Raid');
  assert.equal(item.event, 'Nexus');
  assert.equal(item.version, '1');
  assert.equal(Object.hasOwn(item, 'storageProvider'), false);

  const saved = await member.call('/api/infographics/me/state', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state: { favorites: [id] } })
  });
  assert.deepEqual((await saved.json()).state.favorites, [id]);

  const archived = await admin.call('/api/admin/media/' + id, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ archived: true })
  });
  assert.equal(archived.status, 200);
  const hidden = await member.call('/api/media/' + id);
  assert.equal(hidden.status, 404);
  const publicCatalog = await member.call('/api/catalog?kind=infographic');
  assert.equal((await publicCatalog.json()).items.some(row => row.id === id), false);
});
