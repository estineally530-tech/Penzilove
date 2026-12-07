
import {
  json, fail, uid, hashPassword, verifyPassword, sha256Hex,
  createSession, sessionCookie, clearCookie, currentUser, requireUser,
  publicProfile, selfProfile, parseJson, getConfig, sendEmail,
} from './lib.js';
import { startPayment, isValidPayerRef, fulfilPayment, settlePayment } from './payments.js';
import { handleSupport } from './support.js';

const COUNTIES = [
  'Nairobi', 'Mombasa', 'Kisumu', 'Nakuru', 'Eldoret', 'Thika', 'Machakos',
  'Nyeri', 'Meru', 'Kakamega', 'Kitale', 'Garissa', 'Malindi', 'Kericho', 'Naivasha',
];
const DEMO_TOWNS = {
  demo_wanjiru: 'Juja',
  demo_achieng: 'Kisumu CBD',
  demo_brian: 'Roysambu',
  demo_njeri: 'Nakuru Town',
  demo_amina: 'Nyali',
  demo_faith: 'Eldoret Town',
  demo_otieno: 'Kondele',
  demo_kiptoo: 'Langas',
};


const PLANS = {
  premium_day:   { label: 'Premium — 1 day',   amount: 30,  days: 1 },
  premium_week:  { label: 'Premium — 1 week',  amount: 150, days: 7 },
  premium_month: { label: 'Premium — 1 month', amount: 500, days: 30 },
  boost_super:   { label: 'Super Penzi Boost', amount: 50,  hours: 1 },
  boost_mega:    { label: 'Mega Boost',        amount: 100, hours: 3 },
};

export async function handleApi(request, env, url) {
  const path = url.pathname.replace(/\/+$/, '') || '/api';
  const method = request.method;
  const route = (m, pattern, handler) => ({ m, pattern, handler });

  const routes = [
    route('POST', /^\/api\/auth\/signup$/, signup),
    route('GET',  /^\/api\/auth\/verify$/, verifyEmail),
    route('POST', /^\/api\/auth\/login$/, login),
    route('POST', /^\/api\/auth\/logout$/, logout),
    route('POST', /^\/api\/auth\/resend$/, resendVerification),

    route('GET',   /^\/api\/me$/, getMe),
    route('PATCH', /^\/api\/me$/, updateMe),

    route('GET',  /^\/api\/onboarding$/, getOnboarding),
    route('POST', /^\/api\/onboarding$/, postOnboarding),

    route('GET',  /^\/api\/discover$/, discover),
    route('POST', /^\/api\/likes$/, sendLike),
    route('GET',  /^\/api\/likes$/, receivedLikes),
    route('GET',  /^\/api\/matches$/, listMatches),

    route('GET',  /^\/api\/chat\/([^/]+)$/, getChat),
    route('POST', /^\/api\/chat\/([^/]+)$/, postMessage),
    route('POST', /^\/api\/chat\/([^/]+)\/block$/, blockMatch),
    route('POST', /^\/api\/chat\/([^/]+)\/report$/, reportMatch),
    route('POST', /^\/api\/chat\/([^/]+)\/unmatch$/, unmatch),

    route('GET',  /^\/api\/coach$/, coach),

    route('POST', /^\/api\/verification$/, submitVerification),
    route('GET',  /^\/api\/verification$/, verificationStatus),

    route('GET',  /^\/api\/plans$/, plans),
    route('POST', /^\/api\/premium\/checkout$/, premiumCheckout),
    route('POST', /^\/api\/boost\/checkout$/, boostCheckout),
    route('POST', /^\/api\/payments\/webhook$/, paymentWebhook),
    route('GET',  /^\/api\/payments\/([^/]+)$/, paymentStatus),
    route('POST', /^\/api\/support$/, handleSupport),
    route('GET',  /^\/api\/featured$/, featured),

    route('GET',  /^\/api\/config$/, siteConfig),
    route('POST', /^\/api\/photos$/, uploadPhoto),
    route('GET',  /^\/api\/photos\/(.+)$/, servePhoto),
  ];

  for (const r of routes) {
    if (r.m !== method) continue;
    const match = path.match(r.pattern);
    if (match) return r.handler(request, env, url, ...match.slice(1));
  }

  return fail('Not found', 404);
}

