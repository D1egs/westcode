// /makepet, /maketheme, /makewallpaper: the agent writes into an inbox folder and
// this imports what it made.
import { invoke } from '@tauri-apps/api/core';
import { pickTheme, setPref, addUserTheme, type Theme } from './prefs';
import { saveMedia } from './wallpaper';
import { toast } from './ui';
import { addVoice, readVoice } from './voice/cast';
import { useVoice } from './VoiceCall';

let dir = '';
export const makeDir = () => dir;
let until = 0, timer = 0;

export async function initMake() {
  dir = await invoke<string>('make_dir').catch(() => '');
  watchMake(Infinity); // a cheap folder check; creations appear within seconds
}

/** look for new creations for a while (after a /make command) */
export function watchMake(ms = 15 * 60_000) {
  until = Math.max(until, ms === Infinity ? Infinity : Date.now() + ms);
  if (timer) return;
  const tick = async () => {
    if (Date.now() > until) { timer = 0; return; }
    if (!document.hidden || ++skip >= 10) {
      skip = 0;
      const got = await invoke<{ kind: string; name: string; text?: string; b64?: string; mime?: string }[]>('make_take').catch(() => null) ?? [];
      for (const g of got) await take(g).catch((e) => toast(`Couldn't import ${g.name}: ${e?.message || e}`));
    }
    timer = Date.now() <= until ? window.setTimeout(tick, 3000) : 0;
  };
  let skip = 0;
  timer = window.setTimeout(tick, 3000);
}

const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

async function take(g: { kind: string; name: string; text?: string; b64?: string; mime?: string }) {
  if (g.kind === 'wallpapers') {
    if (!g.b64 || !g.mime) throw new Error('use png, jpg, webp, gif, svg, mp4 or webm');
    await saveMedia(new Blob([bytes(g.b64)], { type: g.mime }));
    setPref('wallpaper', 'custom');
    return toast('New wallpaper applied');
  }
  if (g.kind === 'themes') {
    const j = JSON.parse((g.text || '{}').replace(/^\uFEFF/, ''));
    const light = !!j.light, a = j.accent || '#7aa2f7', b = j.accent2 || a, bg = j.bg || (light ? '#ffffff' : '#0b0b0c');
    const c = await invoke<Theme['c']>('theme_palette', { a, b, bg, light });
    const t: Theme = { id: 'u-' + String(j.name || 'theme').toLowerCase().replace(/[^a-z0-9]+/g, '-'), name: j.name || 'My theme', note: 'Made by your agent', light, look: j.look || 'studio', b, c };
    addUserTheme(t); pickTheme(t.id);
    return toast(`Theme “${t.name}” applied`);
  }
  if (g.kind === 'voices') {
    const v = readVoice(JSON.parse((g.text || '{}').replace(/^\uFEFF/, '')));
    addVoice(v); useVoice(v.id);
    return toast(`${v.name} is your new voice. Start a call to hear it.`);
  }
  if (g.kind === 'pets') {
    let name = g.name.replace(/\.[^.]+$/, ''), img = '';
    if (g.mime === 'image/png' && g.b64) img = 'data:image/png;base64,' + g.b64;
    else {
      const j = JSON.parse((g.text || '{}').replace(/^\uFEFF/, ''));
      name = j.name || name;
      const rows: string[] = j.pixels || [], pal: Record<string, string> = j.palette || {};
      const h = rows.length, w = Math.max(0, ...rows.map((r) => r.length));
      if (!h || !w) throw new Error('pixels are empty');
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const x = cv.getContext('2d')!;
      rows.forEach((r, y) => [...r].forEach((ch, i) => { const col = pal[ch]; if (col && col !== 'transparent') { x.fillStyle = col; x.fillRect(i, y, 1, 1); } }));
      img = cv.toDataURL('image/png');
    }
    const key = 'c_' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const c = JSON.parse(localStorage.getItem('ocm:pet:custom') || '{}');
    c[key] = { name, img, pix: true, size: 1, b: '#888', l: '#aaa', w: '#fff', p: '#f9a' };
    localStorage.setItem('ocm:pet:custom', JSON.stringify(c));
    (window as any).OllieCodePet?.choose?.(key);
    return toast(`Pet “${name}” is here`);
  }
}

