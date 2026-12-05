// Penzi — single-page frontend. Vanilla JS, no build step.

const app = document.getElementById('app');
const toastEl = document.getElementById('toast');

const state = {
  user: null,
  config: { social_proof: '', counties: [], app_name: 'Penzi' },
  signupInterests: new Set(),
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => toastEl.classList.remove('show'), 2600);
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    credentials: 'same-origin',
    ...opts,
    headers: opts.body instanceof FormData
      ? opts.headers
      : { 'content-type': 'application/json', ...(opts.headers || {}) },
  });
  let data = {};
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// Deterministic illustrated avatar — no real people's photos are used.
function avatarFor(profile, size = 240) {
  if (profile.photos && profile.photos.length && !profile.locked) {
    return `/api/photos/${encodeURIComponent(profile.photos[0])}`;
  }
  const seed = profile.name || profile.id || 'Penzi';
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) % 360;
  const a = `hsl(${h} 58% 68%)`;
  const b = `hsl(${(h + 38) % 360} 52% 48%)`;
  const initials = seed.replace(/[^A-Za-z ]/g, '').split(' ').filter(Boolean)
    .map((w) => w[0]).slice(0, 2).join('').toUpperCase() || 'P';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/>
    </linearGradient></defs>
    <rect width="100%" height="100%" fill="url(#g)"/>
    <circle cx="${size * 0.5}" cy="${size * 0.38}" r="${size * 0.16}" fill="rgba(255,255,255,.28)"/>
    <text x="50%" y="72%" font-family="Georgia,serif" font-size="${size * 0.3}"
      fill="rgba(255,255,255,.92)" text-anchor="middle">${initials}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const verifiedBadge = (p) =>
  p.verified ? '<span class="badge-verified" title="Verified">✓</span>' : '';