async function signup(request, env) {
  const form = await request.formData();
  const get = (k) => (form.get(k) || '').toString().trim();

  const email = get('email').toLowerCase();
  const password = get('password');
  const name = get('name');
  const age = parseInt(get('age'), 10);
  const gender = get('gender');
  const county = get('county');
  const lookingFor = get('looking_for');
  const interests = parseJson(get('interests') || '[]', []);

  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail('Enter a valid email address');
  if (password.length < 8) return fail('Password must be at least 8 characters');
  if (!name) return fail('Name is required');
  if (!Number.isFinite(age) || age < 18 || age > 99) return fail('You must be 18 or older');
  if (!['female', 'male', 'other'].includes(gender)) return fail('Select a gender');
  if (!COUNTIES.includes(county)) return fail('Select your county');
  if (!['Marriage', 'Vibes', 'Friendship'].includes(lookingFor)) return fail('Select what you are looking for');

  const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
  if (existing) return fail('An account with that email already exists', 409);

  const { hash, salt } = await hashPassword(password);
  const userId = uid('u_');

  let selfieKey = null;
  const selfie = form.get('selfie');
  if (selfie && typeof selfie === 'object' && selfie.size > 0 && env.PHOTOS) {
    selfieKey = `photos/${userId}/${uid()}${extOf(selfie.type)}`;
    await env.PHOTOS.put(selfieKey, await selfie.arrayBuffer(), {
      httpMetadata: { contentType: selfie.type || 'image/jpeg' },
    });
  }

  const photoKeys = selfieKey ? [selfieKey] : [];
  for (const field of ['photo1', 'photo2', 'photo3']) {
    const file = form.get(field);
    if (file && typeof file === 'object' && file.size > 0) {
      if (file.size > 8 * 1024 * 1024) return fail('Each photo must be under 8 MB');
      if (!env.PHOTOS) continue;
      const key = `photos/${userId}/${uid()}${extOf(file.type)}`;
      await env.PHOTOS.put(key, await file.arrayBuffer(), {
        httpMetadata: { contentType: file.type || 'image/jpeg' },
      });
      photoKeys.push(key);
    }
  }

  await env.DB.prepare(
    `INSERT INTO users (id, email, password_hash, password_salt, name, age, gender, county,
                        looking_for, interests, photos, selfie_key, blue_tick, email_verified)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
  ).bind(userId, email, hash, salt, name, age, gender, county, lookingFor,
         JSON.stringify(interests), JSON.stringify(photoKeys), selfieKey, selfieKey ? 1 : 0).run();

  const link = await issueVerification(env, userId, email);
  const { token } = await createSession(env, userId);

  await seedWelcomeChat(env, userId, gender);

  return json(
    { ok: true, user: selfProfile(await getUser(env, userId)), dev_verify_link: link },
    201,
    { 'set-cookie': sessionCookie(token) }
  );
}

async function issueVerification(env, userId, email) {
  const token = uid('v_') + uid('v_');
  const id = await sha256Hex(token);
  const expires = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
  await env.DB.prepare(
    'INSERT INTO email_tokens (id, user_id, purpose, expires_at) VALUES (?, ?, ?, ?)'
  ).bind(id, userId, 'verify_email', expires).run();

  const base = env.APP_URL || 'http://localhost:8787';
  const link = `${base}/api/auth/verify?token=${token}`;
  await sendEmail(env, {
    to: email,
    subject: 'Verify your email to continue',
    text: 'Click to verify your email to continue.',
    link,
  });
  return link;
}

async function verifyEmail(request, env, url) {
  const token = url.searchParams.get('token');
  if (!token) return fail('Missing token');
  const id = await sha256Hex(token);
  const row = await env.DB.prepare(
    `SELECT * FROM email_tokens
     WHERE id = ? AND purpose = 'verify_email' AND used_at IS NULL AND expires_at > datetime('now')`
  ).bind(id).first();
  if (!row) return fail('This verification link is invalid or has expired', 410);

  await env.DB.batch([
    env.DB.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').bind(row.user_id),
    env.DB.prepare("UPDATE email_tokens SET used_at = datetime('now') WHERE id = ?").bind(id),
  ]);

  return Response.redirect(`${env.APP_URL || url.origin}/#/verified`, 302);
}

async function resendVerification(request, env) {
  const user = await requireUser(request, env);
  if (user.email_verified) return json({ ok: true, already: true });
  const link = await issueVerification(env, user.id, user.email);
  return json({ ok: true, dev_verify_link: link });
}

async function login(request, env) {
  const body = await request.json().catch(() => ({}));
  const email = (body.email || '').toString().trim().toLowerCase();
  const password = (body.password || '').toString();
  if (!email || !password) return fail('Email and password are required');

  const user = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  if (!user || !user.password_hash) return fail('Incorrect email or password', 401);

  const ok = await verifyPassword(password, user.password_hash, user.password_salt);
  if (!ok) return fail('Incorrect email or password', 401);

  const { token } = await createSession(env, user.id);
  return json({ ok: true, user: selfProfile(user) }, 200, { 'set-cookie': sessionCookie(token) });
}

async function logout(request, env) {
  const cookie = request.headers.get('Cookie') || '';
  const token = cookie.match(/penzi_session=([^;]+)/)?.[1];
  if (token) {
    const id = await sha256Hex(token);
    await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(id).run();
  }
  return json({ ok: true }, 200, { 'set-cookie': clearCookie() });
}

const getUser = (env, id) => env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();

async function getMe(request, env) {
  const user = await currentUser(request, env);
  if (!user) return json({ user: null });
  return json({ user: selfProfile(user) });
}

async function updateMe(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const fields = [];
  const values = [];

  if (typeof body.bio === 'string') { fields.push('bio = ?'); values.push(body.bio.slice(0, 500)); }
  if (Array.isArray(body.interests)) { fields.push('interests = ?'); values.push(JSON.stringify(body.interests.slice(0, 12))); }
  if (typeof body.looking_for === 'string' && ['Marriage', 'Vibes', 'Friendship'].includes(body.looking_for)) {
    fields.push('looking_for = ?'); values.push(body.looking_for);
  }
  if (!fields.length) return fail('Nothing to update');

  values.push(user.id);
  await env.DB.prepare(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`).bind(...values).run();
  return json({ ok: true, user: selfProfile(await getUser(env, user.id)) });
}

// ---------------------------------------------------------------------------
// Mia / Mike onboarding bot — CEO approved lines, do not change
// ---------------------------------------------------------------------------
const BOT = {
  start: {
    male: 'Sasa bro! Karibu PenziLove. Mimi ni Mike, niko hapa kukusort na mpoa wako. Uko ready?',
    female: 'Sasa mpoa! Karibu PenziLove. Mimi ni Mia, niko hapa kukusort na boy wako. Uko ready?',
  },
  questions: [
    { key: 'type', male: 'Sawa bro. Type gani unataka? Mrefu? Mfupi? Slim? Thick? Funny? Mpoa wa vibes?', female: 'Sawa love. Type gani unataka? Mrefu? Mfupi? Slim? Thick? Funny? Boy wa vibes?' },
    { key: 'area', male: 'Sawa. Umesema uko {county}. Area gani unataka mpoa atoke?', female: 'Sawa. Umesema uko {county}. Area gani unataka boy atoke?' },
    { key: 'skin', male: 'Light skin ama dark skin? Ama any inakubamba?', female: 'Light skin ama dark skin? Ama any inakubamba?' },
    { key: 'tribe', male: 'Tribe ina matter kwako ama any tribe iko sawa?', female: 'Tribe ina matter kwako ama any tribe iko sawa?' },
    { key: 'hair', male: 'Sawa bro. Last one. Hairstyle ya dem humatter kwako? Like kunyoa, dredz na kusuka? Ama any iko sawa?', female: 'Sawa love. Last one. Hair style ya jamaa ina matter kwako? Kuna wa dredi, bald na trimmed hair. Na beard? Unapenda clean shaven, beard kidogo, ama big beard?' },
  ],
  after: 'Sawa. Wacha nione your matches you choose.',
  lookNow: 'Nikuangalie wenye wako online sahi?',
  reveal: 'Sawasawa, ndio hawa sasa 👇',
};

const coachFor = (user) => (user.gender === 'male' ? 'Mike' : 'Mia');
const lineFor = (obj, user) => {
  const raw = user.gender === 'male' ? obj.male : obj.female;
  return raw.replace('{county}', user.county || '');
};

function botTranscript(user, step, answers) {
  const Q = BOT.questions.length;
  const t = [{ from: 'bot', text: lineFor(BOT.start, user) }];
  for (let i = 0; i < Q; i++) {
    if (step < i + 1) break;
    t.push({ from: 'bot', text: lineFor(BOT.questions[i], user) });
    const a = answers[BOT.questions[i].key];
    if (a) t.push({ from: 'user', text: a });
  }
  if (step >= Q + 1) {
    t.push({ from: 'bot', text: BOT.after });
    t.push({ from: 'bot', text: BOT.lookNow });
  }
  return t;
}

async function getOnboarding(request, env) {
  const user = await requireUser(request, env);
  const row = await env.DB.prepare('SELECT * FROM onboarding WHERE user_id = ?').bind(user.id).first();
  const step = row?.step ?? 0;
  const answers = parseJson(row?.answers || '{}', {});
  return json({
    coach: coachFor(user),
    step,
    answers,
    completed: !!row?.completed,
    transcript: botTranscript(user, step, answers),
  });
}

async function postOnboarding(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const answer = (body.answer || '').toString().trim().slice(0, 500);
  if (!answer) return fail('Type an answer');

  const row = await env.DB.prepare('SELECT * FROM onboarding WHERE user_id = ?').bind(user.id).first();
  let step = row?.step ?? 0;
  const answers = parseJson(row?.answers || '{}', {});
  let completed = !!row?.completed;

  const Q = BOT.questions.length;
  if (step === 0) {
    step = 1;
  } else if (step >= 1 && step <= Q) {
    answers[BOT.questions[step - 1].key] = answer;
    step += 1;
  } else if (step === Q + 1) {
    completed = true;
  }

  await env.DB.prepare(
    `INSERT INTO onboarding (user_id, step, answers, completed, updated_at)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET
       step = excluded.step, answers = excluded.answers,
       completed = excluded.completed, updated_at = datetime('now')`
  ).bind(user.id, step, JSON.stringify(answers), completed ? 1 : 0).run();

  return json({
    coach: coachFor(user),
    step,
    answers,
    completed,
    transcript: botTranscript(user, step, answers),
  });
}

// ---------------------------------------------------------------------------
// Discover / likes / matches
// ---------------------------------------------------------------------------
async function discover(request, env) {
  const user = await requireUser(request, env);
  const rows = await env.DB.prepare(
    `SELECT * FROM users
     WHERE id != ?
       AND is_demo = 1
       AND id NOT IN (SELECT blocked FROM blocks WHERE blocker = ?)
       AND id NOT IN (SELECT blocker FROM blocks WHERE blocked = ?)
     ORDER BY (verification_status = 'verified') DESC, created_at DESC
     LIMIT 20`
  ).bind(user.id, user.id, user.id).all();

  const premium = isPremium(user);
  const profiles = rows.results.map((r) => publicProfile(r, { locked: !premium }));
  return json({ profiles, premium });
}

async function sendLike(request, env) {
  const user = await requireUser(request, env);
  const { to_user } = await request.json().catch(() => ({}));
  if (!to_user || to_user === user.id) return fail('Invalid target');

  await env.DB.prepare('INSERT OR IGNORE INTO likes (id, from_user, to_user) VALUES (?, ?, ?)')
    .bind(uid('l_'), user.id, to_user).run();

  const back = await env.DB.prepare('SELECT id FROM likes WHERE from_user = ? AND to_user = ?')
    .bind(to_user, user.id).first();

  let matched = false;
  if (back) {
    const [a, b] = [user.id, to_user].sort();
    await env.DB.prepare('INSERT OR IGNORE INTO matches (id, user_a, user_b) VALUES (?, ?, ?)')
      .bind(uid('m_'), a, b).run();
    matched = true;
  }
  return json({ ok: true, matched });
}

async function receivedLikes(request, env) {
  const user = await requireUser(request, env);
  const rows = await env.DB.prepare(
    `SELECT u.* FROM likes l JOIN users u ON u.id = l.from_user
     WHERE l.to_user = ? ORDER BY l.created_at DESC LIMIT 20`
  ).bind(user.id).all();

  const premium = isPremium(user);
  const profiles = rows.results.map((r) => publicProfile(r, { locked: !premium }));
  return json({ likes: profiles, premium, total: profiles.length });
}

async function listMatches(request, env) {
  const user = await requireUser(request, env);
  const rows = await env.DB.prepare(
    `SELECT m.id AS match_id, u.*,
            (SELECT body FROM messages WHERE match_id = m.id ORDER BY created_at DESC LIMIT 1) AS last_message,
            (SELECT created_at FROM messages WHERE match_id = m.id ORDER BY created_at DESC LIMIT 1) AS last_at
     FROM matches m
     JOIN users u ON u.id = CASE WHEN m.user_a = ? THEN m.user_b ELSE m.user_a END
     WHERE (m.user_a = ? OR m.user_b = ?) AND m.unmatched = 0
     ORDER BY COALESCE(last_at, m.created_at) DESC`
  ).bind(user.id, user.id, user.id).all();

  return json({
    matches: rows.results.map((r) => ({
      match_id: r.match_id,
      profile: publicProfile(r),
      last_message: r.last_message,
      last_at: r.last_at,
    })),
  });
}

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------
async function loadMatch(env, matchId, userId) {
  const m = await env.DB.prepare('SELECT * FROM matches WHERE id = ?').bind(matchId).first();
  if (!m) throw Object.assign(new Error('Conversation not found'), { status: 404 });
  if (m.user_a !== userId && m.user_b !== userId) {
    throw Object.assign(new Error('Conversation not found'), { status: 404 });
  }
  const otherId = m.user_a === userId ? m.user_b : m.user_a;
  const other = await getUser(env, otherId);
  return { match: m, other };
}

async function getChat(request, env, url, matchId) {
  const user = await requireUser(request, env);
  const { match, other } = await loadMatch(env, matchId, user.id);

  const msgs = await env.DB.prepare(
    'SELECT * FROM messages WHERE match_id = ? ORDER BY created_at ASC LIMIT 200'
  ).bind(matchId).all();

  const nudge = msgs.results.length >= 10;

  return json({
    match_id: matchId,
    unmatched: !!match.unmatched,
    nudge,
    profile: publicProfile(other),
    messages: msgs.results.map((m) => ({
      id: m.id,
      mine: m.sender_id === user.id,
      kind: m.kind,
      body: m.body,
      at: m.created_at,
    })),
  });
}

async function postMessage(request, env, url, matchId) {
  const user = await requireUser(request, env);
  const { match } = await loadMatch(env, matchId, user.id);
  if (match.unmatched) return fail('This conversation has ended', 409);

  if (!isPremium(user)) {
    const alreadyToday = await env.DB.prepare(
      `SELECT 1 AS x FROM messages
       WHERE sender_id = ? AND match_id = ? AND date(created_at) = date('now') LIMIT 1`
    ).bind(user.id, matchId).first();

    if (!alreadyToday) {
      const started = await env.DB.prepare(
        `SELECT COUNT(DISTINCT match_id) AS n FROM messages
         WHERE sender_id = ? AND date(created_at) = date('now')`
      ).bind(user.id).first();

      if ((started?.n || 0) >= 2) {
        return fail('Free members get 2 chats a day. Go Premium for unlimited chats.', 402);
      }
    }
  }

  const body = await request.json().catch(() => ({}));
  const text = (body.body || '').toString().trim();
  const kind = ['text', 'photo', 'voice'].includes(body.kind) ? body.kind : 'text';
  if (!text) return fail('Message is empty');

  const digits = text.replace(/[^\d]/g, '');
  if (/(254|0)(7\d{8}|1\d{8})/.test(digits)) {
    return fail("For your safety, keep chatting here. Don't share numbers until you meet in public.", 422);
  }

  const id = uid('msg_');
  await env.DB.prepare(
    'INSERT INTO messages (id, match_id, sender_id, kind, body) VALUES (?, ?, ?, ?, ?)'
  ).bind(id, matchId, user.id, kind, text.slice(0, 2000)).run();

  return json({ ok: true, id });
}

async function blockMatch(request, env, url, matchId) {
  const user = await requireUser(request, env);
  const { other } = await loadMatch(env, matchId, user.id);
  await env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO blocks (id, blocker, blocked) VALUES (?, ?, ?)')
      .bind(uid('b_'), user.id, other.id),
    env.DB.prepare('UPDATE matches SET unmatched = 1 WHERE id = ?').bind(matchId),
  ]);
  return json({ ok: true });
}

async function reportMatch(request, env, url, matchId) {
  const user = await requireUser(request, env);
  const { other } = await loadMatch(env, matchId, user.id);
  const body = await request.json().catch(() => ({}));
  const reason = (body.reason || 'unspecified').toString().slice(0, 100);
  await env.DB.prepare(
    'INSERT INTO reports (id, reporter, reported, reason, details) VALUES (?, ?, ?, ?, ?)'
  ).bind(uid('r_'), user.id, other.id, reason, (body.details || '').toString().slice(0, 1000)).run();
  return json({ ok: true });
}

async function unmatch(request, env, url, matchId) {
  const user = await requireUser(request, env);
  await loadMatch(env, matchId, user.id);
  await env.DB.prepare('UPDATE matches SET unmatched = 1 WHERE id = ?').bind(matchId).run();
  return json({ ok: true });
}

// ---------------------------------------------------------------------------
// Coach
// ---------------------------------------------------------------------------
async function coach(request, env) {
  const user = await requireUser(request, env);
  const today = new Date().toISOString().slice(0, 10);
  const coachName = user.gender === 'male' ? 'Mike' : 'Mia';

  let pick = await env.DB.prepare(
    'SELECT * FROM coach_picks WHERE user_id = ? AND pick_date = ?'
  ).bind(user.id, today).first();

  if (!pick) {
    const want = user.gender === 'male' ? 'female' : 'male';
    const candidate = await env.DB.prepare(
      `SELECT * FROM users WHERE is_demo = 1 AND gender = ? AND id != ?
       ORDER BY RANDOM() LIMIT 1`
    ).bind(want, user.id).first();

    if (!candidate) return json({ coach: coachName, pick: null });

    const shared = parseJson(candidate.interests, [])[0] || 'good conversation';
    const message = `You both like ${shared.toLowerCase()} and want ${candidate.looking_for.toLowerCase()} — say hi.`;

    pick = {
      id: uid('cp_'), user_id: user.id, coach: coachName,
      pick_user: candidate.id, message, pick_date: today,
    };
    await env.DB.prepare(
      `INSERT INTO coach_picks (id, user_id, coach, pick_user, message, pick_date)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).bind(pick.id, pick.user_id, pick.coach, pick.pick_user, pick.message, pick.pick_date).run();
  }

  const profile = await getUser(env, pick.pick_user);
  return json({
    coach: pick.coach,
    message: pick.message,
    pick: profile ? publicProfile(profile, { locked: !isPremium(user) }) : null,
  });
}

