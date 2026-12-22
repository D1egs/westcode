// The voice engine: microphone -> speech detection -> Whisper, and Kokoro -> speakers.
// The app plays the voice itself, so the browser's echo cancellation can remove it from the mic.
import type { FromWorker, ToWorker } from './worker';
import { Endpointer, sentences } from './text';
import { allCast, type Cast, type Recipe } from './cast';

export type Voice = { id: string; name: string; note: string; lang: string; system?: SpeechSynthesisVoice; cast?: Cast; recipe?: Recipe };
/** the cast as playable voices; without a graphics card each one borrows the closest Windows voice */
export function castVoices(gpu: boolean, sys: Voice[]): Voice[] {
  const en = sys.filter((v) => v.lang === 'en'); const man = /david|mark|guy|george|ryan|james|christopher|eric|roger|steffan|andrew|brian/i;
  return allCast().flatMap((c) => {
    const v: Voice = { id: c.id, name: c.name, note: c.note, lang: 'en', cast: c, recipe: c.recipe };
    if (gpu) return [v];
    const s = en.find((x) => man.test(x.name) === (c.kind === 'masculine')) || en[0];
    return s ? [{ ...v, system: s.system }] : [];
  });
}
export const NATURAL: Voice[] = [
  { id: 'af_bella', name: 'Bella', note: 'Bright, American', lang: 'en' },
  { id: 'af_nicole', name: 'Nicole', note: 'Soft, American', lang: 'en' },
  { id: 'am_michael', name: 'Michael', note: 'Steady, American', lang: 'en' },
  { id: 'am_fenrir', name: 'Fenrir', note: 'Deep, American', lang: 'en' },
  { id: 'am_puck', name: 'Puck', note: 'Lively, American', lang: 'en' },
  { id: 'bf_emma', name: 'Emma', note: 'Clear, British', lang: 'en' },
  { id: 'bm_george', name: 'George', note: 'Calm, British', lang: 'en' },
];
/** voices already in Windows, for languages the natural ones do not speak */
export const systemVoices = (): Voice[] => (window.speechSynthesis?.getVoices() || []).map((v) => ({
  id: 'sys:' + v.name, name: v.name.replace(/^Microsoft\s+/, '').replace(/\s+(Online\b|Desktop\b|-\s|\().*$/, ''), note: 'Windows, ' + v.lang, lang: v.lang.slice(0, 2).toLowerCase(), system: v,
}));

const READY = 'oc:voice-ready';
/** The natural voices need a graphics card: on the processor alone one sentence takes about six seconds. */
export async function hasGpu(): Promise<boolean> {
  try { const a = await (navigator as any).gpu?.requestAdapter(); return !!a && !a.info?.isFallbackAdapter; } catch { return false; }
}
/** the models were downloaded before, so a call can start without asking */
export const downloaded = (gpu: boolean) => localStorage.getItem(READY) === (gpu ? 'gpu' : 'cpu');
export const downloadSize = (gpu: boolean) => (gpu ? '530 MB' : '80 MB');

type Events = {
  progress: (p: number, mb: number) => void;
  partial: (text: string) => void;
  final: (text: string) => void;
  /** you started talking while the agent was speaking */
  interrupt: () => void;
  speaking: (on: boolean) => void;
  hearing: (on: boolean) => void;
  error: (message: string) => void;
};

const RATE = 16000; const FRAME = 512; const FRAME_MS = (FRAME / RATE) * 1000;

export class VoiceEngine {
  private hearW?: Worker; private speakW?: Worker;
  private ctx?: AudioContext; private micCtx?: AudioContext; private stream?: MediaStream;
  private out?: GainNode; private meter?: AnalyserNode; private meterBuf = new Float32Array(512);
  private playing = new Set<AudioBufferSourceNode>(); private playAt = 0; private pending = 0;
  private epoch = 0; private jobs = new Map<number, (m: FromWorker) => void>(); private n = 0;
  private ep = new Endpointer(FRAME_MS, 120, 650); private pre: Float32Array[] = []; private take: Float32Array[] = []; private lastPartial = 0; private partialBusy = false; private utter = 0;
  private micLevel = 0; private wordLevel = 0; private closed = false; private isSpeaking = false;
  private sizes = new Map<string, [number, number]>();
  private queue: { text: string; finished: () => void }[] = []; private making = false;
  voice: Voice = castVoices(true, [])[0]; muted = false;

  constructor(private on: Events, private gpu: boolean) {}

  private worker(role: 'hear' | 'speak') {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    const ready = new Promise<void>((ok, no) => {
      w.onmessage = (e: MessageEvent<FromWorker>) => {
        const m = e.data;
        if (m.t === 'ready') ok();
        else if (m.t === 'progress') {
          this.sizes.set(role + m.file, [m.loaded, m.total]);
          let a = 0, b = 0; for (const [x, y] of this.sizes.values()) { a += x; b += y; }
          this.on.progress(b ? a / b : 0, b / 1e6);
        } else if (m.t === 'error' && m.id == null) no(new Error(m.message));
        else if ('id' in m && m.id != null) { this.jobs.get(m.id)?.(m); this.jobs.delete(m.id); }
      };
      w.onerror = (e) => no(new Error(e.message || 'The voice engine could not start.'));
    });
    w.postMessage({ t: 'load', role, gpu: this.gpu } satisfies ToWorker);
    return { w, ready };
  }

  async load() {
    const h = this.worker('hear'); this.hearW = h.w;
    const s = this.gpu ? this.worker('speak') : null; this.speakW = s?.w;
    await Promise.all([h.ready, s?.ready]);
    localStorage.setItem(READY, this.gpu ? 'gpu' : 'cpu');
  }

  /** opens the mic; throws a readable message when Windows or the user says no */
  async listen() {
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }); }
    catch (e: any) {
      throw new Error(e?.name === 'NotFoundError' ? 'No microphone found. Plug one in and try again.' : e?.name === 'NotReadableError' ? 'Another app is using the microphone.' : 'WestCode may not use the microphone. Allow it in Windows Settings, Privacy & security, Microphone.');
    }
    if (this.closed) { stream.getTracks().forEach((t) => t.stop()); return; }
    this.stream = stream;
    this.ctx = new AudioContext();
    this.out = this.ctx.createGain(); this.meter = this.ctx.createAnalyser(); this.meter.fftSize = 512;
    this.out.connect(this.meter); this.meter.connect(this.ctx.destination);
    const mc = (this.micCtx = new AudioContext({ sampleRate: RATE }));
    await mc.audioWorklet.addModule(new URL('/voice/mic.js', location.href).href);
    if (this.closed) return;
    const node = new AudioWorkletNode(mc, 'mic', { numberOfOutputs: 0 });
    node.port.onmessage = (e) => this.frame(e.data);
    mc.createMediaStreamSource(stream).connect(node);
  }

  private frame(f: Float32Array) {
    let sum = 0; for (const x of f) sum += x * x;
    const rms = Math.sqrt(sum / f.length);
    this.micLevel = this.muted ? 0 : Math.max(this.micLevel * 0.8, Math.min(1, rms * 9));
    if (this.muted) return;
    const ev = this.ep.push(rms, this.isSpeaking);
    if (ev === 'start') {
      this.take = [...this.pre]; this.utter++; this.lastPartial = performance.now();
      this.on.hearing(true);
      if (this.isSpeaking) this.on.interrupt();
    }
    if (this.ep.talking || ev === 'end') this.take.push(f);
    else { this.pre.push(f); while (this.pre.length > (this.isSpeaking ? 44 : 14)) this.pre.shift(); }
    if (ev === 'end') { this.pre = []; this.finish(); }
    else if (this.ep.talking) {
      if (this.take.length * FRAME_MS > 28000) { this.finish(); this.take = []; this.utter++; } // Whisper hears 30 s at a time
      else if (!this.partialBusy && performance.now() - this.lastPartial > (this.gpu ? 450 : 1500)) {
        const u = this.utter; this.partialBusy = true;
        this.transcribe(this.join()).then((t) => { if (u === this.utter && this.ep.talking && t) this.on.partial(t); }).finally(() => { this.partialBusy = false; this.lastPartial = performance.now(); });
      }
    }
  }
  private join() { const a = new Float32Array(this.take.length * FRAME); this.take.forEach((f, i) => a.set(f, i * FRAME)); return a; }
  private finish() {
    const a = this.join(); this.take = [];
    this.on.hearing(false);
    this.transcribe(a).then((t) => { if (!this.closed) this.on.final(t); });
  }
  private transcribe(audio: Float32Array): Promise<string> {
    return new Promise((ok) => {
      const id = ++this.n;
      this.jobs.set(id, (m) => { if (m.t === 'error') this.on.error(m.message); ok(m.t === 'heard' ? m.text : ''); });
      this.hearW?.postMessage({ t: 'hear', id, audio, lang: this.voice.lang } satisfies ToWorker, [audio.buffer]);
    });
  }

  private setSpeaking(on: boolean) { if (on !== this.isSpeaking) { this.isSpeaking = on; this.on.speaking(on); } }
  private settle() { if (!this.pending && !this.playing.size) this.setSpeaking(false); }

  /** queue text; pieces play back to back as they are ready */
  say(text: string) {
    const e = this.epoch;
    for (const s of sentences(text)) {
      this.pending++;
      const finished = () => { if (e === this.epoch) { this.pending--; this.settle(); } };
      if (this.voice.system) {
        const u = new SpeechSynthesisUtterance(s); u.voice = this.voice.system; u.lang = this.voice.system.lang; u.pitch = this.voice.recipe?.pitch ?? 1; u.rate = this.voice.recipe?.speed ?? 1;
        u.onstart = () => { if (e === this.epoch) this.setSpeaking(true); };
        u.onboundary = () => { this.wordLevel = 0.8; };
        u.onend = u.onerror = finished;
        speechSynthesis.speak(u);
        continue;
      }
      this.queue.push({ text: s, finished });
    }
    this.pump();
  }
  /** one sentence at a time, so an interruption never leaves the worker busy with speech nobody will hear */
  private pump() {
    if (this.making || !this.queue.length) return;
    const { text, finished } = this.queue.shift()!; const e = this.epoch; const id = ++this.n;
    this.making = true;
    this.jobs.set(id, (m) => {
      this.making = false;
      if (!this.closed && e === this.epoch) { if (m.t === 'audio') this.play(m.audio, m.rate); else if (m.t === 'error') this.on.error(m.message); finished(); }
      if (!this.closed) this.pump();
    });
    this.speakW?.postMessage({ t: 'speak', id, text, voice: this.voice.id, recipe: this.voice.recipe } satisfies ToWorker);
  }
  private play(audio: Float32Array, rate: number) {
    const c = this.ctx!; if (c.state === 'suspended') c.resume();
    const b = c.createBuffer(1, audio.length, rate); b.copyToChannel(audio as any, 0);
    const n = c.createBufferSource(); n.buffer = b; n.connect(this.out!);
    this.playAt = Math.max(this.playAt, c.currentTime + 0.02);
    n.start(this.playAt); this.playAt += b.duration;
    this.playing.add(n); this.setSpeaking(true);
    n.onended = () => { this.playing.delete(n); this.settle(); };
  }
  /** stop talking now and drop what was queued */
  hush() {
    this.epoch++; this.pending = 0; this.queue = []; this.playAt = 0;
    for (const n of this.playing) { n.onended = null; try { n.stop(); } catch { /* not started */ } }
    this.playing.clear(); window.speechSynthesis?.cancel(); this.setSpeaking(false);
  }
  mute(m: boolean) { this.muted = m; this.stream?.getAudioTracks().forEach((t) => { t.enabled = !m; }); this.ep.reset(); this.take = []; this.pre = []; this.utter++; if (m) this.on.hearing(false); }

  /** 0..1, what the orb should react to right now */
  level() {
    if (!this.isSpeaking) return this.micLevel;
    if (this.voice.system) { this.wordLevel *= 0.92; return this.wordLevel; }
    if (!this.meter) return 0;
    this.meter.getFloatTimeDomainData(this.meterBuf as any);
    let s = 0; for (const x of this.meterBuf) s += x * x;
    return Math.min(1, Math.sqrt(s / this.meterBuf.length) * 5);
  }

  close() {
    this.closed = true; this.hush();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.micCtx?.close().catch(() => {}); this.ctx?.close().catch(() => {});
    this.hearW?.terminate(); this.speakW?.terminate(); // gives the models' memory back
    this.jobs.clear();
  }
}
