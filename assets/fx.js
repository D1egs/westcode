// WestCode site: the loud layer. Adds its own elements, so every page gets it.
(() => {
  const de = document.documentElement.lang === 'de';
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const add = (html, where = document.body, pos = 'afterbegin') => where.insertAdjacentHTML(pos, html);

  const home = !!document.querySelector('.hero');
  if (home) add('<div class="aurora" aria-hidden="true"><i></i><i></i><i></i></div><div class="spot" aria-hidden="true"></div><div class="grain" aria-hidden="true"></div>');
  add('<div class="progress" aria-hidden="true"></div>', document.body, 'beforeend');
  const spot = document.querySelector('.spot');

  /* cursor ring that lags behind, grows over links */
  if (fine && !calm) {
    add('<div class="cur" aria-hidden="true"></div><div class="cur-dot" aria-hidden="true"></div>', document.body, 'beforeend');
    document.body.classList.add('fx-cursor');
    const ring = document.querySelector('.cur'), dot = document.querySelector('.cur-dot');
    let x = innerWidth / 2, y = innerHeight / 2, rx = x, ry = y;
    addEventListener('pointermove', (e) => { x = e.clientX; y = e.clientY; dot.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`; if (spot) spot.style.transform = `translate(${x - 520}px, ${y - 520}px)`; }, { passive: true });
    const loop = () => { rx += (x - rx) * 0.18; ry += (y - ry) * 0.18; ring.style.transform = `translate(${rx}px, ${ry}px) translate(-50%, -50%)`; requestAnimationFrame(loop); };
    loop();
    document.addEventListener('pointerover', (e) => ring.classList.toggle('big', !!e.target.closest('a, button, summary, .card, .stat')));
  }

  /* scroll progress */
  const bar = document.querySelector('.progress');
  const onScroll = () => { const h = document.documentElement; bar.style.setProperty('--p', String(h.scrollTop / Math.max(1, h.scrollHeight - h.clientHeight))); };
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  /* glitch on the headline every few seconds */
  document.querySelectorAll('h1 .g, .final h2').forEach((el) => {
    el.classList.add('glitch'); el.dataset.text = el.textContent;
    if (!calm) setInterval(() => { el.classList.add('on'); setTimeout(() => el.classList.remove('on'), 700); }, 3800 + Math.random() * 2500);
  });

  /* headings decode from random characters when they scroll in */
  const NOISE = '!<>-_\\/[]{}=+*^?#01アイウ';
  const scramble = (el) => {
    const final = el.textContent; let f = 0;
    const tick = () => {
      f++;
      el.textContent = [...final].map((ch, i) => (ch === ' ' || i < f / 1.6 ? ch : NOISE[(Math.random() * NOISE.length) | 0])).join('');
      if (f / 1.6 < final.length) requestAnimationFrame(tick); else el.textContent = final;
    };
    tick();
  };
  if (!calm) {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { scramble(e.target); io.unobserve(e.target); } }), { threshold: .6 });
    document.querySelectorAll('section h2').forEach((h) => io.observe(h));
  }

  /* cards tilt in 3D toward the cursor */
  if (fine && !calm) document.querySelectorAll('.card, .stat').forEach((c) => {
    c.addEventListener('pointerenter', () => { c.style.transition = 'transform .12s ease-out, border-color .2s'; });
    c.addEventListener('pointermove', (e) => { const r = c.getBoundingClientRect(); const px = (e.clientX - r.left) / r.width - .5, py = (e.clientY - r.top) / r.height - .5; c.style.transform = `perspective(800px) rotateX(${(-py * 10).toFixed(2)}deg) rotateY(${(px * 12).toFixed(2)}deg) translateY(-4px)`; });
    c.addEventListener('pointerleave', () => { c.style.transition = 'transform .5s cubic-bezier(.2,.8,.2,1), border-color .2s'; c.style.transform = ''; });
  });

  /* magnetic buttons */
  if (fine && !calm) document.querySelectorAll('.btn').forEach((b) => {
    b.addEventListener('pointermove', (e) => { const r = b.getBoundingClientRect(); b.style.transform = `translate(${((e.clientX - r.left - r.width / 2) * .25).toFixed(1)}px, ${((e.clientY - r.top - r.height / 2) * .35).toFixed(1)}px)`; });
    b.addEventListener('pointerleave', () => { b.style.transform = ''; });
  });

  /* hero hat follows the mouse a little */
  const hat = document.getElementById('hat');
  if (hat && fine && !calm) addEventListener('pointermove', (e) => { const px = e.clientX / innerWidth - .5, py = e.clientY / innerHeight - .5; hat.style.transform = `perspective(900px) rotateY(${(px * 14).toFixed(2)}deg) rotateX(${(-py * 10).toFixed(2)}deg)`; }, { passive: true });

  /* marquee + stats after the hero */
  const hero = document.querySelector('.hero');
  if (hero) {
    const words = de
      ? ['Kostenlose Modelle', 'Agenten-Schwärme', 'Planmodus', 'Rückgängig', 'Artefakte', 'Chats verzweigen', 'MCP-Server', '50+ Designs', 'Liquid Glass', 'Haustiere', '@Dateien', 'Slash-Befehle']
      : ['Free models', 'Agent swarms', 'Plan mode', 'Undo any turn', 'Artifacts', 'Branch chats', 'MCP servers', '50+ themes', 'Liquid glass', 'Desktop pets', '@file mentions', 'Slash commands'];
    const row = (list) => { const s = list.map((w) => `<span><b>▸</b>${w}</span>`).join(''); return `<div class="row">${s}${s}</div>`; };
    hero.insertAdjacentHTML('afterend', `<div class="marquee">${row(words)}</div><div class="marquee rev">${row([...words].reverse())}</div>`);
    const stats = de
      ? [[50, '+', 'Designs'], [30, '+', 'Live-Hintergründe'], [30, '', 'Schriften'], [0, ' €', 'kostet es']]
      : [[50, '+', 'themes'], [30, '+', 'live wallpapers'], [30, '', 'fonts'], [0, '$', 'to start']];
    const el = document.createElement('div'); el.className = 'stats wrap';
    el.innerHTML = stats.map(([n, s, l]) => `<div class="stat reveal"><b data-n="${n}" data-s="${s}">${s === '$' ? '$0' : '0' + s}</b><small>${l}</small></div>`).join('');
    document.querySelector('.marquee.rev').after(el);
    const count = (b) => { const n = +b.dataset.n, s = b.dataset.s; if (!n) return; const t0 = performance.now(); const f = (t) => { const k = Math.min(1, (t - t0) / 1400); const v = Math.round(n * (1 - Math.pow(1 - k, 3))); b.textContent = v + s; if (k < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); };
    const io2 = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); count(e.target.querySelector('b')); io2.unobserve(e.target); } }), { threshold: .4 });
    el.querySelectorAll('.stat').forEach((s) => io2.observe(s));
  }
})();
