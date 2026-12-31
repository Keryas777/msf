const DEFAULT_PROVIDER = Object.freeze({
  id: 'r2-eu',
  name: 'Cloudflare R2 · Europe',
  driver: 'r2',
  binding: 'MEDIA_BUCKET',
  quotaBytes: 3900000000,
  maxFileBytes: 3900000000,
  quotaGroup: 'cloudflare-r2-account',
  quotaGroupBytes: 3900000000,
  freeOnly: true,
  enabled: true,
  priority: 100
});

const B2_FREE_ACCOUNT_BYTES = 10000000000;
const R2_KINDS = Object.freeze(['comic', 'video', 'audio', 'subtitle', 'thumbnail', 'infographic', 'stream-segment']);
const B2_KINDS = Object.freeze(['comic', 'thumbnail', 'infographic']);
const SAFE_BUCKET = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;
const SAFE_REGION = /^[a-z0-9-]{3,32}$/;

function parseProviderConfig(env) {
  const raw = env?.MEDIA_STORAGE_PROVIDERS;
  if (raw === undefined || raw === null || raw === '') return [DEFAULT_PROVIDER];
  let rows;
  try { rows = typeof raw === 'string' ? JSON.parse(raw) : raw; }
  catch { throw new Error('invalid-media-storage-provider-config'); }
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 16) {
    throw new Error('invalid-media-storage-provider-config');
  }
  const ids = new Set();
  const bindings = new Set();
  const groupLimits = new Map();
  let b2Count = 0;
  return rows.map(row => {
    const id = String(row?.id || '');
    const binding = String(row?.binding || '');
    const name = String(row?.name || '');
    const driver = String(row?.driver || '');
    const quotaBytes = Number(row?.quotaBytes);
    const maxFileBytes = Number(row?.maxFileBytes ?? quotaBytes);
    const quotaGroup = String(row?.quotaGroup || driver + '-account');
    const quotaGroupBytes = Number(row?.quotaGroupBytes ?? quotaBytes);
    const priority = Number(row?.priority ?? 0);
    const supported = driver === 'r2' || driver === 'b2-s3';
    const validBinding = driver === 'r2'
      ? /^[A-Z][A-Z0-9_]{2,63}$/.test(binding) && !bindings.has(binding)
      : driver === 'b2-s3' && !binding && ++b2Count <= 1;
    const freeCap = driver === 'b2-s3' ? B2_FREE_ACCOUNT_BYTES : Number.MAX_SAFE_INTEGER;
    if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(id) || ids.has(id) ||
        !validBinding ||
        !/^[a-z0-9][a-z0-9-]{0,47}$/.test(quotaGroup) ||
        !name || name.length > 120 || !supported ||
        !Number.isSafeInteger(quotaBytes) || quotaBytes <= 0 || quotaBytes > freeCap ||
        !Number.isSafeInteger(maxFileBytes) || maxFileBytes <= 0 ||
        !Number.isSafeInteger(quotaGroupBytes) || quotaGroupBytes <= 0 || quotaGroupBytes > freeCap ||
        !Number.isFinite(priority) || row?.freeOnly !== true) {
      throw new Error('invalid-media-storage-provider-config');
    }
    const configuredGroupLimit = groupLimits.get(quotaGroup);
    if (configuredGroupLimit !== undefined && configuredGroupLimit !== quotaGroupBytes) {
      throw new Error('conflicting-media-storage-quota-group');
    }
    ids.add(id);
    if (binding) bindings.add(binding);
    groupLimits.set(quotaGroup, quotaGroupBytes);
    return {
      id,
      name,
      driver,
      binding: binding || '',
      quotaBytes,
      maxFileBytes: Math.min(maxFileBytes, quotaBytes),
      quotaGroup,
      quotaGroupBytes,
      freeOnly: true,
      enabled: row.enabled !== false,
      priority
    };
  });
}

function validB2Settings(env, config) {
  const endpointText = String(env?.B2_S3_ENDPOINT || '');
  const bucketName = String(env?.B2_S3_BUCKET || '');
  const region = String(env?.B2_S3_REGION || '');
  const keyId = String(env?.B2_S3_KEY_ID || '');
  const applicationKey = String(env?.B2_S3_APPLICATION_KEY || '');
  const dedicated = env?.B2_ACCOUNT_DEDICATED === true || env?.B2_ACCOUNT_DEDICATED === 'true';
  const verifiedBytes = Number(env?.B2_FREE_CAPACITY_VERIFIED_BYTES);
  let endpoint;
  try { endpoint = new URL(endpointText); } catch { return null; }
  const endpointRegion = endpoint.hostname.match(/^s3\.([a-z0-9-]+)\.backblazeb2\.com$/)?.[1] || '';
  if (endpoint.protocol !== 'https:' || endpoint.port || endpoint.username || endpoint.password ||
      !endpointRegion || endpointRegion !== region || !SAFE_REGION.test(region) ||
      !SAFE_BUCKET.test(bucketName) || !keyId || keyId.length > 128 ||
      !applicationKey || applicationKey.length > 256 || !dedicated ||
      !Number.isSafeInteger(verifiedBytes) || verifiedBytes <= 0 || verifiedBytes > B2_FREE_ACCOUNT_BYTES) return null;
  return {
    endpoint: endpoint.origin,
    bucketName,
    region,
    keyId,
    applicationKey,
    verifiedBytes: Math.min(verifiedBytes, config.quotaGroupBytes, config.quotaBytes)
  };
}

