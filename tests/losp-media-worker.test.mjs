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
    async json() { return JSON.parse(new TextDecoder().decode(bytes)); }
  };
}

class FakeBucket {
  constructor() {
    this.objects = new Map();
    this.uploads = new Map();
    this.nextUpload = 0;
  }
  async put(key, value, options = {}) {
    const bytes = value instanceof Uint8Array ? value : new TextEncoder().encode(String(value));
    const record = { key, bytes, size: bytes.length, httpMetadata: options.httpMetadata || {}, customMetadata: options.customMetadata || {} };
    bucket.objects.set(key, record);
    return r2Object(record);
  }
  async get(key, options = {}) {
    const record = this.objects.get(key);
    if (!record) return null;
    const rangeHeaders = options.range instanceof Headers ? options.range : null;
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

function harness({ identity = owner } = {}) {
  const bucket = new FakeBucket();
  const worker = createMediaWorker({ verifyIdentity: async () => identity });
  const env = { MEDIA_BUCKET: bucket, MEDIA_ADMIN_EMAILS: owner + ',', ASSETS: { fetch: async () => new Response('app') } };
  const call = (path, init = {}) => worker.fetch(new Request('https://media.example' + path, init), env);
  return { bucket, call };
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