// ---------------------------------------------------------------------------
// Verification
// ---------------------------------------------------------------------------
async function submitVerification(request, env) {
  const user = await requireUser(request, env);
  const form = await request.formData();
  const idDoc = form.get('id_document');
  const selfie = form.get('selfie');

  if (!env.PHOTOS) return fail('Document storage is not enabled on this account yet.', 503);
  if (!idDoc || typeof idDoc !== 'object' || idDoc.size === 0) return fail('Upload your ID');
  if (!selfie || typeof selfie !== 'object' || selfie.size === 0) return fail('Take a selfie');
  if (idDoc.size > 10 * 1024 * 1024 || selfie.size > 10 * 1024 * 1024) {
    return fail('Files must be under 10 MB');
  }

  const idKey = `verification/${user.id}/id-${Date.now()}${extOf(idDoc.type)}`;
  const selfieKey = `verification/${user.id}/selfie-${Date.now()}${extOf(selfie.type)}`;

  await env.PHOTOS.put(idKey, await idDoc.arrayBuffer(), {
    httpMetadata: { contentType: idDoc.type || 'image/jpeg' },
  });
  await env.PHOTOS.put(selfieKey, await selfie.arrayBuffer(), {
    httpMetadata: { contentType: selfie.type || 'image/jpeg' },
  });

  await env.DB.prepare("UPDATE users SET verification_status = 'pending' WHERE id = ?")
    .bind(user.id).run();

  return json({ ok: true, status: 'pending', review_hours: 24 });
}