function hex(bytes) {
  return Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, '0')).join('');
}

function awsEncode(value) {
  return encodeURIComponent(String(value)).replace(/[!'()*]/g, char =>
    '%' + char.charCodeAt(0).toString(16).toUpperCase());
}

async function sha256(value) {
  return hex(await crypto.subtle.digest('SHA-256', value));
}

async function hmac(keyBytes, value) {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value)));
}

function xmlText(value) {
  return String(value || '').replaceAll('&amp;', '&').replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&apos;', "'");
}

function xmlEscape(value) {
  return String(value || '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
}

function s3MetadataHeaders(options = {}) {
  const headers = new Headers();
  const http = options.httpMetadata || {};
  const mapping = {
    contentType: 'content-type',
    cacheControl: 'cache-control',
    contentDisposition: 'content-disposition',
    contentEncoding: 'content-encoding',
    contentLanguage: 'content-language'
  };
  for (const [source, target] of Object.entries(mapping)) {
    if (typeof http[source] === 'string' && http[source]) headers.set(target, http[source]);
  }
  for (const [key, value] of Object.entries(options.customMetadata || {})) {
    if (/^[A-Za-z0-9-]{1,64}$/.test(key) && typeof value === 'string' && value.length <= 2048) {
      headers.set('x-amz-meta-' + key.toLowerCase(), value);
    }
  }
  return headers;
}

function encodeKey(key) {
  return String(key).split('/').map(awsEncode).join('/');
}

function makeB2S3Client(settings) {
  async function request(method, key, query = [], inputHeaders = new Headers(), body = null) {
    const url = new URL(settings.endpoint);
    const path = '/' + awsEncode(settings.bucketName) + (key ? '/' + encodeKey(key) : '');
    const pairs = query.map(([name, value]) => [awsEncode(name), awsEncode(value)]);
    pairs.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
    const canonicalQuery = pairs.map(([name, value]) => name + '=' + value).join('&');
    url.pathname = path;
    url.search = canonicalQuery ? '?' + canonicalQuery : '';

    const payload = body === null ? new Uint8Array() :
      body instanceof Uint8Array ? body :
      ArrayBuffer.isView(body) ? new Uint8Array(body.buffer, body.byteOffset, body.byteLength) :
      body instanceof ArrayBuffer ? new Uint8Array(body) : new TextEncoder().encode(String(body));
    const payloadHash = await sha256(payload);
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const headers = new Headers(inputHeaders);
    headers.set('x-amz-content-sha256', payloadHash);
    headers.set('x-amz-date', amzDate);
    const canonical = new Map([['host', url.host.toLowerCase()]]);
    for (const [name, value] of headers.entries()) canonical.set(name.toLowerCase(), value.trim().replace(/\s+/g, ' '));
    const headerNames = [...canonical.keys()].sort();
    const canonicalHeaders = headerNames.map(name => name + ':' + canonical.get(name) + '\n').join('');
    const signedHeaders = headerNames.join(';');
    const canonicalRequest = [
      method,
      url.pathname,
      canonicalQuery,
      canonicalHeaders,
      signedHeaders,
      payloadHash
    ].join('\n');
    const scope = dateStamp + '/' + settings.region + '/s3/aws4_request';
    const stringToSign = 'AWS4-HMAC-SHA256\n' + amzDate + '\n' + scope + '\n' + await sha256(new TextEncoder().encode(canonicalRequest));
    const initial = new TextEncoder().encode('AWS4' + settings.applicationKey);
    const dateKey = await hmac(initial, dateStamp);
    const regionKey = await hmac(dateKey, settings.region);
    const serviceKey = await hmac(regionKey, 's3');
    const signingKey = await hmac(serviceKey, 'aws4_request');
    const signature = hex(await hmac(signingKey, stringToSign));
    headers.set('Authorization', 'AWS4-HMAC-SHA256 Credential=' + settings.keyId + '/' + scope +
      ', SignedHeaders=' + signedHeaders + ', Signature=' + signature);
    const response = await fetch(url.toString(), {
      method,
      headers,
      body: method === 'GET' || method === 'HEAD' || method === 'DELETE' ? null : payload,
      redirect: 'manual'
    });
    if (response.status >= 300 && response.status < 400) throw new Error('b2-redirect-rejected');
    return response;
  }

  function objectFromResponse(response, key, expectedSize = 0) {
    const contentRange = response.headers.get('content-range') || '';
    const match = contentRange.match(/^bytes\s+(\d+)-(\d+)\/(\d+)$/i);
    const contentLength = Number(response.headers.get('content-length'));
    const size = match ? Number(match[3]) : Number.isSafeInteger(expectedSize) && expectedSize > 0
      ? expectedSize : Number.isSafeInteger(contentLength) ? contentLength : 0;
    const range = match ? { offset: Number(match[1]), length: Number(match[2]) - Number(match[1]) + 1 } : undefined;
    return {
      key,
      size,
      httpEtag: response.headers.get('etag') || '',
      range,
      body: response.body,
      writeHttpMetadata(headers) {
        for (const name of ['content-type', 'cache-control', 'content-disposition', 'content-encoding', 'content-language', 'expires']) {
          const value = response.headers.get(name);
          if (value) headers.set(name, value);
        }
      },
      async arrayBuffer() { return response.arrayBuffer(); },
      async text() { return response.text(); },
      async json() { return response.json(); }
    };
  }

  async function head(key) {
    const response = await request('HEAD', key);
    if (response.status === 404) return null;
    if (!response.ok) throw new Error('b2-head-failed');
    return objectFromResponse(response, key);
  }

  async function get(key, options) {
    const headers = new Headers();
    const range = options?.range;
    if (range instanceof Headers) {
      const value = range.get('Range') || range.get('range');
      if (value) headers.set('Range', value);
    } else if (range && Number.isSafeInteger(range.offset) && Number.isSafeInteger(range.length) && range.offset >= 0 && range.length > 0) {
      headers.set('Range', 'bytes=' + range.offset + '-' + (range.offset + range.length - 1));
    }
    const wantsRange = headers.has('Range');
    const response = await request('GET', key, [], headers);
    if (response.status === 404) return null;
    if (response.status === 416) throw new Error('invalid range (10039)');
    if (!response.ok || (wantsRange && response.status !== 206)) throw new Error('b2-get-failed');
    return objectFromResponse(response, key);
  }

  async function put(key, value, options = {}) {
    const bytes = new Uint8Array(await new Response(value).arrayBuffer());
    const response = await request('PUT', key, [], s3MetadataHeaders(options), bytes);
    if (!response.ok) throw new Error('b2-put-failed');
    return objectFromResponse(response, key, bytes.byteLength);
  }

  async function remove(key) {
    const response = await request('DELETE', key);
    if (!response.ok && response.status !== 404) throw new Error('b2-delete-failed');
  }

  async function list({ prefix = '', limit = 1000, cursor } = {}) {
    const query = [['list-type', '2'], ['max-keys', String(Math.max(1, Math.min(1000, Math.floor(limit))))]];
    if (prefix) query.push(['prefix', prefix]);
    if (cursor) query.push(['continuation-token', cursor]);
    const response = await request('GET', '', query);
    if (!response.ok) throw new Error('b2-list-failed');
    const text = await response.text();
    const objects = [...text.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)].map(([, row]) => {
      const key = xmlText(row.match(/<Key>([\s\S]*?)<\/Key>/)?.[1] || '');
      const size = Number(xmlText(row.match(/<Size>([\s\S]*?)<\/Size>/)?.[1] || '0'));
      return key && Number.isSafeInteger(size) ? { key, size } : null;
    }).filter(Boolean);
    const truncated = /<IsTruncated>\s*true\s*<\/IsTruncated>/i.test(text);
    const next = xmlText(text.match(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/i)?.[1] || '');
    return { objects, truncated, cursor: truncated && next ? next : undefined };
  }

  async function createMultipartUpload(key, options = {}) {
    const response = await request('POST', key, [['uploads', '']], s3MetadataHeaders(options));
    if (!response.ok) throw new Error('b2-multipart-create-failed');
    const text = await response.text();
    const uploadId = xmlText(text.match(/<UploadId>([\s\S]*?)<\/UploadId>/)?.[1] || '');
    if (!uploadId || uploadId.length > 1024) throw new Error('b2-multipart-id-missing');
    return { key, uploadId, ...resumeMultipartUpload(key, uploadId) };
  }

  function resumeMultipartUpload(key, uploadId) {
    if (typeof uploadId !== 'string' || !uploadId || uploadId.length > 1024) throw new Error('b2-multipart-id-invalid');
    return {
      key,
      uploadId,
      async uploadPart(partNumber, body) {
        if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > 10000) throw new Error('b2-multipart-part-invalid');
        const bytes = new Uint8Array(await new Response(body).arrayBuffer());
        const response = await request('PUT', key, [['partNumber', String(partNumber)], ['uploadId', uploadId]], new Headers(), bytes);
        if (!response.ok) throw new Error('b2-multipart-part-failed');
        return { partNumber, etag: response.headers.get('etag') || '' };
      },
      async complete(parts) {
        const xml = '<CompleteMultipartUpload xmlns="http://s3.amazonaws.com/doc/2006-03-01/">' +
          parts.map(part => '<Part><ETag>' + xmlEscape(part.etag) + '</ETag><PartNumber>' +
            String(part.partNumber) + '</PartNumber></Part>').join('') + '</CompleteMultipartUpload>';
        const headers = new Headers({ 'Content-Type': 'application/xml' });
        const response = await request('POST', key, [['uploadId', uploadId]], headers, new TextEncoder().encode(xml));
        if (!response.ok) throw new Error('b2-multipart-complete-failed');
        await response.arrayBuffer();
        const object = await head(key);
        if (!object) throw new Error('b2-completed-object-missing');
        return object;
      },
      async abort() {
        const response = await request('DELETE', key, [['uploadId', uploadId]]);
        if (!response.ok && response.status !== 404) throw new Error('b2-multipart-abort-failed');
      }
    };
  }

  return { get, head, put, delete: remove, list, createMultipartUpload, resumeMultipartUpload };
}

