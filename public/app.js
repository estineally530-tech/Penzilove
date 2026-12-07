// Penzi — single-page frontend. Vanilla JS, no build step.

const app = document.getElementById('app');
const toastEl = document.getElementById('toast');

const state = {
  user: null,
  config: { social_proof: '', counties: [], app_name: 'Penzi' },
  signupInterests: new Set(),
};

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

function avatarFor(profile, size = 240) {
    if (profile.photos && profile.photos.length && !profile.locked) {
    const first = profile.photos[0];
    if (first.startsWith('/')) return first;
    return `/api/photos/${encodeURIComponent(first)}`;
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

const routes = [
  [/^\/$/, async () => {
    try {
      const res = await fetch('/landing.html', { cache: 'no-store' });
      const text = await res.text();
      if (res.ok && text.includes('site-nav')) return text;
    } catch { /* fall through */ }
    return `
      <div class="hero hero-wide">
        <span class="hero-badge">Kenya's verified dating app</span>
        <h1>Find Your Person.<br/>In Your Town.</h1>
        <p>Real profiles, verified people, and conversations that go somewhere.</p>
        <div style="height:20px"></div>
        <a class="btn" href="#/signup" style="max-width:280px;margin:0 auto">Join free</a>
      </div>`;
  }],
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
  [/^\/onboarding$/, onboardingScreen],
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

  const protectedPaths = ['/discover', '/likes', '/matches', '/coach', '/profile', '/verify', '/premium', '/boost', '/onboarding'];
  const needsAuth = protectedPaths.some((p) => path === p || path.startsWith(p + '/'));
  if (needsAuth && !state.user) return go('/login');
  if (path === '/' && location.hash === '#/') {
    history.replaceState(null, '', location.pathname);
  }

  app.classList.toggle('wide', path === '/');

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
          <option value="Marriage">Marriage</option>
          <option value="Vibes">Vibes</option>
          <option value="Friendship">Friendship</option>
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
        <label>Live selfie — this becomes your profile photo</label>
        <button type="button" class="btn btn-ghost" id="selfie-start">📷 Open camera</button>
        <div id="selfie-camera" style="display:none;margin-top:10px">
          <video id="selfie-video" autoplay playsinline muted style="width:100%;border-radius:14px;background:#000"></video>
          <div style="height:10px"></div>
          <button type="button" class="btn" id="selfie-capture">Take photo</button>
        </div>
        <img id="selfie-preview" alt="" style="display:none;width:100%;border-radius:14px;margin-top:10px" />
        <input type="file" name="selfie" id="selfie-input" accept="image/*" style="display:none" />
        <div class="hint">No gallery uploads. This is how we keep scammers out.</div>
      </div>

      <div class="field">
        <label>More photos (up to 3) — your face must be visible</label>
        <div class="grid-2">
          <label class="upload">Photo 1<input type="file" name="photo1" accept="image/*" /></label>
          <label class="upload">Photo 2<input type="file" name="photo2" accept="image/*" /></label>
        </div>
        <div style="height:10px"></div>
        <label class="upload">Photo 3<input type="file" name="photo3" accept="image/*" /></label>
        <div class="hint">Your face must be clear in every photo, so we can compare it to your selfie.</div>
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
  ${topbar('Discover', `
    <a class="btn btn-ghost btn-sm" href="#/verify" title="Get verified" style="margin-right:6px">🛡️</a>
    <a class="btn btn-ghost btn-sm" href="#/boost" title="Boosts" style="margin-right:8px">🚀</a>
    ${premium ? '<span class="pill pill-gold">Premium</span>' : '<a class="btn btn-gold btn-sm" href="#/premium">Go Premium</a>'}
  `)}
  <div class="screen">
    ${!premium ? `<div class="card card-gold">
      <p class="headline-gold">See who is really there — <em>unblur every profile.</em></p>
      <a class="btn btn-gold" href="#/premium">Unblur all profiles</a>
    </div>` : ''}
    <div class="profile-grid">${cards}</div>
  </div>
  ${nav('/discover')}`;
}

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

    ${data.nudge ? `<div class="safety-banner" style="background:#fff7e6">
      <span>✨</span>
      <span><strong>You're vibing!</strong> Remember, meet in public first.</span>
    </div>` : ''}

    <div class="messages" id="messages">${bubbles || '<div class="empty"><p>Say hello 👋</p></div>'}</div>

    <form class="composer" id="composer" data-match="${esc(matchId)}">
      <button type="button" class="icon-btn" data-action="send-photo" title="Send photo">📷</button>
      <input id="msg-input" name="body" placeholder="Message…" autocomplete="off" />
      <button type="button" class="icon-btn" data-action="send-voice" title="Voice note">🎤</button>
      <button class="send-btn" type="submit" aria-label="Send">➤</button>
    </form>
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

function payCard(payment, id, name, amount, period, note) {
  return `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px">
        <div class="profile-name" style="font-size:1.05rem">${esc(name)}</div>
        <div class="price-row"><span class="price">KES ${amount}</span><small>/ ${esc(period)}</small></div>
      </div>
      <p style="margin:0 0 14px;font-size:.85rem;color:var(--ink-soft)">${esc(note)}</p>
      <form class="plan-pay" data-plan="${esc(id)}">
        <div class="field" style="margin-bottom:10px">
          <label>${esc(payment.field_label)}</label>
          <input name="payer_ref" inputmode="tel" placeholder="${esc(payment.field_placeholder)}" required />
        </div>
        <button class="btn btn-mpesa" type="submit">Pay KES ${amount} with M-Pesa</button>
      </form>
    </div>`;
}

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
      <p style="margin:0;font-size:.9rem">Unlimited chats, see who liked you, and priority placement in Discover.</p>
    </div>

    <div class="plan-grid">
      ${payCard(payment, 'premium_day', '1 day', day.amount, 'day', 'Try it for a day.')}
      ${payCard(payment, 'premium_week', '1 week', week.amount, 'week', 'Most popular.')}
      ${payCard(payment, 'premium_month', '1 month', month.amount, 'month', 'Best value — save 17%.')}
    </div>

    <p style="text-align:center;font-size:.75rem;color:var(--ink-faint);margin-top:6px">
      Payments processed by ${esc(payment.provider)}
    </p>
  </div>
  ${nav('/profile')}`;
}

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

    <div class="plan-grid two">
      ${payCard(payment, 'boost_super', 'Super Penzi', superB.amount, '1 hour', 'Top of Discover for one hour.')}
      ${payCard(payment, 'boost_mega', 'Mega Boost', mega.amount, '3 hours', 'Top of Discover for three hours.')}
    </div>

    <p style="text-align:center;font-size:.75rem;color:var(--ink-faint);margin-top:6px">
      Payments processed by ${esc(payment.provider)}
    </p>
  </div>
  ${nav('/profile')}`;
}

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
      ${u.promo_premium
        ? '<span class="pill pill-gold">Premium — free until 20 Dec</span>'
        : u.is_premium
          ? '<span class="pill pill-gold">Premium</span>'
          : '<span class="pill pill-rose">Free plan</span>'}
      ${verified ? '<span class="pill pill-green">Verified</span>' : ''}
      ${u.blue_tick ? '<span class="pill pill-rose">Blue tick</span>' : ''}
    </div>

    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:8px">
        <strong style="font-size:.95rem">Profile ${u.profile_completion}% complete</strong>
        ${u.profile_completion < 100 ? '<span style="font-size:.82rem;color:var(--ink-faint)">Finish it to get more matches</span>' : '<span style="font-size:.82rem;color:var(--green)">All done</span>'}
      </div>
      <div style="height:8px;border-radius:999px;background:#f0e4e7;overflow:hidden">
        <div style="height:100%;width:${u.profile_completion}%;background:var(--red);border-radius:999px"></div>
      </div>
    </div>

    ${!u.email_verified ? `<div class="card card-gold">
      <h3 style="margin-top:0">Verify your email</h3>
      <p style="font-size:.88rem">Check your inbox for the verification link.</p>
      <button class="btn btn-gold btn-sm" data-action="resend">Resend link</button>
    </div>` : ''}

    <div class="card">
      <h3 style="margin-top:0">Safety</h3>
      <p style="margin:0;font-size:.88rem">Never send money. Meet in public. Tell a friend. Report anything that feels wrong.</p>
    </div>
  </div>
  ${nav('/profile')}`;
}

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
  return legalPage('Privacy', '5 December 2026', `
    <h3>Your photos</h3>
    <p>Your selfie and photos are stored on Cloudflare's servers and shown to other members on your profile. Nobody outside PenziLove can browse them. If you delete a photo or close your account, we delete it.</p>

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

    <h3>Your choices</h3>
    <p>You can ask to see everything we hold about you, correct it, or delete your account and everything in it. Email us and we will do it within 30 days.</p>

    <h3>Talk to us</h3>
    <p>Email <a href="mailto:hello@penzilove.co.ke">hello@penzilove.co.ke</a> or WhatsApp <a href="https://wa.me/254136218832">0136 218 832</a>.</p>
  `);
}

