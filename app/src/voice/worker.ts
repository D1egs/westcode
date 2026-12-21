// One half of the voice engine, off the UI thread. Two of these run during a call:
// role "hear" (Whisper, speech to text) and role "speak" (Kokoro, text to speech).
// Models come from Hugging Face once and are kept in the browser cache; audio never leaves the PC.
import { env, pipeline } from '@huggingface/transformers';
import { KokoroTTS } from 'kokoro-js';
import { Tensor } from '@huggingface/transformers';
import type { Recipe } from './cast';
import wasmUrl from '../../node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.wasm?url';
import mjsUrl from '../../node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.mjs?url';

env.allowLocalModels = false;
// the runtime ships with the app instead of being fetched from a CDN
(env.backends.onnx.wasm as any).wasmPaths = { wasm: new URL(wasmUrl, self.location.href).href, mjs: new URL(mjsUrl, self.location.href).href };

// more threads stall the runtime inside a worker
(env.backends.onnx.wasm as any).numThreads = 1;
(env.backends.onnx as any).logLevel = 'error';

export type ToWorker =
  | { t: 'load'; role: 'hear' | 'speak'; gpu: boolean }
  | { t: 'hear'; id: number; audio: Float32Array; lang: string }
  | { t: 'speak'; id: number; text: string; voice: string; recipe?: Recipe };
export type FromWorker =
  | { t: 'progress'; file: string; loaded: number; total: number }
  | { t: 'ready'; device: string }
  | { t: 'heard'; id: number; text: string; ms: number }
  | { t: 'audio'; id: number; audio: Float32Array; rate: number; ms: number }
  | { t: 'error'; id?: number; message: string };

const post = (m: FromWorker, move: Transferable[] = []) => (self as any).postMessage(m, move);
// ---------- blended voices ----------
const VOICES = 'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/voices/';
const styles = new Map<string, Promise<Float32Array>>();
/** one speaker's style table: fetched once, kept in the same cache the speech library uses */
function style(id: string): Promise<Float32Array> {
  let p = styles.get(id);
  if (!p) {
    p = (async () => {
      const url = VOICES + id + '.bin'; const cache = await caches.open('kokoro-voices').catch(() => null);
      let r = await cache?.match(url);
      if (!r) { r = await fetch(url); if (!r.ok) throw new Error('This voice could not be downloaded. Check your connection.'); await cache?.put(url, r.clone()).catch(() => {}); }
      return new Float32Array(await r.arrayBuffer());
    })();
    p.catch(() => styles.delete(id)); styles.set(id, p);
  }
  return p;
}
let recipe: Recipe | null = null;
/** the library speaks one speaker at a time; this swaps in a weighted blend for the current job */
function teachBlending(t: any) {
  const plain = t.generate_from_ids.bind(t);
  t.generate_from_ids = async (ids: any, o: any) => {
    const r = recipe; if (!r) return plain(ids, o);
    const at = 256 * Math.min(Math.max(ids.dims.at(-1) - 2, 0), 509);
    const tables = await Promise.all(r.mix.map(([id]) => style(id)));
    const sum = r.mix.reduce((n, [, w]) => n + w, 0); const s = new Float32Array(256);
    tables.forEach((v, k) => { for (let i = 0; i < 256; i++) s[i] += (v[at + i] * r.mix[k][1]) / sum; });
    // a pitched voice is played faster or slower, so it is spoken at the opposite pace first
    const { waveform } = await t.model({ input_ids: ids, style: new Tensor('float32', s, [1, 256]), speed: new Tensor('float32', [(r.speed ?? 1) / (r.pitch ?? 1)], [1]) });
    return { audio: waveform.data, sampling_rate: Math.round(24000 * (r.pitch ?? 1)) };
  };
}
let hear: any = null; let tts: KokoroTTS | null = null;

const progress_callback = (p: any) => { if (p.status === 'progress' && p.total) post({ t: 'progress', file: p.file, loaded: p.loaded, total: p.total }); };

// Full precision on the GPU on purpose: the half-precision builds are smaller but return noise there.
async function load({ role, gpu }: Extract<ToWorker, { t: 'load' }>) {
  const device = gpu ? 'webgpu' as const : 'wasm' as const;
  if (role === 'hear') {
    hear = await pipeline('automatic-speech-recognition', 'onnx-community/whisper-base', { dtype: gpu ? { encoder_model: 'fp32', decoder_model_merged: 'q4' } : 'q8', device, progress_callback });
    await hear(new Float32Array(16000), { language: 'en', task: 'transcribe' }); // the first run compiles: do it before you speak
  } else {
    tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: gpu ? 'fp32' : 'q8', device, progress_callback });
    teachBlending(tts);
    await tts.generate('Hi.', { voice: 'af_heart' });
  }
  post({ t: 'ready', device });
}

// one job at a time, in order
let tail: Promise<unknown> = Promise.resolve();
self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  tail = tail.then(async () => {
    const t0 = performance.now();
    if (m.t === 'load') await load(m);
    else if (m.t === 'hear') {
      const out = await hear(m.audio, { language: m.lang, task: 'transcribe', max_new_tokens: 200 });
      post({ t: 'heard', id: m.id, text: String((Array.isArray(out) ? out[0] : out)?.text || '').trim(), ms: performance.now() - t0 });
    } else {
      recipe = m.recipe || null;
      // the base speaker decides American or British pronunciation
      const a = await tts!.generate(m.text, { voice: (m.recipe ? m.recipe.mix[0][0] : m.voice) as any });
      const audio = a.audio as Float32Array;
      post({ t: 'audio', id: m.id, audio, rate: a.sampling_rate, ms: performance.now() - t0 }, [audio.buffer]);
    }
  }).catch((x) => post({ t: 'error', id: (m as any).id, message: String(x?.message || x) }));
};
