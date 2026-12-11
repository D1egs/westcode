/* ==========================================================================
   OllieCode Modded - account, profile, memory, friends and chat (Supabase).
   Sign in with an email code, optional authenticator-app 2FA, a username you
   claim once, avatar, what to call you, custom instructions, memory, friends,
   direct chats and chat invites.
   ========================================================================== */
(() => {
  'use strict';
  if (window.__ocmAcct) return;
  window.__ocmAcct = true;

  const URL_ = 'https://ufdawzjjibwngvlsmzaz.supabase.co';
  const KEY = 'sb_publishable_7fYyWSyfVT7O_9N4esdgvA_g7y_esjg';
  const SK = 'ocm:session';
  let ses = JSON.parse(localStorage.getItem(SK) || 'null');
  let me = null;

  const q = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const h = (tag, attrs = {}, kids = []) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'on') for (const [ev, fn] of Object.entries(v)) n.addEventListener(ev, fn);
      else if (k === 'html') n.innerHTML = v;
      else if (v != null && v !== false) n.setAttribute(k, v === true ? '' : v);
    }
    for (const c of [].concat(kids)) if (c != null) n.append(c);
    return n;
  };

  /* -------------------------------------------------------------- API */

  const save = (s) => { ses = s; s ? localStorage.setItem(SK, JSON.stringify(s)) : localStorage.removeItem(SK); };
  const keep = (d) => save({ access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Math.floor(Date.now() / 1000) + (d.expires_in || 3600), user: d.user });

  async function call(path, { method = 'GET', body, auth = true, headers = {}, raw = false } = {}) {
    if (auth && ses && ses.expires_at - 60 < Date.now() / 1000) await refresh();
    const r = await fetch(URL_ + path, {
      method,
      headers: { apikey: KEY, ...(auth && ses ? { Authorization: 'Bearer ' + ses.access_token } : {}), ...(raw ? {} : { 'Content-Type': 'application/json' }), ...headers },
      body: raw ? body : body != null ? JSON.stringify(body) : undefined,
    });
    const t = await r.text();
    const d = t ? (() => { try { return JSON.parse(t); } catch { return t; } })() : null;
    if (!r.ok) throw new Error((d && (d.msg || d.message || d.error_description || d.error)) || 'Request failed (' + r.status + ')');
    return d;
  }
  async function refresh() {
    try { keep(await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', auth: false, body: { refresh_token: ses.refresh_token } })); }
    catch { save(null); me = null; }
  }
  const db = (p, o) => call('/rest/v1/' + p, o);
  const rpc = (fn, body) => call('/rest/v1/rpc/' + fn, { method: 'POST', body });
  const uid = () => ses && ses.user && ses.user.id;


  /* ---------------------------------------------------------- panel */

  let panel = null, tab = 'profile', poll = null, openChat = null;
  const toast = (t) => { const n = h('div', { class: 'opm-toast', role: 'status' }, t); document.body.appendChild(n); setTimeout(() => n.remove(), 2800); };
  const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); } catch (e) { toast(e.message); } finally { btn.disabled = false; } };

  const mustSetup = () => !ses || (me && me.id && !me.username);
  function close() { if (mustSetup()) return; if (panel) panel.remove(); panel = null; clearInterval(poll); poll = null; }
  function open(t) {
    if (t) tab = t;
    close();
    const ac = getComputedStyle(document.documentElement).getPropertyValue('--ocm-accent').trim().split(/[ ,]+/).map(Number);
    const lum = ac.length === 3 ? (0.299 * ac[0] + 0.587 * ac[1] + 0.114 * ac[2]) / 255 : 0;
    panel = h('div', { style: '--oca-on:' + (lum > 0.6 ? '#0b0b0f' : '#fff'), class: 'oca-scrim', on: { pointerdown: (e) => { if (e.target === panel) close(); }, keydown: (e) => { if (gated && !ses) e.stopPropagation(); } } });
    panel.append(h('div', { class: 'oca-box', role: 'dialog', 'aria-label': 'Account' }, [h('div', { class: 'oca-body' })]));
    document.body.appendChild(panel);
    render();
  }
  const body = () => q('.oca-body', panel);

  async function render() {
    if (!panel) return;
    clearInterval(poll); poll = null;
    panel.classList.remove('oca-auth');
    if (!ses) return renderLogin();
    try { await loadMe(); } catch (e) { if (!ses) return renderLogin(); toast(e.message); }
    if (me && me.__needs2fa) return render2fa();
    if (me && !me.username) return renderClaim();
    const tabs = [['profile', 'Profile'], ['friends', 'Friends'], ['chats', 'Chats'], ['memory', 'Memory'], ['instructions', 'Instructions'], ['security', 'Security']];
    const b = body();
    b.replaceChildren(
      h('div', { class: 'oca-head' }, [avatar(me, 40), h('div', {}, [h('b', {}, me.display_name || me.username), h('small', {}, '@' + me.username)]), h('button', { class: 'oca-x', 'aria-label': 'Close', on: { click: close } }, '✕')]),
      h('div', { class: 'oca-tabs', role: 'tablist' }, tabs.map(([id, l]) => h('button', { role: 'tab', 'aria-selected': String(id === tab), on: { click: () => { tab = id; openChat = null; render(); } } }, l))),
      h('div', { class: 'oca-pane' }),
    );
    const pane = q('.oca-pane', b);
    ({ profile: viewProfile, friends: viewFriends, chats: viewChats, memory: viewMemory, instructions: viewInstr, security: viewSecurity })[tab](pane);
  }

  async function loadMe() {
    const f = await call('/auth/v1/user');
    const verified = (f.factors || []).some((x) => x.status === 'verified');
    const level = JSON.parse(atob(ses.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).aal;
    const rows = await db('profiles?id=eq.' + uid() + '&select=*');
    me = rows[0] || { id: uid() };
    me.email = f.email;
    me.factors = f.factors || [];
    me.__needs2fa = verified && level !== 'aal2';
    publish();
  }

  const avatar = (p, size = 32) => p && p.avatar_url
    ? h('img', { class: 'oca-av', src: p.avatar_url, width: size, height: size, alt: '' })
    : h('span', { class: 'oca-av', style: `width:${size}px;height:${size}px` }, ((p && (p.display_name || p.username)) || '?')[0].toUpperCase());

  /* ------------------------------------------------------------ sign in */

  let authMode = 'signin';
  const TRUSTED = ['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'atomicmail.io', 'icloud.com', 'me.com', 'yahoo.com', 'proton.me', 'protonmail.com', 'gmx.com', 'gmx.de', 'aol.com', 'zoho.com', 'tuta.com', 'tutanota.com'];
  const PROVIDERS = [['Gmail', 'gmail.com', '#ea4335'], ['Outlook', 'outlook.com', '#0a64d6'], ['Hotmail', 'hotmail.com', '#0078d4'], ['Atomic Mail', 'atomicmail.io', '#7c5cff'], ['iCloud', 'icloud.com', '#9ca3af'], ['Proton', 'proton.me', '#6d4aff']];

  // full-window page: floating glass card on the left, live code-rain artwork on the right
  let gated = false;
  function rain(cv) {
    const g = cv.getContext('2d');
    const glyphs = 'アイウエオカキクケコサシスセソタチツテトナニヌネノ0123456789{}[]()<>=;:+*/&|!?#$λƒ→'.split('');
    const ac = (getComputedStyle(document.documentElement).getPropertyValue('--ocm-accent').trim() || '61 255 120').split(/[ ,]+/).map(Number);
    const dpr = Math.min(devicePixelRatio || 1, 2);
    let drops = [], w = 0, hh = 0, raf = 0, last = 0, mx = -1e4, my = -1e4;
    const size = () => {
      const r = cv.getBoundingClientRect(); w = cv.width = r.width * dpr; hh = cv.height = r.height * dpr;
      drops = [];
      // three depth layers: small/dim/slow far away, big/bright/fast up close
      [[11, .35, .5], [15, .65, .8], [20, 1, 1.15]].forEach(([fs, a, sp], L) => {
        const f = fs * dpr, n = Math.ceil(w / f / (L === 2 ? 2.2 : 1));
        for (let i = 0; i < n; i++) drops.push({ x: (L === 2 ? Math.random() * w : i * f), y: Math.random() * hh, f, a, v: sp * (.6 + Math.random() * .8), len: 10 + (Math.random() * 24 | 0), trail: [] });
      });
    };
    size(); addEventListener('resize', size);
    cv.parentElement.addEventListener('pointermove', (e) => { const r = cv.getBoundingClientRect(); mx = (e.clientX - r.left) * dpr; my = (e.clientY - r.top) * dpr; });
    const draw = (n) => {
      if (!cv.isConnected) { cancelAnimationFrame(raf); removeEventListener('resize', size); return; }
      raf = requestAnimationFrame(draw);
      if (n - last < 33) return; last = n;
      g.clearRect(0, 0, w, hh);
      for (const d of drops) {
        d.y += d.f * d.v * .45;
        if (Math.random() < .5) d.trail.unshift(glyphs[(Math.random() * glyphs.length) | 0]); else if (!d.trail.length) d.trail.unshift('0');
        if (d.trail.length > d.len) d.trail.length = d.len;
        if (d.y - d.len * d.f > hh) { d.y = -Math.random() * hh * .5; d.trail = []; }
        g.font = `${d.f}px 'JetBrains Mono Variable', monospace`;
        const near = Math.max(0, 1 - Math.hypot(d.x - mx, d.y - my) / (220 * dpr));
        for (let k = 0; k < d.trail.length; k++) {
          const y = d.y - k * d.f; if (y < -d.f || y > hh + d.f) continue;
          const t = 1 - k / d.trail.length;
          if (k === 0) { g.fillStyle = `rgba(230,255,235,${Math.min(1, d.a + near)})`; g.shadowColor = `rgb(${ac})`; g.shadowBlur = 14 * dpr; }
          else { g.fillStyle = `rgba(${ac[0]},${ac[1]},${ac[2]},${(t * t * d.a * .85 + near * t * .6).toFixed(3)})`; g.shadowBlur = 0; }
          g.fillText(d.trail[k], d.x, y);
        }
      }
      g.shadowBlur = 0;
    };
    raf = requestAnimationFrame(draw);
  }
  const svgI = (p) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.8'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.innerHTML = p; return s; };
  const ICO = {
    check: '<path d="M20 6 9 17l-5-5"/>', x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>', spin: '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>', at: '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>', users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c1-3.5 3.5-5 6.5-5s5.5 1.5 6.5 5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 15c2 .6 3.2 2.2 3.7 5"/>',
    brain: '<path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 1V5a3 3 0 0 0-3-1z"/><path d="M15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 1"/>',
    shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  };
  // the hat drawn in terminal characters: decodes in from noise, then glitches now and then
  async function asciiHat(pre) {
    let art = '';
    try { art = await (await fetch('/icons/hat.txt')).text(); } catch { return; }
    const rows = art.replace(/\r/g, '').split('\n');
    const NOISE = '01<>/\|=-_+*#%&$@アイウエオカキ{}[]';
    const cells = []; rows.forEach((r, y) => [...r].forEach((ch, x) => cells.push({ ch, x, y, t: (x + y * 2.2) * 9 + Math.random() * 160 })));
    const W = Math.max(...rows.map((r) => r.length));
    const t0 = performance.now(); let glitch = new Map(), lastG = 0;
    const frame = (n) => {
      if (!pre.isConnected) return;
      const el = n - t0;
      if (el > 1800 && n - lastG > 90) {           // idle: a few characters flicker
        lastG = n; glitch = new Map();
        for (let k = 0; k < 6; k++) { const c = cells[(Math.random() * cells.length) | 0]; if (c.ch !== ' ') glitch.set(c, NOISE[(Math.random() * NOISE.length) | 0]); }
      }
      const scan = ((el / 22) % (W + 30)) - 15;     // a bright column sweeps across
      const out = rows.map(() => []);
      for (const c of cells) {
        let s = c.ch, cls = '';
        if (c.ch === ' ') { out[c.y].push(' '); continue; }
        if (el < c.t) { s = el > c.t - 260 ? NOISE[(Math.random() * NOISE.length) | 0] : ' '; cls = 'n'; }
        else if (glitch.has(c)) { s = glitch.get(c); cls = 'g'; }
        else if (Math.abs(c.x - scan) < 2) cls = 'h';
        const e = s === '<' ? '&lt;' : s === '>' ? '&gt;' : s === '&' ? '&amp;' : s;
        out[c.y].push(cls ? `<i class="${cls}">${e}</i>` : e);
      }
      pre.innerHTML = out.map((r) => r.join('')).join('\n');
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
  const logoEl = (cls) => h('span', { class: 'wc-logo ' + cls });
  function frame(b, kids) {
    const cv = h('canvas', { class: 'ocl-rain' });
    b.replaceChildren(h('div', { class: 'ocl ocl-min' }, [
      cv, h('div', { class: 'ocl-vignette' }),
      h('header', { class: 'ocl-mtop' }, [logoEl('ocl-logo'), h('span', {}, 'WestCode')]),
      mustSetup() ? null : h('button', { class: 'ocl-close', 'aria-label': 'Close', on: { click: close } }, '✕'),
      h('main', { class: 'ocl-mcard' }, [h('div', { class: 'ocl-form' }, kids)]),
      h('footer', { class: 'ocl-mfoot' }, [h('span', {}, 'Free models'), h('i'), h('span', {}, 'Agent swarms'), h('i'), h('span', {}, 'Memory'), h('i'), h('span', {}, 'Friends')]),
    ]));
    requestAnimationFrame(() => rain(cv));
  }

  function renderLogin() {
    panel.classList.add('oca-auth');
    const b = body();
    const reg = authMode === 'register';
    const err = h('div', { class: 'oca-err', role: 'alert', hidden: true });
    const fail = (m) => { err.textContent = m; err.hidden = false; };
    const email = h('input', { type: 'email', id: 'ocl-email', placeholder: 'Enter your email', autocomplete: 'email' });
    const nameIn = reg ? h('input', { id: 'ocl-name', placeholder: 'John Doe', maxlength: '40', autocomplete: 'name' }) : null;
    const go = h('button', { class: 'oca-btn main big', type: 'submit' }, 'Continue →');
    const chips = h('div', { class: 'ocl-chips' }, PROVIDERS.map(([n, d, c]) => h('button', { type: 'button', class: 'ocl-chip', style: '--c:' + c, title: '@' + d, on: { click: () => { const u = email.value.split('@')[0]; email.value = u + '@' + d; email.focus(); email.setSelectionRange(0, u.length); } } }, [h('i'), n])));
    const form = h('form', { class: 'oca-col', on: { submit: (e) => {
      e.preventDefault(); err.hidden = true;
      busy(go, async () => {
        const em = email.value.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return fail('Enter a valid email address.');
        if (!TRUSTED.includes(em.split('@')[1])) return fail('Use a trusted provider: Gmail, Outlook, Hotmail, Atomic Mail, iCloud, Yahoo or Proton.');
        try {
          await call('/auth/v1/otp', { method: 'POST', auth: false, body: { email: em, create_user: true, data: nameIn && nameIn.value ? { name: nameIn.value } : undefined } });
          codeStep(em);
        } catch (x) { fail(/trusted/i.test(x.message) ? 'Use a trusted provider: Gmail, Outlook, Hotmail, Atomic Mail, iCloud, Yahoo or Proton.' : /rate|seconds/i.test(x.message) ? 'Too many tries. Wait a minute and try again.' : x.message); }
      });
    } } }, [
      nameIn ? h('label', { for: 'ocl-name' }, 'Name') : null, nameIn ? h('div', { class: 'ocl-in' }, [svgI(ICO.user), nameIn]) : null,
      h('label', { for: 'ocl-email' }, 'Email address'), h('div', { class: 'ocl-in' }, [svgI(ICO.mail), email]), err, go,
    ]);
    const NAMES = { google: 'Google', discord: 'Discord', twitter: 'X' };
    const oauth = async (provider) => {
      const t = window.__TAURI_INTERNALS__;
      let port = 0;
      try { if (t) port = await t.invoke('oauth_listen'); } catch {}
      const back = port ? '&redirect_to=' + encodeURIComponent('http://127.0.0.1:' + port + '/cb') : '';
      const url = URL_ + '/auth/v1/authorize?provider=' + provider + back;
      if (t) t.invoke('open_external', { url }).catch(() => window.open(url, '_blank')); else window.open(url, '_blank');
      if (!port) { codeStep(null, NAMES[provider] || provider); return; }
      waitStep(provider, async () => {
        const q = await t.invoke('oauth_result');
        if (!q) return null;
        return new URLSearchParams(q);
      });
    };
    // waits for the browser to hand the sign-in back; no link pasting
    function waitStep(provider, poll) {
      const err2 = h('div', { class: 'oca-err', role: 'alert', hidden: true });
      const name = NAMES[provider] || provider;
      frame(b, [
        h('button', { class: 'ocl-back', type: 'button', on: { click: () => renderLogin() } }, '\u2190 Back'),
        h('div', { class: 'ocl-wait' }, [h('i', { class: 'ocl-spin' })]),
        h('h1', { class: 'ocl-h1 c' }, 'Continue in your browser'),
        h('p', { class: 'ocl-sub c' }, ['Sign in with ', h('b', {}, name), '. WestCode opens again by itself when you are done.']),
        err2,
        h('button', { class: 'oca-link', type: 'button', on: { click: () => oauth(provider) } }, 'Open the browser again'),
      ]);
      const started = Date.now();
      const iv = setInterval(async () => {
        if (!err2.isConnected || Date.now() - started > 300000) { clearInterval(iv); return; }
        let p; try { p = await poll(); } catch { return; }
        if (!p) return;
        clearInterval(iv);
        if (!p.get('access_token')) { err2.textContent = (p.get('error_description') || 'Sign-in was cancelled').replace(/\+/g, ' ') + '.'; err2.hidden = false; return; }
        keep({ access_token: p.get('access_token'), refresh_token: p.get('refresh_token'), expires_in: +p.get('expires_in') || 3600 });
        try { ses.user = await call('/auth/v1/user'); save(ses); } catch {}
        panel.classList.remove('oca-auth'); render();
      }, 700);
    }
    const G = '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.4.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.8 3.6-4.9 6.7-4.9z"/></svg>';
    const D = '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="#fff" d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z"/></svg>';
    const X = '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="#fff" d="M18.2 2.3h3.4l-7.4 8.4 8.7 11.5h-6.8l-5.3-7-6.1 7H1.3l7.9-9L.8 2.3h7l4.8 6.4zm-1.2 17.9h1.9L7.1 4.2H5.1z"/></svg>';
    frame(b, [
      h('div', { class: 'ocl-badge' }, [h('span', { class: 'wc-logo' })]),
      h('h1', { class: 'ocl-h1 c' }, reg ? 'Create your account' : 'Welcome back'),
      h('p', { class: 'ocl-sub c' }, reg ? 'Start building with WestCode' : 'Sign in to your WestCode account'),
      h('div', { class: 'ocl-social' }, [
        h('button', { type: 'button', class: 'ocl-soc wide discord', html: D + '<span>' + (reg ? 'Sign up' : 'Continue') + ' with Discord</span>', on: { click: () => oauth('discord') } }),
        h('div', { class: 'ocl-soc-row' }, [
          h('button', { type: 'button', class: 'ocl-soc wide', html: G + '<span>Google</span>', on: { click: () => oauth('google') } }),
          h('button', { type: 'button', class: 'ocl-soc wide', html: X + '<span>X</span>', on: { click: () => oauth('twitter') } }),
        ]),
      ]),
      h('div', { class: 'ocl-or' }, [h('span', {}, 'or continue with')]),
      form,
      h('p', { class: 'ocl-swap' }, [reg ? 'Already have an account? ' : "Don't have an account? ", h('a', { href: '#', on: { click: (e) => { e.preventDefault(); authMode = reg ? 'signin' : 'register'; renderLogin(); } } }, reg ? 'Log in' : 'Create a new account')]),
    ]);
    email.focus();


    function codeStep(em, via) {
      const err2 = h('div', { class: 'oca-err', role: 'alert', hidden: true });
      const paste = h('input', { placeholder: 'Paste the link from your browser here', autocomplete: 'off' });
      const useLink = async (text) => {
        const m = String(text || '').match(/#(.*)$/);
        if (!m) return false;
        const p = new URLSearchParams(m[1]);
        if (p.get('error_description')) { err2.textContent = p.get('error_description').replace(/\+/g, ' ') + '. Send a new link.'; err2.hidden = false; return true; }
        if (!p.get('access_token')) return false;
        keep({ access_token: p.get('access_token'), refresh_token: p.get('refresh_token'), expires_in: +p.get('expires_in') || 3600 });
        try { ses.user = await call('/auth/v1/user'); save(ses); } catch {}
        clearInterval(watch); window.removeEventListener('focus', onFocus);
        panel.classList.remove('oca-auth'); render();
        return true;
      };
      paste.addEventListener('input', async () => { if (!(await useLink(paste.value)) && paste.value.length > 20) { err2.textContent = "That isn't the right link. Copy the whole address from your browser's address bar."; err2.hidden = false; } });
      // copying the link and coming back to the app signs you in by itself
      const onFocus = async () => { try { const t = await navigator.clipboard.readText(); if (/access_token=/.test(t)) useLink(t); } catch {} };
      window.addEventListener('focus', onFocus);
      const watch = setInterval(() => { if (!paste.isConnected) { clearInterval(watch); window.removeEventListener('focus', onFocus); } }, 1000);
      let left = 60;
      const resend = h('button', { class: 'oca-link', type: 'button', disabled: true }, '');
      const tick = () => { resend.textContent = left > 0 ? `Resend in ${left}s` : 'Resend link'; resend.disabled = left > 0; };
      const timer = setInterval(() => { left--; tick(); if (left <= 0 || !resend.isConnected) clearInterval(timer); }, 1000); tick();
      resend.addEventListener('click', () => busy(resend, async () => { await call('/auth/v1/otp', { method: 'POST', auth: false, body: { email: em, create_user: true } }); toast('New link sent'); left = 60; tick(); }));
      const dom = em ? em.split('@')[1] : '';
      const inbox = { 'gmail.com': 'https://mail.google.com', 'googlemail.com': 'https://mail.google.com', 'outlook.com': 'https://outlook.live.com/mail', 'hotmail.com': 'https://outlook.live.com/mail', 'live.com': 'https://outlook.live.com/mail', 'atomicmail.io': 'https://atomicmail.io', 'proton.me': 'https://mail.proton.me', 'icloud.com': 'https://www.icloud.com/mail', 'yahoo.com': 'https://mail.yahoo.com' }[dom];
      const step = (n, t) => h('li', {}, [h('i', {}, String(n)), h('span', {}, t)]);
      frame(b, [
        h('button', { class: 'ocl-back', type: 'button', on: { click: () => renderLogin() } }, '← Back'),
        h('h1', { class: 'ocl-h1' }, via ? 'Finish in your browser' : 'Check your inbox'),
        h('p', { class: 'ocl-sub' }, via ? ['Sign in with ', h('b', {}, via), ' in the browser window that just opened.'] : ['We sent a sign-in link to ', h('b', {}, em), '.']),
        h('ol', { class: 'ocl-steps' }, [
          step(1, via ? 'Choose your ' + via + ' account and allow WestCode.' : 'Open the email and click "Log In".'),
          step(2, "Your browser opens a page that won't load. That's expected."),
          step(3, 'Copy the address from the address bar (Ctrl+L, Ctrl+C) and come back here.'),
        ]),
        paste, err2,
        h('div', { class: 'ocl-row' }, [via ? null : resend, inbox ? h('a', { class: 'oca-link', href: inbox, target: '_blank', rel: 'noopener' }, 'Open ' + (PROVIDERS.find((p) => p[1] === dom) || ['your inbox'])[0] + ' ↗') : null]),
        h('p', { class: 'ocl-fine' }, "Can't find it? Check spam or promotions."),
      ]);
    }
  }

  function render2fa() {
    const f = me.factors.find((x) => x.status === 'verified');
    const code = h('input', { inputmode: 'numeric', placeholder: '6-digit code', maxlength: '6' });
    body().replaceChildren(
      h('div', { class: 'oca-head' }, [h('b', {}, 'Two-step check'), h('button', { class: 'oca-x', on: { click: close } }, '✕')]),
      h('p', { class: 'oca-note' }, 'Enter the code from your authenticator app.'),
      h('div', { class: 'oca-col' }, [code, h('button', { class: 'oca-btn main', on: { click: (e) => busy(e.currentTarget, async () => {
        const ch = await call(`/auth/v1/factors/${f.id}/challenge`, { method: 'POST', body: {} });
        keep(await call(`/auth/v1/factors/${f.id}/verify`, { method: 'POST', body: { challenge_id: ch.id, code: code.value.trim() } }));
        render();
      }) } }, 'Verify'), h('button', { class: 'oca-btn ghost', on: { click: signOut } }, 'Sign out')]),
    );
    code.focus();
  }

  function renderClaim() {
    const md = (ses && ses.user && ses.user.user_metadata) || {};
    const guess = String(md.preferred_username || md.user_name || md.global_name || md.full_name || md.name || '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20);
    const u = h('input', { id: 'ocu-name', placeholder: 'yourname', maxlength: '20', autocomplete: 'off', spellcheck: 'false', value: guess });
    const n = h('input', { id: 'ocu-display', placeholder: 'How your name shows', maxlength: '40', autocomplete: 'name', value: md.full_name || md.global_name || md.name || '' });
    const status = h('div', { class: 'ocu-status', 'aria-live': 'polite' });
    const sugg = h('div', { class: 'ocu-sugg' });
    const err = h('div', { class: 'oca-err', role: 'alert', hidden: true });
    const go = h('button', { class: 'oca-btn main big', type: 'submit', disabled: true }, 'Continue');
    let ok = false, seq = 0, t = 0;
    const show = (kind, text) => { status.className = 'ocu-status ' + kind; status.replaceChildren(kind ? svgI(ICO[kind === 'ok' ? 'check' : kind === 'bad' ? 'x' : 'spin']) : '', h('span', {}, text)); };
    const valid = (v) => /^[a-z0-9_]{3,20}$/.test(v);
    const taken = async (names) => { const r = await db('profiles?username=in.(' + names.map(encodeURIComponent).join(',') + ')&select=username'); return new Set((r || []).map((x) => String(x.username).toLowerCase())); };
    const check = async () => {
      const v = u.value.trim().toLowerCase(); const my = ++seq; ok = false; go.disabled = true; sugg.replaceChildren();
      if (!v) return show('', '3 to 20 characters: letters, numbers and _');
      if (v.length < 3) return show('bad', 'At least 3 characters');
      if (!valid(v)) return show('bad', 'Only letters, numbers and _');
      show('wait', 'Checking @' + v + '…');
      let used; try { used = await taken([v]); } catch { if (my === seq) show('', 'Could not check right now. You can still try.'); ok = true; go.disabled = false; return; }
      if (my !== seq) return;
      if (!used.has(v)) { ok = true; go.disabled = false; return show('ok', '@' + v + ' is available'); }
      show('bad', '@' + v + ' is taken');
      const base = v.slice(0, 16); const opts = [base + '_', base + Math.floor(10 + Math.random() * 89), base + 'dev', base + new Date().getFullYear() % 100].filter(valid);
      try { const u2 = await taken(opts); if (my !== seq) return; const free = opts.filter((o) => !u2.has(o)).slice(0, 3);
        if (free.length) sugg.replaceChildren(h('span', {}, 'Try'), ...free.map((o) => h('button', { type: 'button', class: 'ocu-chip', on: { click: () => { u.value = o; check(); u.focus(); } } }, '@' + o))); } catch {}
    };
    u.addEventListener('input', () => { u.value = u.value.toLowerCase().replace(/[^a-z0-9_]/g, ''); clearTimeout(t); t = setTimeout(check, 300); });
    const form = h('form', { class: 'ocl-form-in', on: { submit: (e) => { e.preventDefault(); if (!ok) return; (async () => { go.disabled = true; err.hidden = true; try {
      try { await db('profiles?id=eq.' + uid(), { method: 'PATCH', body: { username: u.value, display_name: n.value.trim() || u.value } }); }
      catch (er) { if (/duplicate|unique/i.test(er.message)) { check(); throw new Error('Someone just took that one. Pick another.'); } throw er; }
      me = { ...me, username: u.value, display_name: n.value.trim() || u.value }; publish(); render();
    } catch (er) { err.textContent = er.message; err.hidden = false; go.disabled = !ok; } })(); } } }, [
      h('label', { for: 'ocu-name' }, 'Username'),
      h('div', { class: 'ocl-in ocu-in' }, [h('span', { class: 'ocu-at' }, '@'), u]),
      status, sugg,
      h('label', { for: 'ocu-display' }, 'Display name'), h('div', { class: 'ocl-in' }, [svgI(ICO.user), n]),
      err, go,
      h('p', { class: 'ocl-fine' }, 'Your username is how friends find you. It can’t be changed later.'),
    ]);
    if (panel) panel.classList.add('oca-auth');
    frame(body(), [
      h('h1', { class: 'ocl-h1 c' }, 'Choose your username'),
      h('p', { class: 'ocl-sub c' }, 'One last step before you start.'),
      form,
    ]);
    u.focus(); u.setSelectionRange(u.value.length, u.value.length); check();
  }

  async function signOut() {
    try { await call('/auth/v1/logout', { method: 'POST' }); } catch {}
    save(null); me = null; publish(); gated = true; authMode = 'signin'; if (panel) render(); else open();
  }

  /* --------------------------------------------------------- profile */

  function viewProfile(p) {
    const name = h('input', { value: me.display_name || '', maxlength: '40' });
    const call_ = h('input', { value: me.call_me || '', maxlength: '40', placeholder: 'e.g. boss, Ollie, captain' });
    const bio = h('textarea', { maxlength: '200', rows: '2' }); bio.value = me.bio || '';
    const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', hidden: true, on: { change: () => busy(pic, async () => {
      const f = file.files[0]; if (!f) return;
      if (f.size > 2 * 1024 * 1024) throw new Error('Pick an image under 2 MB');
      const path = `${uid()}/avatar-${Date.now()}.${(f.type.split('/')[1] || 'png')}`;
      await call('/storage/v1/object/avatars/' + path, { method: 'POST', raw: true, body: f, headers: { 'Content-Type': f.type, 'x-upsert': 'true' } });
      await db('profiles?id=eq.' + uid(), { method: 'PATCH', body: { avatar_url: `${URL_}/storage/v1/object/public/avatars/${path}` } });
      render();
    }) } });
    const pic = h('button', { class: 'oca-btn', on: { click: () => file.click() } }, 'Change picture');
    p.replaceChildren(
      h('div', { class: 'oca-row' }, [avatar(me, 64), h('div', { class: 'oca-col' }, [pic, file, h('small', {}, me.email)])]),
      h('label', {}, ['Name', name]),
      h('label', {}, ['What should WestCode call you?', call_]),
      h('label', {}, ['Bio', bio]),
      h('label', {}, ['Username', h('input', { value: '@' + me.username, disabled: true, title: 'Usernames are permanent' })]),
      h('div', { class: 'oca-row end' }, [h('button', { class: 'oca-btn ghost', on: { click: signOut } }, 'Sign out'), h('button', { class: 'oca-btn main', on: { click: (e) => busy(e.currentTarget, async () => {
        await db('profiles?id=eq.' + uid(), { method: 'PATCH', body: { display_name: name.value, call_me: call_.value || null, bio: bio.value || null } });
        toast('Saved'); render();
      }) } }, 'Save')]),
    );
  }

  /* --------------------------------------------------------- friends */

  const prof = async (ids) => ids.length ? db(`profiles?id=in.(${[...new Set(ids)].join(',')})&select=id,username,display_name,avatar_url`) : [];
  const person = (p, kids) => h('div', { class: 'oca-person' }, [avatar(p, 30), h('div', { class: 'oca-who' }, [h('b', {}, p ? p.display_name || p.username : '?'), h('small', {}, p ? '@' + p.username : '')]), h('div', { class: 'oca-acts' }, kids)]);

  async function viewFriends(p) {
    const find = h('input', { placeholder: 'Add a friend by username' });
    const add = h('button', { class: 'oca-btn main', on: { click: (e) => busy(e.currentTarget, async () => {
      const u = find.value.replace(/^@/, '').trim();
      const r = await db(`profiles?username=eq.${encodeURIComponent(u)}&select=id`);
      if (!r[0]) throw new Error('No one has that username');
      if (r[0].id === uid()) throw new Error('That is you');
      await db('friendships', { method: 'POST', body: { addressee: r[0].id } }).catch((er) => { throw new Error(/duplicate|unique/i.test(er.message) ? 'You already have a request with them' : er.message); });
      toast('Request sent'); find.value = ''; render();
    }) } }, 'Add');
    const list = h('div', { class: 'oca-list' }, h('small', {}, 'Loading…'));
    p.replaceChildren(h('div', { class: 'oca-row' }, [find, add]), list);
    const fs = await db(`friendships?select=*&order=created_at.desc`);
    const ps = await prof(fs.map((f) => (f.requester === uid() ? f.addressee : f.requester)));
    const P = (id) => ps.find((x) => x.id === id);
    const other = (f) => (f.requester === uid() ? f.addressee : f.requester);
    const upd = (f, status) => (e) => busy(e.currentTarget, async () => { await db('friendships?id=eq.' + f.id, { method: 'PATCH', body: { status } }); render(); });
    const del = (f) => (e) => busy(e.currentTarget, async () => { await db('friendships?id=eq.' + f.id, { method: 'DELETE' }); render(); });
    const sec = (t, rows) => rows.length ? [h('div', { class: 'oca-h' }, t), ...rows] : [];
    list.replaceChildren(
      ...sec('Requests', fs.filter((f) => f.status === 'pending' && f.addressee === uid()).map((f) => person(P(f.requester), [h('button', { class: 'oca-btn main', on: { click: upd(f, 'accepted') } }, 'Accept'), h('button', { class: 'oca-btn ghost', on: { click: upd(f, 'declined') } }, 'Decline')]))),
      ...sec('Friends', fs.filter((f) => f.status === 'accepted').map((f) => person(P(other(f)), [
        h('button', { class: 'oca-btn', on: { click: (e) => busy(e.currentTarget, async () => { openChat = await rpc('direct_chat', { friend: other(f) }); tab = 'chats'; render(); }) } }, 'Message'),
        h('button', { class: 'oca-btn ghost', on: { click: del(f) } }, 'Remove'),
      ]))),
      ...sec('Sent', fs.filter((f) => f.status === 'pending' && f.requester === uid()).map((f) => person(P(f.addressee), [h('button', { class: 'oca-btn ghost', on: { click: del(f) } }, 'Cancel')]))),
    );
    if (!list.children.length) list.append(h('p', { class: 'oca-note' }, 'No friends yet. Add someone by their username.'));
  }

  /* ----------------------------------------------------------- chats */

  async function viewChats(p) {
    if (openChat) return viewThread(p, openChat);
    const list = h('div', { class: 'oca-list' }, h('small', {}, 'Loading…'));
    const title = h('input', { placeholder: 'New group chat name', maxlength: '60' });
    p.replaceChildren(h('div', { class: 'oca-row' }, [title, h('button', { class: 'oca-btn main', on: { click: (e) => busy(e.currentTarget, async () => {
      if (!title.value.trim()) throw new Error('Give the chat a name');
      openChat = await rpc('start_chat', { chat_title: title.value.trim() }); render();
    }) } }, 'Create')]), list);
    const inv = await db(`chat_invites?invitee=eq.${uid()}&status=eq.pending&select=*,conversations(title)`);
    const mem = await db(`conversation_members?user_id=eq.${uid()}&select=conversation_id,conversations(id,title,created_at)`);
    const ids = mem.map((m) => m.conversation_id);
    const others = ids.length ? await db(`conversation_members?conversation_id=in.(${ids.join(',')})&user_id=neq.${uid()}&select=conversation_id,user_id`) : [];
    const ps = await prof([...others.map((o) => o.user_id), ...inv.map((i) => i.inviter)]);
    const P = (id) => ps.find((x) => x.id === id);
    const label = (c) => c.title || others.filter((o) => o.conversation_id === c.id).map((o) => (P(o.user_id) || {}).display_name || (P(o.user_id) || {}).username).join(', ') || 'Just you';
    list.replaceChildren(
      ...(inv.length ? [h('div', { class: 'oca-h' }, 'Invites'), ...inv.map((i) => person(P(i.inviter), [
        h('span', { class: 'oca-tag' }, (i.conversations && i.conversations.title) || 'a chat'),
        h('button', { class: 'oca-btn main', on: { click: (e) => busy(e.currentTarget, async () => { await rpc('answer_invite', { invite_id: i.id, accept: true }); openChat = i.conversation_id; render(); }) } }, 'Join'),
        h('button', { class: 'oca-btn ghost', on: { click: (e) => busy(e.currentTarget, async () => { await rpc('answer_invite', { invite_id: i.id, accept: false }); render(); }) } }, 'Decline'),
      ]))] : []),
      h('div', { class: 'oca-h' }, 'Your chats'),
      ...(mem.length ? mem.map((m) => h('button', { class: 'oca-chat', on: { click: () => { openChat = m.conversation_id; render(); } } }, [h('b', {}, label(m.conversations)), h('small', {}, m.conversations.title ? 'Group' : 'Direct')])) : [h('p', { class: 'oca-note' }, 'No chats yet. Message a friend from Friends, or create a group.')]),
    );
  }

  async function viewThread(p, conv) {
    const log = h('div', { class: 'oca-log' });
    const box = h('textarea', { rows: '2', placeholder: 'Message', maxlength: '8000' });
    const send = async (body, kind = 'text') => { await db('messages', { method: 'POST', body: { conversation_id: conv, body, kind } }); await pull(); };
    const sendBtn = h('button', { class: 'oca-btn main', on: { click: (e) => busy(e.currentTarget, async () => { const t = box.value.trim(); if (!t) return; box.value = ''; await send(t); }) } }, 'Send');
    box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendBtn.click(); } });
    const share = h('button', { class: 'oca-btn', title: 'Share the open project path', on: { click: (e) => busy(e.currentTarget, async () => {
      const proj = (q('[data-slot="session-project"], [data-component="project-name"]') || {}).textContent || document.title;
      await send('📁 Shared project: ' + proj.trim(), 'share');
    }) } }, 'Share project');
    const invite = h('button', { class: 'oca-btn', on: { click: (e) => busy(e.currentTarget, () => pickFriend(conv)) } }, 'Invite');
    p.replaceChildren(h('div', { class: 'oca-row' }, [h('button', { class: 'oca-btn ghost', on: { click: () => { openChat = null; render(); } } }, '← Chats'), h('span', { class: 'oca-sp' }), share, invite]), log, h('div', { class: 'oca-row' }, [box, sendBtn]));
    let last = 0; const cache = {};
    async function pull() {
      const rows = await db(`messages?conversation_id=eq.${conv}&id=gt.${last}&order=id.asc&limit=200`);
      if (!rows.length) return;
      const need = rows.map((r) => r.sender).filter((s) => !cache[s]);
      (await prof(need)).forEach((x) => (cache[x.id] = x));
      for (const r of rows) {
        last = r.id;
        const mine = r.sender === uid();
        log.append(h('div', { class: 'oca-msg' + (mine ? ' mine' : '') + (r.kind === 'share' ? ' share' : '') }, [mine ? null : avatar(cache[r.sender], 22), h('div', {}, [mine ? null : h('small', {}, (cache[r.sender] || {}).display_name || ''), h('p', { html: esc(r.body) })])]));
      }
      log.scrollTop = log.scrollHeight;
    }
    await pull();
    poll = setInterval(() => { if (document.hasFocus()) pull().catch(() => {}); }, 3000);
    box.focus();
  }

  async function pickFriend(conv) {
    const fs = await db(`friendships?status=eq.accepted&select=*`);
    const ps = await prof(fs.map((f) => (f.requester === uid() ? f.addressee : f.requester)));
    if (!ps.length) throw new Error('Add friends first');
    const m = h('div', { class: 'oca-pick' }, [h('div', { class: 'oca-h' }, 'Invite a friend'), ...ps.map((x) => person(x, [h('button', { class: 'oca-btn main', on: { click: (e) => busy(e.currentTarget, async () => {
      await db('chat_invites', { method: 'POST', body: { conversation_id: conv, invitee: x.id } }).catch((er) => { throw new Error(/duplicate|unique/i.test(er.message) ? 'Already invited' : er.message); });
      toast('Invite sent'); m.remove();
    }) } }, 'Invite')])), h('button', { class: 'oca-btn ghost', on: { click: () => m.remove() } }, 'Close')]);
    q('.oca-box', panel).append(m);
  }

  /* ---------------------------------------------------------- memory */

  async function viewMemory(p) {
    const add = h('input', { placeholder: 'Something WestCode should remember about you', maxlength: '500' });
    const list = h('div', { class: 'oca-list' });
    p.replaceChildren(h('p', { class: 'oca-note' }, 'Memories are private to you and are added to the start of each new chat.'), h('div', { class: 'oca-row' }, [add, h('button', { class: 'oca-btn main', on: { click: (e) => busy(e.currentTarget, async () => {
      if (!add.value.trim()) return; await db('memories', { method: 'POST', body: { body: add.value.trim() } }); render();
    }) } }, 'Remember')]), list);
    const rows = await db('memories?select=*&order=created_at.desc');
    list.replaceChildren(...(rows.length ? rows.map((m) => h('div', { class: 'oca-mem' }, [h('p', {}, m.body), h('button', { class: 'oca-btn ghost', 'aria-label': 'Forget', on: { click: (e) => busy(e.currentTarget, async () => { await db('memories?id=eq.' + m.id, { method: 'DELETE' }); render(); }) } }, 'Forget')])) : [h('p', { class: 'oca-note' }, 'Nothing remembered yet.')]));
    memCache = rows.map((r) => r.body);
  }

  /* ---------------------------------------------------- instructions */

  
  function viewInstr(p) {
    const t = h('textarea', { rows: '9', maxlength: '4000', placeholder: 'Leave blank for normal behaviour.' }); t.value = me.custom_instructions || '';
    p.replaceChildren(
      h('p', { class: 'oca-note' }, 'Added to the start of each new chat, with what to call you and your memories.'),
      t,
      h('div', { class: 'oca-row end' }, [h('button', { class: 'oca-btn main', on: { click: (e) => busy(e.currentTarget, async () => {
        await db('profiles?id=eq.' + uid(), { method: 'PATCH', body: { custom_instructions: t.value.trim() || null } });
        toast('Saved'); render();
      }) } }, 'Save')]),
    );
  }

  /* -------------------------------------------------------- security */

  function viewSecurity(p) {
    const on = me.factors.find((f) => f.status === 'verified');
    if (on) {
      p.replaceChildren(h('p', { class: 'oca-note' }, 'Two-step sign-in is on. You will be asked for an authenticator code when you sign in.'), h('button', { class: 'oca-btn ghost', on: { click: (e) => busy(e.currentTarget, async () => {
        await call('/auth/v1/factors/' + on.id, { method: 'DELETE' }); toast('Two-step sign-in turned off'); render();
      }) } }, 'Turn off two-step sign-in'));
      return;
    }
    p.replaceChildren(h('p', { class: 'oca-note' }, 'Add an authenticator app (Google Authenticator, Authy, 1Password…) as a second step when signing in.'), h('button', { class: 'oca-btn main', on: { click: (e) => busy(e.currentTarget, async () => {
      for (const f of me.factors.filter((x) => x.status !== 'verified')) await call('/auth/v1/factors/' + f.id, { method: 'DELETE' }).catch(() => {});
      const f = await call('/auth/v1/factors', { method: 'POST', body: { factor_type: 'totp', friendly_name: 'WestCode ' + Date.now() } });
      const code = h('input', { inputmode: 'numeric', maxlength: '6', placeholder: '6-digit code' });
      p.replaceChildren(
        h('p', { class: 'oca-note' }, 'Scan this with your authenticator app, then type the code it shows.'),
        h('img', { class: 'oca-qr', src: f.totp.qr_code, alt: 'QR code' }),
        h('small', { class: 'oca-secret' }, 'Or enter: ' + f.totp.secret),
        h('div', { class: 'oca-row' }, [code, h('button', { class: 'oca-btn main', on: { click: (ev) => busy(ev.currentTarget, async () => {
          const ch = await call(`/auth/v1/factors/${f.id}/challenge`, { method: 'POST', body: {} });
          keep(await call(`/auth/v1/factors/${f.id}/verify`, { method: 'POST', body: { challenge_id: ch.id, code: code.value.trim() } }));
          toast('Two-step sign-in is on'); render();
        }) } }, 'Turn on')]),
      );
      code.focus();
    }) } }, 'Set up two-step sign-in'));
  }

  /* ------------------------------------------- feeding the new chat */

  let memCache = null;
  async function preamble() {
    if (!ses || !me || !me.username) return '';
    if (memCache == null) memCache = (await db('memories?select=body&order=created_at.asc').catch(() => [])).map((r) => r.body);
    const parts = [];
    if (me.call_me) parts.push(`Call me ${me.call_me}.`);
    if (me.custom_instructions) parts.push(me.custom_instructions);
    if (memCache.length) parts.push('Things to remember about me:\n- ' + memCache.join('\n- '));
    return parts.length ? `<my-preferences>\n${parts.join('\n\n')}\n</my-preferences>\n\n` : '';
  }
  /* ------------------------------------------------------------ rail */

  // the app shows who you are; tell it whenever that changes
  function publish() { memCache = null; dispatchEvent(new CustomEvent('ocm:account', { detail: me ? { username: me.username, avatar_url: me.avatar_url || null, call_me: me.call_me || null } : null })); }
  if (ses) loadMe().catch(() => {});

  // the agent saves lasting facts here ({"action":"remember"}); skips exact repeats
  async function remember(text) {
    if (!ses || !me || !text) return false;
    const t = String(text).trim();
    if (memCache == null) memCache = (await db('memories?select=body&order=created_at.asc').catch(() => [])).map((r) => r.body);
    if (memCache.some((m) => m.trim().toLowerCase() === t.toLowerCase())) return true;
    await db('memories', { method: 'POST', body: { body: t } });
    memCache.push(t);
    dispatchEvent(new CustomEvent('oc:toast', { detail: 'Saved to memory' }));
    return true;
  }
  window.OllieCodeAccount = { open, signOut, me: () => me, preamble, remember };
  publish();
  // WestCode needs an account: nothing else is usable until you sign in
  if (!ses) { gated = true; authMode = 'register'; open(); }
  // the app stays hidden and unusable until someone is signed in
  const lock = () => {
    const on = (gated && !ses) || !!(ses && me && me.id && !me.username);
    document.documentElement.classList.toggle('oca-locked', on);
    if (on && (!panel || !panel.isConnected)) { panel = null; open(); }
  };
  setInterval(lock, 400); lock();
  window.addEventListener('keydown', (e) => { if (document.documentElement.classList.contains('oca-locked') && !(panel && panel.contains(e.target))) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
})();
