// Interface effects: ripple, cursor glow, trails, tilt, parallax, confetti, and the glass refraction filter.
import { prefs } from './prefs';

const H = document.documentElement;
const on = (k: string) => H.dataset[k] === '1';

export function confetti() {
  if (!prefs.fxConfetti || !prefs.motion) return;
  const cv = document.createElement('canvas'); cv.className = 'fx-confetti';
  cv.width = innerWidth; cv.height = innerHeight; document.body.appendChild(cv);
  const g = cv.getContext('2d')!; const acc = getComputedStyle(H).getPropertyValue('--accent').trim() || '#d97757';
  const cols = [acc, '#ffd166', '#06d6a0', '#118ab2', '#ef476f', '#ffffff'];
  const ps = Array.from({ length: Math.round(70 * prefs.fxIntensity) }, () => ({
    x: innerWidth / 2, y: innerHeight - 120, vx: (Math.random() - 0.5) * 14, vy: -8 - Math.random() * 12,
    r: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.4, c: cols[(Math.random() * cols.length) | 0], s: 4 + Math.random() * 5 }));
  const t0 = performance.now();
  const f = (n: number) => {
    g.clearRect(0, 0, cv.width, cv.height);
    for (const p of ps) { p.vy += 0.35; p.x += p.vx; p.y += p.vy; p.r += p.vr; g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.c; g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); g.restore(); }
    if (n - t0 < 2200) requestAnimationFrame(f); else cv.remove();
  };
  requestAnimationFrame(f);
}

export function startFx() {
  const glow = document.createElement('div'); glow.className = 'fx-glow'; document.body.appendChild(glow);
  let mx = 0, my = 0, raf = 0;
  addEventListener('pointermove', (e) => {
    mx = e.clientX; my = e.clientY;
    if (!raf) raf = requestAnimationFrame(() => {
      raf = 0;
      // set on the glow layer, not <html>: changing a root variable restyles the whole app
      if (on('fxGlow')) { glow.style.setProperty('--cx', mx + 'px'); glow.style.setProperty('--cy', my + 'px'); }
      if (on('fxParallax')) { H.style.setProperty('--px', ((mx / innerWidth - 0.5) * 2).toFixed(3)); H.style.setProperty('--py', ((my / innerHeight - 0.5) * 2).toFixed(3)); }
    });
    const tr = H.dataset.trail;
    if (tr && tr !== 'off' && Math.random() < 0.55) {
      const d = document.createElement('i'); d.className = 'fx-trail t-' + tr;
      d.style.left = e.clientX + 'px'; d.style.top = e.clientY + 'px';
      document.body.appendChild(d); setTimeout(() => d.remove(), 700);
    }
    if (on('fxTilt') && H.querySelector('.looks, .lk-rail')) {
      const el = (e.target as HTMLElement)?.closest?.('.lk-tcard, .wp, .ip-card, .fnt, .mode-card, .art-card') as HTMLElement | null;
      document.querySelectorAll<HTMLElement>('[data-tilting]').forEach((x) => { if (x !== el) { x.style.transform = ''; delete x.dataset.tilting; } });
      if (el) { const r = el.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        el.dataset.tilting = '1'; el.style.transform = `perspective(500px) rotateX(${(-y * 10 * prefs.fxIntensity).toFixed(2)}deg) rotateY(${(x * 10 * prefs.fxIntensity).toFixed(2)}deg)`; }
    }
  }, { passive: true });

  addEventListener('pointerdown', (e) => {
    if (!on('fxRipple')) return;
    const b = (e.target as HTMLElement)?.closest?.('button, .btn, a') as HTMLElement | null; if (!b) return;
    const r = b.getBoundingClientRect(); const s = Math.max(r.width, r.height) * 2;
    const i = document.createElement('i'); i.className = 'fx-rip';
    i.style.cssText = `width:${s}px;height:${s}px;left:${e.clientX - r.left - s / 2}px;top:${e.clientY - r.top - s / 2}px`;
    if (getComputedStyle(b).position === 'static') b.style.position = 'relative';
    b.style.overflow = 'hidden'; b.appendChild(i); setTimeout(() => i.remove(), 600);
  });
}
