// v2 motion: a short opening, then everything answers to scroll and pointer.
(() => {
  const root = document.documentElement;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const DE = root.lang === 'de';
  const $$ = (s) => [...document.querySelectorAll(s)];

  /* split headings into words */
  $$('h1, .head h2, .final h2').forEach((h) => {
    const words = h.textContent.trim().split(/\s+/);
    h.setAttribute('aria-label', h.textContent.trim());
    h.textContent = '';
    words.forEach((t, i) => {
      const w = document.createElement('span'), s = document.createElement('span');
      w.className = 'w'; w.setAttribute('aria-hidden', 'true'); s.textContent = t; s.style.setProperty('--i', i);
      w.append(s); h.append(w, i < words.length - 1 ? ' ' : '');
    });
    h.classList.add('split');
  });
  const copy = document.querySelector('.hero .copy');
  if (copy) [...copy.children].forEach((el, i) => { if (el.tagName !== 'H1') { el.classList.add('up'); el.style.setProperty('--d', i); } });
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('lit'); io.unobserve(e.target); } }), { threshold: .4 });
  $$('.head h2, .final h2').forEach((h) => io.observe(h));

  /* opening: once per visit, a click or key skips it */
  const start = () => copy && copy.classList.add('lit');
  let seen = false;
  try { seen = !!sessionStorage.getItem('era2'); sessionStorage.setItem('era2', '1'); } catch (e) {}
  if (!copy || seen || location.hash) start();
  else {
    const o = document.createElement('div'); o.id = 'era'; o.setAttribute('aria-hidden', 'true');
    o.innerHTML = `<i class="flash"></i><i class="beam"></i><b class="num">v2</b><span class="say">${DE ? 'Eine neue Ära.' : 'A new era.'}</span>`;
    document.body.append(o);
    let done = false;
    const open = () => {
      if (done) return; done = true;
      o.classList.add('open'); dispatchEvent(new Event('era'));
      setTimeout(start, 260); setTimeout(() => o.remove(), 1100);
      removeEventListener('keydown', open); removeEventListener('wheel', open); removeEventListener('touchmove', open);
    };
    o.addEventListener('click', open); addEventListener('keydown', open);
    addEventListener('wheel', open, { passive: true }); addEventListener('touchmove', open, { passive: true });
    setTimeout(open, 2100);
  }

  /* scroll */
  const bar = document.createElement('i'); bar.id = 'bar'; document.body.append(bar);
  const hero = document.querySelector('.hero-shot'), shots = $$('.spread .shot');
  if (hero) hero.classList.add('tilt');
  const clamp = (n) => Math.max(0, Math.min(1, n));
  let q = 0;
  const paint = () => {
    q = 0; const H = innerHeight, max = root.scrollHeight - H;
    bar.style.transform = `scaleX(${max > 0 ? clamp(scrollY / max) : 0})`;
    if (hero) hero.style.setProperty('--p', clamp(scrollY / (H * .55)).toFixed(4));
    shots.forEach((s) => { const r = s.getBoundingClientRect(); if (r.bottom > -99 && r.top < H + 99) s.style.setProperty('--v', clamp((H - r.top) / (H + r.height)).toFixed(4)); });
  };
  const ask = () => { q = q || requestAnimationFrame(paint); };
  addEventListener('scroll', ask, { passive: true }); addEventListener('resize', ask); paint();

  /* light under the pointer */
  $$('.tile, .facts>div, .steps li').forEach((el) => {
    el.classList.add('glow');
    el.addEventListener('pointermove', (e) => { const r = el.getBoundingClientRect(); el.style.setProperty('--x', e.clientX - r.left + 'px'); el.style.setProperty('--y', e.clientY - r.top + 'px'); }, { passive: true });
  });
})();