export function storageProviders(env) {
  return parseProviderConfig(env).map(config => {
    if (config.driver === 'r2') {
      const bucket = env?.[config.binding];
      const connected = Boolean(bucket && typeof bucket.get === 'function' &&
        typeof bucket.put === 'function' && typeof bucket.list === 'function' &&
        typeof bucket.head === 'function' && typeof bucket.delete === 'function' &&
        typeof bucket.createMultipartUpload === 'function' &&
        typeof bucket.resumeMultipartUpload === 'function');
      const methods = connected ? {
        list: (...args) => bucket.list(...args),
        get: (...args) => bucket.get(...args),
        head: (...args) => bucket.head(...args),
        delete: (...args) => bucket.delete(...args),
        createMultipartUpload: (...args) => bucket.createMultipartUpload(...args),
        resumeMultipartUpload: (...args) => bucket.resumeMultipartUpload(...args)
      } : {};
      return {
        ...config,
        location: 'EU',
        supportsRange: true,
        supportsResumableUpload: true,
        eligibleKinds: R2_KINDS,
        deliveryPath: 'Cloudflare Worker',
        directUrls: false,
        rangeTestStatus: 'worker-ci',
        videoQualityQualified: true,
        connected,
        ...methods
      };
    }

    const settings = validB2Settings(env, config);
    const quotaBytes = settings ? settings.verifiedBytes : config.quotaBytes;
    const quotaGroupBytes = settings ? settings.verifiedBytes : config.quotaGroupBytes;
    const client = settings ? makeB2S3Client(settings) : null;
    return {
      ...config,
      quotaBytes,
      maxFileBytes: Math.min(config.maxFileBytes, quotaBytes),
      quotaGroupBytes,
      location: settings?.region || '',
      supportsRange: true,
      supportsResumableUpload: true,
      eligibleKinds: B2_KINDS,
      deliveryPath: 'Cloudflare Worker proxy only',
      directUrls: false,
      rangeTestStatus: 'adapter-only',
      videoQualityQualified: false,
      connected: Boolean(client),
      ...(client || {})
    };
  });
}

export function storageProvider(env, id) {
  return storageProviders(env).find(provider => provider.id === id && provider.connected) || null;
}

export function defaultStorageProvider(env) {
  return storageProviders(env).find(provider => provider.enabled && provider.connected) || null;
}

export function chooseStorageProvider(providers, size, kind) {
  const eligible = providers.filter(provider => provider.enabled && provider.connected &&
    provider.freeOnly === true && (!Array.isArray(provider.eligibleKinds) || provider.eligibleKinds.includes(kind)) &&
    Number.isSafeInteger(size) && size > 0 &&
    size <= provider.maxFileBytes && size <= provider.availableBytes);
  eligible.sort((a, b) => {
    const aRatio = a.quotaBytes ? a.availableBytes / a.quotaBytes : 0;
    const bRatio = b.quotaBytes ? b.availableBytes / b.quotaBytes : 0;
    return bRatio - aRatio || b.priority - a.priority || a.id.localeCompare(b.id);
  });
  return eligible[0] || null;
}