const timeOf = (iso) => {
  if (!iso) return '';
  const d = new Date(iso.replace(' ', 'T') + (iso.includes('Z') ? '' : 'Z'));
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------
const routes = [
    [/^\/$/, async () => (await fetch('/landing.html')).text()],

  [/^\/signup$/, signupScreen],
  [/^\/login$/, loginScreen],
  [/^\/verified$/, verifiedScreen],
  [/^\/discover$/, discoverScreen],
  [/^\/likes$/, likesScreen],
  [/^\/matches$/, matchesScreen],
  [/^\/chat\/([^/]+)$/, chatScreen],
  [/^\/coach$/, coachScreen],
  [/^\/verify$/, verificationScreen],
  [/^\/premium$/, premiumScreen],
  [/^\/boost$/, boostScreen],
  [/^\/profile$/, profileScreen],
    [/^\/privacy$/, privacyScreen],
  [/^\/terms$/, termsScreen],

];

async function render() {
  const hash = location.hash.replace(/^#/, '') || '/';
  const path = hash.split('?')[0];

  if (!state.user) {
    try {
      const { user } = await api('/api/me');
      state.user = user;
    } catch { state.user = null; }
  }

    const needsAuth = !['/', '/signup', '/login', '/verified', '/privacy', '/terms'].includes(path);

  if (needsAuth && !state.user) return go('/login');

  for (const [re, fn] of routes) {
    const m = path.match(re);
    if (m) {
      app.innerHTML = await fn(...m.slice(1));
      afterRender(path, m.slice(1));
      window.scrollTo(0, 0);
      return;
    }
  }
  go('/');
}

function go(path) {
  if (location.hash === '#' + path) render();
  else location.hash = path;
}

function nav(active) {
  if (!state.user) return '';
  const items = [
    ['/discover', '🔍', 'Discover'],
    ['/likes', '💛', 'Likes'],
    ['/matches', '💬', 'Matches'],
    ['/coach', '✨', 'Coach'],
    ['/profile', '👤', 'Profile'],
  ];
  return `<nav class="nav">${items.map(([href, ico, label]) => `
    <a href="#${href}" class="${active === href ? 'active' : ''}">
      <span class="ico">${ico}</span>${label}
    </a>`).join('')}</nav>`;
}

function topbar(title, right = '') {
  return `<header class="topbar">
    <h2>${esc(title)}</h2>
    <div class="spacer"></div>${right}
  </header>`;
}

// ---------------------------------------------------------------------------
// Landing
// ---------------------------------------------------------------------------
async function landing() {
  if (!state.config.social_proof) {
    try { state.config = { ...state.config, ...(await api('/api/config')) }; } catch {}
  }
  const proof = state.config.social_proof;

  return `
  <div class="promo-bar">FREE until 20th Dec — 16 days left</div>

  <div class="hero">
    <span class="brand">Penzi<span>Love</span></span>
    <span class="hero-badge">Kenya's verified dating app</span>
    <h1>Find Your Person.<br/>In Your Town.</h1>
    <p>Real profiles, verified people, and conversations that go somewhere.</p>
    ${proof ? `<div class="social-proof"><span class="dot"></span>${esc(proof)}</div>` : ''}
    <div class="area-line">Juja · Thika · Roysambu · Umoja · Westlands</div>
  </div>

  <div class="screen">
    <div class="card card-warm">
      <div style="display:flex;gap:12px;align-items:flex-start">
        <div style="font-size:1.8rem">👩🏾‍🏫</div>
        <div>
          <div class="profile-name" style="font-size:1rem">Coach Mia</div>
          <p style="margin:4px 0 0;font-size:.9rem">"Sasa mpoa! Mimi ni Mia. I'll pick someone for you every morning — someone who actually fits."</p>
        </div>
      </div>
    </div>

    <div class="card">
      <h3>How it works</h3>
      <div class="steps">
        <div class="step"><span class="num">1</span><span class="txt">Create a profile with your photos and what you are looking for.</span></div>
        <div class="step"><span class="num">2</span><span class="txt">Verify your email, then verify your identity for the gold badge.</span></div>
        <div class="step"><span class="num">3</span><span class="txt">Discover people near you and start a real conversation.</span></div>
      </div>
      <a class="btn" href="#/signup">Join free</a>
      <div style="height:10px"></div>
      <a class="btn btn-ghost" href="#/login">Sign in</a>
    </div>

    <div class="card">
      <h3>Safety first</h3>
      <p style="margin:0">Never send money. Meet in public. Tell a friend where you are going. Report anything that feels wrong — we review every report.</p>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
async function signupScreen() {
  if (!state.config.counties.length) {
    try { state.config = { ...state.config, ...(await api('/api/config')) }; } catch {}
  }
  const counties = state.config.counties.length
    ? state.config.counties
    : ['Nairobi', 'Mombasa', 'Kisumu', 'Nakuru', 'Eldoret'];
  const interests = ['Gospel music', 'Cooking', 'Hiking', 'Travel', 'Church', 'Fitness',
    'Reading', 'Movies', 'Afrobeats', 'Football', 'Farming', 'Coffee', 'Photography', 'Family'];

  return `
  ${topbar('Create your account')}
  <div class="screen">
    <form id="signup-form" class="card">
      <div class="field">
        <label for="name">Name</label>
        <input id="name" name="name" required placeholder="First name is fine" />
      </div>
      <div class="grid-2">
        <div class="field">
          <label for="age">Age</label>
          <input id="age" name="age" type="number" min="18" max="99" required placeholder="24" />
        </div>
        <div class="field">
          <label for="gender">Gender</label>
          <select id="gender" name="gender" required>
            <option value="">Select</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
            <option value="other">Other</option>
          </select>
        </div>
      </div>
      <div class="field">
        <label for="county">County</label>
        <select id="county" name="county" required>
          <option value="">Select your county</option>
          ${counties.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}
        </select>
      </div>
      <div class="field">
        <label for="looking_for">What are you looking for?</label>
        <select id="looking_for" name="looking_for" required>
          <option value="">Select</option>
          <option value="Serious">Serious</option>
          <option value="Friendship">Friendship</option>
          <option value="Marriage">Marriage</option>
        </select>
      </div>

      <div class="field">
        <label>Interests</label>
        <div class="chips" id="interest-chips">
          ${interests.map((i) => `<button type="button" class="chip" data-interest="${esc(i)}">${esc(i)}</button>`).join('')}
        </div>
        <div class="hint">Pick a few — this is how we match you.</div>
      </div>

      <div class="field">
        <label>Photos (up to 3)</label>
        <div class="grid-2">
          <label class="upload">Photo 1<input type="file" name="photo1" accept="image/*" /></label>
          <label class="upload">Photo 2<input type="file" name="photo2" accept="image/*" /></label>
        </div>
        <div style="height:10px"></div>
        <label class="upload">Photo 3<input type="file" name="photo3" accept="image/*" /></label>
      </div>

      <div class="divider"></div>

      <div class="field">
        <label for="email">Email</label>
        <input id="email" name="email" type="email" required placeholder="you@example.com" />
      </div>
      <div class="field">
        <label for="password">Password</label>
        <input id="password" name="password" type="password" minlength="8" required placeholder="At least 8 characters" />
      </div>

      <button class="btn" type="submit">Create account</button>
      <p style="text-align:center;margin:14px 0 0;font-size:.85rem">
        Already have an account? <a href="#/login">Sign in</a>
      </p>
    </form>
  </div>`;
}

async function loginScreen() {
  return `
  ${topbar('Welcome back')}
  <div class="screen">
    <form id="login-form" class="card">
      <div class="field">
        <label for="email">Email</label>
        <input id="email" name="email" type="email" required />
      </div>
      <div class="field">
        <label for="password">Password</label>
        <input id="password" name="password" type="password" required />
      </div>
      <button class="btn" type="submit">Sign in</button>
      <p style="text-align:center;margin:14px 0 0;font-size:.85rem">
        New here? <a href="#/signup">Create an account</a>
      </p>
    </form>
  </div>`;
}

async function verifiedScreen() {
  return `
  <div class="screen">
    <div class="card card-warm" style="text-align:center;margin-top:40px">
      <div style="font-size:2.6rem">✅</div>
      <h2>Email verified</h2>
      <p>You are all set. Let's find someone worth your time.</p>
      <a class="btn" href="#/discover">Start discovering</a>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Discover
// ---------------------------------------------------------------------------
async function discoverScreen() {
  const { profiles, premium } = await api('/api/discover');

  if (!profiles.length) {
    return `${topbar('Discover')}<div class="empty"><div class="big">🌾</div>
      <p>No profiles to show yet. Check back soon.</p></div>${nav('/discover')}`;
  }

  const cards = profiles.map((p) => `
    <article class="profile-card">
      ${p.is_demo ? '<span class="demo-flag">Demo profile</span>' : ''}
      <div class="profile-media ${p.locked ? 'blur' : ''}">
        <img src="${avatarFor(p)}" alt="${esc(p.name)}" loading="lazy" />
        ${p.locked ? `<div class="lock-overlay">
            <div class="lock-icon">🔒</div>
            <span>Go Premium to unblur</span>
          </div>` : ''}
      </div>
      <div class="profile-body">
        <div class="profile-name">${esc(p.name)}, ${p.age} ${verifiedBadge(p)}</div>
        <div class="profile-meta">${esc(p.county)} · Looking for ${esc(p.looking_for)}</div>
        ${p.bio ? `<p class="profile-bio">${esc(p.bio)}</p>` : ''}
        ${p.interests.length ? `<div class="tag-row">${p.interests.map((i) => `<span class="tag">${esc(i)}</span>`).join('')}</div>` : ''}
        <div style="height:12px"></div>
        <div class="btn-row">
          <button class="btn btn-ghost btn-sm" data-action="like" data-id="${esc(p.id)}">💛 Like</button>
          <button class="btn btn-sm" data-action="message" data-id="${esc(p.id)}">Say hi</button>
        </div>
      </div>
    </article>`).join('');

  return `
  ${topbar('Discover', premium
    ? '<span class="pill pill-gold">Premium</span>'
    : '<a class="btn btn-gold btn-sm" href="#/premium">Go Premium</a>')}
  <div class="screen">
    ${!premium ? `<div class="card card-gold">
      <p class="headline-gold">See who is really there — <em>unblur every profile.</em></p>
      <a class="btn btn-gold" href="#/premium">Unblur all profiles</a>
    </div>` : ''}
        <div class="profile-grid">${cards}</div>

  </div>
  ${nav('/discover')}`;
}

// ---------------------------------------------------------------------------
// Likes
// ---------------------------------------------------------------------------
async function likesScreen() {
  const { likes, premium, total } = await api('/api/likes');

  const body = likes.length
    ? `<div class="likes-grid">${likes.map((p) => `
        <article class="profile-card" style="margin:0">
          ${p.is_demo ? '<span class="demo-flag">Demo</span>' : ''}
          <div class="profile-media ${p.locked ? 'blur' : ''}">
            <img src="${avatarFor(p)}" alt="${esc(p.name)}" loading="lazy" />
            ${p.locked ? `<div class="lock-overlay"><div class="lock-icon">🔒</div></div>` : ''}
          </div>
          <div class="profile-body" style="padding:10px 12px 12px">
            <div class="profile-name" style="font-size:.98rem">${esc(p.name)}, ${p.age} ${verifiedBadge(p)}</div>
            <div class="profile-meta">${esc(p.county)}</div>
          </div>
        </article>`).join('')}</div>`
    : `<div class="empty"><div class="big">💛</div><p>No likes yet. Keep discovering — the right person is out there.</p></div>`;

  return `
  ${topbar('Likes & Matches')}
  <div class="screen">
    ${!premium && likes.length ? `<div class="card card-gold">
      <p class="headline-gold">See who liked you — <em>Go Premium to unblur.</em></p>
      <p style="margin:0 0 12px;font-size:.88rem">${total} ${total === 1 ? 'person likes' : 'people like'} you right now.</p>
      <a class="btn btn-gold" href="#/premium">Unblur my likes</a>
    </div>` : ''}
    ${body}
  </div>
  ${nav('/likes')}`;
}

// ---------------------------------------------------------------------------
// Matches
// ---------------------------------------------------------------------------
async function matchesScreen() {
  const { matches } = await api('/api/matches');
  const list = matches.length
    ? matches.map((m) => `
      <a class="card" href="#/chat/${esc(m.match_id)}" style="display:flex;gap:12px;align-items:center;text-decoration:none;color:inherit">
        <img class="avatar avatar-md" src="${avatarFor(m.profile)}" alt="" />
        <div style="flex:1;min-width:0">
          <div class="profile-name" style="font-size:1rem">${esc(m.profile.name)} ${verifiedBadge(m.profile)}</div>
          <div class="profile-meta" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
            ${esc(m.last_message || 'Say hello 👋')}
          </div>
        </div>
        <small>${timeOf(m.last_at)}</small>
      </a>`).join('')
    : `<div class="empty"><div class="big">💬</div><p>No conversations yet. Like someone in Discover to get started.</p></div>`;

  return `${topbar('Matches')}<div class="screen">${list}</div>${nav('/matches')}`;
}

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------
async function chatScreen(matchId) {
  const data = await api(`/api/chat/${encodeURIComponent(matchId)}`);
  const p = data.profile;

  const bubbles = data.messages.map((m) => {
    if (m.kind === 'voice') {
      return `<div class="bubble ${m.mine ? 'me' : 'them'} voice">
        <span>▶</span>
        <span class="wave">${[6, 12, 8, 16, 10, 14, 7, 11].map((h) => `<i style="height:${h}px"></i>`).join('')}</span>
        <small>0:07</small>
      </div>`;
    }
    if (m.kind === 'photo') {
      return `<div class="bubble ${m.mine ? 'me' : 'them'}">📷 Photo<span class="at">${timeOf(m.at)}</span></div>`;
    }
    return `<div class="bubble ${m.mine ? 'me' : 'them'}">${esc(m.body)}<span class="at">${timeOf(m.at)}</span></div>`;
  }).join('');

  return `
  <div class="chat-wrap">
    <header class="chat-head">
      <a href="#/matches" class="icon-btn" aria-label="Back">←</a>
      <img class="avatar" src="${avatarFor(p)}" alt="" />
      <div style="flex:1;min-width:0">
        <div class="name">${esc(p.name)} ${verifiedBadge(p)}</div>
        <div class="sub">${esc(p.county)} · ${esc(p.looking_for)}</div>
      </div>
      <button class="icon-btn" data-action="chat-menu" title="More">⋯</button>
    </header>

    <div class="safety-banner">
      <span>🛡️</span>
      <span><strong>Stay safe:</strong> Never send money. Meet in public. Tell a friend.</span>
    </div>

    <div class="messages" id="messages">${bubbles || '<div class="empty"><p>Say hello 👋</p></div>'}</div>

    <form class="composer" id="composer" data-match="${esc(matchId)}">
      <button type="button" class="icon-btn" data-action="send-photo" title="Send photo">📷</button>
      <input id="msg-input" name="body" placeholder="Message…" autocomplete="off" />
      <button type="button" class="icon-btn" data-action="send-voice" title="Voice note">🎤</button>
      <button class="send-btn" type="submit" aria-label="Send">➤</button>
    </form>
  </div>

  <div id="chat-sheet" class="toast" style="bottom:auto;top:50%;transform:translate(-50%,-50%);padding:0;background:transparent;pointer-events:auto;display:none">
  </div>`;
}

function chatMenu(matchId) {
  const existing = document.getElementById('chat-actions');
  if (existing) { existing.remove(); return; }

  const sheet = document.createElement('div');
  sheet.id = 'chat-actions';
  sheet.style.cssText = `position:fixed;inset:0;z-index:90;background:rgba(59,43,47,.35);
    display:flex;align-items:flex-end;justify-content:center;`;
  sheet.innerHTML = `
    <div style="background:#fff;width:100%;max-width:520px;border-radius:20px 20px 0 0;padding:16px 16px 28px">
      <h3 style="margin:0 0 12px">Conversation options</h3>
      <button class="btn btn-ghost" data-cmd="block" style="margin-bottom:10px">🚫 Block</button>
      <button class="btn btn-ghost" data-cmd="report" style="margin-bottom:10px">⚑ Report</button>
      <button class="btn btn-ghost" data-cmd="unmatch" style="margin-bottom:10px">💔 Unmatch</button>
      <button class="btn" data-cmd="cancel">Cancel</button>
    </div>`;
  document.body.appendChild(sheet);

  sheet.addEventListener('click', async (e) => {
    const cmd = e.target.closest('[data-cmd]')?.dataset.cmd;
    if (!cmd) return;
    if (cmd === 'cancel') return sheet.remove();

    try {
      if (cmd === 'block') {
        await api(`/api/chat/${matchId}/block`, { method: 'POST' });
        toast('Blocked. They can no longer contact you.');
      }
      if (cmd === 'unmatch') {
        await api(`/api/chat/${matchId}/unmatch`, { method: 'POST' });
        toast('Unmatched.');
      }
      if (cmd === 'report') {
        const reason = prompt('What is the problem? (harassment, scam, fake profile, other)');
        if (!reason) return;
        await api(`/api/chat/${matchId}/report`, {
          method: 'POST',
          body: JSON.stringify({ reason }),
        });
        toast('Reported. Our team will review it.');
      }
      sheet.remove();
      go('/matches');
    } catch (err) {
      toast(err.message);
    }
  });
}

// ---------------------------------------------------------------------------
// Coach
// ---------------------------------------------------------------------------
async function coachScreen() {
  const data = await api('/api/coach');
  const p = data.pick;

  return `
  ${topbar('Your Coach')}
  <div class="screen">
    <div class="card card-warm" style="text-align:center">
      <div style="font-size:2.2rem">${data.coach === 'Mia' ? '👩🏾‍🏫' : '👨🏾‍🏫'}</div>
      <h2 style="margin-bottom:4px">Coach ${esc(data.coach)}</h2>
      <p style="margin:0;font-size:.88rem">Your match for today</p>
    </div>

    ${p ? `
    <div class="card card-gold">
      <span class="pill pill-gold">Today's pick</span>
      <div style="height:12px"></div>
      <div style="display:flex;gap:14px;align-items:center">
        <img class="avatar avatar-lg ${p.locked ? 'blur' : ''}" src="${avatarFor(p)}" alt="" style="${p.locked ? 'filter:blur(10px)' : ''}" />
        <div>
          <div class="profile-name">${esc(p.name)}, ${p.age} ${verifiedBadge(p)}</div>
          <div class="profile-meta">${esc(p.county)} · ${esc(p.looking_for)}</div>
        </div>
      </div>
      <div class="divider"></div>
      <p style="margin:0 0 14px;font-style:italic;color:var(--ink)">"${esc(data.message)}"</p>
      <a class="btn" href="#/discover">Say hi</a>
    </div>` : `<div class="empty"><p>No pick today — check back tomorrow.</p></div>`}
  </div>
  ${nav('/coach')}`;
}

// ---------------------------------------------------------------------------
// Verification
// ---------------------------------------------------------------------------
async function verificationScreen() {
  const { status } = await api('/api/verification');

  if (status === 'pending') {
    return `${topbar('Verification')}<div class="screen">
      <div class="card card-warm" style="text-align:center">
        <div style="font-size:2.4rem">⏳</div>
        <h2>Under Review</h2>
        <p>We are checking your documents. This usually takes up to <strong>24 hours</strong>.</p>
        <span class="pill pill-rose">Pending</span>
      </div></div>${nav('/profile')}`;
  }

  if (status === 'verified') {
    return `${topbar('Verification')}<div class="screen">
      <div class="card card-gold" style="text-align:center">
        <div style="font-size:2.4rem">✅</div>
        <h2>You are verified</h2>
        <p>Your gold badge is showing on your profile and you appear first in Discover.</p>
      </div></div>${nav('/profile')}`;
  }

  return `
  ${topbar('Get verified')}
  <div class="screen">
    <div class="card">
      <p style="margin-top:0">Verified profiles get a <strong>gold check badge</strong> and appear first in Discover. It takes about two minutes.</p>
      <div class="steps">
        <div class="step"><span class="num">1</span><span class="txt">Upload your National ID or Passport</span></div>
        <div class="step"><span class="num">2</span><span class="txt">Take a selfie so we can match it to your ID</span></div>
      </div>
    </div>

    <form id="verify-form" class="card">
      <div class="field">
        <label>Step 1 — ID document</label>
        <label class="upload">📄 Upload National ID / Passport
          <input type="file" name="id_document" accept="image/*,application/pdf" required />
        </label>
      </div>
      <div class="field">
        <label>Step 2 — Selfie</label>
        <label class="upload">🤳 Take a selfie
          <input type="file" name="selfie" accept="image/*" capture="user" required />
        </label>
      </div>
      <p style="font-size:.78rem;color:var(--ink-faint)">
        Your ID is stored privately and is never shown to other users. We keep it only to confirm your identity.
      </p>
      <button class="btn" type="submit">Submit for review</button>
    </form>
  </div>
  ${nav('/profile')}`;
}

// ---------------------------------------------------------------------------
// Premium
// ---------------------------------------------------------------------------
async function premiumScreen() {
  const { plans, payment } = await api('/api/plans');
    const day = plans.find((p) => p.id === 'premium_day');
const week = plans.find((p) => p.id === 'premium_week');
  const month = plans.find((p) => p.id === 'premium_month');

  return `
  ${topbar('Premium')}
  <div class="screen">
    <div class="card card-gold">
      <p class="headline-gold">UNBLUR ALL PROFILES — <em>See everyone clearly.</em></p>
      <p style="margin:0;font-size:.9rem">Unlimited likes, see who liked you, and priority placement in Discover.</p>
    </div>

    <div class="card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
        <div>
          <div class="price-row"><span class="price">KES ${day.amount}</span><small>/ day</small></div>
          <small>Try it for a day</small>
        </div>
        <button class="btn btn-sm" data-plan="premium_day">Choose</button>
      </div>
      <div class="divider" style="margin:12px 0"></div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
        <div>
          <div class="price-row"><span class="price">KES ${week.amount}</span><small>/ week</small></div>
          <small>Cancel anytime</small>
        </div>
        <button class="btn btn-sm" data-plan="premium_week">Choose</button>
      </div>

      <div class="divider" style="margin:12px 0"></div>
      <div style="display:flex;justify-content:space-between;align-items:center">
        <div>
          <div class="price-row"><span class="price">KES ${month.amount}</span><small>/ month</small></div>
          <small>Best value — save 17%</small>
        </div>
        <button class="btn btn-sm" data-plan="premium_month">Choose</button>
      </div>
    </div>

    <form class="card" id="mpesa-form" data-product="premium_week">
      <h3>Pay with M-Pesa</h3>
      <div class="field">
        <label for="payer_ref">${esc(payment.field_label)}</label>
        <input id="payer_ref" name="payer_ref" inputmode="tel" placeholder="${esc(payment.field_placeholder)}" required />
      </div>
      <p style="font-size:.82rem;margin:0 0 12px">Selected plan: <strong id="selected-plan">Premium — 1 week (KES ${week.amount})</strong></p>
      <button class="btn btn-mpesa" type="submit">Pay with M-Pesa</button>
      <p style="font-size:.72rem;color:var(--ink-faint);text-align:center;margin:10px 0 0">Payments processed by ${esc(payment.provider)}</p>
    </form>
  </div>
  ${nav('/profile')}`;
}

// ---------------------------------------------------------------------------
// Boost
// ---------------------------------------------------------------------------
async function boostScreen() {
  const { plans, payment } = await api('/api/plans');
  const superB = plans.find((p) => p.id === 'boost_super');
  const mega = plans.find((p) => p.id === 'boost_mega');

  return `
  ${topbar('Boosts')}
  <div class="screen">
    <div class="card card-warm">
      <h2 style="margin-bottom:4px">Be seen first</h2>
      <p style="margin:0;font-size:.9rem">A boost puts your profile at the top of Discover for everyone nearby.</p>
    </div>

    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
        <div>
          <div class="profile-name">Super Penzi</div>
          <div class="price-row"><span class="price">KES ${superB.amount}</span><small>/ 1 hour</small></div>
        </div>
        <button class="btn btn-sm" data-plan="boost_super">Choose</button>
      </div>
      <div class="divider" style="margin:12px 0"></div>
      <div style="display:flex;justify-content:space-between;align-items:center">
        <div>
          <div class="profile-name">Mega Boost</div>
          <div class="price-row"><span class="price">KES ${mega.amount}</span><small>/ 3 hours</small></div>
        </div>
        <button class="btn btn-sm" data-plan="boost_mega">Choose</button>
      </div>
    </div>

    <form class="card" id="mpesa-form" data-product="boost_super">
      <h3>Pay with M-Pesa</h3>
      <div class="field">
        <label for="payer_ref">${esc(payment.field_label)}</label>
        <input id="payer_ref" name="payer_ref" inputmode="tel" placeholder="${esc(payment.field_placeholder)}" required />
      </div>
      <p style="font-size:.82rem;margin:0 0 12px">Selected: <strong id="selected-plan">Super Penzi (KES ${superB.amount})</strong></p>
      <button class="btn btn-mpesa" type="submit">Pay with M-Pesa</button>
      <p style="font-size:.72rem;color:var(--ink-faint);text-align:center;margin:10px 0 0">Payments processed by ${esc(payment.provider)}</p>
    </form>
  </div>
  ${nav('/profile')}`;
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------
async function profileScreen() {
  const u = state.user;
  const verified = u.verification_status === 'verified';

  return `
  ${topbar('Profile', '<button class="btn btn-ghost btn-sm" data-action="logout">Sign out</button>')}
  <div class="screen">
    <div class="card" style="text-align:center">
      <img class="avatar avatar-lg" src="${avatarFor({ ...u, locked: false })}" alt="" style="margin:0 auto 12px" />
      <div class="profile-name" style="justify-content:center;font-size:1.3rem">
        ${esc(u.name)}, ${u.age} ${verifiedBadge({ verified })}
      </div>
      <div class="profile-meta">${esc(u.county)} · Looking for ${esc(u.looking_for)}</div>
      <div style="height:12px"></div>
      ${u.is_premium ? '<span class="pill pill-gold">Premium</span>' : '<span class="pill pill-rose">Free plan</span>'}
      ${verified ? '<span class="pill pill-green">Verified</span>' : ''}
    </div>

    ${!u.email_verified ? `<div class="card card-gold">
      <h3 style="margin-top:0">Verify your email</h3>
      <p style="font-size:.88rem">Check your inbox for the verification link.</p>
      <button class="btn btn-gold btn-sm" data-action="resend">Resend link</button>
    </div>` : ''}

    <div class="card">
      <h3 style="margin-top:0">Account</h3>
      <a class="btn btn-ghost" href="#/verify" style="margin-bottom:10px">
        ${verified ? '✅ Verified' : u.verification_status === 'pending' ? '⏳ Verification under review' : '🛡️ Get verified'}
      </a>
      <a class="btn btn-ghost" href="#/premium" style="margin-bottom:10px">⭐ Premium</a>
      <a class="btn btn-ghost" href="#/boost">🚀 Boosts</a>
    </div>

    <div class="card">
      <h3 style="margin-top:0">Safety</h3>
      <p style="margin:0;font-size:.88rem">Never send money. Meet in public. Tell a friend. Report anything that feels wrong.</p>
    </div>
  </div>
  ${nav('/profile')}`;
}

// ---------------------------------------------------------------------------
function legalPage(title, updated, body) {
  return `
  ${topbar(title)}
  <div class="screen" style="max-width:760px;margin:0 auto">
    <div class="card">
      <p style="font-size:.8rem;color:var(--ink-faint);margin-top:0">Last updated: ${esc(updated)}</p>
      ${body}
    </div>
    <p style="font-size:.78rem;color:var(--ink-faint);text-align:center;padding:0 12px">
      This is a starting template, not legal advice. Have a Kenyan lawyer review it before you launch.
    </p>
  </div>`;
}

async function privacyScreen() {
  return legalPage('Privacy Policy', '5 December 2026', `
    <h3>1. Who we are</h3>
    <p>PenziLove ("we", "us") operates a dating service for people in Kenya. We are the data controller for the personal data described below.</p>

    <h3>2. What we collect</h3>
    <ul>
      <li><strong>Account data</strong> — name, email address, password (stored hashed), age, gender, county.</li>
      <li><strong>Profile data</strong> — photos, interests, what you are looking for, and anything you write in your bio.</li>
      <li><strong>Verification data</strong> — a photo of your National ID or passport and a selfie, if you choose to verify.</li>
      <li><strong>Messages</strong> — the content of conversations with people you match with.</li>
      <li><strong>Payment data</strong> — the M-Pesa number you pay from, the amount, and the transaction reference. We never see your M-Pesa PIN.</li>
      <li><strong>Technical data</strong> — IP address, device type, and pages visited.</li>
    </ul>

    <h3>3. Why we use it</h3>
    <p>To create and run your account, show you profiles, deliver messages, verify identity, take payments, prevent fraud and abuse, and meet our legal obligations. Where we rely on consent — for example for ID verification — you can withdraw it at any time by contacting us.</p>

    <h3>4. Who we share it with</h3>
    <ul>
      <li><strong>Other users</strong> — your name, age, county, photos, interests and bio are visible to other members. Your email is never shown.</li>
      <li><strong>Instasend</strong> — to process M-Pesa payments.</li>
      <li><strong>Cloudflare</strong> — our hosting and database provider.</li>
      <li><strong>Authorities</strong> — where the law requires it.</li>
    </ul>
    <p>We do not sell your personal data.</p>

    <h3>5. How long we keep it</h3>
    <p>Account and profile data while your account is open. Verification documents are deleted within 30 days of the review decision. Messages are deleted when a conversation is removed. Payment records are kept for seven years to meet tax rules.</p>

    <h3>6. Your rights</h3>
    <p>Under the Kenya Data Protection Act 2019 you can ask to see, correct, or delete your data, object to processing, or ask for a copy. Contact us and we will respond within 30 days. You can also complain to the Office of the Data Protection Commissioner.</p>

    <h3>7. Security</h3>
    <p>Passwords are hashed with PBKDF2. Sessions use secure, HTTP-only cookies. ID documents are stored privately and are never served to other users.</p>

    <h3>8. Children</h3>
    <p>PenziLove is for people aged 18 and over. We do not knowingly collect data from anyone under 18.</p>

    <h3>9. Contact</h3>
    <p>Email <a href="mailto:penzilove58@gmail.com">penzilove58@gmail.com</a> or WhatsApp <a href="https://wa.me/254136218832">0136 218 832</a>.</p>
  `);
}

async function termsScreen() {async function privacyScreen() {
  return legalPage('Privacy', '5 December 2026', `
    <h3>Your photos</h3>
    <p>Your photos are stored on Cloudflare's servers and shown to other members on your profile. Nobody outside PenziLove can browse them. If you delete a photo or close your account, we delete it.</p>

    <h3>Why we ask for your ID</h3>
    <p>To check that you are a real person and that your photos are actually you. That is the only reason.</p>
    <p>Only our verification team sees your ID and selfie. They are never shown to other members, never posted anywhere, and never sold. Once your check is done, we delete them within 30 days.</p>
    <p>Verification is optional. You can use PenziLove without it — you just won't get the badge.</p>

    <h3>Is your data safe?</h3>
    <p>Yes, as far as anything online can be:</p>
    <ul>
      <li>Everything travels encrypted (HTTPS).</li>
      <li>Passwords are scrambled — even we cannot read them.</li>
      <li>Your ID documents sit in private storage that no other user can reach.</li>
      <li>Your email is never shown to other members.</li>
    </ul>

    <h3>What we never do</h3>
    <ul>
      <li>We never sell your data.</li>
      <li>We never post your photos anywhere outside PenziLove.</li>
      <li>We never share your ID with anyone.</li>
      <li>We never ask for your M-Pesa PIN.</li>
    </ul>

    <h3>What we do collect</h3>
    <p>Your name, email, age, gender, county, photos, interests, your messages, and the M-Pesa number you pay from. That is what makes the app work.</p>

    <h3>Your choices</h3>
    <p>You can ask to see everything we hold about you, correct it, or delete your account and everything in it. Email us and we will do it within 30 days.</p>

    <h3>Talk to us</h3>
    <p>Email <a href="mailto:penzilove58@gmail.com">penzilove58@gmail.com</a> or WhatsApp <a href="https://wa.me/254136218832">0136 218 832</a>.</p>
  `);
}

async function termsScreen() {
  return legalPage('Terms', '5 December 2026', `
    <h3>Who can join</h3>
    <p>You must be 18 or older. One account per person.</p>

    <h3>Be real</h3>
    <p>Use your own photos and your real age. No fake profiles, no pretending to be someone else. If we find a fake account, we remove it.</p>

    <h3>Be kind</h3>
    <p>No harassment, no threats, no abuse. No asking other members for money — that is the number one sign of a scam, and it gets you removed immediately. No nudity sent without consent. No illegal activity of any kind.</p>

    <h3>Premium and boosts</h3>
    <p>Premium is KES 30 for a day, KES 150 for a week, or KES 500 for a month. Boosts are KES 50 for one hour or KES 100 for three hours. You pay with M-Pesa through Instasend.</p>
    <p>Nothing renews on its own. You buy a period, it runs out, and that is it. Because you get access straight away, we do not refund a period you have already started.</p>

    <h3>Meeting people</h3>
    <p>We check IDs for verified members, but we cannot promise anyone is who they say they are or that they mean well. Never send money. Meet in public. Tell a friend where you are going. You meet people at your own risk.</p>

    <h3>Your content</h3>
    <p>Your photos and messages stay yours. You let us store and show them so the app can work. We can remove anything that breaks these rules.</p>

    <h3>Getting removed</h3>
    <p>Break these rules and we can suspend or close your account, with no refund. You can close your own account any time by asking us.</p>

    <h3>Talk to us</h3>
    <p>Email <a href="mailto:penzilove58@gmail.com">penzilove58@gmail.com</a> or WhatsApp <a href="https://wa.me/254136218832">0136 218 832</a>.</p>
  `);
}

// Post-render wiring
// ---------------------------------------------------------------------------
function afterRender(path, params) {
  if (path === '/signup') wireSignup();
  if (path === '/login') wireLogin();
  if (path === '/discover') wireDiscover();
  if (path === '/chat/' + (params[0] || '')) wireChat(params[0]);
  if (path === '/verify') wireVerification();
  if (path === '/premium' || path === '/boost') wirePayments();
  if (path === '/profile') wireProfile();

  const msgs = document.getElementById('messages');
  if (msgs) msgs.scrollTop = msgs.scrollHeight;
}

function wireSignup() {
  const form = document.getElementById('signup-form');
  const chips = document.getElementById('interest-chips');

  chips.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-interest]');
    if (!chip) return;
    const value = chip.dataset.interest;
    if (state.signupInterests.has(value)) {
      state.signupInterests.delete(value);
      chip.classList.remove('on');
    } else {
      state.signupInterests.add(value);
      chip.classList.add('on');
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    btn.textContent = 'Creating…';

    const fd = new FormData(form);
    fd.set('interests', JSON.stringify([...state.signupInterests]));

    try {
      const res = await api('/api/auth/signup', { method: 'POST', body: fd });
      state.user = res.user;
      toast('Account created — check your email to verify.');
      go('/discover');
    } catch (err) {
      toast(err.message);
      btn.disabled = false;
      btn.textContent = 'Create account';
    }
  });
}

function wireLogin() {
  const form = document.getElementById('login-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const fd = new FormData(form);
      const res = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: fd.get('email'), password: fd.get('password') }),
      });
      state.user = res.user;
      go('/discover');
    } catch (err) {
      toast(err.message);
      btn.disabled = false;
    }
  });
}