async function termsScreen() {
  return legalPage('Terms', '5 December 2026', `
    <h3>Who can join</h3>
    <p>You must be 18 or older. One account per person.</p>

    <h3>Be real</h3>
    <p>Your profile photo must be a live selfie taken in the app. No photos of anyone else, no fake profiles. If we find a fake account, we remove it.</p>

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
    <p>Email <a href="mailto:hello@penzilove.co.ke">hello@penzilove.co.ke</a> or WhatsApp <a href="https://wa.me/254136218832">0136 218 832</a>.</p>
  `);
}

async function onboardingScreen() {
  const data = await api('/api/onboarding');
  const av = data.coach === 'Mia' ? 'M' : 'K';

  const bubbles = data.transcript.map((m) => m.from === 'bot'
    ? `<div class="chat-bubble"><span class="chat-avatar">${av}</span><div><small>${esc(data.coach.toUpperCase())} · COACH</small><p>${esc(m.text)}</p></div></div>`
    : `<div class="chat-bubble right"><span class="chat-avatar dark">U</span><div><small>YOU</small><p>${esc(m.text)}</p></div></div>`
  ).join('');

  return `
  ${topbar('Coach ' + data.coach)}
  <div class="screen" style="padding-bottom:140px">
    <div class="card" style="padding:22px">
      <div class="chat-stack">${bubbles}</div>
      ${data.completed ? `
        <div class="chat-bubble" style="margin-top:12px"><span class="chat-avatar">${av}</span><div><small>${esc(data.coach.toUpperCase())} · COACH</small><p>Sawasawa, ndio hawa sasa 👇</p></div></div>
        <div style="height:16px"></div>
        <a class="btn-pill full" href="#/discover">See my matches</a>` : ''}
    </div>
    ${!data.completed ? `
    <form id="onboard-form" class="card" style="margin-top:14px">
      <div class="field" style="margin-bottom:10px">
        <input name="answer" placeholder="Type your answer…" autocomplete="off" required />
      </div>
      <button class="btn" type="submit">Send</button>
    </form>` : ''}
  </div>
  ${nav('/coach')}`;
}

