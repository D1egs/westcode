// Wallpapers behind the chat: WebGL scenes (drawn small and scaled up, frame
// capped, paused when hidden or unfocused), CSS scenes that follow the cursor,
// and your own image or video. Nothing runs while "Solid" is chosen.
import { createEffect, createSignal, on } from 'solid-js';
import { secondOf, prefs, themeOf, WALLPAPERS } from './prefs';
import { FRAG } from './shader';
import './wall.css';

const VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
export const MODE: Record<string, number> = {
  sweep: 5, chrome: 1, silk: 2, caustic: 3, ink: 4, mesh: 6, dunes: 7, horizon: 8, stars: 9, prism: 10,
  aurora: 11, plasma: 12, waves: 13, synth: 14, topo: 15, voronoi: 16, clouds: 17, warp: 18, liquid: 19, sunset: 20, canyon: 21, rain: 22, embers: 23, moire: 24, dustwind: 25, lissajous: 26, matrix: 27, contour: 28, galaxy: 29, fireflies: 30, neon: 31, blobs: 32, curtains: 33,
};
const rgb = (h: string) => { const n = parseInt(h.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
const QUALITY = { eco: [0.35, 640], balanced: [0.5, 900], sharp: [1, 1800] } as const;

export class Scene {
  gl: WebGLRenderingContext;
  u: Record<string, WebGLUniformLocation | null> = {};
  t = Math.random() * 40;
  mouse = [0, 0]; target = [0, 0]; ma = 0; maTarget = 0; lastMove = 0;
  constructor(public c: HTMLCanvasElement, public mode: number) {
    const gl = c.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'low-power' });
    if (!gl) throw new Error('no webgl');
    this.gl = gl;
    const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader'); return s; };
    const pr = gl.createProgram()!;
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(pr); gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['uRes', 'uT', 'uM', 'uMA', 'uA', 'uB', 'uBg', 'uI', 'uMode', 'uLight']) this.u[n] = gl.getUniformLocation(pr, n);
  }
  // seen behind text, so a fraction of the resolution looks the same and costs far less
  fit(w: number, h: number) {
    const [scale, cap] = QUALITY[prefs.quality] || QUALITY.balanced;
    let W = w * scale, H = h * scale; const k = Math.min(1, cap / Math.max(W, H));
    W = Math.max(2, Math.round(W * k)); H = Math.max(2, Math.round(H * k));
    if (this.c.width !== W || this.c.height !== H) { this.c.width = W; this.c.height = H; }
  }
  pointer(nx: number, ny: number) { this.target = [(nx - 0.5) * (this.c.width / this.c.height), 0.5 - ny]; this.maTarget = 1; this.lastMove = performance.now(); }
  frame(dt: number, themeId = prefs.theme) {
    const { gl, u } = this; const now = performance.now();
    this.t += dt * prefs.wallSpeed;
    if (!this.lastMove || now - this.lastMove > 2200) { this.maTarget = 0; const k = this.t * 0.23; this.target = [Math.sin(k) * 0.35, Math.cos(k * 1.3) * 0.18]; }
    const e = 1 - Math.pow(0.0015, dt);
    this.mouse[0] += (this.target[0] - this.mouse[0]) * e; this.mouse[1] += (this.target[1] - this.mouse[1]) * e;
    this.ma += (this.maTarget - this.ma) * (1 - Math.pow(0.02, dt));
    const th = themeOf(themeId);
    const A = rgb(prefs.accent || th.c.accent), B = rgb(secondOf(th)), G = rgb(th.c.bg);
    gl.viewport(0, 0, this.c.width, this.c.height);
    gl.uniform2f(u.uRes, this.c.width, this.c.height); gl.uniform1f(u.uT, this.t);
    gl.uniform2f(u.uM, this.mouse[0], this.mouse[1]); gl.uniform1f(u.uMA, this.ma);
    gl.uniform3f(u.uA, A[0], A[1], A[2]); gl.uniform3f(u.uB, B[0], B[1], B[2]); gl.uniform3f(u.uBg, G[0], G[1], G[2]);
    gl.uniform1f(u.uI, prefs.wallStrength); gl.uniform1i(u.uMode, this.mode); gl.uniform1f(u.uLight, th.light ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  destroy() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}

/* ---------- your own background, kept in IndexedDB ---------- */
const DB = 'wc-media';
const idb = () => new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const [mediaUrl, setMediaUrl] = createSignal<{ url: string; video: boolean } | null>(null);
export { mediaUrl };
export async function loadMedia() {
  try {
    const db = await idb();
    const blob = await new Promise<Blob | undefined>((res) => { const g = db.transaction('f').objectStore('f').get('bg'); g.onsuccess = () => res(g.result); g.onerror = () => res(undefined); });
    if (blob) setMediaUrl({ url: URL.createObjectURL(blob), video: blob.type.startsWith('video') });
  } catch { /* no saved background */ }
}
export async function saveMedia(file: Blob | null) {
  const db = await idb();
  await new Promise<void>((res) => { const tx = db.transaction('f', 'readwrite'); file ? tx.objectStore('f').put(file, 'bg') : tx.objectStore('f').delete('bg'); tx.oncomplete = () => res(); });
  const old = mediaUrl(); if (old) URL.revokeObjectURL(old.url);
  setMediaUrl(file ? { url: URL.createObjectURL(file), video: file.type.startsWith('video') } : null);
}

/* ---------- the wallpaper behind the chat ---------- */
export function startWallpaper(host: HTMLElement) {
  const layer = document.createElement('div');
  layer.className = 'wall';
  host.prepend(layer);
  const grain = document.createElement('div');
  grain.className = 'wall-grain';
  host.prepend(grain);
  let scene: Scene | null = null, raf = 0, last = 0, acc = 0, hiddenAt = 0, released = false;
  const focused = () => !prefs.pauseUnfocused || document.hasFocus();
  const running = () => !!scene && !document.hidden && focused() && prefs.motion && prefs.wallSpeed > 0 && !prefs.lightweight;
  const step = () => (prefs.fps > 0 ? 1 / prefs.fps : 0);
  const loop = (now: number) => {
    raf = 0;
    if (!scene) return;
    const dt = Math.min(0.1, (now - last) / 1000 || 0.016); last = now; acc += dt;
    if (acc >= step() - 0.004) { scene.fit(layer.clientWidth, layer.clientHeight); scene.frame(Math.min(acc, 0.1)); acc = 0; }
    if (!running()) return;
    // capped fps: sleep until the next frame we draw instead of waking on every display refresh
    const wait = step() ? step() * 1000 - (performance.now() - now) - 4 : 0;
    if (wait > 6) { raf = -1; tmo = window.setTimeout(() => { tmo = 0; raf = requestAnimationFrame(loop); }, wait); }
    else raf = requestAnimationFrame(loop);
  };
  let tmo = 0;
  const wake = () => { if (scene && !raf && running()) { last = performance.now(); raf = requestAnimationFrame(loop); } };
  const still = () => { if (scene) { scene.fit(layer.clientWidth, layer.clientHeight); scene.frame(0); } };
  const stop = () => { (cancelAnimationFrame(raf), clearTimeout(tmo), tmo = 0); raf = 0; scene?.destroy(); scene = null; layer.replaceChildren(); };

  const build = (id: string) => {
    stop();
    const w = WALLPAPERS.find((x) => x.id === id);
    const off = !w || w.kind === 'none' || id === 'glow' || id === 'grain';
    layer.dataset.on = off ? '' : '1';
    if (off) return;
    if (w!.kind === 'media') {
      const m = mediaUrl(); if (!m) return;
      const el = document.createElement(m.video ? 'video' : 'img') as HTMLImageElement | HTMLVideoElement;
      el.className = 'wall-media'; el.src = m.url;
      if (el instanceof HTMLVideoElement) { el.muted = true; el.loop = true; el.autoplay = !prefs.lightweight; el.playsInline = true; }
      layer.append(el); return;
    }
    if (w!.kind === 'css') { const c = document.createElement('div'); c.className = 'ocm-css'; c.dataset.k = id; layer.append(c); return; }
    try { const cv = document.createElement('canvas'); layer.append(cv); scene = new Scene(cv, MODE[id] ?? 5); requestAnimationFrame(() => { still(); wake(); }); }
    catch { layer.replaceChildren(); scene = null; }
  };
  createEffect(on(() => [prefs.wallpaper, mediaUrl()] as const, ([id]) => build(id)));
  createEffect(on(() => [prefs.theme, prefs.wallStrength, prefs.motion, prefs.wallSpeed, prefs.quality, prefs.lightweight, prefs.fps, prefs.pauseUnfocused], () => { still(); wake(); }, { defer: true }));

  let mx = 0.5, my = 0.5, cssRaf = 0;
  addEventListener('pointermove', (e) => {
    if (!layer.dataset.on || !prefs.wallCursor) return;
    const r = layer.getBoundingClientRect();
    mx = (e.clientX - r.left) / r.width; my = (e.clientY - r.top) / r.height;
    if (scene) { scene.pointer(mx, my); wake(); }
    else if (!cssRaf) cssRaf = requestAnimationFrame(() => { cssRaf = 0; layer.style.setProperty('--mx', mx.toFixed(4)); layer.style.setProperty('--my', my.toFixed(4)); });
  }, { passive: true });
  const media = () => layer.querySelector('video');
  const syncFocus = () => document.documentElement.classList.toggle('unfocused', !document.hasFocus());
  syncFocus();
  addEventListener('focus', () => { syncFocus(); wake(); if (!prefs.lightweight) media()?.play().catch(() => {}); });
  addEventListener('blur', () => { syncFocus(); if (prefs.pauseUnfocused) media()?.pause(); });
  // hidden for 20 s: give the GPU context back; rebuild when seen again
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); setTimeout(() => { if (document.hidden && Date.now() - hiddenAt >= 19900 && scene) { stop(); released = true; } }, 20000); }
    else if (released) { released = false; build(prefs.wallpaper); }
    else wake();
  });
  addEventListener('resize', () => { if (!raf) still(); }, { passive: true });
  // the layer can be built while hidden (0×0); size it as soon as it has a size
  new ResizeObserver(() => { if (!raf) still(); wake(); }).observe(layer);
}

/* ---------- thumbnails for the Looks page: one shared canvas, copied into tiles ---------- */
let thumb: Scene | null = null;
const thumbCanvas = document.createElement('canvas');
export function destroyThumb() { thumb?.destroy(); thumb = null; }
export function drawThumb(id: string, into: HTMLCanvasElement, dt = 0, themeId?: string) {
  const mode = MODE[id]; if (mode === undefined) return;
  try {
    if (!thumb) thumb = new Scene(thumbCanvas, mode);
    thumb.mode = mode;
    if (thumbCanvas.width !== into.width) thumbCanvas.width = into.width; if (thumbCanvas.height !== into.height) thumbCanvas.height = into.height;
    thumb.frame(dt, themeId);
    into.getContext('2d')?.drawImage(thumbCanvas, 0, 0);
  } catch { /* no webgl: tile stays plain */ }
}