async function verificationStatus(request, env) {
  const user = await requireUser(request, env);
  return json({ status: user.verification_status });
}

// ---------------------------------------------------------------------------
// Premium / boosts / M-Pesa
// ---------------------------------------------------------------------------
async function plans(request, env) {
  return json({
    plans: Object.entries(PLANS).map(([id, p]) => ({ id, ...p })),
    payment: {
      provider: await getConfig(env, 'payment_provider', 'instasend'),
      field_label: await getConfig(env, 'payment_field_label', 'M-Pesa Number'),
      field_placeholder: await getConfig(env, 'payment_field_placeholder', 'e.g. 0712 345 678'),
    },
  });
}

async function premiumCheckout(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const plan = PLANS[body.plan];
  if (!plan || !body.plan.startsWith('premium_')) return fail('Unknown plan');
  return checkout(env, user, body.plan, plan, body.payer_ref);
}

async function boostCheckout(request, env) {
  const user = await requireUser(request, env);
  const body = await request.json().catch(() => ({}));
  const plan = PLANS[body.plan];
  if (!plan || !body.plan.startsWith('boost_')) return fail('Unknown plan');
  return checkout(env, user, body.plan, plan, body.payer_ref);
}

async function checkout(env, user, product, plan, payerRef) {
  const ref = (payerRef || '').toString().trim();
  if (!isValidPayerRef(ref)) return fail('Enter a valid M-Pesa number');

  const provider = await getConfig(env, 'payment_provider', 'instasend');
  const paymentId = uid('pay_');

  await env.DB.prepare(
    `INSERT INTO payments (id, user_id, product, amount_kes, provider, payer_ref, status)
     VALUES (?, ?, ?, ?, ?, ?, 'pending')`
  ).bind(paymentId, user.id, product, plan.amount, provider, ref).run();

  const result = await startPayment(env, {
    payment: { id: paymentId },
    plan,
    user,
    payerRef: ref,
  });

  return json({
    ok: true,
    payment_id: paymentId,
    amount_kes: plan.amount,
    product,
    provider,
    status: result.status || 'pending',
    message: result.message,
  });
}

