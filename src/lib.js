// Small helpers: JSON responses, password hashing, sessions, cookies.

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  });

export const fail = (message, status = 400) => json({ error: message }, status);

export const uid = (prefix = '') =>
  prefix + crypto.randomUUID().replace(/-/g, '').slice(0, 20);

export function b64(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

export function unb64(str) {
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function sha256Hex(input) {
  const data = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const PBKDF2_ITERATIONS = 100_000;

export async function hashPassword(password, saltB64) {
  const salt = saltB64 ? unb64(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' }, key, 256
  );
  return { hash: b64(new Uint8Array(bits)), salt: b64(salt) };
}

export async function verifyPassword(password, hashB64, saltB64) {
  const { hash } = await hashPassword(password, saltB64);
  if (hash.length !== hashB64.length) return false;
  let diff = 0;
  for (let i = 0; i < hash.length; i++) diff |= hash.charCodeAt(i) ^ hashB64.charCodeAt(i);
  return diff === 0;
}

export const SESSION_COOKIE = 'penzi_session';
const SESSION_DAYS = 30;

export async function createSession(env, userId) {
  const token = b64(crypto.getRandomValues(new Uint8Array(32))).replace(/[^A-Za-z0-9]/g, '');
  const id = await sha256Hex(token);
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  await env.DB.prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(id, userId, expires)
    .run();
  return { token, expires };
}

export function sessionCookie(token) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`;
}

export function clearCookie() {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export function readCookie(request, name) {
  const header = request.headers.get('Cookie') || '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}

export async function currentUser(request, env) {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const id = await sha256Hex(token);
  const row = await env.DB.prepare(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.id = ? AND s.expires_at > datetime('now')`
  ).bind(id).first();
  return row || null;
}

export async function requireUser(request, env) {
  const user = await currentUser(request, env);
  if (!user) throw Object.assign(new Error('Not signed in'), { status: 401 });
  return user;
}

export function parseJson(value, fallback) {
  try { return JSON.parse(value); } catch { return fallback; }
}

export function publicProfile(row, { locked = false } = {}) {
  return {
    id: row.id,
    name: locked ? row.name.charAt(0) + '•••' : row.name,
    age: row.age,
    gender: row.gender,
    county: row.county,
    looking_for: row.looking_for,
    interests: parseJson(row.interests, []),
    bio: locked ? null : row.bio,
    photos: locked ? [] : parseJson(row.photos, []),
    verified: row.verification_status === 'verified',
    is_demo: !!row.is_demo,
    locked,
  };
}


export function selfProfile(row) {
  const photos = parseJson(row.photos, []);
  const interests = parseJson(row.interests, []);

  let pct = 0;
  if (row.name) pct += 10;
  if (row.age) pct += 10;
  if (row.county) pct += 10;
  if (row.looking_for) pct += 10;
  if (row.bio) pct += 15;
  if (interests.length >= 3) pct += 15;
  if (photos.length >= 1) pct += 15;
  if (row.selfie_key) pct += 10;
  if (row.verification_status === 'verified') pct += 5;

  return {
    id: row.id,
    email: row.email,
    name: row.name,
    age: row.age,
    gender: row.gender,
    county: row.county,
    looking_for: row.looking_for,
    interests,
    bio: row.bio,
    photos,
    email_verified: !!row.email_verified,
    verification_status: row.verification_status,
    is_premium: !!row.is_premium,
    premium_until: row.premium_until,
    boost_until: row.boost_until,
    blue_tick: !!row.blue_tick,
      

    profile_completion: pct,
  };
}

export async function getConfig(env, key, fallback = '') {
  const row = await env.DB.prepare('SELECT value FROM config WHERE key = ?').bind(key).first();
  return row ? row.value : fallback;
}

export async function sendEmail(env, { to, subject, text, link }) {
  if (!env.RESEND_API_KEY) {
    console.log(`[email] to=${to} subject="${subject}"\n${text}${link ? `\n${link}` : ''}`);
    return { delivered: false, devLink: link };
  }

  const html = `<div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;padding:24px">
    <h2 style="color:#e11d48;margin:0 0 12px">PenziLove</h2>
    <p style="color:#3d3d46;line-height:1.6">${text}</p>
    ${link ? `<p style="margin:24px 0"><a href="${link}" style="background:#e11d48;color:#fff;padding:14px 28px;border-radius:999px;text-decoration:none;font-weight:700">Verify my email</a></p>` : ''}
    <p style="color:#9a9aa5;font-size:12px">If the button does not work, paste this link:<br>${link || ''}</p>
  </div>`;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.RESEND_API_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      from: 'PenziLove <hello@penzilove.co.ke>',
      to: [to],
      subject,
      text: `${text}\n\n${link || ''}`,
      html,
    }),
  });

  if (!res.ok) {
    console.error('[email] failed', res.status, await res.text());
    return { delivered: false };
  }

  return { delivered: true };
}
