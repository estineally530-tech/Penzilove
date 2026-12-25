const json = (d, s = 200, h = {}) =>
  new Response(JSON.stringify(d), {
    status: s,
    headers: { 'content-type': 'application/json; charset=utf-8', ...h },
  });

const fail = (m, s = 400) => json({ error: m }, s);
const uid = () => crypto.randomUUID();

const ORPHAN_PAGE = `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Penzi FM — Orphaned audio</title>
<style>body{font-family:system-ui;background:#fdf4ff;color:#2e1065;padding:24px}
input,button{font:inherit;padding:10px 14px;border-radius:10px;border:1px solid #e9d5ff}
button{background:#e11d48;color:#fff;border:0;font-weight:700;cursor:pointer}
.row{display:flex;gap:10px;align-items:center;background:#fff;border:1px solid #f0e4e7;border-radius:12px;padding:12px;margin-bottom:8px}
.row code{flex:1;font-size:.8rem;word-break:break-all}
.row small{color:#9a9aa5}</style></head><body>
<h1>Orphaned audio</h1>
<div id="login"><input id="pass" type="password" placeholder="Admin password">
<button onclick="signIn()">Sign in</button></div>
<div id="msg"></div><div id="list"></div>
<script>
var token=null;
function signIn(){fetch('/api/admin/login',{method:'POST',headers:{'content-type':'application/json'},
body:JSON.stringify({password:document.getElementById('pass').value})})
.then(r=>r.json()).then(d=>{if(d.token){token=d.token;
document.getElementById('login').style.display='none';load();}
else{document.getElementById('msg').textContent=d.error||'Wrong password';}});}
function load(){document.getElementById('msg').textContent='Loading…';
fetch('/api/admin/orphans',{headers:{authorization:'Bearer '+token}}).then(r=>r.json()).then(d=>{
var l=document.getElementById('list');l.innerHTML='';
document.getElementById('msg').textContent=d.count===0?'No orphaned files.':d.count+' orphaned file(s).';
(d.orphans||[]).forEach(o=>{var row=document.createElement('div');row.className='row';
row.innerHTML='<code>'+o.key+'</code><small>'+Math.round(o.size/1024)+' KB</small>';
var b=document.createElement('button');b.textContent='Delete';
b.onclick=()=>remove(o.key);row.appendChild(b);l.appendChild(row);});});}
function remove(k){if(!confirm('Delete '+k+'?'))return;
fetch('/api/admin/orphans',{method:'DELETE',headers:{'content-type':'application/json',
authorization:'Bearer '+token},body:JSON.stringify({keys:[k]})}).then(()=>load());}
</script></body></html>`;

async function sha(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function requireAdmin(request, env) {
  const auth = request.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) {
    throw Object.assign(new Error('Admin sign-in required.'), { status: 401 });
  }
  const id = await sha(auth.slice(7).trim());
  const row = await env.DB.prepare(
    "SELECT * FROM fm_sessions WHERE id = ? AND expires_at > datetime('now')"
  ).bind(id).first();
  if (!row) throw Object.assign(new Error('Session expired. Sign in again.'), { status: 401 });
}

function shape(r) {
  return {
    id: r.id,
    weekNumber: r.week_number,
    weekTitle: r.week_title || undefined,
    day: r.day,
    episodeNumber: r.episode_number,
    title: r.title,
    teaser: r.teaser || undefined,
    durationSeconds: r.duration_seconds,
    durationLabel: r.duration_label || '',
           audioUrl: /^https?:\/\//.test(r.audio_key) ? r.audio_key : `/api/audio/${r.audio_key}`,


    isFree: !!r.is_free,
    isToday: !!r.is_today,
    locked: !!r.locked,
    priceKes: r.price_kes,
    createdAt: r.created_at,
  };
}

