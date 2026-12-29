const decoder = new TextDecoder();
const decodePart = value => {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('bad-base64');
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
  return Uint8Array.from(atob(padded), char => char.charCodeAt(0));
};
const parsePart = value => JSON.parse(decoder.decode(decodePart(value)));
let jwksCache = { domain: '', until: 0, keys: [] };
let importedKeys = new Map();

function tokenFromRequest(request) {
  const header = request.headers.get('Cf-Access-Jwt-Assertion');
  if (header) return header;
  const values = (request.headers.get('Cookie') || '').split(';').map(x => x.trim())
    .filter(x => x.startsWith('CF_Authorization='));
  return values.length === 1 ? values[0].slice('CF_Authorization='.length) : '';
}

export async function verifiedAccessIdentity(request, env) {
  const domain = String(env.CF_ACCESS_TEAM_DOMAIN || '');
  const audience = String(env.CF_ACCESS_AUD || '');
  if (!/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(domain) || !audience) return null;
  const token = tokenFromRequest(request);
  if (!token || token.length > 10000) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  let header, claims;
  try { header = parsePart(parts[0]); claims = parsePart(parts[1]); } catch { return null; }
  const now = Math.floor(Date.now() / 1000);
  if (header?.alg !== 'RS256' || typeof header.kid !== 'string' ||
      typeof claims?.exp !== 'number' || typeof claims?.iat !== 'number' ||
      claims.exp <= now || claims.iat > now + 60 || (typeof claims.nbf === 'number' && claims.nbf > now) ||
      claims.iss !== 'https://' + domain || !Array.isArray(claims.aud) || !claims.aud.includes(audience)) return null;
  const email = typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : '';
  if (!email) return null;
  if (jwksCache.domain !== domain || jwksCache.until <= Date.now()) {
    try {
      const response = await fetch('https://' + domain + '/cdn-cgi/access/certs', {
        headers: { Accept: 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(12000)
      });
      if (!response.ok || response.status >= 300) return null;
      const body = await response.json();
      if (!Array.isArray(body?.keys) || body.keys.length > 20) return null;
      jwksCache = { domain, keys: body.keys, until: Date.now() + 300000 };
      importedKeys = new Map();
    } catch { return null; }
  }
  const jwk = jwksCache.keys.find(key => key.kid === header.kid && key.kty === 'RSA' && key.alg === 'RS256');
  if (!jwk) return null;
  try {
    let key = importedKeys.get(jwk.kid);
    if (!key) {
      key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
      importedKeys.set(jwk.kid, key);
    }
    const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, decodePart(parts[2]),
      new TextEncoder().encode(parts[0] + '.' + parts[1]));
    return valid ? email : null;
  } catch { return null; }
}

export async function verifiedAccessEmail(request, env) {
  const email = await verifiedAccessIdentity(request, env);
  if (!email) return null;
  const admins = String(env.MEDIA_ADMIN_EMAILS || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
  return admins.includes(email) ? email : null;
}