async function paymentStatus(request, env, url, paymentId) {
  const user = await requireUser(request, env);
  const payment = await env.DB.prepare(
    'SELECT * FROM payments WHERE id = ? AND user_id = ?'
  ).bind(paymentId, user.id).first();

  if (!payment) return fail('Payment not found', 404);

  const status = await settlePayment(env, payment);
  return json({
    id: payment.id,
    status,
    product: payment.product,
    amount_kes: payment.amount_kes,
  });
}

async function paymentWebhook(request, env) {
  const secret = request.headers.get('x-webhook-secret') || '';
  if (!env.PAYMENT_WEBHOOK_SECRET || secret !== env.PAYMENT_WEBHOOK_SECRET) {
    return fail('Unauthorized', 401);
  }

  const body = await request.json().catch(() => ({}));
  const paymentId = body.reference || body.payment_id;
  const status = (body.status || '').toLowerCase();
  const providerRef = body.transaction_id || body.provider_ref || null;

  if (!paymentId) return fail('Missing reference');

  if (['success', 'successful', 'paid', 'completed'].includes(status)) {
    await fulfilPayment(env, { paymentId, providerRef });
    return json({ ok: true });
  }

  if (['failed', 'cancelled', 'canceled'].includes(status)) {
    await env.DB.prepare("UPDATE payments SET status = 'failed' WHERE id = ?")
      .bind(paymentId).run();
    return json({ ok: true });
  }

  return json({ ok: true, ignored: true });
}

