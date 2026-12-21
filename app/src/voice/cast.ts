// The voice cast: each member has a look and a voice of its own.
// A voice is a recipe: Kokoro speaker styles blended by weight, then pace and pitch.
export type Kind = 'default' | 'feminine' | 'masculine' | 'other';
export type Recipe = { mix: [string, number][]; speed?: number; pitch?: number };
export type Look = { lobes: number; depth: number; round: number; turn: number; top: string; low: string; eye: 'tall' | 'dot' | 'wide' | 'sleepy' };
export type Cast = { id: string; name: string; note: string; kind: Kind; recipe: Recipe; look?: Look };

const c = (id: string, name: string, note: string, kind: Kind, recipe: Recipe, look: Look): Cast => ({ id: 'cast:' + id, name, note, kind, recipe, look });
const l = (lobes: number, depth: number, round: number, turn: number, top: string, low: string, eye: Look['eye']): Look => ({ lobes, depth, round, turn, top, low, eye });

export const CAST: Cast[] = [
  { id: 'af_heart', name: 'West', note: 'Warm and clear', kind: 'default', recipe: { mix: [['af_heart', 1]] } },

  c('juniper', 'Juniper', 'Bright, quick', 'feminine', { mix: [['af_bella', .65], ['af_sarah', .35]], speed: 1.05 }, l(5, .13, 1, 18, '#ff5c8a', '#ffc9d6', 'tall')),
  c('dahlia', 'Dahlia', 'Soft, close', 'feminine', { mix: [['af_nicole', .55], ['af_heart', .45]], speed: .96 }, l(8, .07, 1, 0, '#8b5cf6', '#dccbff', 'sleepy')),
  c('clementine', 'Clementine', 'Sunny, playful', 'feminine', { mix: [['af_aoede', .6], ['af_kore', .4]], speed: 1.04, pitch: 1.03 }, l(12, .05, 1, 0, '#ff8a1f', '#ffdfa8', 'dot')),
  c('isla', 'Isla', 'Calm, British', 'feminine', { mix: [['bf_emma', .7], ['bf_isabella', .3]] }, l(4, .11, 1, 45, '#0fa58a', '#b5efdc', 'tall')),

  c('colt', 'Colt', 'Easygoing', 'masculine', { mix: [['am_michael', .7], ['am_echo', .3]] }, l(6, .06, .4, 30, '#c2632b', '#f3cfa6', 'wide')),
  c('boone', 'Boone', 'Deep, slow', 'masculine', { mix: [['am_fenrir', .5], ['am_onyx', .5]], speed: .95, pitch: .95 }, l(3, .1, 1, 90, '#3b4a6b', '#aebcd9', 'sleepy')),
  c('dusty', 'Dusty', 'Lively, upbeat', 'masculine', { mix: [['am_puck', .7], ['am_liam', .3]], speed: 1.06 }, l(7, .1, 1, 10, '#e0b012', '#fff0b0', 'dot')),
  c('winston', 'Winston', 'Measured, British', 'masculine', { mix: [['bm_george', .65], ['bm_lewis', .35]] }, l(4, .05, .2, 0, '#1f7a4d', '#b7e3c6', 'tall')),

  c('sage', 'Sage', 'Even, in between', 'other', { mix: [['af_heart', .5], ['am_michael', .5]] }, l(9, .1, 1, 0, '#5f9e2f', '#dcefb3', 'tall')),
  c('comet', 'Comet', 'Light, fast', 'other', { mix: [['af_sky', .55], ['am_puck', .45]], speed: 1.08, pitch: 1.09 }, l(5, .2, 1, 90, '#12a5c9', '#c0f1f7', 'wide')),
  c('pebble', 'Pebble', 'Low, gentle', 'other', { mix: [['af_nicole', .5], ['am_echo', .5]], speed: .94, pitch: .94 }, l(2, .09, 1, 20, '#7a7f8c', '#d9dce4', 'sleepy')),
  c('rook', 'Rook', 'Crisp, precise', 'other', { mix: [['bf_alice', .5], ['bm_daniel', .5]], speed: 1.02 }, l(4, .16, .5, 0, '#d1343f', '#ffc4bd', 'dot')),
];
export const KINDS: [Kind, string][] = [['feminine', 'Feminine'], ['masculine', 'Masculine'], ['other', 'Other']];
export const castOf = (id: string) => CAST.find((x) => x.id === id);

/** the closed outline of a character, in a 200 by 200 box; `wob` moves it a little */
export function outline(k: Look, wob = 0, puff = 0): string {
  const n = 72, pts: [number, number][] = [];
  const base = 84 / (1 + k.depth);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, w = Math.cos(k.lobes * a + (k.turn * Math.PI) / 180);
    // round lobes bulge out and pinch between; lower "round" gives flatter sides
    const bump = k.round * (Math.pow((w + 1) / 2, .62) * 2 - 1) + (1 - k.round) * w * Math.abs(w);
    const r = base * (1 + k.depth * bump) * (1 + puff * .045 + .012 * Math.sin(a * 2 + wob) + .01 * Math.sin(a * 3 - wob * 1.3));
    pts.push([100 + Math.cos(a) * r, 100 + Math.sin(a) * r]);
  }
  let d = '';
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [pts[(i + n - 1) % n], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]];
    if (!i) d = `M${p1[0].toFixed(1)} ${p1[1].toFixed(1)}`;
    d += `C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d + 'Z';
}
