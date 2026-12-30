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
    if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(id) || ids.has(id) ||
        !/^[A-Z][A-Z0-9_]{2,63}$/.test(binding) || bindings.has(binding) ||
        !/^[a-z0-9][a-z0-9-]{0,47}$/.test(quotaGroup) ||
        !name || name.length > 120 || driver !== 'r2' ||
        !Number.isSafeInteger(quotaBytes) || quotaBytes <= 0 ||
        !Number.isSafeInteger(maxFileBytes) || maxFileBytes <= 0 ||
        !Number.isSafeInteger(quotaGroupBytes) || quotaGroupBytes <= 0 ||
        !Number.isFinite(priority) || row?.freeOnly !== true) {
      throw new Error('invalid-media-storage-provider-config');
    }
    const configuredGroupLimit = groupLimits.get(quotaGroup);
    if (configuredGroupLimit !== undefined && configuredGroupLimit !== quotaGroupBytes) {
      throw new Error('conflicting-media-storage-quota-group');
    }
    ids.add(id);
    bindings.add(binding);
    groupLimits.set(quotaGroup, quotaGroupBytes);
    return {
      id,
      name,
      driver,
      binding,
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

export function storageProviders(env) {
  return parseProviderConfig(env).map(config => {
    const bucket = env?.[config.binding];
    const connected = Boolean(bucket && typeof bucket.get === 'function' &&
      typeof bucket.put === 'function' && typeof bucket.list === 'function' &&
      typeof bucket.head === 'function' && typeof bucket.delete === 'function' &&
      typeof bucket.createMultipartUpload === 'function' &&
      typeof bucket.resumeMultipartUpload === 'function');
    if (!connected) return { ...config, connected: false };
    return {
      ...config,
      connected: true,
      list: (...args) => bucket.list(...args),
      get: (...args) => bucket.get(...args),
      head: (...args) => bucket.head(...args),
      delete: (...args) => bucket.delete(...args),
      createMultipartUpload: (...args) => bucket.createMultipartUpload(...args),
      resumeMultipartUpload: (...args) => bucket.resumeMultipartUpload(...args)
    };
  });
}

export function storageProvider(env, id) {
  return storageProviders(env).find(provider => provider.id === id && provider.connected) || null;
}

export function defaultStorageProvider(env) {
  return storageProviders(env).find(provider => provider.enabled && provider.connected) || null;
}

export function chooseStorageProvider(providers, size) {
  const eligible = providers.filter(provider => provider.enabled && provider.connected &&
    provider.freeOnly === true && Number.isSafeInteger(size) && size > 0 &&
    size <= provider.maxFileBytes && size <= provider.availableBytes);
  eligible.sort((a, b) => {
    const aRatio = a.quotaBytes ? a.availableBytes / a.quotaBytes : 0;
    const bRatio = b.quotaBytes ? b.availableBytes / b.quotaBytes : 0;
    return bRatio - aRatio || b.priority - a.priority || a.id.localeCompare(b.id);
  });
  return eligible[0] || null;
}