const where = (k: string) => `${dir}\\${k}`;
export const MAKE_PET = (idea: string) => `Make me a desktop pet${idea ? `: ${idea}` : ''}.
Write ONE JSON file into the folder ${where('pets')} (create it if missing), named after the pet, e.g. ${where('pets')}\\fox.json. WestCode imports it automatically within seconds.
Format:
{ "name": "Fox", "palette": { "o": "#e8772e", "w": "#ffffff", "k": "#1a1a1a" }, "pixels": ["....oo....", "...oooo...", "..."] }
Rules: pixel art about 32x32 (every row the same length), "." is transparent, one character per palette colour, a cute front-facing character standing with feet on the bottom row, a dark outline, at most 8 colours. Alternatively write a 32x32 PNG with a transparent background. Keep your reply to one line.`;
export const MAKE_VOICE = (idea: string) => `Create a voice for yourself: the one I hear when we talk in a WestCode voice call${idea ? `. What I want: ${idea}` : '. Surprise me with a character that suits a coding partner'}.
Write ONE JSON file into the folder ${where('voices')} (create it if missing), named after the voice, e.g. ${where('voices')}\\marlow.json. WestCode imports and selects it within seconds.
Format:
{ "name": "Marlow", "note": "Gravelly, slow", "kind": "masculine", "mix": { "am_onyx": 0.6, "bm_george": 0.4 }, "speed": 0.93, "pitch": 0.94, "manner": "Dry humour, short sentences, never in a hurry.", "look": { "lobes": 4, "depth": 0.09, "round": 0.6, "turn": 45, "top": "#5b4636", "low": "#d9c3a5", "eye": "sleepy" } }
mix blends 1 to 3 speaker styles by weight. Pick from these only:
- feminine, American: af_heart (warm, clear, best quality), af_bella (bright, lively), af_nicole (whispery, close), af_aoede (sunny), af_kore (firm), af_sarah (neutral, professional), af_nova (confident), af_sky (light, young), af_alloy (even), af_jessica (bubbly), af_river (calm)
- masculine, American: am_michael (steady, friendly), am_fenrir (deep, strong), am_puck (playful), am_echo (soft), am_eric (businesslike), am_liam (young), am_onyx (very deep), am_adam (plain), am_santa (old, jolly)
- feminine, British: bf_emma (clear), bf_isabella (elegant), bf_alice (crisp), bf_lily (gentle)
- masculine, British: bm_george (calm, mature), bm_fable (storyteller), bm_lewis (rough), bm_daniel (newsreader)
speed 0.75 to 1.3. pitch 0.8 to 1.25; outside 0.92 to 1.1 it sounds like a cartoon, so only go there if I want that. kind is feminine, masculine or other. note is at most 28 characters. manner says how this character talks, in one or two sentences. look is its face: lobes 2 to 12, depth 0.03 to 0.2, round 0 to 1, turn 0 to 180, two colours from top to bottom that suit the character, eye one of tall, dot, wide, sleepy.
It must be an original character: do not copy the voice or name of a real person. Keep your reply to one line.`;
export const MAKE_THEME = (idea: string) => `Make me a WestCode colour theme${idea ? `: ${idea}` : ''}.
Write ONE JSON file into ${where('themes')} (create it if missing), e.g. ${where('themes')}\\sunset.json. WestCode imports and applies it within seconds.
Format: { "name": "Sunset", "light": false, "bg": "#140c10", "accent": "#ff8a5b", "accent2": "#ffd166", "look": "studio" }
look is one of: studio, editor, minimal, boxed, soft, terminal, western. Make sure the accent reads well on bg. Keep your reply to one line.`;
export const MAKE_WALL = (idea: string) => `Make me a desktop wallpaper for WestCode${idea ? `: ${idea}` : ''}.
Write ONE image into ${where('wallpapers')} (create it if missing): an SVG (preferred, 1920x1080 viewBox, no external references), PNG, JPG or WebP. It is used behind the app's UI, so keep it calm and fairly dark with no text. WestCode applies it within seconds. Keep your reply to one line.`;
