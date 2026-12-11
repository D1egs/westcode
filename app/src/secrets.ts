// Easter eggs: typed words or key combos anywhere in the app.
import { prefs, setPref, pickTheme } from './prefs';

const toast = (t: string) => dispatchEvent(new CustomEvent('oc:toast', { detail: t }));
const fx = (cls: string, ms: number) => { const h = document.documentElement; h.classList.add(cls); setTimeout(() => h.classList.remove(cls), ms); };
function tumbleweed() {
  const el = document.createElement('div'); el.className = 'egg-tumble'; el.textContent = '';
  document.body.appendChild(el); setTimeout(() => el.remove(), 4200);
}
let prevWall = '';
export const SECRETS = [
  { id: 'yeehaw', name: 'Yeehaw', icon: '🤠', hint: 'Say howdy the cowboy way.', run: () => { tumbleweed(); } },
  { id: 'konami', name: 'Arcade', icon: '🕹️', hint: 'Up, up, down, down…', run: () => { fx('egg-crt', 8000); toast('Insert coin'); } },
  { id: 'matrix', name: 'Red pill', icon: '💊', hint: 'Follow the white rabbit.', run: () => { if (prefs.wallpaper === 'matrix') { setPref('wallpaper', prevWall || 'none'); return; } prevWall = prefs.wallpaper; setPref('wallpaper', 'matrix'); toast('Wake up…'); } },
  { id: 'disco', name: 'Disco', icon: '🪩', hint: 'Saturday night fever.', run: () => fx('egg-disco', 10000) },
  { id: 'barrel', name: 'Barrel roll', icon: '🌀', hint: 'Do a…', run: () => fx('egg-roll', 1200) },
  { id: 'gravity', name: 'Gravity', icon: '🍎', hint: 'Newton was right.', run: () => fx('egg-drop', 2600) },
  { id: 'midnight', name: 'Midnight', icon: '🌙', hint: 'Type the witching hour.', run: () => { pickTheme(prefs.mode === 'light' ? prefs.darkTheme : prefs.theme); fx('egg-night', 6000); } },
] as const;
const WORDS: Record<string, string> = { yeehaw: 'yeehaw', matrix: 'matrix', disco: 'disco', 'do a barrel roll': 'barrel', gravity: 'gravity', midnight: 'midnight' };
const KONAMI = 'ArrowUp ArrowUp ArrowDown ArrowDown ArrowLeft ArrowRight ArrowLeft ArrowRight b a';

function unlock(id: string) {
  const s = SECRETS.find((x) => x.id === id); if (!s) return;
  if (!prefs.secretsFound.includes(id)) { setPref('secretsFound', [...prefs.secretsFound, id]); toast(`Secret found: ${s.name} ${s.icon}`); }
  s.run();
}

export function startSecrets() {
  let buf = ''; let keys: string[] = [];
  addEventListener('keydown', (e) => {
    if (!prefs.secrets) return;
    keys = [...keys, e.key].slice(-10);
    if (keys.join(' ') === KONAMI) { keys = []; unlock('konami'); return; }
    if (e.key.length !== 1) return;
    buf = (buf + e.key.toLowerCase()).slice(-24);
    for (const [w, id] of Object.entries(WORDS)) if (buf.endsWith(w)) { buf = ''; setTimeout(() => unlock(id), 50); }
  }, true);
}