function wireDiscover() {
  app.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action="like"]');
    if (!btn) return;
    try {
      const res = await api('/api/likes', {
        method: 'POST',
        body: JSON.stringify({ to_user: btn.dataset.id }),
      });
      btn.textContent = res.matched ? '💛 It\'s a match!' : '💛 Liked';
      btn.disabled = true;
      if (res.matched) toast("It's a match — check your Matches tab.");
    } catch (err) { toast(err.message); }
  });
}

function wireChat(matchId) {
  const form = document.getElementById('composer');
  if (!form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = document.getElementById('msg-input');
    const body = input.value.trim();
    if (!body) return;
    input.value = '';
    try {
      await api(`/api/chat/${matchId}`, { method: 'POST', body: JSON.stringify({ body }) });
      render();
    } catch (err) { toast(err.message); }
  });

  app.addEventListener('click', async (e) => {
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (action === 'chat-menu') return chatMenu(matchId);
    if (action === 'send-photo') {
      await api(`/api/chat/${matchId}`, {
        method: 'POST',
        body: JSON.stringify({ kind: 'photo', body: 'photo.jpg' }),
      });
      return render();
    }
    if (action === 'send-voice') {
      await api(`/api/chat/${matchId}`, {
        method: 'POST',
        body: JSON.stringify({ kind: 'voice', body: 'voice-note.mp3' }),
      });
      return render();
    }
  });
}