export async function handleFm(request, env, url) {
  const path = url.pathname;
  const method = request.method;

  if (path === '/api/episodes' && method === 'GET') {
    const rows = await env.DB.prepare(
      'SELECT * FROM episodes ORDER BY week_number DESC, episode_number ASC'
    ).all();
    return json({ episodes: rows.results.map(shape) });
  }

  if (path === '/api/admin/login' && method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const pass = (body.password || '').toString();
    if (!env.ADMIN_PASSCODE || pass !== env.ADMIN_PASSCODE) {
      return fail('Wrong password.', 401);
    }
    const token = uid() + uid();
    const id = await sha(token);
    const expires = new Date(Date.now() + 8 * 3600 * 1000).toISOString();
    await env.DB.prepare('INSERT INTO fm_sessions (id, expires_at) VALUES (?, ?)')
      .bind(id, expires).run();
    return json({ token });
  }

  if (path === '/api/episodes' && method === 'POST') {
    await requireAdmin(request, env);    const ct = request.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
      const b = await request.json().catch(() => ({}));
      const url = (b.audioUrl || '').toString().trim();
      if (!/^https?:\/\//.test(url)) return fail('Enter a valid http(s) audio URL');
      const id = uid();
      await env.DB.prepare(
        `INSERT INTO episodes (id, week_number, week_title, day, episode_number, title, teaser,
           duration_seconds, duration_label, audio_key, is_free, is_today, locked, price_kes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        id,
        Number(b.weekNumber || 1),
        (b.weekTitle || '').toString() || null,
        (b.day || 'Mon').toString(),
        Number(b.episodeNumber || 1),
        (b.title || 'Untitled').toString(),
        (b.teaser || '').toString() || null,
        Number(b.durationSeconds || 0),
        (b.durationLabel || '').toString() || null,
        url,
        b.isFree ? 1 : 0,
        b.isToday ? 1 : 0,
        b.locked ? 1 : 0,
        Number(b.priceKes || 50)
      ).run();
      return json({ ok: true, id }, 201);
    }

    const form = await request.formData();
    const file = form.get('audio');
    if (!file || typeof file !== 'object' || file.size === 0) return fail('Audio file required');
    if (file.size > 50 * 1024 * 1024) return fail('Audio must be under 50 MB');

    const ext = (file.name || 'audio.mp3').split('.').pop().toLowerCase();
    const key = `${uid()}.${ext}`;
    await env.AUDIO.put(key, await file.arrayBuffer(), {
      httpMetadata: { contentType: file.type || 'audio/mpeg' },
    });

    const id = uid();
    await env.DB.prepare(
      `INSERT INTO episodes (id, week_number, week_title, day, episode_number, title, teaser,
         duration_seconds, duration_label, audio_key, is_free, is_today, locked, price_kes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      id,
      Number(form.get('weekNumber') || 1),
      (form.get('weekTitle') || '').toString() || null,
      (form.get('day') || 'Mon').toString(),
      Number(form.get('episodeNumber') || 1),
      (form.get('title') || 'Untitled').toString(),
      (form.get('teaser') || '').toString() || null,
      Number(form.get('durationSeconds') || 0),
      (form.get('durationLabel') || '').toString() || null,
      key,
      form.get('isFree') === 'true' ? 1 : 0,
      form.get('isToday') === 'true' ? 1 : 0,
      form.get('locked') === 'true' ? 1 : 0,
      Number(form.get('priceKes') || 50)
    ).run();

    return json({ ok: true, id }, 201);
  }

  const epMatch = path.match(/^\/api\/episodes\/([^/]+)$/);

  if (epMatch && method === 'PATCH') {
    await requireAdmin(request, env);
    const body = await request.json().catch(() => ({}));
    const map = {
      title: 'title', teaser: 'teaser', day: 'day', weekTitle: 'week_title',
      weekNumber: 'week_number', episodeNumber: 'episode_number',
      durationSeconds: 'duration_seconds', durationLabel: 'duration_label',
      priceKes: 'price_kes',
    };
    const fields = [];
    const values = [];
    for (const [k, col] of Object.entries(map)) {
      if (body[k] !== undefined) { fields.push(`${col} = ?`); values.push(body[k]); }
    }
    for (const k of ['isFree', 'isToday', 'locked']) {
      if (body[k] !== undefined) {
        const col = k === 'isFree' ? 'is_free' : k === 'isToday' ? 'is_today' : 'locked';
        fields.push(`${col} = ?`);
        values.push(body[k] ? 1 : 0);
      }
    }
    if (!fields.length) return fail('Nothing to update');
    values.push(epMatch[1]);
    await env.DB.prepare(`UPDATE episodes SET ${fields.join(', ')} WHERE id = ?`)
      .bind(...values).run();
    return json({ ok: true });
  }

  if (epMatch && method === 'DELETE') {
    await requireAdmin(request, env);
    await env.DB.prepare('DELETE FROM episodes WHERE id = ?').bind(epMatch[1]).run();
    return json({ ok: true });
  }

  if (path === '/api/admin/orphans' && method === 'GET') {
    await requireAdmin(request, env);
    const rows = await env.DB.prepare('SELECT audio_key FROM episodes').all();
    const used = new Set(rows.results.map((r) => r.audio_key));
    const orphans = [];
    let cursor;
    do {
      const list = await env.AUDIO.list({ cursor, limit: 1000 });
      for (const obj of list.objects) {
        if (!used.has(obj.key)) orphans.push({ key: obj.key, size: obj.size });
      }
      cursor = list.truncated ? list.cursor : undefined;
    } while (cursor);
    return json({ orphans, count: orphans.length });
  }

  if (path === '/api/admin/orphans' && method === 'DELETE') {
    await requireAdmin(request, env);
    const body = await request.json().catch(() => ({}));
    const keys = Array.isArray(body.keys) ? body.keys.slice(0, 100) : [];
    for (const k of keys) await env.AUDIO.delete(k);
    return json({ ok: true, deleted: keys.length });
  }

  if (path === '/api/fm-orphans' && method === 'GET') {
    return new Response(ORPHAN_PAGE, {
      headers: { 'content-type': 'text/html; charset=utf-8' },
    });
  }

   const audioMatch = path.match(/^\/api\/audio\/(.+)$/);

  if (audioMatch) {
    const key = decodeURIComponent(audioMatch[1]);
    const range = request.headers.get('range');
    const obj = await env.AUDIO.get(key, range ? { range: request.headers } : undefined);
    if (!obj) return fail('Not found', 404);

    const headers = new Headers();
    obj.writeHttpMetadata(headers);
    headers.set('accept-ranges', 'bytes');
    headers.set('cache-control', 'public, max-age=3600');

    if (obj.range) {
      const off = obj.range.offset || 0;
      const len = obj.range.length || 0;
      headers.set('content-range', `bytes ${off}-${off + len - 1}/${obj.size}`);
      return new Response(obj.body, { status: 206, headers });
    }
    return new Response(obj.body, { headers });
  }

   if (path === '/api/admin/status' && method === 'GET') {
    return json({ configured: true, usesEnvPasscode: true });
  }

  if (path === '/api/admin/setup' && method === 'POST') {
    return fail('Admin passcode is managed via server environment.', 403);
  }
   if (path === '/api/admin/status' && method === 'GET') {
    return json({ configured: true, usesEnvPasscode: true });
  }

  if (path === '/api/admin/setup' && method === 'POST') {
    return fail('Admin passcode is managed via server environment.', 403);
  }

  if (path === '/api/admin/logout' && method === 'POST') {
    return json({ ok: true });
  }
  if (path === '/api/admin/status' && method === 'GET') {
    return json({ configured: true, usesEnvPasscode: true });
  }

  if (path === '/api/admin/setup' && method === 'POST') {
    return fail('Admin passcode is managed via server environment.', 403);
  }

  if (path === '/api/admin/logout' && method === 'POST') {
    return json({ ok: true });
  }


  return null;
}
