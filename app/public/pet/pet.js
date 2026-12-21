/* ==========================================================================
   OllieCode Modded - desktop pet.
   A pixel cat that lives along the bottom of the window. Drawn on a tiny
   canvas at 10 fps (paused when the window is hidden), so it costs almost
   nothing. Reacts to the agent: types while it works, cheers when done,
   gets rained on by errors. Click to pet, drag to carry, right-click for
   options. Ctrl+Shift+Y shows or hides it.
   ========================================================================== */
(() => {
  'use strict';
  if (window.__ocmPet) return;
  window.__ocmPet = true;

  const G = 40, SCALE = 2;                 // 40x40 pixel grid drawn at 2x (cat is ~64px)
  const OX = 4, OY = 8;                    // cat's 32x32 box inside the grid
  const PAL = {
    o: '#1d2b4f', b: '#6ea8de', l: '#9cc8f0', w: '#d8ebfb', p: '#f3a5c0', k: '#141c33', e: '#ffffff',
    lap: '#3a4152', lapL: '#596276', scr: '#8fd3ff', heart: '#ff6b9a', z: '#cfe0ff', cloud: '#9aa4b8', rain: '#6fb6ff',
  };
  // species share one rig: colours, ears and tail change
  const SPECIES = {
    olli: { name: 'Olli-chan', girl: true, img: './assets/pets/olli-chan.png', b: '#1b2f8a', l: '#3b6fe0', w: '#ffffff', p: '#ff9db5', o: '#0b1030',
      extra: { h: '#1d3596', H: '#4a86f0', D: '#101c55', s: '#fde6d8', S: '#f3c6b2', t: '#141c42', c: '#3cc3f5', q: '#161b36', k: '#1a2350', e: '#ffffff', y: '#7fd8ff' } },
    olliecat: { name: 'Ollie Cat', girl: true, img: './assets/pets/ollie-cat.png', b: '#1b2f8a', l: '#3b6fe0', w: '#ffffff', p: '#ff9db5', o: '#0b1030',
      extra: { h: '#1d3596', H: '#4a86f0', D: '#101c55', s: '#fde6d8', S: '#f3c6b2', t: '#141c42', c: '#3cc3f5', q: '#161b36', k: '#1a2350', e: '#ffffff', y: '#7fd8ff' } },
    codex:  { name: 'Codex', blob: 'codex', b: '#2b2f38', l: '#4a505d', w: '#e9f1ff', p: '#ff8fb0', o: '#0b0d12', d: '#191c23', extra: { k: '#7ee0ff', e: '#e9f1ff' } },
    claude: { name: 'Claude Code', blob: 'clawd', b: '#d97757', l: '#ec9a7a', w: '#fbe3d6', p: '#f5a3a3', o: '#3a1d12', d: '#b65c3d', extra: { k: '#1c0f0a', e: '#fff7f2' } },
    ollie: { name: 'Ollie', donut: true, b: '#8d929c', l: '#d9dde4', w: '#ffffff', p: '#f3a5c0', o: '#121317', d: '#4b4f58', hole: '#08090b' },
    cat:   { name: 'Cat',   b: '#6ea8de', l: '#9cc8f0', w: '#d8ebfb', p: '#f3a5c0', ears: 'cat',   tail: 'long' },
    fox:   { name: 'Fox',   b: '#f08a3c', l: '#f7b27a', w: '#fff3e6', p: '#4a2a1a', ears: 'fox',   tail: 'fluffy' },
    dog:   { name: 'Dog',   b: '#b07a4f', l: '#d6a57c', w: '#f4e2cf', p: '#5a3420', ears: 'flop',  tail: 'stub' },
    bunny: { name: 'Bunny', b: '#e9e4f0', l: '#ffffff', w: '#ffffff', p: '#f3a5c0', ears: 'long',  tail: 'puff', o: '#4b4560' },
    panda: { name: 'Panda', b: '#f2f2f2', l: '#ffffff', w: '#ffffff', p: '#2a2a2a', ears: 'round', tail: 'puff', o: '#1a1a1a', patch: '#1f1f1f' },
    frog:  { name: 'Frog',  b: '#5cc46b', l: '#8fe09a', w: '#e8f8d0', p: '#e86f8a', ears: 'bulb',  tail: 'none', o: '#1d3b22' },
    ghost: { name: 'Ghost', b: '#c9c3ff', l: '#e4e0ff', w: '#f5f3ff', p: '#ff9ccf', ears: 'none',  tail: 'none', o: '#3b356b' },
  };
  const custom = () => { try { return JSON.parse(localStorage.getItem('ocm:pet:custom') || '{}'); } catch { return {}; } };
  const allPets = () => ({ ...SPECIES, ...custom() });
  let kind = localStorage.getItem('ocm:pet:kind') || 'ollie';
  function applyKind() {
    const sp = allPets()[kind] || SPECIES.cat;
    Object.assign(PAL, { o: sp.o || '#1d2b4f', b: sp.b, l: sp.l, w: sp.w, p: sp.p, patch: sp.patch || sp.b, d: sp.d || sp.b, hole: sp.hole || '#000', ...(sp.extra || {}) });
    return sp;
  }
  let SP = applyKind();
  queueMicrotask(() => showImg(SP));
  const store = (k, v) => (v === undefined ? localStorage.getItem('ocm:pet:' + k) : localStorage.setItem('ocm:pet:' + k, v));

  /* ------------------------------------------------------------ canvas */
  const cv = document.createElement('canvas');
  cv.width = G; cv.height = G;
  cv.className = 'ocm-pet';
  // image pets: real art in a wrapper that moves with the pet; the img itself animates per state
  const imw = document.createElement('div'); imw.className = 'ocm-pet-imgw'; imw.hidden = true;
  const im = document.createElement('img'); im.className = 'ocm-pet-img'; im.alt = ''; im.draggable = false; imw.appendChild(im);
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'contextmenu']) im.addEventListener(type, (e) => {
    if (type === 'contextmenu') e.preventDefault();
    cv.dispatchEvent(new (type === 'contextmenu' ? MouseEvent : PointerEvent)(type, { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY, button: e.button, pointerId: e.pointerId }));
  });
  // cut away a flat background (white, or any colour touching the corners) so the art stands on its own
  const cutCache = new Map();
  let imgW = 198;
  function cutout(src) {
    if (cutCache.has(src)) return cutCache.get(src);
    const pr = new Promise((res) => {
      const img = new Image();
      img.onload = () => {
        const H = Math.min(360, img.height), W = Math.round(img.width * (H / img.height));
        const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true });
        x.drawImage(img, 0, 0, W, H);
        const d = x.getImageData(0, 0, W, H), a = d.data, seen = new Uint8Array(W * H);
        const bg = [a[0], a[1], a[2]], near = (i) => Math.abs(a[i] - bg[0]) + Math.abs(a[i + 1] - bg[1]) + Math.abs(a[i + 2] - bg[2]) < 60;
        if (a[3] > 200) {
          const st = []; for (let i = 0; i < W; i++) st.push(i, (H - 1) * W + i); for (let j = 0; j < H; j++) st.push(j * W, j * W + W - 1);
          while (st.length) { const k = st.pop(); if (seen[k]) continue; seen[k] = 1; if (!near(k * 4)) continue; a[k * 4 + 3] = 0; const i = k % W, j = (k / W) | 0; if (i) st.push(k - 1); if (i < W - 1) st.push(k + 1); if (j) st.push(k - W); if (j < H - 1) st.push(k + W); }
          x.putImageData(d, 0, 0);
        }
        // pixelate the real art: shrink to about 110px tall (averaging colours), then hard alpha edges
        const PH = 110, PW = Math.max(1, Math.round(W * (PH / H)));
        const pc = document.createElement('canvas'); pc.width = PW; pc.height = PH; const px = pc.getContext('2d', { willReadFrequently: true });
        px.imageSmoothingEnabled = true; px.imageSmoothingQuality = 'high'; px.drawImage(c, 0, 0, PW, PH);
        const pd = px.getImageData(0, 0, PW, PH); for (let k = 3; k < pd.data.length; k += 4) pd.data[k] = pd.data[k] < 110 ? 0 : 255;
        px.putImageData(pd, 0, 0);
        res(pc.toDataURL('image/png'));
      };
      img.onerror = () => res(null);
      img.src = src;
    });
    cutCache.set(src, pr); return pr;
  }
  async function showImg(sp) {
    if (!sp.img) { imw.hidden = true; cv.classList.remove('img'); return; }
    const url = sp.pix ? sp.img : await cutout(sp.img);
    if (SP !== sp) return;
    if (!url) { SP = { ...sp, img: null }; imw.hidden = true; cv.classList.remove('img'); return; }   // file missing: pixel version
    const ph = sp.size || 220;
    imw.style.setProperty('--ph', ph + 'px'); imgW = Math.round(ph * 0.9);
    im.src = url; imw.hidden = !vis(); cv.classList.add('img');
  }
  cv.title = 'Click to pet · drag to move · right-click for options';
  // the same pet can live on the desktop: a transparent always-on-top window shows it there
  const DESK = !!window.__ocmPetDesktop;
  const bridge = window.ocmDesk || window.electron?.olliecode?.pet || null;
  const deskOn = () => localStorage.getItem('ocm:pet:desk') === '1';
  const vis = () => shown && (DESK || !deskOn());
  const minX = () => (DESK ? 4 : 70);
  function setDesk(on) {
    localStorage.setItem('ocm:pet:desk', on ? '1' : '0');
    bridge?.send('desktop', on);
    refresh();
  }
  function refresh() { cv.hidden = !vis(); imw.hidden = !vis() || !SP.img; sayEl.hidden = true; run(); }
  // draw on a small offscreen grid, then show it either as crisp pixels or smoothed (Scale2x twice)
  const src = document.createElement('canvas'); src.width = G; src.height = G;
  const ctx = src.getContext('2d', { willReadFrequently: true });
  const out = cv.getContext('2d');
  let pixel = store('pixel') === '1';
  const s2x = (p, w, h) => { const o = new Uint32Array(w * h * 4), W = w * 2;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const P = p[y * w + x], A = y ? p[(y - 1) * w + x] : P, D = y < h - 1 ? p[(y + 1) * w + x] : P, C = x ? p[y * w + x - 1] : P, B = x < w - 1 ? p[y * w + x + 1] : P;
      const i = y * 2 * W + x * 2;
      o[i] = C === A && C !== D && A !== B ? A : P; o[i + 1] = A === B && A !== C && B !== D ? B : P;
      o[i + W] = D === C && D !== B && C !== A ? C : P; o[i + W + 1] = B === D && B !== A && D !== C ? D : P;
    } return o; };
  function present() {
    cv.classList.toggle('px', pixel);
    if (pixel) { if (cv.width !== G) { cv.width = G; cv.height = G; } out.clearRect(0, 0, G, G); out.drawImage(src, 0, 0); return; }
    const N = G * 4; if (cv.width !== N) { cv.width = N; cv.height = N; }
    const a = s2x(s2x(new Uint32Array(ctx.getImageData(0, 0, G, G).data.buffer), G, G), G * 2, G * 2);
    out.putImageData(new ImageData(new Uint8ClampedArray(a.buffer), N, N), 0, 0);
  }
  let shown = DESK || store('on') !== '0';

  /* ------------------------------------------------------------- state */
  let x = +(store('x') || 220), rest = Math.max(0, +(store('y') || 0)), y = rest, vy = 0, dir = 1;
  let st = 'idle', until = 0, f = 0, agent = null, agentUntil = 0;
  let mouse = { x: 0, y: 0 }, drag = null, parts = [], lastMove = Date.now();

  const set = (s, ms) => { st = s; until = Date.now() + ms; f = 0; };
  // tricks reuse the rig's poses; the motion comes from step()
  const POSE = { zoomies: 'walk', chase: 'walk', spin: 'happy', hop: 'happy', music: 'happy', dizzy: 'shock', yawn: 'stretch', wiggle: 'happy', peek: 'look', swing: 'happy' };
  const TRICKS = ['hop', 'spin', 'zoomies', 'music', 'wiggle', 'yawn', 'peek'];
  function trick(m) {
    m = m || TRICKS[(Math.random() * TRICKS.length) | 0];
    if (m === 'hop') { y = Math.max(y, rest + 0.1); vy = 9; }
    if (m === 'zoomies') dir = Math.random() < 0.5 ? -1 : 1;
    set(m, { hop: 1400, spin: 1600, zoomies: 2600, music: 4000, wiggle: 1500, yawn: 1800, peek: 2500, chase: 3500, dizzy: 2200 }[m] || 2000);
  }
  const rnd = (a, b) => a + Math.random() * (b - a);

  function decide() {
    const idleFor = Date.now() - lastMove;
    const r = Math.random();
    if (SP.girl && r < 0.22) { const m = ['wave', 'dance', 'brush', 'twirl'][(Math.random() * 4) | 0]; return set(m, m === 'dance' ? rnd(3000, 5000) : 2400); }
    if (r < 0.15) return trick();
    if (idleFor > 90000 && r < 0.5) return set('sleep', rnd(15000, 30000));
    if (r < 0.32) { dir = Math.random() < 0.5 ? -1 : 1; return set('walk', rnd(2500, 6000)); }
    if (r < 0.48) return set('groom', rnd(2500, 4000));
    if (r < 0.60) return set('stretch', 1800);
    if (r < 0.72) return set('look', rnd(2000, 4000));
    if (r < 0.80) return set('sit', rnd(3000, 6000));
    return set('idle', rnd(3000, 7000));
  }

  // agent events from the activity dock
  addEventListener('ocm:agent', (e) => {
    const s = e.detail;
    if (s === 'working') { agent = 'work'; }
    else { agent = { done: 'done', error: 'sad', interrupted: 'shock' }[s] || null; agentUntil = Date.now() + 3200; if (agent) f = 0; }
  });

  /* -------------------------------------------------------------- draw */
  let grid;
  const put = (gx, gy, c) => { gx = Math.round(gx); gy = Math.round(gy); if (gx >= 0 && gy >= 0 && gx < 32 && gy < 32) grid[gy * 32 + gx] = c; };
  const ell = (cx, cy, rx, ry, c) => { for (let j = Math.floor(cy - ry); j <= cy + ry; j++) for (let i = Math.floor(cx - rx); i <= cx + rx; i++) if (((i - cx) / rx) ** 2 + ((j - cy) / ry) ** 2 <= 1) put(i, j, c); };
  const rect = (gx, gy, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(gx + i, gy + j, c); };
  const ear = (tx, ty, side, by) => { for (let r = 0; r < 5; r++) for (let i = -Math.floor(r / 2) - (side < 0 ? 1 : 0); i <= Math.ceil(r / 2) + (side > 0 ? 1 : 0); i++) put(tx + i, ty + r + by, 'b'); put(tx, ty + 2 + by, 'p'); put(tx, ty + 3 + by, 'p'); };

  // outline: every empty cell touching the body becomes the outline colour
  function outline() {
    const out = grid.slice();
    for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) {
      if (grid[j * 32 + i]) continue;
      if ((i > 0 && grid[j * 32 + i - 1]) || (i < 31 && grid[j * 32 + i + 1]) || (j > 0 && grid[(j - 1) * 32 + i]) || (j < 31 && grid[(j + 1) * 32 + i])) out[j * 32 + i] = 'o';
    }
    grid = out;
  }
  const laptop = (t, X = 16, Y = 20) => {
    rect(X - 7, Y + 5, 14, 3, 'lap'); rect(X - 6, Y + 6, 12, 1, 'lapL');
    rect(X - 6, Y - 1, 12, 7, 'lap'); rect(X - 5, Y, 10, 5, 'scr');
    for (let i = 0; i < 3; i++) rect(X - 4, Y + 1 + i, ((t * 3 + i * 5) % 8) + 1, 1, i % 2 ? 'l' : 'e');
  };

  // Codex: a little terminal with a >_ face; Claude Code: a sturdy pixel critter with stubby legs
  function blob(s, t, by, eyes, look, paws, prop) {
    const codex = SP.blob === 'codex';
    const walkA = paws === 'stepA', walkB = paws === 'stepB', sleep = s === 'sleep';
    if (codex) {
      const top = 9 + by + (sleep ? 2 : 0), bot = 26 + by;
      // feet
      if (paws !== 'tuck') { rect(walkB ? 10 : 11, bot + 1, 3, walkA ? 1 : 2, 'd'); rect(walkA ? 19 : 18, bot + 1, 3, walkB ? 1 : 2, 'd'); }
      // rounded window body
      rect(7, top + 1, 18, bot - top - 1, 'b'); rect(8, top, 16, 1, 'b'); rect(8, bot, 16, 1, 'b');
      rect(8, top + 1, 16, 3, 'l');                                             // title bar
      rect(8, bot - 1, 16, 1, 'd');
      // arms
      const arm = (side, up) => rect(side < 0 ? 5 : 25, up ? top + 1 : top + 9, 2, up ? 4 : 3, 'd');
      if (paws === 'up') { arm(-1, 1); arm(1, 1); }
      else if (paws === 'lickA' || paws === 'lickB' || s === 'wave') { arm(-1, 0); arm(1, t % 4 < 2); }
      else if (paws === 'wide') { rect(3, top + 8, 4, 2, 'd'); rect(25, top + 8, 4, 2, 'd'); }
      else if (paws !== 'typeA' && paws !== 'typeB') { arm(-1, 0); arm(1, 0); }
      outline();
      // window dots
      put(10, top + 2, 'p'); put(12, top + 2, 'e'); put(14, top + 2, 'k');
      // face
      const fx = 11 + look, fy = top + 7;
      if (eyes === 'joy') { put(fx, fy + 1, 'e'); put(fx + 1, fy, 'e'); put(fx + 2, fy + 1, 'e'); put(fx + 7, fy + 1, 'e'); put(fx + 8, fy, 'e'); put(fx + 9, fy + 1, 'e'); }
      else if (eyes === 'closed' || eyes === 'blink') { rect(fx, fy + 2, 3, 1, 'e'); rect(fx + 7, fy + 2, 3, 1, 'e'); }
      else if (eyes === 'wide') { rect(fx, fy - 1, 3, 3, 'e'); rect(fx + 7, fy - 1, 3, 3, 'e'); }
      else if (eyes === 'sad') { put(fx, fy + 2, 'e'); put(fx + 1, fy + 1, 'e'); put(fx + 2, fy, 'e'); rect(fx + 6, fy + 3, 4, 1, 'e'); if (t % 6 < 4) put(fx + 10, fy + 4 + (t % 3), 'k'); }
      else {
        // >_ with a blinking cursor; types faster while working
        put(fx, fy, 'e'); put(fx + 1, fy + 1, 'e'); put(fx + 2, fy + 2, 'e'); put(fx + 1, fy + 3, 'e'); put(fx, fy + 4, 'e');
        const on = eyes === 'down' ? t % 2 === 0 : t % 8 < 5;
        if (on) rect(fx + 5, fy + 4, 4, 1, 'k');
      }
      if (s === 'happy' || s === 'done') { rect(fx - 1, fy + 6, 2, 1, 'p'); rect(fx + 8, fy + 6, 2, 1, 'p'); }
      if (prop === 'laptop') laptop(t, 16, top + 10);
      return grid;
    }
    // Claude Code critter
    const top = 11 + by + (sleep ? 2 : 0), bot = 23 + by;
    const lift = (i) => (walkA && i % 2 === 0) || (walkB && i % 2 === 1) ? 1 : 0;
    if (paws !== 'tuck') [8, 12, 18, 22].forEach((lx, i) => rect(lx, bot + 1, 2, 4 - lift(i), 'd'));
    rect(6, top, 20, bot - top + 1, 'b');
    rect(6, top, 20, 2, 'l');
    rect(6, bot - 1, 20, 2, 'd');
    // stubby arms at the sides
    const arm = (side, yy) => rect(side < 0 ? 3 : 26, yy, 3, 3, 'b');
    if (paws === 'up') { arm(-1, top - 3); arm(1, top - 3); }
    else if (s === 'wave') { arm(-1, top + 4); arm(1, t % 4 < 2 ? top - 2 : top + 1); }
    else if (paws === 'wide') { rect(1, top + 4, 5, 3, 'b'); rect(26, top + 4, 5, 3, 'b'); }
    else if (paws !== 'typeA' && paws !== 'typeB') { arm(-1, top + 4); arm(1, top + 4); }
    outline();
    const ex = 11 + look, ex2 = 19 + look, ey = top + 3;
    if (eyes === 'joy') { for (const e0 of [ex, ex2]) { put(e0, ey + 1, 'k'); put(e0 + 1, ey, 'k'); put(e0 + 2, ey + 1, 'k'); } }
    else if (eyes === 'closed' || eyes === 'blink') { rect(ex, ey + 2, 2, 1, 'k'); rect(ex2, ey + 2, 2, 1, 'k'); }
    else if (eyes === 'wide') { rect(ex - 1, ey - 1, 3, 4, 'k'); rect(ex2, ey - 1, 3, 4, 'k'); put(ex - 1, ey - 1, 'e'); put(ex2, ey - 1, 'e'); }
    else if (eyes === 'sad') { rect(ex, ey + 1, 2, 2, 'k'); rect(ex2, ey + 1, 2, 2, 'k'); if (t % 6 < 4) put(ex2 + 2, ey + 3 + (t % 3), 'w'); }
    else { const d = eyes === 'down' ? 1 : 0; rect(ex, ey + d, 2, 3 - d, 'k'); rect(ex2, ey + d, 2, 3 - d, 'k'); }
    if (s === 'happy' || s === 'done' || s === 'wave') { rect(ex - 2, ey + 4, 2, 1, 'p'); rect(ex2 + 2, ey + 4, 2, 1, 'p'); }
    if (prop === 'laptop') laptop(t, 16, top + 6);
    return grid;
  }

  // Olli-chan: the OllieCode mascot as a chibi pixel girl
  function girl(s, t, by, eyes, look, paws, prop) {
    let sway = 0, armL = 'down', armR = 'down', legs = 'stand', mouth = 'smile', tilt = 0;
    if (s === 'walk') { legs = t % 4 < 2 ? 'a' : 'b'; armL = t % 4 < 2 ? 'fwd' : 'down'; armR = t % 4 < 2 ? 'down' : 'fwd'; sway = t % 4 < 2 ? 1 : 0; }
    else if (s === 'sleep') { tilt = 1; mouth = 'o'; legs = 'sit'; armL = armR = 'lap'; }
    else if (s === 'groom' || s === 'brush') { armR = t % 6 < 3 ? 'hair' : 'hair2'; eyes = 'closed'; mouth = 'smile'; }
    else if (s === 'stretch') { armL = armR = 'up'; eyes = 'closed'; mouth = 'o'; }
    else if (s === 'sit') { legs = 'sit'; armL = armR = 'lap'; }
    else if (s === 'held') { legs = 'dangle'; armL = armR = 'out'; mouth = 'o'; }
    else if (s === 'happy') { armL = armR = 'chest'; mouth = 'open'; }
    else if (s === 'work') { armL = armR = 'type'; mouth = 'flat'; }
    else if (s === 'done') { armL = armR = 'up'; mouth = 'open'; legs = t % 8 < 4 ? 'stand' : 'kick'; }
    else if (s === 'sad') { mouth = 'sad'; armL = armR = 'chest'; }
    else if (s === 'shock') { mouth = 'o'; armL = armR = 'out'; }
    else if (s === 'wave') { armR = t % 4 < 2 ? 'up' : 'wave'; mouth = 'open'; eyes = t % 8 < 6 ? 'joy' : 'open'; }
    else if (s === 'dance') { sway = [0, 1, 1, 0, -1, -1][t % 6]; by += t % 3 === 0 ? -1 : 0; armL = t % 6 < 3 ? 'up' : 'out'; armR = t % 6 < 3 ? 'out' : 'up'; legs = t % 6 < 3 ? 'a' : 'b'; mouth = 'open'; eyes = 'joy'; }
    else if (s === 'twirl') { sway = Math.round(Math.sin(t / 1.5) * 2); armL = armR = 'out'; eyes = 'joy'; mouth = 'open'; }
    else { armL = armR = 'chest'; }      // her shy pose from the art
    const X = 16 + sway, hy = 10 + by + tilt, fy = 18 + by;
    const hairWave = (j) => Math.round(Math.sin(j / 2.5 + t / 4) * 0.8);
    // long hair behind everything
    for (let j = hy - 2; j < 24 + by && j < 32; j++) {
      const w = j < hy + 6 ? 9 : 9 - Math.floor((j - hy - 6) / 4), wv = hairWave(j);
      for (let i = -w; i <= w; i++) put(X + i + wv, j, Math.abs(i) > w - 2 ? 'D' : (i + j) % 5 === 0 ? 'H' : 'h');
    }
    // legs + thigh-highs + shoes
    const leg = (lx, ly, len) => { rect(lx, ly, 2, len, 'q'); rect(lx, ly, 2, 1, 'c'); rect(lx - (lx < X ? 1 : 0), ly + len, 3, 1, 'o'); };
    if (legs === 'sit') { rect(X - 4, fy + 8, 8, 2, 'q'); rect(X - 4, fy + 8, 8, 1, 'c'); }
    else if (legs === 'a') { leg(X - 3, fy + 8, 4); leg(X + 1, fy + 7, 4); }
    else if (legs === 'b') { leg(X - 3, fy + 7, 4); leg(X + 1, fy + 8, 4); }
    else if (legs === 'dangle') { leg(X - 3, fy + 8, 5); leg(X + 1, fy + 8, 5); }
    else if (legs === 'kick') { leg(X - 3, fy + 8, 4); rect(X + 2, fy + 8, 4, 2, 'q'); }
    else { leg(X - 3, fy + 8, 4); leg(X + 1, fy + 8, 4); }
    rect(X - 3, fy + 7, 6, 1, 's');                                       // a little skin above the socks
    // skirt: pleats + cyan hem
    for (let j = 0; j < 4; j++) for (let i = -4 - j; i <= 4 + j; i++) put(X + i, fy + 4 + j, j === 3 ? 'c' : (i + 20) % 3 === 0 ? 'D' : 't');
    rect(X - 4, fy + 3, 9, 1, 'c');
    // tee with trim and a tiny </> logo
    rect(X - 4, fy - 1, 9, 4, 't'); rect(X - 3, fy - 2, 7, 1, 'c'); rect(X - 5, fy - 1, 1, 2, 'c'); rect(X + 5, fy - 1, 1, 2, 'c');
    put(X - 2, fy + 1, 'y'); put(X, fy, 'y'); put(X, fy + 1, 'y'); put(X + 2, fy + 1, 'y');
    // arms
    const arm = (side, pose) => {
      const ax = side < 0 ? X - 6 : X + 6;
      if (pose === 'down') { rect(ax, fy, 1, 4, 's'); }
      else if (pose === 'fwd') { rect(ax, fy, 1, 3, 's'); put(ax - side, fy + 3, 's'); }
      else if (pose === 'chest' || pose === 'lap') { const yy = pose === 'lap' ? fy + 4 : fy + 1; rect(side < 0 ? X - 5 : X + 3, yy, 3, 1, 's'); put(ax, yy - 1, 's'); }
      else if (pose === 'up') { rect(ax, fy - 6, 1, 6, 's'); put(ax, fy - 7, 'S'); }
      else if (pose === 'wave') { rect(ax + side, fy - 5, 1, 5, 's'); put(ax + 2 * side, fy - 6, 'S'); }
      else if (pose === 'out') { rect(side < 0 ? ax - 2 : ax, fy, 3, 1, 's'); }
      else if (pose === 'type') { rect(side < 0 ? X - 5 : X + 3, fy + 2, 3, 1, 's'); }
      else if (pose === 'hair' || pose === 'hair2') { rect(ax, fy - (pose === 'hair' ? 5 : 4), 1, 5, 's'); put(ax - 1, fy - 5, 'S'); }
    };
    arm(-1, armL); arm(1, armR);
    // head
    ell(X, hy + 1, 6.5, 6, 's');
    // bangs and side locks over the face
    for (let i = -7; i <= 7; i++) { const d = 3 + ((i + 9) % 3 === 0 ? 2 : (i + 9) % 3 === 1 ? 1 : 0); for (let j = 0; j < d; j++) put(X + i, hy - 5 + j, Math.abs(i) > 5 ? 'D' : j === 0 && i % 2 ? 'H' : 'h'); }
    rect(X - 7, hy - 2, 2, 9, 'h'); rect(X + 6, hy - 2, 2, 9, 'h');
    // ahoge bobs
    const ah = t % 10 < 5 ? 0 : 1; put(X + 1, hy - 6, 'h'); put(X + 2 + ah, hy - 7, 'h'); put(X + 1 + ah, hy - 8, 'h');
    // outline
    const out = grid.slice();
    for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) {
      if (grid[j * 32 + i]) continue;
      if ((i > 0 && grid[j * 32 + i - 1]) || (i < 31 && grid[j * 32 + i + 1]) || (j > 0 && grid[(j - 1) * 32 + i]) || (j < 31 && grid[(j + 1) * 32 + i])) out[j * 32 + i] = 'o';
    }
    grid = out;
    // pixel hair clip
    rect(X + 4, hy - 4, 2, 2, 'c'); put(X + 5, hy - 5, 'y'); put(X + 4, hy - 3, 'y');
    // face
    const ex = X - 4 + look, ex2 = X + 2 + look, ey = hy + 1;
    if (eyes === 'open' || eyes === 'down' || eyes === 'wide' || eyes === 'sad') {
      const big = eyes === 'wide' ? 1 : 0, dn = eyes === 'down' ? 1 : 0;
      for (const e0 of [ex, ex2]) { rect(e0, ey - big + dn, 2, 3 + big - dn, 'k'); put(e0, ey - big + dn, 'e'); put(e0 + 1, ey + 2, 'l'); rect(e0 - 1, ey - 1 - big, 4, 1, 'o'); }
      if (eyes === 'sad' && t % 6 < 4) put(ex2 + 2, ey + 3 + (t % 3), 'y');
    } else if (eyes === 'joy') { for (const e0 of [ex, ex2]) { put(e0, ey + 1, 'o'); put(e0 + 1, ey, 'o'); put(e0 + 2, ey + 1, 'o'); } }
    else { rect(ex, ey + 1, 2, 1, 'o'); rect(ex2, ey + 1, 2, 1, 'o'); rect(ex - 1, ey + 1, 1, 1, 'o'); rect(ex2 + 2, ey + 1, 1, 1, 'o'); }
    rect(ex - 1, ey + 3, 2, 1, 'p'); rect(ex2 + 1, ey + 3, 2, 1, 'p');
    const my = ey + 4;
    if (mouth === 'o') { put(X, my, 'o'); put(X - 1, my, 'p'); }
    else if (mouth === 'open') { rect(X - 1, my, 2, 1, 'o'); put(X - 1, my + 1, 'p'); put(X, my + 1, 'p'); }
    else if (mouth === 'sad') { put(X - 1, my + 1, 'o'); put(X, my, 'o'); put(X + 1, my + 1, 'o'); }
    else if (mouth === 'flat') { rect(X - 1, my, 2, 1, 'o'); }
    else { put(X - 1, my, 'o'); put(X, my + 1, 'o'); put(X + 1, my, 'o'); }
    if (prop === 'laptop') {
      rect(X - 7, fy + 3, 14, 3, 'lap'); rect(X - 6, fy + 4, 12, 1, 'lapL');
      rect(X - 6, fy - 3, 12, 6, 'lap'); rect(X - 5, fy - 2, 10, 4, 'scr');
      for (let i = 0; i < 3; i++) rect(X - 4, fy - 2 + i, ((t * 3 + i * 5) % 8) + 1, 1, i % 2 ? 'y' : 'e');
    }
    return grid;
  }

  // Ollie: the app's chrome donut, seen from a little above, with a face, arms and legs
  function donut(s, t, by, eyes, look, paws, prop) {
    const cx = 16, cy = 16 + by, squish = s === 'sleep' ? 1 : 0;
    // legs
    const leg = (lx, ly) => rect(lx, ly, 2, 3, 'd');
    if (paws === 'stepA') { leg(11, 26); leg(19, 25); }
    else if (paws === 'stepB') { leg(11, 25); leg(19, 26); }
    else if (paws === 'dangle') { leg(11, 27); leg(19, 27); }
    else if (paws !== 'tuck') { leg(11, 26 + Math.min(0, -by)); leg(19, 26 + Math.min(0, -by)); }
    // body: shaded ring
    for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) {
      const u = (i - cx) / 11.5, v = (j - cy) / (9 - squish);
      if (u * u + v * v > 0.94) continue;
      const lit = -u * 0.55 - v * 0.85;
      put(i, j, lit > 0.45 ? 'l' : lit < -0.35 ? 'd' : 'b');
    }
    // arms
    const arm = (ax, ay) => rect(ax, ay, 2, 2, 'd');
    if (paws === 'up') { arm(3, cy - 6); arm(27, cy - 6); rect(4, cy - 4, 1, 2, 'd'); rect(27, cy - 4, 1, 2, 'd'); }
    else if (paws === 'lickA' || paws === 'lickB') { arm(3, cy + 1); arm(27, paws === 'lickA' ? cy - 3 : cy - 1); }
    else if (paws === 'typeA' || paws === 'typeB') { arm(5, cy + 5); arm(25, cy + 5); }
    else if (paws === 'wide') { arm(2, cy - 2); arm(28, cy - 2); }
    else { const sw = s === 'walk' ? (t % 4 < 2 ? 1 : -1) : 0; arm(3, cy + 1 + sw); arm(27, cy + 1 - sw); }
    // outline
    const out = grid.slice();
    for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) {
      if (grid[j * 32 + i]) continue;
      if ((i > 0 && grid[j * 32 + i - 1]) || (i < 31 && grid[j * 32 + i + 1]) || (j > 0 && grid[(j - 1) * 32 + i]) || (j < 31 && grid[(j + 1) * 32 + i])) out[j * 32 + i] = 'o';
    }
    grid = out;
    // the hole, set back and up so the face sits on the front of the ring
    ell(cx, cy - 3, 4.2, 2.4 - squish * 0.5, 'o'); ell(cx, cy - 3, 3.2, 1.5 - squish * 0.5, 'hole');
    // shine
    put(8, cy - 5, 'w'); put(9, cy - 6, 'w'); put(10, cy - 6, 'w'); put(22, cy - 6, 'l');
    // face
    const ex = 12 + look, ex2 = 19 + look, ey = cy + 2;
    if (eyes === 'open' || eyes === 'down') { const dd = eyes === 'down' ? 1 : 0; rect(ex, ey + dd, 2, 2 - dd + 1, 'o'); rect(ex2, ey + dd, 2, 2 - dd + 1, 'o'); put(ex, ey + dd, 'w'); put(ex2, ey + dd, 'w'); }
    else if (eyes === 'wide') { rect(ex - 1, ey - 1, 3, 3, 'w'); rect(ex2, ey - 1, 3, 3, 'w'); put(ex, ey, 'o'); put(ex2 + 1, ey, 'o'); }
    else if (eyes === 'blink' || eyes === 'closed') { rect(ex, ey + 2, 2, 1, 'o'); rect(ex2, ey + 2, 2, 1, 'o'); }
    else if (eyes === 'joy') { put(ex, ey + 1, 'o'); put(ex + 1, ey, 'o'); put(ex + 2, ey + 1, 'o'); put(ex2 - 1, ey + 1, 'o'); put(ex2, ey, 'o'); put(ex2 + 1, ey + 1, 'o'); }
    else if (eyes === 'sad') { rect(ex, ey + 1, 2, 2, 'o'); rect(ex2, ey + 1, 2, 2, 'o'); put(ex - 1, ey, 'o'); put(ex2 + 2, ey, 'o'); }
    rect(ex - 2, ey + 3, 2, 1, 'p'); rect(ex2 + 2, ey + 3, 2, 1, 'p');
    if (eyes === 'wide') { rect(15, ey + 4, 2, 2, 'o'); }
    else if (eyes === 'sad') { rect(15, ey + 5, 2, 1, 'o'); put(14, ey + 6, 'o'); put(17, ey + 6, 'o'); }
    else if (eyes === 'joy') { rect(14, ey + 4, 4, 1, 'o'); rect(15, ey + 5, 2, 1, 'p'); }
    else { put(14, ey + 4, 'o'); put(15, ey + 5, 'o'); put(16, ey + 5, 'o'); put(17, ey + 4, 'o'); }
    if (prop === 'laptop') {
      rect(8, 25, 16, 4, 'lap'); rect(9, 26, 14, 2, 'lapL');
      rect(9, 19, 14, 7, 'lap'); rect(10, 20, 12, 5, 'scr');
      for (let i = 0; i < 3; i++) rect(11, 21 + i, ((t * 3 + i * 5) % 9) + 1, 1, i % 2 ? 'l' : 'w');
    }
    return grid;
  }

  // eyes on dark patches need a light pupil colour
  function cat(s, t) {
    s = POSE[s] || s;
    grid = new Array(32 * 32).fill(0);
    const breathe = Math.sin(t / 7) > 0.6 ? 1 : 0;
    let by = 0, headY = 0, eyes = 'open', look = 0, paws = 'sit', tail = 1, bodyW = 6.5, prop = null;

    if (s === 'walk') { by = t % 4 < 2 ? 0 : -1; paws = t % 4 < 2 ? 'stepA' : 'stepB'; tail = 2; look = 1; }
    else if (s === 'sleep') { by = 2; headY = 2 + (Math.sin(t / 10) > 0 ? 1 : 0); eyes = 'closed'; paws = 'tuck'; tail = 0.3; bodyW = 7.5; }
    else if (s === 'groom') { eyes = 'closed'; paws = t % 6 < 3 ? 'lickA' : 'lickB'; headY = 1; }
    else if (s === 'stretch') { const k = Math.min(1, t / 6); by = Math.round(3 * k); headY = Math.round(2 * k); bodyW = 7.5; eyes = 'closed'; paws = 'wide'; tail = 3; }
    else if (s === 'look') { look = Math.max(-1, Math.min(1, Math.round((mouse.x - (x + 40)) / 140))); eyes = t % 40 === 0 ? 'blink' : 'open'; }
    else if (s === 'held') { by = 1; eyes = 'wide'; paws = 'dangle'; tail = -1; bodyW = 5.5; }
    else if (s === 'happy') { by = t % 6 < 3 ? -2 : 0; eyes = 'joy'; tail = 4; }
    else if (s === 'work') { eyes = 'down'; paws = t % 2 ? 'typeA' : 'typeB'; prop = 'laptop'; tail = 0.6; headY = 1; }
    else if (s === 'done') { by = [0, -2, -4, -5, -4, -2, 0, 0][t % 8]; eyes = 'joy'; paws = 'up'; tail = 5; }
    else if (s === 'sad') { headY = 1; eyes = 'sad'; tail = 0.2; }
    else if (s === 'shock') { by = t < 2 ? -2 : 0; eyes = 'wide'; tail = -1; }
    else { by = breathe; eyes = t % 46 < 2 ? 'blink' : 'open'; }
    if (SP.donut) return donut(s, t, by, eyes, look, paws, prop);
    if (SP.blob) return blob(s, t, by, eyes, look, paws, prop);
    if (SP.girl) return girl(s, t, by, eyes, look, paws, prop);

    // tail (drawn first so the body sits over its root)
    const TL = SP.tail, tlen = TL === 'stub' ? 3 : TL === 'puff' || TL === 'none' ? 0 : 8;
    if (TL === 'puff') ell(24, 26 + by, 2.2, 2.2, 'w');
    for (let i = 0; i < tlen; i++) {
      const wave = tail < 0 ? 0 : Math.sin(i / 2.2 + t * 0.35 * tail) * Math.min(2, 0.6 + tail * 0.4);
      const tx = 22 + i * 0.9, ty = tail < 0 ? 24 + i : 27 + by - i * 0.85 + wave;
      put(tx, ty, 'b'); put(tx, ty + 1, 'b'); if (TL === 'fluffy' && i > 2) { put(tx + 1, ty, 'b'); put(tx, ty - 1, 'b'); }
    }
    if (tlen === 8) put(29, tail < 0 ? 31 : 20 + by, TL === 'fluffy' ? 'w' : 'l');
    // body + belly
    ell(16, 24 + by, bodyW, 6, 'b');
    ell(16, 25 + by, bodyW - 3, 4, 'w');
    // paws
    const pw = (px, py) => rect(px, py, 3, 2, 'l');
    if (paws === 'sit' || paws === 'wide') { pw(paws === 'wide' ? 10 : 12, 29); pw(paws === 'wide' ? 19 : 17, 29); }
    else if (paws === 'stepA') { pw(11, 29); pw(18, 28); }
    else if (paws === 'stepB') { pw(11, 28); pw(18, 29); }
    else if (paws === 'tuck') { pw(12, 29); }
    else if (paws === 'dangle') { pw(11, 30); pw(18, 30); }
    else if (paws === 'up') { pw(8, 19 + by); pw(21, 19 + by); pw(12, 29); pw(17, 29); }
    else if (paws === 'lickA' || paws === 'lickB') { pw(12, 29); pw(17, 29); pw(18, paws === 'lickA' ? 19 : 20); }
    else if (paws === 'typeA' || paws === 'typeB') { pw(12, 29); pw(17, 29); }
    // head + ears
    const hy = 14 + by + headY;
    ell(16, hy, 8.5, 6.5, 'b');
    ell(16, hy + 2, 5, 3, 'l');
    const E = SP.ears;
    if (E === 'cat' || E === 'fox') { ear(10, hy - 9, -1, 0); ear(22, hy - 9, 1, 0); if (E === 'fox') { put(10, hy - 9, 'k'); put(22, hy - 9, 'k'); } }
    else if (E === 'long') { for (const ex0 of [12, 19]) { rect(ex0, hy - 14, 2, 9, 'b'); put(ex0, hy - 12, 'p'); put(ex0, hy - 11, 'p'); put(ex0, hy - 10, 'p'); } }
    else if (E === 'flop') { for (const [ex0, d] of [[8, -1], [23, 1]]) { rect(ex0, hy - 5, 2, 7, 'p'); rect(ex0 + d, hy - 3, 1, 4, 'p'); } }
    else if (E === 'round') { ell(9.5, hy - 5, 2.5, 2.5, 'patch'); ell(22.5, hy - 5, 2.5, 2.5, 'patch'); }
    else if (E === 'bulb') { ell(12, hy - 5, 2.6, 2.6, 'b'); ell(20, hy - 5, 2.6, 2.6, 'b'); }

    // outline pass: any empty cell touching the cat becomes outline
    const out = grid.slice();
    for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) {
      if (grid[j * 32 + i]) continue;
      if ((i > 0 && grid[j * 32 + i - 1]) || (i < 31 && grid[j * 32 + i + 1]) || (j > 0 && grid[(j - 1) * 32 + i]) || (j < 31 && grid[(j + 1) * 32 + i])) out[j * 32 + i] = 'o';
    }
    grid = out;

    // face (not outlined)
    const ex = 12 + look, ex2 = 19 + look, ey = hy - 1;
    if (SP.patch) { ell(ex + 0.5, ey + 1, 2.2, 2.6, 'patch'); ell(ex2 + 0.5, ey + 1, 2.2, 2.6, 'patch'); }
    if (eyes === 'open' || eyes === 'down') { const d = eyes === 'down' ? 1 : 0; rect(ex, ey + d, 2, 3 - d, 'k'); rect(ex2, ey + d, 2, 3 - d, 'k'); put(ex, ey + d, 'e'); put(ex2, ey + d, 'e'); }
    else if (eyes === 'wide') { rect(ex - 1, ey - 1, 3, 4, 'e'); rect(ex2, ey - 1, 3, 4, 'e'); rect(ex, ey, 2, 2, 'k'); rect(ex2 + 1, ey, 2, 2, 'k'); }
    else if (eyes === 'blink' || eyes === 'closed') { rect(ex, ey + 2, 2, 1, 'k'); rect(ex2, ey + 2, 2, 1, 'k'); }
    else if (eyes === 'joy') { put(ex, ey + 1, 'k'); put(ex + 1, ey, 'k'); put(ex + 2, ey + 1, 'k'); put(ex2 - 1, ey + 1, 'k'); put(ex2, ey, 'k'); put(ex2 + 1, ey + 1, 'k'); }
    else if (eyes === 'sad') { rect(ex, ey + 1, 2, 2, 'k'); rect(ex2, ey + 1, 2, 2, 'k'); put(ex - 1, ey, 'k'); put(ex2 + 2, ey, 'k'); }
    put(16, hy + 2, 'p');
    if (eyes === 'wide' || s === 'shock') { put(16, hy + 4, 'k'); } else { put(15, hy + 3, 'k'); put(17, hy + 3, 'k'); }
    put(ex - 1, hy + 2, 'p'); put(ex2 + 2, hy + 2, 'p');

    // laptop prop in front of the paws
    if (prop === 'laptop') {
      rect(9, 26, 14, 5, 'lap'); rect(10, 27, 12, 3, 'lapL');
      rect(10, 20, 12, 7, 'lap'); rect(11, 21, 10, 5, 'scr');
      for (let i = 0; i < 4; i++) rect(12, 22 + i, ((t * 3 + i * 5) % 8) + 1, 1, i % 2 ? 'w' : 'e');
      rect(t % 2 ? 11 : 17, 26, 3, 1, 'l');
    }
    return grid;
  }

  function particles(s, t) {
    if (s === 'sleep' && t % 10 === 0) parts.push({ k: 'z', x: 30, y: 10, vx: 0.15, vy: -0.25, life: 40 });
    if (s === 'happy' && t % 4 === 0) parts.push({ k: 'heart', x: rnd(10, 30), y: 8, vx: rnd(-0.2, 0.2), vy: -0.35, life: 24 });
    if (s === 'done' && t % 2 === 0) for (let i = 0; i < 2; i++) parts.push({ k: 'spark', c: ['#ffd166', '#06d6a0', '#ef476f', '#118ab2', '#c77dff'][(Math.random() * 5) | 0], x: rnd(6, 34), y: rnd(2, 12), vx: rnd(-0.4, 0.4), vy: rnd(0.1, 0.5), life: 18 });
    if ((s === 'dance' || s === 'twirl') && t % 3 === 0) parts.push({ k: 'spark', c: ['#3cc3f5', '#7fd8ff', '#ff9db5'][(Math.random() * 3) | 0], x: rnd(8, 32), y: rnd(6, 20), vx: rnd(-0.3, 0.3), vy: -0.3, life: 14 });
    if (s === 'wave' && t % 6 === 0) parts.push({ k: 'heart', x: rnd(22, 30), y: 8, vx: 0.1, vy: -0.3, life: 18 });
    if (s === 'music' && t % 5 === 0) parts.push({ k: 'note', c: ['#ffd166', '#7fd8ff', '#ff9db5'][(Math.random() * 3) | 0], x: rnd(22, 34), y: 10, vx: rnd(0.05, 0.3), vy: -0.35, life: 22 });
    if (s === 'dizzy' && t % 2 === 0) parts.push({ k: 'spark', c: '#ffd166', x: 20 + Math.cos(t / 2) * 9, y: 7 + Math.sin(t / 2) * 2, vx: 0, vy: 0, life: 3 });
    if (s === 'zoomies' && t % 2 === 0) parts.push({ k: 'dust', x: dir > 0 ? 6 : 32, y: 36, vx: -dir * 0.4, vy: -0.1, life: 8 });
    if (s === 'sad' && t % 2 === 0) parts.push({ k: 'rain', x: rnd(12, 28), y: 6, vx: 0, vy: 0.9, life: 9 });
    parts = parts.filter((p) => (p.x += p.vx, p.y += p.vy, --p.life > 0));
  }

  function render() { render1(); present(); }
  function render1() {
    const s = drag ? 'held' : st;
    const g = SP.img ? null : cat(s, f);
    particles(s, f);
    ctx.clearRect(0, 0, G, G);
    if (SP.img) { if (im.dataset.s !== s) im.dataset.s = s; imw.style.setProperty('--dir', dir); }
    if (g) for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) {
      const c = g[j * 32 + i]; if (!c) continue;
      ctx.fillStyle = PAL[c];
      ctx.fillRect(dir < 0 ? OX + 31 - i : OX + i, OY + j, 1, 1);
    }
    for (const p of parts) {
      ctx.globalAlpha = Math.min(1, p.life / 8);
      if (p.k === 'z') { ctx.fillStyle = PAL.z; ctx.fillRect(p.x | 0, p.y | 0, 3, 1); ctx.fillRect((p.x + 1) | 0, (p.y + 1) | 0, 1, 1); ctx.fillRect(p.x | 0, (p.y + 2) | 0, 3, 1); }
      else if (p.k === 'heart') { ctx.fillStyle = PAL.heart; ctx.fillRect(p.x | 0, p.y | 0, 1, 1); ctx.fillRect((p.x + 2) | 0, p.y | 0, 1, 1); ctx.fillRect(p.x | 0, (p.y + 1) | 0, 3, 1); ctx.fillRect((p.x + 1) | 0, (p.y + 2) | 0, 1, 1); }
      else if (p.k === 'spark') { ctx.fillStyle = p.c; ctx.fillRect(p.x | 0, p.y | 0, 1, 1); }
      else if (p.k === 'note') { ctx.fillStyle = p.c; ctx.fillRect((p.x + 2) | 0, p.y | 0, 1, 3); ctx.fillRect(p.x | 0, (p.y + 2) | 0, 2, 2); }
      else if (p.k === 'dust') { ctx.fillStyle = '#a8adb8'; ctx.fillRect(p.x | 0, p.y | 0, 2, 1); }
      else if (p.k === 'rain') { ctx.fillStyle = PAL.rain; ctx.fillRect(p.x | 0, p.y | 0, 1, 2); }
    }
    ctx.globalAlpha = 1;
    if (s === 'sad') { ctx.fillStyle = PAL.cloud; ctx.fillRect(12, 2, 16, 3); ctx.fillRect(14, 0, 6, 2); ctx.fillRect(21, 1, 5, 2); }
    if (s === 'shock') { ctx.fillStyle = '#ffd166'; ctx.fillRect(31, 1, 2, 6); ctx.fillRect(31, 8, 2, 2); }
  }

  /* --------------------------------------------------------- the loop */
  function step() {
    f++;
    const now = Date.now();
    if (!drag) {
      if (agent === 'work') { if (st !== 'work') set('work', 1e9); }
      else if (agent && now < agentUntil) { if (st !== agent) set(agent, agentUntil - now); }
      else { if (agent) { agent = null; decide(); } if (st === 'work') decide(); if (now > until) decide(); }
      const max = innerWidth - G * SCALE - 8;
      if (st === 'walk' || st === 'zoomies') {
        x += dir * (st === 'zoomies' ? 4.5 : 1.6); lastMove = now;
        if (x < minX()) { x = minX(); dir = 1; } if (x > max) { x = max; dir = -1; }
      }
      if (st === 'chase') {
        const tx = mouse.x - G; dir = tx > x ? 1 : -1;
        if (Math.abs(tx - x) > 6) x = Math.max(minX(), Math.min(max, x + dir * 2.6)); else set('happy', 1200);
      }
      if (st === 'spin' && f % 3 === 0) dir = -dir;
      if (y > rest) { vy -= 1.6; y = Math.max(rest, y + vy); if (y === rest) { vy = 0; if (st === 'hop') set('happy', 900); else set('shock', 500); } }
    }
    if (swing) { drawSwing(); paintSay(); return; }
    render();
    const rot = st === 'dizzy' ? Math.sin(f * 0.6) * 12 : st === 'wiggle' ? (f % 4 < 2 ? -8 : 8) : 0;
    const tf = `translate(${x}px, ${-y}px)` + (rot ? ` rotate(${rot}deg)` : '');
    if (tf !== lastTf) { lastTf = tf; cv.style.transform = tf; }
    if (SP.img) { const tw = `translate(${Math.round(x + G - imgW / 2)}px, ${-y}px)`; if (tw !== lastTw) { lastTw = tw; imw.style.transform = tw; } }
    paintSay();
  }

  const sayEl = document.createElement('div'); sayEl.className = 'ocm-pet-say'; sayEl.hidden = true;
  sayEl.innerHTML = '<div class="say"><span></span><i><s></s><s></s><s></s></i></div>';
  let sayAsk = false, sayIn = '';
  let sayOn = store('say') !== '0', sayT = '', sayN = 0, sayVerb = '', sayLive = false, sayUntil = 0, saySid = '';
  addEventListener('ocm:say', (e) => {
    const d = e.detail || {};
    const t = String(d.text || '').replace(/[#*_`>]+/g, '').replace(/\s+/g, ' ').trim();
    if (d.sid !== saySid) { saySid = d.sid; sayT = ''; sayN = 0; }
    if (t !== sayT) { if (!t.startsWith(sayT.slice(0, 24))) sayN = 0; sayT = t; }
    sayVerb = d.verb || ''; sayAsk = !!d.wants;
    if (d.live) { sayLive = true; sayUntil = Infinity; }
    else if (sayLive) { sayLive = false; sayUntil = Date.now() + 6000; }
  });
  const sayEsc = (x) => x.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  let lastTf = '', lastTw = '', lastSayTf = '';
  function paintSay() {
    const on = sayOn && vis() && Date.now() < sayUntil && (sayT || sayVerb);
    if (!on) { if (!sayEl.hidden) sayEl.hidden = true; return; }
    if (sayEl.hidden) sayEl.hidden = false;
    // short and in its own words: what it is doing now, then one line when it is done
    const first = (sayT.match(/^.{12,}?[.!?](?=\s|$)/) || [sayT])[0].trim();
    const line = first.length > 84 ? first.slice(0, 84).replace(/\s+\S*$/, '') + '…' : first;
    const mode = sayAsk ? 'ask' : sayLive ? 'busy' : 'done', txt = sayAsk || sayLive ? sayVerb || 'Thinking' : line || 'All done!';
    if (sayIn !== mode + txt) {
      const box = sayEl.firstChild; sayIn = mode + txt; sayEl.dataset.mode = mode; box.firstChild.textContent = txt;
      box.style.animation = 'none'; void box.offsetWidth; box.style.animation = '';
    }
    const petH = SP.img ? (SP.size || 220) : 64, w = sayEl.offsetWidth || 240;
    // a pet resting on the sidebar talks over the sidebar, not over the reply box
    const bar = document.querySelector('.sidebar'), edge = bar ? bar.getBoundingClientRect().right : 0;
    const right = edge > w && x + G < edge + 40 ? edge - 6 : innerWidth - 6;
    const left = Math.max(6, Math.min(right - w, x + G - w / 2));
    // the tail always points at the pet, wherever the bubble had to move
    const bx = sayEl.firstChild, tail = Math.max(16, Math.min(bx.offsetWidth - 16, x + G - left - bx.offsetLeft));
    bx.style.setProperty('--tx', Math.round(tail) + 'px');
    const st2 = `translate(${Math.round(left)}px, ${-Math.round(y + petH + (SP.img ? 8 : -4))}px)`;
    if (st2 !== lastSayTf) { lastSayTf = st2; sayEl.style.transform = st2; }
  }
  let timer = null;
  function run() { clearInterval(timer); timer = null; if (vis() && (DESK || !document.hidden)) timer = setInterval(step, 100); }
  document.addEventListener('visibilitychange', run);

  /* ---------------------------------------------------------- swing */
  // X + Caps Lock while holding the pet: it sits on a pixel playground swing
  let swing = null;
  const sw = document.createElement('canvas'); sw.width = 64; sw.height = 60; sw.className = 'ocm-pet-swing';
  const sx = sw.getContext('2d');
  function startSwing() {
    if (swing) return;
    drag = null; swing = { t: 0, amp: 0.15 };
    (cv.parentNode || document.body).appendChild(sw);
    sw.style.bottom = getComputedStyle(cv).bottom;
    cv.style.visibility = 'hidden'; imw.style.visibility = 'hidden';
    set('swing', 1e9); bridge && DESK && bridge.send('grab', false);
  }
  function stopSwing() {
    if (!swing) return;
    swing = null; sw.remove(); cv.style.visibility = ''; imw.style.visibility = '';
    y = rest + 1; vy = 8; set('hop', 1400);
  }
  function line(x0, y0, x1, y1, c) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) | 0; sx.fillStyle = c;
    for (let i = 0; i <= n; i++) sx.fillRect(Math.round(x0 + (x1 - x0) * i / (n || 1)), Math.round(y0 + (y1 - y0) * i / (n || 1)), 1, 1);
  }
  function drawSwing() {
    const s = swing; s.t++; s.amp = Math.min(0.62, s.amp + 0.006);
    const a = s.amp * Math.sin(s.t * 0.21), L = 36, px = 32, py = 6;
    const cx = px + Math.sin(a) * L, cy = py + Math.cos(a) * L;
    sx.clearRect(0, 0, 64, 60);
    // frame: two A-frame legs each side and a top bar
    const wood = '#8b5a2b', dark = '#4a2c12';
    for (const [x0, x1] of [[2, 8], [14, 8], [50, 56], [62, 56]]) { line(x0, 59, x1, 4, dark); line(x0 + (x0 < x1 ? 1 : -1), 59, x1, 5, wood); }
    sx.fillStyle = dark; sx.fillRect(5, 2, 55, 4); sx.fillStyle = wood; sx.fillRect(6, 3, 53, 2);
    sx.fillStyle = '#3f7d3a'; sx.fillRect(0, 58, 64, 2); sx.fillStyle = '#5fae55'; for (let i = 0; i < 64; i += 3) sx.fillRect(i, 57, 1, 1);
    // ropes + seat
    const ux = Math.cos(a), uy = -Math.sin(a);
    line(px - 6, py, cx - 7 * ux, cy - 7 * uy, '#d8c9a8'); line(px + 6, py, cx + 7 * ux, cy + 7 * uy, '#d8c9a8');
    // pet sitting on the seat
    if (SP.img) {
      const h = 24, w = h * (im.naturalWidth / (im.naturalHeight || 1) || 1);
      sx.imageSmoothingEnabled = false; if (im.complete) sx.drawImage(im, Math.round(cx - w / 2), Math.round(cy - h + 1), Math.round(w), h);
    } else {
      const g = cat(s.amp > 0.4 && Math.abs(a) > s.amp * 0.85 ? 'happy' : 'sit', s.t);
      const ox = Math.round(cx - 16), oy = Math.round(cy - 30);
      for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) { const c = g[j * 32 + i]; if (!c) continue; sx.fillStyle = PAL[c]; sx.fillRect(dir < 0 ? ox + 31 - i : ox + i, oy + j, 1, 1); }
    }
    for (let k = -7; k <= 7; k++) { sx.fillStyle = Math.abs(k) === 7 ? dark : wood; sx.fillRect(Math.round(cx + k * ux), Math.round(cy + k * uy), 1, 2); }
    if (Math.abs(a) > s.amp * 0.95 && s.t % 6 === 0) parts.push({ k: 'heart', x: 20, y: 8, vx: 0, vy: -0.3, life: 10 });
    sw.style.transform = `translate(${Math.round(x + G - 64)}px, 0)`;
  }
  sw.addEventListener('pointerdown', (e) => { if (e.button === 0) stopSwing(); });
  sw.addEventListener('contextmenu', (e) => { e.preventDefault(); cv.dispatchEvent(new MouseEvent('contextmenu', { clientX: e.clientX, clientY: e.clientY })); });
  const held = new Set();
  addEventListener('keydown', (e) => {
    held.add(e.code);
    const caps = held.has('CapsLock') || e.getModifierState?.('CapsLock');
    if ((e.code === 'KeyX' || e.code === 'CapsLock') && held.has('KeyX') && caps && (drag || swing)) {
      e.preventDefault(); e.stopPropagation(); swing ? stopSwing() : startSwing();
    } else if (drag && e.code === 'KeyX') e.preventDefault();
    else if (swing && e.key === 'Escape') stopSwing();
  }, true);
  addEventListener('keyup', (e) => held.delete(e.code), true);
  addEventListener('blur', () => held.clear());

  /* ---------------------------------------------------------- input */
  cv.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    try { cv.setPointerCapture(e.pointerId); } catch {}
    drag = { sx: e.clientX, sy: e.clientY, x0: x, y0: y, moved: false, n: 0 };
    if (DESK) bridge?.send('grab', true);   // keys reach the pet while it is held
  });
  cv.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    if (drag.moved) { drag.n++; x = Math.max(minX(), Math.min(innerWidth - G * SCALE - 8, drag.x0 + dx)); y = Math.max(0, drag.y0 - dy); }
  });
  cv.addEventListener('pointerup', () => {
    if (!drag) return;
    const moved = drag.moved, shook = drag.n > 60; drag = null; lastMove = Date.now();
    if (DESK && !swing) bridge?.send('grab', false);
    store('x', Math.round(x));
    // it stays where you put it
    if (moved) { rest = Math.max(0, Math.min(innerHeight - G * SCALE - 8, y)); y = rest; store('y', Math.round(rest)); }
    if (moved) { vy = 0; if (shook) trick('dizzy'); else if (!y) set('shock', 500); }
    else set('happy', 1800);
  });
  addEventListener('mousemove', (e) => {
    mouse = { x: e.clientX, y: e.clientY };
    // sometimes it pounces on a cursor that comes close
    if (!drag && !swing && !agent && ['idle', 'sit', 'look'].includes(st) && Math.abs(e.clientX - (x + G)) < 140 && innerHeight - e.clientY < 220 && Math.random() < 0.01) trick('chase');
  }, { passive: true });
  cv.addEventListener('dblclick', () => trick('spin'));
  // a drag always ends, even if the button is let go somewhere else
  addEventListener('pointerup', () => { if (drag) cv.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); }, true);
  addEventListener('blur', () => { if (drag) cv.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); });

  // right-click menu
  cv.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    document.querySelector('.ocm-pet-menu')?.remove();
    const m = document.createElement('div');
    m.className = 'ocm-pet-menu';
    m.innerHTML = '<button data-a="pet">Pet</button><button data-a="sleep">Nap time</button><button data-a="walk">Go for a walk</button><button data-a="tricks">Tricks ›</button><div class="ocm-pet-sub" hidden><button data-t="hop">Hop</button><button data-t="spin">Spin</button><button data-t="zoomies">Zoomies</button><button data-t="music">Sing</button><button data-t="chase">Chase me</button><button data-a="swing">' + (swing ? 'Off swing' : 'Swing') + '</button></div><hr>' + Object.entries(allPets()).map(([k, v]) => `<button data-k="${k}">${k === kind ? '✓ ' : ''}${v.name}</button>`).join('') + (DESK ? '' : '<button data-a="create">New pet…</button>') + `<hr><button data-a="say">${sayOn ? '✓ ' : ''}Show what the agent types</button>` + (bridge ? `<button data-a="desk">${DESK ? '✓ ' : ''}Show Anywhere</button>` : '') + (DESK ? '' : '<button data-a="hide">Hide pet <kbd>Ctrl Shift Y</kbd></button>');
    m.style.left = Math.min(e.clientX, innerWidth - 230) + 'px';
    m.style.bottom = innerHeight - e.clientY + 6 + 'px';
    document.body.appendChild(m);
    m.addEventListener('click', (ev) => {
      const bt = ev.target.closest('button'); if (bt?.dataset.k) { choose(bt.dataset.k); m.remove(); return; }
      if (bt?.dataset.t) { trick(bt.dataset.t); m.remove(); return; }
      const a = bt?.dataset.a; if (!a) return;
      if (a === 'tricks') { const sub = m.querySelector('.ocm-pet-sub'); sub.hidden = !sub.hidden; bt.textContent = sub.hidden ? 'Tricks ›' : 'Tricks ⌄'; return; }
      if (a === 'swing') swing ? stopSwing() : startSwing();
      if (a === 'create') createPet();
      if (a === 'pet') set('happy', 1800);
      if (a === 'sleep') set('sleep', 30000);
      if (a === 'walk') { dir = Math.random() < 0.5 ? -1 : 1; set('walk', 6000); }
      if (a === 'hide') toggle(false);
      if (a === 'say') { sayOn = !sayOn; store('say', sayOn ? '1' : '0'); }
      if (a === 'desk') setDesk(!DESK);
      m.remove();
    });
    setTimeout(() => addEventListener('pointerdown', function off(ev) { if (!m.contains(ev.target)) { m.remove(); removeEventListener('pointerdown', off, true); } }, true));
  });

  function toggle(on = !shown) {
    if (DESK && !on) return setDesk(false);
    shown = on; store('on', on ? '1' : '0');
    refresh();
  }
  if (!DESK) addEventListener('keydown', (e) => { if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'y') { e.preventDefault(); toggle(); } }, true);
  // the app and the desktop window share storage: a change in one shows up in the other
  addEventListener('storage', (e) => {
    if (e.key === 'ocm:pet:kind' && e.newValue && e.newValue !== kind) { kind = e.newValue; SP = applyKind(); showImg(SP); }
    else if (e.key === 'ocm:pet:custom' && kind.startsWith('c_')) { SP = applyKind(); showImg(SP); }
    else if (e.key === 'ocm:pet:desk') refresh();
    else if (e.key === 'ocm:pet:pixel') { pixel = e.newValue === '1'; render(); }
    else if (e.key === 'ocm:pet:say') sayOn = e.newValue !== '0';
  });
  if (!DESK && deskOn()) setTimeout(() => bridge?.send('desktop', true), 1500);
  function choose(k) {
    if (!allPets()[k]) return false;
    kind = k; localStorage.setItem('ocm:pet:kind', k); SP = applyKind(); showImg(SP); if (!shown) toggle(true); set('happy', 1600); return true;
  }
  // ---------------------------------------------------------------- pet studio
  // Start from a pet or a picture, pick how many pixels tall it is and how big it
  // shows, then paint over it: pencil, eraser, fill, picker, mirror, undo.
  function rigCanvas(id) {
    const keep = SP, keepPal = { ...PAL }, k0 = kind;
    kind = id; SP = applyKind();
    const g = cat('idle', 3);
    const c = document.createElement('canvas'); c.width = 32; c.height = 32; const x2 = c.getContext('2d');
    for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) { const col = g[j * 32 + i]; if (col) { x2.fillStyle = PAL[col]; x2.fillRect(i, j, 1, 1); } }
    kind = k0; SP = keep; Object.assign(PAL, keepPal);
    // trim empty space around the sprite
    const d = x2.getImageData(0, 0, 32, 32).data; let x0 = 32, y0 = 32, x1 = -1, y1 = -1;
    for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) if (d[(j * 32 + i) * 4 + 3]) { x0 = Math.min(x0, i); y0 = Math.min(y0, j); x1 = Math.max(x1, i); y1 = Math.max(y1, j); }
    if (x1 < 0) return c;
    const t = document.createElement('canvas'); t.width = x1 - x0 + 1; t.height = y1 - y0 + 1;
    t.getContext('2d').drawImage(c, x0, y0, t.width, t.height, 0, 0, t.width, t.height);
    t.dataset.pixel = '1';
    return t;
  }
  const SWATCH = ['#000000', '#ffffff', '#1d2b4f', '#3b6fe0', '#7ee0ff', '#3cc3f5', '#1b2f8a', '#d97757', '#ec9a7a', '#f3a5c0', '#ff6b9a', '#ffd166', '#06d6a0', '#5cc46b', '#8d929c', '#2b2f38'];
  const TOOLS = [['pen', 'Pencil', 'B', '<path d="M4 20l4-1L19 8l-3-3L5 16z"/><path d="M14 7l3 3"/>'], ['erase', 'Eraser', 'E', '<path d="M8 20h12"/><path d="M5 15l9-9 5 5-9 9H8z"/>'], ['fill', 'Fill', 'G', '<path d="M5 12l7-7 7 7-7 7z"/><path d="M19 15c1 1.6 1.5 2.6 1.5 3.2a1.5 1.5 0 0 1-3 0c0-.6.5-1.6 1.5-3.2z"/>'], ['pick', 'Pick colour', 'I', '<path d="M15 4l5 5-2 2-1-1-7 7H7v-3l7-7-1-1z"/>']];
  const IC = (p) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;

  function createPet(name = '') {
    if (DESK) return;
    document.querySelector('.ocm-petmk')?.remove();
    const d = document.createElement('div'); d.className = 'ocm-petmk';
    const bases = Object.entries(SPECIES).filter(([, v]) => !v.img);
    d.innerHTML = `<form class="ps" autocomplete="off">
      <header><h3>New pet</h3><input name="n" maxlength="20" placeholder="Name your pet" value="${String(name).replace(/[<>"&]/g, '')}" required></header>
      <div class="ps-body">
        <div class="ps-tools">
          ${TOOLS.map(([id, label, key, path]) => `<button type="button" data-tool="${id}" title="${label} (${key})" aria-label="${label}">${IC(path)}</button>`).join('')}
          <hr>
          <button type="button" data-act="mirror" title="Mirror drawing (M)" aria-label="Mirror drawing">${IC('<path d="M12 3v18"/><path d="M8 7l-4 5 4 5zM16 7l4 5-4 5z"/>')}</button>
          <button type="button" data-act="undo" title="Undo (Ctrl+Z)" aria-label="Undo">${IC('<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>')}</button>
          <button type="button" data-act="redo" title="Redo (Ctrl+Y)" aria-label="Redo">${IC('<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>')}</button>
          <button type="button" data-act="clear" title="Clear" aria-label="Clear">${IC('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>')}</button>
          <hr>
          <div class="ps-brush" role="radiogroup" aria-label="Brush size">${[1, 2, 3].map((n) => `<button type="button" data-brush="${n}" title="${n}px brush"><i style="--n:${n * 3 + 2}px"></i></button>`).join('')}</div>
        </div>
        <div class="ps-stage"><div class="ps-canvas-wrap"><canvas class="ps-art"></canvas></div><small class="ps-hint">Draw on the pet. Right-click erases.</small></div>
        <div class="ps-side">
          <label>Start from<select name="base">${bases.map(([k, v]) => `<option value="${k}"${k === 'codex' ? ' selected' : ''}>${v.name}</option>`).join('')}<option value="__blank">Blank canvas</option></select></label>
          <label class="ps-file">Or a picture<input type="file" name="f" accept="image/png,image/jpeg,image/webp"><span>Choose an image…</span></label>
          <label>Pixels tall <output name="resv"></output><input type="range" name="res" min="12" max="128" step="1" value="32"></label>
          <label>Size on screen <output name="sizev"></output><input type="range" name="size" min="40" max="260" step="4" value="88"></label>
          <div class="ps-col"><span>Colour</span><input type="color" name="col" value="#7ee0ff"><div class="ps-sw">${SWATCH.map((c) => `<button type="button" data-c="${c}" style="background:${c}" title="${c}"></button>`).join('')}</div></div>
          <div class="ps-prev"><span>Preview</span><div><img alt=""></div></div>
        </div>
      </div>
      <footer><button type="button" data-x>Cancel</button><button type="submit">Create pet</button></footer></form>`;
    document.body.appendChild(d);
    const F = d.querySelector('form'), art = d.querySelector('.ps-art'), ax = art.getContext('2d', { willReadFrequently: true });
    const wrap = d.querySelector('.ps-canvas-wrap'), prevImg = d.querySelector('.ps-prev img');
    let src = rigCanvas('codex'), tool = 'pen', brush = 1, mirror = false, edited = false;
    const undo = [], redo = [];

    // build the editable pixels from the source at the chosen height
    function resample(fromEdits) {
      const H = +F.res.value, from = fromEdits ? (() => { const c = document.createElement('canvas'); c.width = art.width; c.height = art.height; c.getContext('2d').drawImage(art, 0, 0); c.dataset.pixel = '1'; return c; })() : src;
      const W = Math.max(4, Math.round(from.width * (H / from.height)));
      art.width = W; art.height = H;
      ax.imageSmoothingEnabled = !from.dataset.pixel; ax.imageSmoothingQuality = 'high';
      ax.clearRect(0, 0, W, H); ax.drawImage(from, 0, 0, W, H);
      const id = ax.getImageData(0, 0, W, H); for (let k = 3; k < id.data.length; k += 4) id.data[k] = id.data[k] < 110 ? 0 : 255; ax.putImageData(id, 0, 0);
      fit(); sync();
    }
    function fit() {
      const box = 300, k = Math.max(1, Math.floor(Math.min(box / art.width, box / art.height)));
      art.style.width = art.width * k + 'px'; art.style.height = art.height * k + 'px';
      wrap.style.setProperty('--cell', k + 'px');
    }
    function sync() {
      F.resv.value = F.res.value + ' px'; F.sizev.value = F.size.value + ' px';
      prevImg.src = art.toDataURL(); prevImg.style.height = Math.min(+F.size.value, 150) + 'px';
    }
    const snap = () => { undo.push(ax.getImageData(0, 0, art.width, art.height)); if (undo.length > 40) undo.shift(); redo.length = 0; };
    const hexRGB = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
    function cell(e) { const r = art.getBoundingClientRect(); return [Math.floor((e.clientX - r.left) / r.width * art.width), Math.floor((e.clientY - r.top) / r.height * art.height)]; }
    function dab(cx, cy, erase) {
      const o = Math.floor((brush - 1) / 2);
      const at = (px) => { if (erase) ax.clearRect(px, cy - o, brush, brush); else { ax.fillStyle = F.col.value; ax.fillRect(px, cy - o, brush, brush); } };
      at(cx - o); if (mirror) at(art.width - (cx - o) - brush);
    }
    function fill(cx, cy) {
      const W = art.width, H = art.height, id = ax.getImageData(0, 0, W, H), a = id.data, k0 = (cy * W + cx) * 4;
      const tgt = [a[k0], a[k0 + 1], a[k0 + 2], a[k0 + 3]], [r, g, b] = hexRGB(F.col.value);
      if (tgt[0] === r && tgt[1] === g && tgt[2] === b && tgt[3] === 255) return;
      const same = (k) => a[k] === tgt[0] && a[k + 1] === tgt[1] && a[k + 2] === tgt[2] && a[k + 3] === tgt[3];
      const st = [cx + cy * W], seen = new Uint8Array(W * H);
      while (st.length) { const p = st.pop(); if (seen[p]) continue; seen[p] = 1; const k = p * 4; if (!same(k)) continue; a[k] = r; a[k + 1] = g; a[k + 2] = b; a[k + 3] = 255; const i = p % W; if (i) st.push(p - 1); if (i < W - 1) st.push(p + 1); if (p >= W) st.push(p - W); if (p < W * (H - 1)) st.push(p + W); }
      ax.putImageData(id, 0, 0);
    }
    let painting = null, lastC = null;
    art.addEventListener('contextmenu', (e) => e.preventDefault());
    art.addEventListener('pointerdown', (e) => {
      const [cx, cy] = cell(e); if (cx < 0 || cy < 0 || cx >= art.width || cy >= art.height) return;
      e.preventDefault(); art.setPointerCapture(e.pointerId);
      const erase = e.button === 2 || tool === 'erase';
      if (tool === 'pick' && e.button !== 2) { const p = ax.getImageData(cx, cy, 1, 1).data; if (p[3]) F.col.value = '#' + [p[0], p[1], p[2]].map((v) => v.toString(16).padStart(2, '0')).join(''); setTool('pen'); return; }
      snap(); edited = true;
      if (tool === 'fill' && !erase) { fill(cx, cy); sync(); return; }
      painting = { erase }; lastC = [cx, cy]; dab(cx, cy, erase); sync();
    });
    art.addEventListener('pointermove', (e) => {
      if (!painting) return;
      const [cx, cy] = cell(e); const [lx, ly] = lastC;
      const n = Math.max(Math.abs(cx - lx), Math.abs(cy - ly));
      for (let i = 1; i <= n; i++) dab(Math.round(lx + (cx - lx) * i / n), Math.round(ly + (cy - ly) * i / n), painting.erase);
      lastC = [cx, cy];
    });
    art.addEventListener('pointerup', () => { if (painting) { painting = null; sync(); } });

    function setTool(t) { tool = t; d.querySelectorAll('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === t))); wrap.dataset.tool = t; }
    function setBrush(n) { brush = n; d.querySelectorAll('[data-brush]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.brush === n))); }
    d.querySelector('.ps-tools').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.tool) setTool(b.dataset.tool);
      if (b.dataset.brush) setBrush(+b.dataset.brush);
      const a = b.dataset.act;
      if (a === 'mirror') { mirror = !mirror; b.setAttribute('aria-pressed', String(mirror)); }
      if (a === 'undo' && undo.length) { redo.push(ax.getImageData(0, 0, art.width, art.height)); ax.putImageData(undo.pop(), 0, 0); sync(); }
      if (a === 'redo' && redo.length) { undo.push(ax.getImageData(0, 0, art.width, art.height)); ax.putImageData(redo.pop(), 0, 0); sync(); }
      if (a === 'clear') { snap(); ax.clearRect(0, 0, art.width, art.height); edited = true; sync(); }
    });
    d.querySelector('.ps-sw').addEventListener('click', (e) => { const b = e.target.closest('[data-c]'); if (b) { F.col.value = b.dataset.c; if (tool === 'erase' || tool === 'pick') setTool('pen'); } });
    F.base.addEventListener('change', () => {
      if (F.base.value === '__blank') { src = document.createElement('canvas'); src.width = 32; src.height = 32; src.dataset.pixel = '1'; }
      else src = rigCanvas(F.base.value);
      F.res.value = src.height;          // native pixels first, so nothing gets stretched unevenly
      F.f.value = ''; d.querySelector('.ps-file span').textContent = 'Choose an image…';
      edited = false; undo.length = 0; resample(false);
    });
    F.f.addEventListener('change', () => {
      const file = F.f.files[0]; if (!file) return;
      d.querySelector('.ps-file span').textContent = file.name;
      const rd = new FileReader();
      rd.onload = () => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); const H = Math.min(512, i.height); c.height = H; c.width = Math.round(i.width * H / i.height); const x3 = c.getContext('2d', { willReadFrequently: true }); x3.drawImage(i, 0, 0, c.width, c.height); cutBg(x3, c.width, c.height); src = trim(c); if (+F.res.value < 64) F.res.value = 64; edited = false; undo.length = 0; resample(false); }; i.src = rd.result; };
      rd.readAsDataURL(file);
    });
    F.res.addEventListener('input', () => resample(edited));
    F.size.addEventListener('input', sync);
    addEventListener('keydown', function keys(e) {
      if (!d.isConnected) return removeEventListener('keydown', keys, true);
      if (e.target.matches('input:not([type=range]):not([type=color])')) return;
      const k = e.key.toLowerCase();
      if (e.ctrlKey && k === 'z') { e.preventDefault(); d.querySelector('[data-act="undo"]').click(); }
      else if (e.ctrlKey && k === 'y') { e.preventDefault(); d.querySelector('[data-act="redo"]').click(); }
      else if (!e.ctrlKey && ({ b: 'pen', e: 'erase', g: 'fill', i: 'pick' })[k]) setTool(({ b: 'pen', e: 'erase', g: 'fill', i: 'pick' })[k]);
      else if (!e.ctrlKey && k === 'm') d.querySelector('[data-act="mirror"]').click();
      else if (k === 'escape') d.remove();
    }, true);
    d.querySelector('[data-x]').onclick = () => d.remove();
    d.addEventListener('pointerdown', (e) => { if (e.target === d) d.remove(); });
    F.addEventListener('submit', (e) => {
      e.preventDefault();
      const c = custom(), key = 'c_' + (F.n.value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') || Date.now());
      c[key] = { name: F.n.value.trim() || 'Pet', img: art.toDataURL('image/png'), pix: true, size: +F.size.value, b: '#888', l: '#aaa', w: '#fff', p: '#f9a' };
      try { localStorage.setItem('ocm:pet:custom', JSON.stringify(c)); } catch { alert('That pet is too big to keep. Try fewer pixels.'); return; }
      d.remove(); choose(key);
    });
    F.res.value = src.height;
    setTool('pen'); setBrush(1); resample(false);
    F.n.focus();
  }
  // flat background → transparent (flood from the edges), shared by pictures in the studio
  function cutBg(x3, W, H) {
    const id = x3.getImageData(0, 0, W, H), a = id.data; if (a[3] < 200) return;
    const bg = [a[0], a[1], a[2]], near = (k) => Math.abs(a[k] - bg[0]) + Math.abs(a[k + 1] - bg[1]) + Math.abs(a[k + 2] - bg[2]) < 60;
    const seen = new Uint8Array(W * H), st = [];
    for (let i = 0; i < W; i++) st.push(i, (H - 1) * W + i); for (let j = 0; j < H; j++) st.push(j * W, j * W + W - 1);
    while (st.length) { const p = st.pop(); if (seen[p]) continue; seen[p] = 1; if (!near(p * 4)) continue; a[p * 4 + 3] = 0; const i = p % W; if (i) st.push(p - 1); if (i < W - 1) st.push(p + 1); if (p >= W) st.push(p - W); if (p < W * (H - 1)) st.push(p + W); }
    x3.putImageData(id, 0, 0);
  }
  function trim(c) {
    const W = c.width, H = c.height, a = c.getContext('2d').getImageData(0, 0, W, H).data; let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (a[(j * W + i) * 4 + 3] > 20) { if (i < x0) x0 = i; if (j < y0) y0 = j; if (i > x1) x1 = i; if (j > y1) y1 = j; }
    if (x1 < 0) return c;
    const t = document.createElement('canvas'); t.width = x1 - x0 + 1; t.height = y1 - y0 + 1; t.getContext('2d').drawImage(c, x0, y0, t.width, t.height, 0, 0, t.width, t.height); return t;
  }

  // ---------------------------------------------------------------- desktop window only
  if (DESK) {
    // clicks pass through the transparent window except over the pet or its menu
    let hit = false;
    const setHit = (h) => { if (h !== hit) { hit = h; bridge?.send('hit', h); } };
    const inside = (el, e) => { if (!el || el.hidden) return false; const r = el.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };
    addEventListener('mousemove', (e) => { setHit(!!drag || !!document.querySelector('.ocm-pet-menu') || inside(SP.img ? im : cv, e) || (swing && inside(sw, e))); }, { passive: true });
    // the app window may be minimised, so this window watches the agent itself
    const API = 'http://127.0.0.1:3085';
    const j = (u) => fetch(API + u).then((r) => (r.ok ? r.json() : null)).then((x) => (x && x.data) || []).catch(() => []);
    let lastUpd = 0, liveD = false, sidD = '';
    const poll = async () => {
      if (document.hidden) { setTimeout(poll, 3000); return; }
      try {
        const s0 = (await j('/api/session')).sort((a, b) => (b.time?.updated || 0) - (a.time?.updated || 0))[0];
        if (s0 && (s0.time?.updated !== lastUpd || liveD)) {
          lastUpd = s0.time?.updated;
          const ms = (await j(`/api/session/${s0.id}/message`)).sort((a, b) => (a.time?.created || 0) - (b.time?.created || 0));
          let u = ms.length - 1; while (u >= 0 && ms[u].type !== 'user') u--;
          const t = ms.slice(u + 1).filter((m) => m.type === 'assistant'), last = t[t.length - 1];
          const live = !!last && !last.time?.completed;
          if (live && !liveD) dispatchEvent(new CustomEvent('ocm:agent', { detail: 'working' }));
          if (!live && liveD && sidD === s0.id) { const ab = last?.error?.type === 'aborted' || last?.finish === 'aborted'; dispatchEvent(new CustomEvent('ocm:agent', { detail: ab ? 'interrupted' : last?.error || last?.finish === 'error' ? 'error' : 'done' })); }
          let said = ''; for (let i = t.length - 1; i >= 0 && !said; i--) { const ps = (t[i].content || []).filter((x) => x.type === 'text' && x.text); if (ps.length) said = ps[ps.length - 1].text; }
          const lp = last?.content?.[last.content.length - 1];
          if (live || liveD) dispatchEvent(new CustomEvent('ocm:say', { detail: { live, sid: s0.id, verb: !live ? '' : lp?.type === 'tool' ? 'Working' : lp?.type === 'reasoning' ? 'Thinking' : 'Typing', text: said } }));
          liveD = live; sidD = s0.id;
        }
      } catch {}
      setTimeout(poll, liveD ? 3000 : 4000);
    };
    poll();
  }
  function removePet(k) { const c = custom(); if (!c[k]) return false; delete c[k]; localStorage.setItem('ocm:pet:custom', JSON.stringify(c)); if (kind === k) choose('cat'); return true; }
  window.OllieCodePet = { toggle, set: (s, ms = 3000) => set(s, ms), choose, create: createPet, remove: removePet, list: () => Object.entries(allPets()).map(([k, v]) => ({ id: k, name: v.name, custom: k.startsWith('c_') })), current: () => kind, frame: (s, t = 0) => ({ grid: cat(s, t), pal: { ...PAL } }) };

  const mount = () => { if (!cv.isConnected && document.body) { document.body.appendChild(imw); document.body.appendChild(cv); document.body.appendChild(sayEl); cv.hidden = !vis(); run(); } };
  mount(); setInterval(() => { if (!document.hidden || DESK) mount(); }, 3000);
})();