// ---------------------------------------------------------------------------
// Config / photos
// ---------------------------------------------------------------------------
async function featured(request, env) {
  const rows = await env.DB.prepare(
    `SELECT * FROM users WHERE is_demo = 1
     ORDER BY (verification_status = 'verified') DESC, created_at DESC LIMIT 6`
  ).all();

  const profiles = rows.results.map((r) => ({
    id: r.id,
    name: r.name,
    age: r.age,
    gender: r.gender,
    county: r.county,
    town: DEMO_TOWNS[r.id] || r.county,
    verified: r.verification_status === 'verified',
    online: true,
    photo: parseJson(r.photos, [])[0] || null,
  }));

  return json({ profiles });
}


async function siteConfig(request, env) {
  return json({
    app_name: env.APP_NAME || 'Penzi',
    social_proof: await getConfig(env, 'social_proof', ''),
    counties: COUNTIES,
  });
}

async function uploadPhoto(request, env) {
  const user = await requireUser(request, env);
  if (!env.PHOTOS) return fail('Photo storage is not enabled on this account yet.', 503);
  const form = await request.formData();
  const file = form.get('photo');
  if (!file || typeof file !== 'object' || file.size === 0) return fail('No photo uploaded');
  if (file.size > 8 * 1024 * 1024) return fail('Photo must be under 8 MB');

  const key = `photos/${user.id}/${uid()}${extOf(file.type)}`;
  await env.PHOTOS.put(key, await file.arrayBuffer(), {
    httpMetadata: { contentType: file.type || 'image/jpeg' },
  });

  const photos = parseJson(user.photos, []);
  photos.push(key);
  await env.DB.prepare('UPDATE users SET photos = ? WHERE id = ?')
    .bind(JSON.stringify(photos.slice(0, 6)), user.id).run();

  return json({ ok: true, key });
}

