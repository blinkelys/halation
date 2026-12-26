// Stores each person's projects. Cloudflare Access signs people in on /api,
// and every request is checked here again before it touches the database.
const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const MAX = 1_500_000;
let keys = { at: 0, list: [] };

const bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const part = s => JSON.parse(new TextDecoder().decode(bytes(s)));

async function signingKey(env, kid) {
  const age = Date.now() - keys.at;
  if (age > 3600e3 || (age > 60e3 && !keys.list.some(k => k.kid === kid))) {
    const r = await fetch(`${env.TEAM_DOMAIN}/cdn-cgi/access/certs`);
    if (!r.ok) throw Error('Access keys unavailable');
    keys = { at: Date.now(), list: (await r.json()).keys };
  }
  return keys.list.find(k => k.kid === kid);
}
async function signedInEmail(request, env) {
  try {
    const [head, body, signature] = request.headers.get('Cf-Access-Jwt-Assertion').split('.');
    const { alg, kid } = part(head);
    const jwk = alg === 'RS256' && await signingKey(env, kid);
    if (!jwk) return null;
    const rsa = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
    const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e }, rsa, false, ['verify']);
    if (!await crypto.subtle.verify(rsa, key, bytes(signature), new TextEncoder().encode(`${head}.${body}`))) return null;
    const c = part(body), now = Date.now() / 1000;
    const valid = c.iss === env.TEAM_DOMAIN && [c.aud].flat().includes(env.ACCESS_AUD) && c.exp > now && !(c.nbf > now + 60);
    return valid && typeof c.email === 'string' && c.email ? c.email.toLowerCase() : null;
  } catch { return null; }
}
async function read(env, email) {
  const row = await env.DB.prepare('SELECT rev, data FROM shows WHERE email = ?').bind(email).first();
  return { email, rev: row?.rev ?? 0, projects: row ? JSON.parse(row.data) : null };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!['/api/show', '/api/login'].includes(url.pathname)) return json({ error: 'Not found' }, 404);
    const email = await signedInEmail(request, env);

    if (url.pathname === '/api/login') {
      // Access has already asked for a sign-in by now, unless this is another hostname.
      if (email) return Response.redirect(`${url.origin}/`, 302);
      if (url.origin !== env.APP_ORIGIN) return Response.redirect(`${env.APP_ORIGIN}/api/login`, 302);
    }
    if (!email) return json({ error: 'Sign in first' }, 401);
    if (request.method === 'GET') return json(await read(env, email));
    if (request.method !== 'PUT') return json({ error: 'Method not allowed' }, 405);
    if (request.headers.get('Origin') !== url.origin) return json({ error: 'Wrong origin' }, 403);

    const text = await request.text();
    if (text.length > MAX) return json({ error: 'Too large' }, 413);
    let body;
    try { body = JSON.parse(text); } catch {}
    if (!Array.isArray(body?.projects) || !Number.isInteger(body.rev) || body.rev < 0) return json({ error: 'Bad request' }, 400);

    // Only writes over the revision the browser last saw, so nothing is lost silently.
    const data = JSON.stringify(body.projects), when = new Date().toISOString();
    const { meta } = await (body.rev === 0
      ? env.DB.prepare('INSERT INTO shows (email, rev, data, updated) VALUES (?, 1, ?, ?) ON CONFLICT DO NOTHING').bind(email, data, when)
      : env.DB.prepare('UPDATE shows SET rev = rev + 1, data = ?, updated = ? WHERE email = ? AND rev = ?').bind(data, when, email, body.rev)).run();
    return meta.changes ? json({ email, rev: body.rev + 1 }) : json(await read(env, email), 409);
  },
};
