// Voice messages: record from the microphone, and play one at a time.
import { createSignal } from 'solid-js';
import { rpc, msgOf } from './team';
import { toast } from './ui';

export const MAX = 180;
/** the reason a microphone or camera did not open, in words */
export const deviceError = (e: any, what = 'microphone') => (e?.name === 'NotFoundError' ? `No ${what} found. Plug one in and try again.` : e?.name === 'NotReadableError' ? `Another app is using the ${what}.` : `WestCode may not use the ${what}. Allow it in Windows Settings, Privacy and security.`);
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export type Take = { blob: Blob; seconds: number; peaks: number[] };
export type Recorder = { seconds: () => number; level: () => number[]; stop: () => Promise<Take | null>; cancel: () => void };
export async function record(full: () => void): Promise<Recorder> {
  let stream: MediaStream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }); } catch (e) { throw new Error(deviceError(e)); }
  try { return listen(stream, full); } catch { stream.getTracks().forEach((t) => t.stop()); throw new Error('This computer cannot record voice messages'); }
}
function listen(stream: MediaStream, full: () => void): Recorder {
  const [seconds, setSeconds] = createSignal(0); const [level, setLevel] = createSignal<number[]>([]);
  const ctx = new AudioContext(); const an = ctx.createAnalyser(); an.fftSize = 1024; ctx.createMediaStreamSource(stream).connect(an); const buf = new Float32Array(1024);
  const rec = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 24000 }); const parts: Blob[] = []; const all: number[] = [];
  rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  const t0 = performance.now(); let over = false;
  const tick = setInterval(() => {
    an.getFloatTimeDomainData(buf); let s = 0; for (const x of buf) s += x * x; all.push(Math.min(100, Math.round(Math.sqrt(s / buf.length) * 420)));
    const t = (performance.now() - t0) / 1000; setSeconds(t); setLevel(all.slice(-40)); if (t >= MAX && !over) { over = true; full(); }
  }, 80);
  const close = () => { clearInterval(tick); stream.getTracks().forEach((t) => t.stop()); void ctx.close().catch(() => {}); };
  rec.start(1000);
  return {
    seconds, level,
    cancel: () => { if (rec.state !== 'inactive') rec.stop(); close(); },
    stop: () => new Promise((ok) => {
      const len = Math.min(MAX, (performance.now() - t0) / 1000);
      const done = () => { close(); if (len < 0.5 || !parts.length) return ok(null); const n = 48; const peaks = Array.from({ length: Math.min(n, all.length) }, (_, i, l = Math.min(n, all.length)) => Math.max(...all.slice(Math.floor((i * all.length) / l), Math.max(Math.floor(((i + 1) * all.length) / l), Math.floor((i * all.length) / l) + 1)))); ok({ blob: new Blob(parts, { type: 'audio/webm' }), seconds: len, peaks }); };
      if (rec.state === 'inactive') return done(); rec.onstop = done; rec.stop();
    }),
  };
}
const b64 = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(new Error('The recording could not be read')); r.readAsDataURL(b); });
export async function sendVoice(room: string, t: Take, reply?: number) {
  const id = await rpc<number>('voice_send', { r: room, audio: await b64(t.blob), seconds: Math.round(t.seconds * 10) / 10, peaks: t.peaks, ...(reply ? { reply } : {}) }); keep(id, URL.createObjectURL(t.blob)); return id;
}

// ---- playing ----
const urls = new Map<number, string>();
function keep(id: number, u: string) { urls.set(id, u); if (urls.size > 24) { const [k, v] = urls.entries().next().value!; if (k !== now().id) { urls.delete(k); URL.revokeObjectURL(v); } } }
type Now = { id: number; at: number; on: boolean; busy: boolean; rate: number };
const [now, setNow] = createSignal<Now>({ id: 0, at: 0, on: false, busy: false, rate: 1 });
export const playing = now;
let el: HTMLAudioElement | null = null; let raf = 0;
const step = () => { if (el && now().on) { setNow({ ...now(), at: el.currentTime }); raf = requestAnimationFrame(step); } };
let turn = 0; // goes up whenever something else takes over, so a slow download cannot start late
export function pauseVoice() { turn++; if (now().busy) setNow({ ...now(), id: 0, busy: false }); el?.pause(); cancelAnimationFrame(raf); if (now().on) setNow({ ...now(), on: false }); }
/** start, pause or go on; `at` jumps to that second */
export async function playVoice(id: number, at?: number) {
  const n = now();
  if (n.id === id && el && !n.busy) { if (at != null) { el.currentTime = at; setNow({ ...n, at }); } if (n.on && at == null) return pauseVoice(); if (!n.on) await el.play().then(() => { setNow({ ...now(), on: true }); step(); }).catch(() => {}); return; }
  if (n.id === id && n.busy) return;
  pauseVoice(); const my = turn; setNow({ id, at: at || 0, on: false, busy: true, rate: n.rate });
  try {
    let u = urls.get(id);
    if (!u) { const raw = atob(await rpc<string>('voice', { message_: id })); const a = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) a[i] = raw.charCodeAt(i); u = URL.createObjectURL(new Blob([a], { type: 'audio/webm' })); keep(id, u); }
    if (turn !== my) return;
    const x = new Audio(u); x.preservesPitch = true;
    await new Promise<void>((ok, no) => { x.onloadedmetadata = () => ok(); x.onerror = () => no(new Error('This voice message cannot be played')); });
    // recordings carry no length: a jump to the end makes the player find it, so moving around works
    if (!Number.isFinite(x.duration)) { await new Promise<void>((ok) => { const t = setTimeout(ok, 1500); x.ondurationchange = () => { if (Number.isFinite(x.duration)) { clearTimeout(t); ok(); } }; x.currentTime = 1e7; }); x.ondurationchange = null; }
    if (turn !== my) return;
    x.currentTime = at || 0; x.playbackRate = now().rate; x.onended = () => { if (el === x) { cancelAnimationFrame(raf); x.currentTime = 0; setNow({ ...now(), on: false, at: 0 }); } };
    el = x; await x.play(); if (turn !== my) { x.pause(); return; } setNow({ ...now(), on: true, busy: false }); step();
  } catch (e) { if (turn !== my) return; if (now().id === id) setNow({ ...now(), id: 0, on: false, busy: false }); toast(msgOf(e)); }
}
export function speed() { const r = now().rate === 1 ? 1.5 : now().rate === 1.5 ? 2 : 1; if (el) el.playbackRate = r; setNow({ ...now(), rate: r }); }