async function servePhoto(request, env, url, key) {
  const decoded = decodeURIComponent(key);
  if (decoded.startsWith('verification/')) return fail('Not found', 404);
  if (!env.PHOTOS) return fail('Not found', 404);

  const object = await env.PHOTOS.get(decoded);
  if (!object) return fail('Not found', 404);

  return new Response(object.body, {
    headers: {
      'content-type': object.httpMetadata?.contentType || 'application/octet-stream',
      'cache-control': 'public, max-age=86400',
    },
  });
}

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------
// Launch promo — everyone gets Premium until this date.
const FREE_UNTIL = new Date('2026-12-20T23:59:59Z').getTime();

function isPremium(user) {
  if (Date.now() < FREE_UNTIL) return true;
  if (!user.is_premium) return false;
  if (!user.premium_until) return true;
  return new Date(user.premium_until).getTime() > Date.now();
}

function extOf(mime) {
  const map = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/heic': '.heic' };
  return map[mime] || '.jpg';
}

async function seedWelcomeChat(env, userId, gender) {
  const want = gender === 'male' ? 'female' : 'male';
  const demo = await env.DB.prepare(
    'SELECT * FROM users WHERE is_demo = 1 AND gender = ? ORDER BY RANDOM() LIMIT 1'
  ).bind(want).first();
  if (!demo) return;

  const [a, b] = [userId, demo.id].sort();
  const matchId = uid('m_');
  await env.DB.prepare('INSERT OR IGNORE INTO matches (id, user_a, user_b) VALUES (?, ?, ?)')
    .bind(matchId, a, b).run();

  const seed = [
    [demo.id, 'text', `Hi! I saw we both like ${parseJson(demo.interests, [])[0] || 'good conversation'}. How is your week going?`],
    [userId, 'text', 'Hey! It is going well, busy week but I cannot complain. How about you?'],
    [demo.id, 'text', 'Same here. I was thinking of going for a hike this weekend if the weather holds.'],
    [demo.id, 'voice', 'voice-note-1.mp3'],
  ];
  for (const [sender, kind, body] of seed) {
    await env.DB.prepare(
      'INSERT INTO messages (id, match_id, sender_id, kind, body) VALUES (?, ?, ?, ?, ?)'
    ).bind(uid('msg_'), matchId, sender, kind, body).run();
  }
}
