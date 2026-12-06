(function () {
  const WA = '254136218832';
  const API = '/api/support';

  const style = document.createElement('style');
  style.textContent = `
    #pz-btn{
      position:fixed;right:20px;bottom:92px;z-index:9998;
      display:flex;align-items:center;gap:10px;
      padding:9px 20px 9px 9px;border-radius:999px;cursor:pointer;
      border:1px solid rgba(23,18,26,.08);
      background:rgba(255,255,255,.94);
      -webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);
      box-shadow:0 16px 38px -18px rgba(76,29,149,.5);
      font:inherit;font-size:.9rem;font-weight:600;color:#2e1065;
      transition:transform .15s ease,box-shadow .15s ease;
    }
    #pz-btn:hover{transform:translateY(-2px);box-shadow:0 22px 48px -20px rgba(76,29,149,.65)}
    #pz-btn .pz-ico{
      width:34px;height:34px;border-radius:50%;flex:0 0 auto;
      background:linear-gradient(135deg,#ec4899,#a855f7);color:#fff;
      display:grid;place-items:center;
      box-shadow:0 8px 18px -8px rgba(168,85,247,.9);
    }
    #pz-btn .pz-ico svg{width:17px;height:17px}
    @media (max-width:420px){ #pz-btn .pz-label{display:none} #pz-btn{padding:9px} }

    #pz-panel{
      position:fixed;right:16px;bottom:92px;z-index:9999;
      width:min(380px,calc(100vw - 32px));height:min(560px,calc(100vh - 150px));
      display:none;flex-direction:column;overflow:hidden;
      background:#fdf4ff;border-radius:22px;
      box-shadow:0 34px 80px -24px rgba(76,29,149,.6);
      font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif;
    }
    #pz-panel.open{display:flex}
    #pz-head{
      display:flex;align-items:center;gap:10px;padding:14px 16px;color:#fff;
      background:linear-gradient(135deg,#ec4899,#a855f7);
    }
    #pz-head .n{font-weight:700;font-size:.95rem;letter-spacing:-.01em}
    #pz-head .s{font-size:.7rem;opacity:.92;display:flex;align-items:center;gap:5px;margin-top:2px}
    #pz-head .d{width:7px;height:7px;border-radius:50%;background:#4ade80;box-shadow:0 0 0 3px rgba(74,222,128,.25)}
    #pz-close{margin-left:auto;background:none;border:0;color:#fff;font-size:1.1rem;cursor:pointer;opacity:.85}
    #pz-close:hover{opacity:1}
    #pz-body{flex:1;overflow-y:auto;padding:14px 12px;display:flex;flex-direction:column;gap:9px}
    .pz-b{max-width:84%;padding:10px 14px;border-radius:16px;font-size:.88rem;line-height:1.45;word-wrap:break-word}
    .pz-bot{align-self:flex-start;background:#fff;color:#2e1065;border-bottom-left-radius:5px;
      box-shadow:0 4px 14px -8px rgba(76,29,149,.35)}
    .pz-me{align-self:flex-end;color:#fff;border-bottom-right-radius:5px;
      background:linear-gradient(135deg,#ec4899,#a855f7)}
    #pz-wa{
      margin:0 12px 12px;padding:13px;border-radius:14px;text-align:center;color:#fff;
      text-decoration:none;font-weight:700;font-size:.88rem;display:none;
      background:linear-gradient(135deg,#25d366,#128c7e);
      box-shadow:0 10px 24px -12px rgba(18,140,126,.9);
    }
    #pz-wa.show{display:block}
    #pz-quick{display:flex;flex-wrap:wrap;gap:8px;padding:0 12px 10px}
    #pz-quick:empty{display:none}
    .pz-chip{padding:9px 14px;border-radius:999px;border:1px solid #e9d5ff;background:#fff;
      color:#6b21a8;font:inherit;font-size:.82rem;font-weight:600;cursor:pointer;
      transition:all .15s ease}
    .pz-chip:hover{background:#f3e8ff;border-color:#a855f7}
    #pz-form{display:flex;gap:8px;padding:10px 12px 14px}
    #pz-in{
      flex:1;padding:12px 16px;border:1.5px solid #e9d5ff;border-radius:999px;
      font:inherit;font-size:.9rem;outline:none;background:#fff;color:#2e1065;
    }
    #pz-in:focus{border-color:#a855f7;box-shadow:0 0 0 4px rgba(168,85,247,.12)}
    #pz-send{
      width:44px;height:44px;border-radius:50%;border:0;color:#fff;cursor:pointer;font-size:1rem;
      background:linear-gradient(135deg,#ec4899,#a855f7);flex:0 0 auto;
      box-shadow:0 8px 20px -10px rgba(168,85,247,.9);
    }
  `;
  document.head.appendChild(style);

  const btn = document.createElement('button');
  btn.id = 'pz-btn';
  btn.setAttribute('aria-label', 'Need help?');
  btn.innerHTML = `
    <span class="pz-ico">
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12z"/>
      </svg>
    </span>
    <span class="pz-label">Need help?</span>`;

  const panel = document.createElement('div');
  panel.id = 'pz-panel';
  panel.innerHTML = `
    <div id="pz-head">
      <div>
        <div class="n">Penzi 💜</div>
        <div class="s"><span class="d"></span> Online</div>
      </div>
      <button id="pz-close" aria-label="Close">✕</button>
    </div>
    <div id="pz-body"></div>
    <a id="pz-wa" href="https://wa.me/${WA}" target="_blank" rel="noopener">Continue on WhatsApp</a>
    <div id="pz-quick"></div>
    <form id="pz-form">
      <input id="pz-in" placeholder="Type a message…" autocomplete="off" />
      <button id="pz-send" type="submit" aria-label="Send">➤</button>
    </form>`;

  document.body.appendChild(btn);
  document.body.appendChild(panel);

  const body = panel.querySelector('#pz-body');
  const form = panel.querySelector('#pz-form');
  const input = panel.querySelector('#pz-in');
  const waLink = panel.querySelector('#pz-wa');
  const quick = panel.querySelector('#pz-quick');

  const history = [];
  let started = false;

  function bubble(text, who) {
    const el = document.createElement('div');
    el.className = 'pz-b ' + who;
    el.textContent = text;
    body.appendChild(el);
    body.scrollTop = body.scrollHeight;
  }

  function quickReplies(list) {
    quick.innerHTML = '';
    list.forEach((label) => {
      const b = document.createElement('button');
      b.className = 'pz-chip';
      b.textContent = label;
      b.onclick = () => { quick.innerHTML = ''; send(label); };
      quick.appendChild(b);
    });
  }

  async function send(text) {
    bubble(text, 'pz-me');
    history.push({ role: 'user', content: text });

    try {
      const res = await fetch(API, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ messages: history }),
      });
      const data = await res.json();
      bubble(data.reply, 'pz-bot');
      history.push({ role: 'assistant', content: data.reply });

      if (!data.escalate) quickReplies(['Talk to a human']);

      if (data.escalate) {
        const summary = history
          .filter((m) => m.role === 'user')
          .map((m) => m.content)
          .join(' | ');
        waLink.href = `https://wa.me/${WA}?text=${encodeURIComponent('Hi Penzi, I need help. ' + summary)}`;
        waLink.classList.add('show');
      }
    } catch {
      bubble('Sorry, I could not reach the server. Try WhatsApp below.', 'pz-bot');
      waLink.classList.add('show');
    }
  }

  btn.onclick = () => {
    panel.classList.toggle('open');
    if (panel.classList.contains('open') && !started) {
      started = true;
      bubble('Hi love 💜 I am Penzi. What do you need help with today?', 'pz-bot');
      quickReplies(['Premium upgrade issue', 'Help me find my Penzi', 'Talk to a human']);
      input.focus();
    }
  };

  panel.querySelector('#pz-close').onclick = () => panel.classList.remove('open');

  form.onsubmit = (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    send(text);
  };
})();
