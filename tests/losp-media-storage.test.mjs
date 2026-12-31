import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseStorageProvider, storageProvider, storageProviders } from '../workers/losp-media/storage-manager.js';

function b2Env(overrides = {}) {
  const provider = {
    id: 'b2-demo',
    name: 'Backblaze B2 · Europe',
    driver: 'b2-s3',
    quotaBytes: 10000000000,
    maxFileBytes: 10000000000,
    quotaGroup: 'backblaze-account',
    quotaGroupBytes: 10000000000,
    freeOnly: true,
    enabled: true,
    priority: 10
  };
  return {
    MEDIA_STORAGE_PROVIDERS: JSON.stringify([provider]),
    B2_S3_ENDPOINT: 'https://s3.eu-central-003.backblazeb2.com',
    B2_S3_BUCKET: 'losp-media-test',
    B2_S3_REGION: 'eu-central-003',
    B2_S3_KEY_ID: 'test-key-id',
    B2_S3_APPLICATION_KEY: 'test-application-key-secret',
    B2_ACCOUNT_DEDICATED: 'true',
    B2_FREE_CAPACITY_VERIFIED_BYTES: '10000000000',
    ...overrides
  };
}

test('B2 remains disconnected and contributes no usable capacity until credentials and free capacity are verified', () => {
  const env = b2Env({
    B2_S3_KEY_ID: '',
    B2_S3_APPLICATION_KEY: '',
    B2_ACCOUNT_DEDICATED: 'false',
    B2_FREE_CAPACITY_VERIFIED_BYTES: ''
  });
  const provider = storageProviders(env)[0];
  assert.equal(provider.connected, false);
  assert.equal(provider.enabled, true);
  assert.equal(provider.directUrls, false);
  assert.equal(provider.videoQualityQualified, false);
});

test('B2 free capacity is clamped to verified remaining space and excludes unqualified video', () => {
  const provider = storageProviders(b2Env({ B2_FREE_CAPACITY_VERIFIED_BYTES: '4000000000' }))[0];
  provider.availableBytes = provider.quotaBytes;
  assert.equal(provider.quotaBytes, 4000000000);
  assert.equal(provider.quotaGroupBytes, 4000000000);
  assert.equal(chooseStorageProvider([provider], 1000, 'comic'), provider);
  assert.equal(chooseStorageProvider([provider], 1000, 'video'), null);
  assert.equal(chooseStorageProvider([provider], 5000000000, 'comic'), null);
});

test('B2 adapter signs a ranged GET and rejects a provider response that ignores Range', async () => {
  const originalFetch = globalThis.fetch;
  let observedRange = '';
  let observedAuthorization = '';
  try {
    globalThis.fetch = async (input, init) => {
      observedRange = init.headers.get('Range') || '';
      observedAuthorization = init.headers.get('Authorization') || '';
      return new Response(new Uint8Array([5, 6, 7, 8]), {
        status: 206,
        headers: {
          'Content-Length': '4',
          'Content-Range': 'bytes 4-7/10',
          'Content-Type': 'video/mp4',
          ETag: '"range-etag"'
        }
      });
    };
    const provider = storageProvider(b2Env(), 'b2-demo');
    const object = await provider.get('media/one/original', {
      range: new Headers({ Range: 'bytes=4-7' })
    });
    assert.equal(observedRange, 'bytes=4-7');
    assert.match(observedAuthorization, /^AWS4-HMAC-SHA256 /);
    assert.deepEqual(object.range, { offset: 4, length: 4 });
    assert.equal(object.size, 10);
    assert.equal((await object.arrayBuffer()).byteLength, 4);

    globalThis.fetch = async () => new Response(new Uint8Array([1, 2, 3]));
    await assert.rejects(
      () => storageProvider(b2Env(), 'b2-demo').get('media/one/original', {
        range: new Headers({ Range: 'bytes=4-7' })
      }),
      /b2-get-failed/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('B2 adapter supports resumable multipart create, part upload, complete and HEAD verification', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  try {
    globalThis.fetch = async (input, init) => {
      const url = new URL(input);
      calls.push({ method: init.method, url, authorization: init.headers.get('Authorization') });
      if (init.method === 'POST' && url.searchParams.has('uploads')) {
        return new Response('<InitiateMultipartUploadResult><UploadId>upload-1</UploadId></InitiateMultipartUploadResult>');
      }
      if (init.method === 'PUT' && url.searchParams.has('partNumber')) {
        return new Response(null, { status: 200, headers: { ETag: '"part-1"' } });
      }
      if (init.method === 'POST' && url.searchParams.has('uploadId')) {
        return new Response('<CompleteMultipartUploadResult/>');
      }
      if (init.method === 'HEAD') {
        return new Response(null, {
          status: 200,
          headers: { 'Content-Length': '3', 'Content-Type': 'application/octet-stream', ETag: '"complete-etag"' }
        });
      }
      throw new Error('unexpected-b2-request');
    };
    const provider = storageProvider(b2Env(), 'b2-demo');
    const upload = await provider.createMultipartUpload('media/one/original', {
      httpMetadata: { contentType: 'video/mp4' }
    });
    const part = await upload.uploadPart(1, new Uint8Array([1, 2, 3]));
    const object = await upload.complete([part]);
    assert.equal(upload.uploadId, 'upload-1');
    assert.equal(part.etag, '"part-1"');
    assert.equal(object.size, 3);
    assert.equal(object.httpEtag, '"complete-etag"');
    assert.equal(calls.length, 4);
    assert.ok(calls.every(call => call.authorization.startsWith('AWS4-HMAC-SHA256 ')));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('the B2 endpoint cannot be redirected to an arbitrary host', () => {
  const provider = storageProviders(b2Env({ B2_S3_ENDPOINT: 'https://127.0.0.1:8787' }))[0];
  assert.equal(provider.connected, false);
});