function wireVerification() {
  const form = document.getElementById('verify-form');
  if (!form) return;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    btn.textContent = 'Uploading…';
    try {
      await api('/api/verification', { method: 'POST', body: new FormData(form) });
      toast('Submitted — under review for up to 24 hours.');
      render();
    } catch (err) {
      toast(err.message);
      btn.disabled = false;
      btn.textContent = 'Submit for review';
    }
  });
}

function wirePayments() {
  let selected = document.getElementById('mpesa-form')?.dataset.product || 'premium_week';

  app.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-plan]');
    if (!btn) return;
    selected = btn.dataset.plan;
    const form = document.getElementById('mpesa-form');
    if (form) form.dataset.product = selected;
    const label = document.getElementById('selected-plan');
    if (label) {
      const text = btn.closest('.card').querySelector('.price')?.textContent || '';
      label.textContent = `${btn.closest('div').querySelector('.profile-name')?.textContent || selected.replace(/_/g, ' ')} ${text}`.trim();
    }
    document.getElementById('mpesa-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  const form = document.getElementById('mpesa-form');
  if (!form) return;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    const payerRef = form.querySelector('[name=payer_ref]').value;
    const endpoint = selected.startsWith('boost_') ? '/api/boost/checkout' : '/api/premium/checkout';
    try {
      const res = await api(endpoint, {
        method: 'POST',
        body: JSON.stringify({ plan: selected, payer_ref: payerRef }),
      });
      toast(res.message || 'Payment request sent.');
      if (res.payment_id) watchPayment(res.payment_id);
    } catch (err) {
      toast(err.message);
    } finally {
      btn.disabled = false;
    }
  });
}

// Polls the payment until it settles, so access unlocks without a page reload.
async function watchPayment(paymentId, attempts = 20) {
  for (let i = 0; i < attempts; i++) {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    try {
      const { status } = await api(`/api/payments/${encodeURIComponent(paymentId)}`);
      if (status === 'paid') {
        toast('Payment confirmed — your access is unlocked.');
        try { state.user = (await api('/api/me')).user; } catch { /* ignore */ }
        return;
      }
      if (status === 'failed') {
        toast('That payment did not go through. Please try again.');
        return;
      }
    } catch {
      // Network blip — keep polling.
    }
  }
  toast('Still waiting for confirmation. We will unlock your access automatically.');
}

function wireProfile() {
  app.addEventListener('click', async (e) => {
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (action === 'logout') {
      await api('/api/auth/logout', { method: 'POST' });
      state.user = null;
      go('/');
    }
    if (action === 'resend') {
      try {
        const res = await api('/api/auth/resend', { method: 'POST' });
        toast(res.already ? 'Already verified.' : 'Verification email sent.');
      } catch (err) { toast(err.message); }
    }
  });
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
window.addEventListener('hashchange', render);
render();
