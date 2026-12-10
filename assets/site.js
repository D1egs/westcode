// Matrix rain, the ASCII hat, the install terminal and scroll reveals.
(() => {
  const ACC = [61, 255, 120];
  const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const BASE = document.currentScript.src.replace(/site\.js.*$/, '');
  const DE = document.documentElement.lang === 'de';

  /* ---- code rain, three depth layers ---- */
  const cv = document.getElementById('rain');
  if (cv && !CALM) {
    const g = cv.getContext('2d');
    const glyphs = 'アイウエオカキクケコサシスセソタチツテトナニヌネノ0123456789{}[]()<>=;:+*/&|!?#$λƒ→'.split('');
    const dpr = Math.min(devicePixelRatio || 1, 2);
    let drops = [], w = 0, h = 0, last = 0, mx = -1e4, my = -1e4;
    const size = () => {
      w = cv.width = innerWidth * dpr; h = cv.height = innerHeight * dpr; drops = [];
      [[11, .3, .5], [15, .55, .8], [20, .9, 1.15]].forEach(([fs, a, sp], L) => {
        const f = fs * dpr, n = Math.ceil(w / f / (L === 2 ? 2.4 : 1.1));
        for (let i = 0; i < n; i++) drops.push({ x: L === 2 ? Math.random() * w : i * f * 1.1, y: Math.random() * h, f, a, v: sp * (.6 + Math.random() * .8), len: 10 + (Math.random() * 24 | 0), t: [] });
      });
    };
    size(); addEventListener('resize', size);
    addEventListener('pointermove', (e) => { mx = e.clientX * dpr; my = e.clientY * dpr; }, { passive: true });
    const draw = (n) => {
      requestAnimationFrame(draw);
      if (n - last < 33 || document.hidden) return; last = n;
      g.clearRect(0, 0, w, h);
      for (const d of drops) {
        d.y += d.f * d.v * .45;
        if (Math.random() < .5 || !d.t.length) d.t.unshift(glyphs[(Math.random() * glyphs.length) | 0]);
        if (d.t.length > d.len) d.t.length = d.len;
        if (d.y - d.len * d.f > h) { d.y = -Math.random() * h * .5; d.t = []; }
        g.font = `${d.f}px 'JetBrains Mono', monospace`;
        const near = Math.max(0, 1 - Math.hypot(d.x - mx, d.y - my) / (240 * dpr));
        for (let k = 0; k < d.t.length; k++) {
          const y = d.y - k * d.f; if (y < -d.f || y > h + d.f) continue;
          const t = 1 - k / d.t.length;
          if (k === 0) { g.fillStyle = `rgba(230,255,235,${Math.min(1, d.a + near)})`; g.shadowColor = `rgb(${ACC})`; g.shadowBlur = 14 * dpr; }
          else { g.fillStyle = `rgba(${ACC},${(t * t * d.a * .8 + near * t * .6).toFixed(3)})`; g.shadowBlur = 0; }
          g.fillText(d.t[k], d.x, y);
        }
      }
      g.shadowBlur = 0;
    };
    requestAnimationFrame(draw);
  }

  /* ---- ASCII hat that decodes in and glitches ---- */
  const pre = document.getElementById('hat');
  if (pre) fetch(BASE + 'hat.txt').then((r) => r.text()).then((art) => {
    const rows = art.replace(/\r/g, '').split('\n');
    const NOISE = '01<>/|=-_+*#%&$@アイウエオ{}[]';
    const cells = []; rows.forEach((r, y) => [...r].forEach((ch, x) => cells.push({ ch, x, y, t: (x + y * 2.2) * 9 + Math.random() * 160 })));
    const W = Math.max(...rows.map((r) => r.length));
    const t0 = performance.now(); let glitch = new Map(), lastG = 0, lastF = 0, seen = true;
    new IntersectionObserver((es) => { seen = es[0].isIntersecting; }).observe(pre);
    const esc = (s) => (s === '<' ? '&lt;' : s === '>' ? '&gt;' : s === '&' ? '&amp;' : s);
    const frame = (n) => {
      requestAnimationFrame(frame);
      if (!seen || document.hidden || n - lastF < 40) return; lastF = n;
      const el = CALM ? 1e9 : n - t0;
      if (el > 1800 && n - lastG > 90) { lastG = n; glitch = new Map(); for (let k = 0; k < 6; k++) { const c = cells[(Math.random() * cells.length) | 0]; if (c.ch !== ' ') glitch.set(c, NOISE[(Math.random() * NOISE.length) | 0]); } }
      const scan = ((el / 22) % (W + 30)) - 15;
      const out = rows.map(() => []);
      for (const c of cells) {
        if (c.ch === ' ') { out[c.y].push(' '); continue; }
        let s = c.ch, cls = '';
        if (el < c.t) { s = el > c.t - 260 ? NOISE[(Math.random() * NOISE.length) | 0] : ' '; cls = 'n'; }
        else if (glitch.has(c)) { s = glitch.get(c); cls = 'g'; }
        else if (Math.abs(c.x - scan) < 2) cls = 'h';
        out[c.y].push(cls ? `<i class="${cls}">${esc(s)}</i>` : esc(s));
      }
      pre.innerHTML = out.map((r) => r.join('')).join('\n');
    };
    requestAnimationFrame(frame);
  }).catch(() => {});

  /* ---- install terminal that types itself ---- */
  const term = document.getElementById('term');
  if (term) {
    const lines = DE ? [['c', '> WestCode_0.1.0_x64-setup.exe'], ['', '  Installiere nach %LOCALAPPDATA%\\WestCode …'], ['o', '  ✓ Installiert (ohne Adminrechte)'], ['c', '> Mit E-Mail anmelden'], ['o', '  ✓ Angemeldet als John Doe'], ['c', '> "bau mir eine Todo-App"'], ['', '  ▸ Plan     3 Schritte'], ['', '  ▸ Write    index.html  +48'], ['', '  ▸ Write    app.js      +112'], ['', '  ▸ Bash     npm test    ✓ 12 bestanden'], ['o', '  ✓ Fertig in 14 s']] : [['c', '> WestCode_0.1.0_x64-setup.exe'], ['', '  Installing to %LOCALAPPDATA%\\WestCode …'], ['o', '  ✓ Installed (no admin needed)'], ['c', '> Sign in with your email'], ['o', '  ✓ Signed in as John Doe'], ['c', '> "build me a todo app"'], ['', '  ▸ Plan   3 steps'], ['', '  ▸ Write  index.html  +48'], ['', '  ▸ Write  app.js      +112'], ['', '  ▸ Bash   npm test    ✓ 12 passed'], ['o', '  ✓ Done in 14s']];
    let i = 0, j = 0, started = false;
    const html = (k, t) => `<span class="${k}">${t.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</span>`;
    const tick = () => {
      if (i >= lines.length) { setTimeout(() => { i = j = 0; tick(); }, 3500); return; }
      j++;
      term.innerHTML = lines.slice(0, i).map(([k, t]) => html(k, t)).join('\n') + (i ? '\n' : '') + html(lines[i][0], lines[i][1].slice(0, j)) + '<span class="o">▌</span>';
      if (j >= lines[i][1].length) { i++; j = 0; setTimeout(tick, 320); } else setTimeout(tick, lines[i][0] === 'c' ? 34 : 9);
    };
    new IntersectionObserver((es, o) => { if (es[0].isIntersecting && !started) { started = true; tick(); o.disconnect(); } }).observe(term);
  }

  /* ---- reveals ---- */
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .12 });
  document.querySelectorAll('.reveal').forEach((el) => io.observe(el));
  document.querySelectorAll('[data-year]').forEach((el) => (el.textContent = new Date().getFullYear()));
})();