function wireOnboarding() {
  const form = document.getElementById('onboard-form');
  if (!form) return;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = form.querySelector('[name=answer]');
    const answer = input.value.trim();
    if (!answer) return;
    input.value = '';
    try {
      await api('/api/onboarding', { method: 'POST', body: JSON.stringify({ answer }) });
      render();
    } catch (err) { toast(err.message); }
  });
}

function afterRender(path, params) {
  if (path === '/') wireLanding();
  if (path === '/onboarding') wireOnboarding();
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

function wireLanding() {
  const daysEl = document.getElementById('promo-days');
  if (daysEl) {
    const now = new Date();
    let target = new Date(now.getFullYear(), 11, 20);
    if (target < now) target = new Date(now.getFullYear() + 1, 11, 20);
    const days = Math.max(0, Math.ceil((target - now) / 86400000));
    daysEl.textContent = `${days} days left`;
  }
  // Featured profiles
  const grid = document.getElementById('waiting-grid');
  const modal = document.getElementById('join-modal');
  const joinText = document.getElementById('join-text');
  const locCounty = document.getElementById('loc-county');
  const locLine = document.getElementById('loc-line');

  if (state.user && state.user.county) {
    if (locCounty) locCounty.textContent = state.user.county;
    if (locLine) locLine.textContent = `Real people in ${state.user.county}, and in the town you are in.`;
  }

  if (grid) {
    fetch('/api/featured')
      .then((r) => r.json())
      .then((data) => {
        const joined = !!state.user;
        grid.innerHTML = (data.profiles || []).map((p) => `
          <article class="wcard" data-name="${esc(p.name)}" data-gender="${esc(p.gender)}">
                        <div class="wphoto ${joined ? 'clear' : ''}">
              ${p.photo ? `<img src="${esc(p.photo)}" alt="" loading="lazy" />` : ''}
              ${joined ? '' : '<div class="faceblur"></div><div class="wjoin">Join FREE to see</div>'}
            </div>

            <div class="wmeta">
              <div class="wname">${esc(p.name)}, ${p.age} ${p.verified ? '<span class="wtick">✓</span>' : ''}</div>
              <div class="wloc">${esc(p.town)} · ${esc(p.county)}</div>
              ${p.online ? '<div class="wonline"><span class="dot"></span> Online now</div>' : ''}
            </div>
          </article>`).join('');

        if (!joined) {
          grid.querySelectorAll('.wcard').forEach((card) => {
            card.addEventListener('click', () => {
              const name = card.dataset.name;
              const she = card.dataset.gender === 'female' ? 'She' : 'He';
              if (joinText) {
                joinText.innerHTML = `Join for <strong>FREE</strong> to see <strong>${esc(name)}</strong> clearly. ${she} is in your county. Free until 20th Dec. It takes 30 seconds.`;
              }
              if (modal) modal.classList.add('open');
            });
          });
        }
      })
      .catch(() => {});
  }

  const later = document.getElementById('join-later');
  if (later) later.addEventListener('click', () => modal && modal.classList.remove('open'));
  if (modal) modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.remove('open'); });


  app.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-scroll]');
    if (!btn) return;
    const el = document.getElementById(btn.dataset.scroll);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

