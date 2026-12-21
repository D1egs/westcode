// Text rules for the voice call. Pure functions, tested in tests/voice.test.mjs.

/** markdown and code are not for ears: keep the prose, drop the rest */
export function speakable(md: string): string {
  return md
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/^\s*\|.*\|\s*$/gm, ' ')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, 'a link')
    .replace(/^\s{0,3}#{1,6}\s+(.+?)[.:]?\s*$/gm, '$1.')
    .replace(/^\s*(?:[-*+]|\d+\.)\s+(.+?)([.!?:]?)\s*$/gm, (_, a, b) => a + (b || '.'))
    .replace(/[*~>]|(?<!\w)_|_(?!\w)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The next part of a streaming reply that is safe to say: whole sentences only, never inside an open code block. */
export function nextChunk(raw: string, pos: number, done: boolean): { text: string; pos: number } {
  let rest = raw.slice(pos);
  if (!done) {
    const fences = [...rest.matchAll(/```/g)];
    if (fences.length % 2) rest = rest.slice(0, fences[fences.length - 1].index);
    let end = -1;
    for (const m of rest.matchAll(/[.!?](?=\s)|\n\s*\n/g)) {
      const at = m.index! + m[0].length;
      if ((rest.slice(0, at).match(/```/g) || []).length % 2 === 0) end = at;
    }
    if (end < 0) return { text: '', pos };
    rest = rest.slice(0, end);
  }
  return { text: speakable(rest), pos: pos + rest.length };
}

/** Split into pieces short enough for the voice to start quickly. */
export function sentences(t: string, max = 220): string[] {
  const out: string[] = [];
  for (const s of t.split(/(?<=[.!?])\s+/)) {
    let x = s.trim();
    while (x.length > max) { const i = x.lastIndexOf(' ', max); const at = i > 40 ? i : max; out.push(x.slice(0, at).trim()); x = x.slice(at).trim(); }
    if (/[\p{L}\p{N}]/u.test(x)) out.push(x);
  }
  return out;
}

const words = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);

/** true when what the mic heard is the agent's own voice coming back */
export function isEcho(heard: string, said: string): boolean {
  const h = words(heard); const s = words(said);
  if (h.length < 3 || !s.length) return false;
  const pairs = new Set(s.slice(1).map((w, i) => s[i] + ' ' + w));
  const hits = h.slice(1).filter((w, i) => pairs.has(h[i] + ' ' + w)).length;
  return hits / (h.length - 1) >= 0.6;
}

/** Whisper invents these from breaths and silence */
export function isNoise(t: string): boolean {
  const c = t.trim();
  return !/[\p{L}\p{N}]/u.test(c) || /^[\[(].*[\])]$/.test(c) || /^(you|thank you|thanks for watching|bye|\.+)[.!]*$/i.test(c);
}

export const isStop = (t: string) => /^(please )?(stop|stop it|cancel( that)?|never ?mind|stopp|abbrechen|halt)[.!]*$/i.test(t.trim());
export const isHangUp = (t: string) => /^(end (the )?call|hang up|goodbye|auflegen)[.!]*$/i.test(t.trim());

/** Finds where speech starts and ends from the loudness of short frames, adapting to the room. */
export class Endpointer {
  floor = 0.004; talking = false;
  private loud = 0; private quiet = 0;
  private frameMs: number; private startMs: number; private endMs: number;
  constructor(frameMs: number, startMs = 120, endMs = 750) { this.frameMs = frameMs; this.startMs = startMs; this.endMs = endMs; }
  /** strict: while the agent speaks, only a clearly louder voice counts */
  push(rms: number, strict = false): 'start' | 'end' | null {
    const gate = Math.max(0.01, this.floor * (strict ? 6 : 3.2));
    const on = rms > (this.talking ? gate * 0.6 : gate);
    if (!this.talking && !on) this.floor = this.floor * 0.96 + rms * 0.04;
    if (on) { this.loud += this.frameMs; this.quiet = 0; } else { this.quiet += this.frameMs; if (!this.talking) this.loud = 0; }
    if (!this.talking && this.loud >= (strict ? this.startMs * 2.5 : this.startMs)) { this.talking = true; return 'start'; }
    if (this.talking && this.quiet >= this.endMs) { this.talking = false; this.loud = 0; return 'end'; }
    return null;
  }
  reset() { this.talking = false; this.loud = this.quiet = 0; }
}