function wireSignup() {
  const form = document.getElementById('signup-form');
  const chips = document.getElementById('interest-chips');

  const startBtn = document.getElementById('selfie-start');
  const captureBtn = document.getElementById('selfie-capture');
  const video = document.getElementById('selfie-video');
  const cameraBox = document.getElementById('selfie-camera');
  const preview = document.getElementById('selfie-preview');
  const selfieInput = document.getElementById('selfie-input');
  let stream = null;

  startBtn?.addEventListener('click', async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      video.srcObject = stream;
      cameraBox.style.display = 'block';
      startBtn.style.display = 'none';
    } catch {
      toast('Camera not available — upload a photo instead.');
      selfieInput.style.display = 'block';
    }
  });

  captureBtn?.addEventListener('click', () => {
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      const dt = new DataTransfer();
      dt.items.add(new File([blob], 'selfie.jpg', { type: 'image/jpeg' }));
      selfieInput.files = dt.files;
      preview.src = URL.createObjectURL(blob);
      preview.style.display = 'block';
      cameraBox.style.display = 'none';
      if (stream) stream.getTracks().forEach((t) => t.stop());
      toast('Selfie captured ✓');
    }, 'image/jpeg', 0.9);
  });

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
    if (!selfieInput.files.length) {
      toast('Take your selfie first — tap "Open camera".');
      return;
    }

    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    btn.textContent = 'Creating…';

    const fd = new FormData(form);
    fd.set('interests', JSON.stringify([...state.signupInterests]));

    try {
      const res = await api('/api/auth/signup', { method: 'POST', body: fd });
      state.user = res.user;
      toast('Account created — check your email to verify.');
      go('/onboarding');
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
  document.querySelectorAll('.plan-pay').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('button[type=submit]');
      btn.disabled = true;
      const plan = form.dataset.plan;
      const payerRef = form.querySelector('[name=payer_ref]').value;
      const endpoint = plan.startsWith('boost_') ? '/api/boost/checkout' : '/api/premium/checkout';
      try {
        const res = await api(endpoint, {
          method: 'POST',
          body: JSON.stringify({ plan, payer_ref: payerRef }),
        });
        toast(res.message || 'Payment request sent.');
        if (res.payment_id) watchPayment(res.payment_id);
      } catch (err) {
        toast(err.message);
      } finally {
        btn.disabled = false;
      }
    });
  });
}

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

window.addEventListener('hashchange', render);
render();
