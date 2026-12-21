// Preferences: stored locally, applied as CSS variables the moment they change.
import { createStore } from 'solid-js/store';
import { createEffect, createSignal } from 'solid-js';
import { invoke } from '@tauri-apps/api/core';
import '@fontsource-variable/inter';
import '@fontsource-variable/geist';
import '@fontsource-variable/source-serif-4';
import '@fontsource-variable/source-serif-4/wght-italic.css';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource/rye';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/outfit';
import '@fontsource-variable/dm-sans';
import '@fontsource-variable/manrope';
import '@fontsource-variable/figtree';
import '@fontsource-variable/space-grotesk';
import '@fontsource-variable/work-sans';
import '@fontsource-variable/nunito';
import '@fontsource-variable/lora';
import '@fontsource-variable/merriweather';
import '@fontsource-variable/newsreader';
import '@fontsource-variable/literata';
import '@fontsource-variable/fraunces';
import '@fontsource-variable/eb-garamond';
import '@fontsource-variable/crimson-pro';
import '@fontsource-variable/fira-code';
import '@fontsource-variable/source-code-pro';
import '@fontsource-variable/geist-mono';
import '@fontsource-variable/martian-mono';
import '@fontsource/ibm-plex-sans';
import '@fontsource/ibm-plex-mono';
import '@fontsource/space-mono';
import '@fontsource/press-start-2p';

export type Theme = {
  id: string;
  name: string;
  note: string;
  light?: boolean;
  /** layout style: shapes, spacing, fonts and chrome, not just colour */
  look?: string;
  /** a fully designed seasonal theme: palette, fonts, wallpaper, icons, decorations */
  special?: boolean;
  /** second accent, used by wallpapers */
  b?: string;
  c: { bg: string; panel: string; raised: string; hover: string; line: string; text: string; dim: string; faint: string; accent: string; onAccent: string; code: string; ok: string; bad: string };
};

const BASE: Theme[] = [
  { id: 'ayu-mirage', look: 'editor', name: 'Ayu Mirage', note: '',
    c: { bg: '#1f2430', panel: '#191e2a', raised: '#282e3b', hover: '#323949', line: '#33394a', text: '#cbccc6', dim: '#8a9199', faint: '#5c6773', accent: '#ffcc66', onAccent: '#0b0e14', code: '#171b24', ok: '#bae67e', bad: '#ff3333' } },
  { id: 'night-owl', look: 'editor', name: 'Night Owl', note: '',
    c: { bg: '#011627', panel: '#01111d', raised: '#0b2942', hover: '#13304c', line: '#1d3b53', text: '#d6deeb', dim: '#7e8fa4', faint: '#4b6479', accent: '#82aaff', onAccent: '#011627', code: '#010e18', ok: '#22da6e', bad: '#ef5350' } },
  { id: 'kanagawa', look: 'soft', name: 'Kanagawa', note: '',
    c: { bg: '#1f1f28', panel: '#16161d', raised: '#2a2a37', hover: '#363646', line: '#363646', text: '#dcd7ba', dim: '#9e9a8a', faint: '#727169', accent: '#ffa066', onAccent: '#16161d', code: '#16161d', ok: '#98bb6c', bad: '#e46876' } },
  { id: 'everforest', look: 'boxed', name: 'Everforest', note: '',
    c: { bg: '#2d353b', panel: '#272e33', raised: '#343f44', hover: '#3d484d', line: '#475258', text: '#d3c6aa', dim: '#9da9a0', faint: '#7a8478', accent: '#a7c080', onAccent: '#272e33', code: '#232a2e', ok: '#a7c080', bad: '#e67e80' } },
  { id: 'turquoise-trail', look: 'western', name: 'Turquoise Trail', note: '',
    c: { bg: '#1d2427', panel: '#172024', raised: '#26343a', hover: '#2e4047', line: '#34474f', text: '#ece3cf', dim: '#a9b5ae', faint: '#6f7f7b', accent: '#3fa7a0', onAccent: '#0c1a1a', code: '#131c1f', ok: '#9cc27a', bad: '#d46a4f' } },
  { id: 'adobe-blush', look: 'western', name: 'Adobe Blush', note: '', light: true,
    c: { bg: '#f5e9dc', panel: '#efdcc8', raised: '#fbf4ea', hover: '#ebd5bd', line: '#dcc2a5', text: '#3b2a20', dim: '#6e5544', faint: '#9a8070', accent: '#b4532a', onAccent: '#ffffff', code: '#efe2d2', ok: '#4f7a3a', bad: '#a63a2a' } },
  { id: 'oat-milk', look: 'default', name: 'Oat Milk', note: '', light: true,
    c: { bg: '#f4f1ea', panel: '#ebe6dc', raised: '#fffdf8', hover: '#e4dfd3', line: '#d9d3c5', text: '#2a2824', dim: '#5f5a50', faint: '#8d877a', accent: '#4a6b5a', onAccent: '#ffffff', code: '#ece8de', ok: '#3d7a4f', bad: '#b13e32' } },
  { id: 'synth-night', look: 'default', name: 'Synth Night', note: '',
    c: { bg: '#1a0b2e', panel: '#140823', raised: '#241242', hover: '#2f1857', line: '#3d2070', text: '#f3e8ff', dim: '#b79ad6', faint: '#7b5ea0', accent: '#ff2a9d', onAccent: '#1a0b2e', code: '#12061f', ok: '#39ff9c', bad: '#ff4d6d' } },
  { id: 'amber-crt', look: 'terminal', name: 'Amber CRT', note: '',
    c: { bg: '#0c0800', panel: '#080600', raised: '#171102', hover: '#211904', line: '#2e2206', text: '#ffcc66', dim: '#c08f2e', faint: '#7a5a1c', accent: '#ffb000', onAccent: '#0c0800', code: '#070500', ok: '#b5d66a', bad: '#ff5c3a' } },
  { id: 'glacier', look: 'soft', name: 'Glacier', note: '',
    c: { bg: '#0f1a24', panel: '#0b141c', raised: '#17283a', hover: '#1f3449', line: '#22384d', text: '#e4f0fa', dim: '#9ab3c7', faint: '#5f7a90', accent: '#6ec8ff', onAccent: '#0b141c', code: '#0a121a', ok: '#7fd6a4', bad: '#ff7a8a' } },
  { id: 'xmas', look: 'soft', name: 'Christmas', note: 'Snowfall and warm lights', special: true, b: '#ffd27a',
    c: { bg: '#10201a', panel: '#0c1813', raised: '#183026', hover: '#1f3a2e', line: '#24412f', text: '#f4efe6', dim: '#b9c7b7', faint: '#7a8d7c', accent: '#d9433b', onAccent: '#ffffff', code: '#0a140f', ok: '#7cc489', bad: '#ff6b5e' } },
  { id: 'halloween', look: 'default', name: 'Halloween', note: 'Fog, bats and pumpkin glow', special: true, b: '#8a4dff',
    c: { bg: '#16111c', panel: '#110d16', raised: '#231a2c', hover: '#2b2036', line: '#33263f', text: '#f1e6d8', dim: '#bba9c0', faint: '#7f6d86', accent: '#ff7a1a', onAccent: '#1a0f05', code: '#0e0a12', ok: '#9ccf5a', bad: '#ff5470' } },
  { id: 'summer', look: 'soft', name: 'Summer', note: 'Sun glare and slow waves', special: true, light: true, b: '#2bb3c9',
    c: { bg: '#fff8ec', panel: '#fdf0db', raised: '#ffffff', hover: '#fbe7c6', line: '#f1dcb8', text: '#2b2118', dim: '#6d5a45', faint: '#a38c72', accent: '#f0642e', onAccent: '#ffffff', code: '#fff3e0', ok: '#2f9e6e', bad: '#d9453b' } },
  { id: 'sakura-bloom', look: 'soft', name: 'Sakura', note: 'Falling petals, soft pink', special: true, light: true, b: '#f7a8c0',
    c: { bg: '#fff5f7', panel: '#fdeef2', raised: '#ffffff', hover: '#fbe1e8', line: '#f3d3dc', text: '#3a2630', dim: '#7d5d6b', faint: '#b096a2', accent: '#d4507b', onAccent: '#ffffff', code: '#fdf0f3', ok: '#5aa47a', bad: '#d84a5a' } },
  { id: 'westcode', look: 'western', name: 'WestCode', note: '',
    c: { bg: '#211812', panel: '#1a130e', raised: '#2e2219', hover: '#36281d', line: '#3d2e22', text: '#f1e3c8', dim: '#bfa98a', faint: '#86735d', accent: '#c47d3e', onAccent: '#ffffff', code: '#170f0a', ok: '#9bb06a', bad: '#d9614a' } },
  { id: 'olliecode', look: 'default', name: 'Graphite Clay', note: '',
    c: { bg: '#1a1a19', panel: '#141413', raised: '#262624', hover: '#2c2c2a', line: '#31312e', text: '#ececea', dim: '#a3a39e', faint: '#6f6f6a', accent: '#d97757', onAccent: '#ffffff', code: '#121211', ok: '#7fb069', bad: '#e26d5a' } },
  { id: 'claude', look: 'default', name: 'Claude Code', note: '',
    c: { bg: '#262624', panel: '#1f1e1d', raised: '#30302e', hover: '#3a3936', line: '#3d3c39', text: '#f5f4ed', dim: '#b7b5a9', faint: '#85837a', accent: '#d97757', onAccent: '#ffffff', code: '#1f1e1d', ok: '#8bb174', bad: '#e5735f' } },
  { id: 'codex', look: 'soft', name: 'Codex', note: 'The Codex desktop colours',
    c: { bg: '#181818', panel: '#141414', raised: '#262626', hover: '#2e2e2e', line: '#2c2c2c', text: '#f0f0f0', dim: '#a3a3a3', faint: '#6e6e6e', accent: '#3f8cff', onAccent: '#ffffff', code: '#121212', ok: '#4fc27a', bad: '#ff6b5e' } },
  { id: 'vscode', look: 'editor', name: 'VS Code', note: '',
    c: { bg: '#1f1f1f', panel: '#181818', raised: '#313131', hover: '#2a2d2e', line: '#2b2b2b', text: '#cccccc', dim: '#9d9d9d', faint: '#6e6e6e', accent: '#0078d4', onAccent: '#ffffff', code: '#1a1a1a', ok: '#89d185', bad: '#f48771' } },
  { id: 'oled', look: 'minimal', name: 'OLED Black', note: '',
    c: { bg: '#000000', panel: '#000000', raised: '#121212', hover: '#1a1a1a', line: '#1f1f1f', text: '#f2f2f2', dim: '#9a9a9a', faint: '#5c5c5c', accent: '#ffffff', onAccent: '#000000', code: '#0a0a0a', ok: '#6fcf97', bad: '#ff6b6b' } },
  { id: 'claude-light', look: 'default', name: 'Claude Light', note: '', light: true,
    c: { bg: '#faf9f5', panel: '#f0eee6', raised: '#ffffff', hover: '#e8e6dc', line: '#e3e1d6', text: '#141413', dim: '#5e5d59', faint: '#8f8d85', accent: '#c96442', onAccent: '#ffffff', code: '#f5f3ec', ok: '#4d8a3a', bad: '#c0392b' } },
];

// the OllieCode collection comes from the Rust shell; the last copy is kept so the first frame is right
const cached = (): Theme[] => { try { return JSON.parse(localStorage.getItem('oc:themes') || '[]'); } catch { return []; } };
const userThemes = (): Theme[] => { try { return JSON.parse(localStorage.getItem('oc:user-themes') || '[]'); } catch { return []; } };
const [themeList, setThemeList] = createSignal<Theme[]>([...BASE, ...cached(), ...userThemes()]);
/** a theme the agent made: kept locally, listed with the rest */
export function addUserTheme(t: Theme) {
  const l = [...userThemes().filter((x) => x.id !== t.id), t];
  localStorage.setItem('oc:user-themes', JSON.stringify(l));
  setThemeList((cur) => [...cur.filter((x) => x.id !== t.id), t]);
}
export { themeList };
export async function loadThemes() {
  try {
    const more = await invoke<Theme[]>('themes');
    localStorage.setItem('oc:themes', JSON.stringify(more));
    setThemeList([...BASE, ...more, ...userThemes()]);
  } catch { /* keep the cached ones */ }
}

/** Backgrounds. WebGL scenes animate; CSS ones follow the cursor; all are off by default. */
export type Wallpaper = { id: string; name: string; note: string; kind: 'none' | 'css' | 'gl' | 'media'; cat: 'Calm' | 'Bold' | 'Space' | 'Western' | 'Light' | 'Yours' };
export const WALLPAPERS: Wallpaper[] = [
  { id: 'none', name: 'Solid', note: '', kind: 'none', cat: 'Light' },
  { id: 'custom', name: 'Your own', note: '', kind: 'media', cat: 'Yours' },
  { id: 'glow', name: 'Glow', note: '', kind: 'css', cat: 'Light' },
  { id: 'grain', name: 'Grain', note: '', kind: 'css', cat: 'Light' },
  { id: 'snow', name: 'Snowfall', note: '', kind: 'css', cat: 'Calm' },
  { id: 'fog', name: 'Haunted Fog', note: '', kind: 'css', cat: 'Bold' },
  { id: 'sunny', name: 'Sun & Waves', note: '', kind: 'css', cat: 'Light' },
  { id: 'petals', name: 'Petals', note: '', kind: 'css', cat: 'Calm' },
  { id: 'spot', name: 'Spotlight', note: '', kind: 'css', cat: 'Light' },
  { id: 'dots', name: 'Dot Field', note: '', kind: 'css', cat: 'Light' },
  { id: 'rings', name: 'Ripples', note: '', kind: 'css', cat: 'Light' },
  { id: 'beam', name: 'Lighthouse', note: '', kind: 'css', cat: 'Light' },
  { id: 'depth', name: 'Parallax', note: '', kind: 'css', cat: 'Light' },
  { id: 'blueprint', name: 'Blueprint', note: '', kind: 'css', cat: 'Light' },
  { id: 'rays', name: 'Sunburst', note: '', kind: 'css', cat: 'Light' },
  { id: 'scan', name: 'Scanlines', note: '', kind: 'css', cat: 'Light' },
  { id: 'embers', name: 'Embers', note: '', kind: 'gl', cat: 'Bold' },
  { id: 'moire', name: 'Moiré', note: '', kind: 'gl', cat: 'Bold' },
  { id: 'dustwind', name: 'Dust Wind', note: '', kind: 'gl', cat: 'Western' },
  { id: 'lissajous', name: 'Lissajous', note: '', kind: 'gl', cat: 'Space' },
  { id: 'matrix', name: 'Matrix Rain', note: '', kind: 'gl', cat: 'Bold' },
  { id: 'contour', name: 'Topography', note: '', kind: 'gl', cat: 'Calm' },
  { id: 'galaxy', name: 'Galaxy', note: '', kind: 'gl', cat: 'Space' },
  { id: 'fireflies', name: 'Fireflies', note: '', kind: 'gl', cat: 'Calm' },
  { id: 'neon', name: 'Neon Grid', note: '', kind: 'gl', cat: 'Bold' },
  { id: 'blobs', name: 'Lava Lamp', note: '', kind: 'gl', cat: 'Bold' },
  { id: 'curtains', name: 'Northern Lights', note: '', kind: 'gl', cat: 'Space' },
  { id: 'sweep', name: 'Lightfall', note: '', kind: 'gl', cat: 'Calm' },
  { id: 'mesh', name: 'Aura', note: '', kind: 'gl', cat: 'Calm' },
  { id: 'silk', name: 'Aurora Silk', note: '', kind: 'gl', cat: 'Calm' },
  { id: 'waves', name: 'Waveform', note: '', kind: 'gl', cat: 'Calm' },
  { id: 'topo', name: 'Topography', note: '', kind: 'gl', cat: 'Calm' },
  { id: 'clouds', name: 'Clouds', note: '', kind: 'gl', cat: 'Calm' },
  { id: 'liquid', name: 'Liquid', note: '', kind: 'gl', cat: 'Calm' },
  { id: 'caustic', name: 'Caustics', note: '', kind: 'gl', cat: 'Bold' },
  { id: 'chrome', name: 'Liquid Chrome', note: '', kind: 'gl', cat: 'Bold' },
  { id: 'prism', name: 'Prism', note: '', kind: 'gl', cat: 'Bold' },
  { id: 'plasma', name: 'Plasma', note: '', kind: 'gl', cat: 'Bold' },
  { id: 'voronoi', name: 'Cells', note: '', kind: 'gl', cat: 'Bold' },
  { id: 'synth', name: 'Synthwave', note: '', kind: 'gl', cat: 'Bold' },
  { id: 'rain', name: 'Code Rain', note: '', kind: 'gl', cat: 'Bold' },
  { id: 'horizon', name: 'Horizon', note: '', kind: 'gl', cat: 'Space' },
  { id: 'stars', name: 'Starfield', note: '', kind: 'gl', cat: 'Space' },
  { id: 'ink', name: 'Nebula Ink', note: '', kind: 'gl', cat: 'Space' },
  { id: 'aurora', name: 'Northern Lights', note: '', kind: 'gl', cat: 'Space' },
  { id: 'warp', name: 'Warp', note: '', kind: 'gl', cat: 'Space' },
  { id: 'dunes', name: 'Dunes', note: '', kind: 'gl', cat: 'Western' },
  { id: 'sunset', name: 'Mesa Sunset', note: '', kind: 'gl', cat: 'Western' },
  { id: 'canyon', name: 'Canyon', note: '', kind: 'gl', cat: 'Western' },
];

/** Whole-app looks. Each sets the shape tokens style.css reads, and style.css adds
 * the layout rules colour alone cannot do (status bar, boxed messages, prompt lines). */
export type Look = { id: string; name: string; note: string; r: [number, number, number, number]; bw: number; shadow: number; pad: number; font: string; mono?: boolean };
export const LOOKS: Look[] = [
  { id: 'default', name: 'Studio', note: '', r: [6, 8, 12, 16], bw: 1, shadow: 1, pad: 1, font: 'inter' },
  { id: 'editor', name: 'Editor', note: '', r: [2, 3, 4, 6], bw: 1, shadow: 0, pad: .85, font: 'system' },
  { id: 'minimal', name: 'Minimal', note: '', r: [4, 6, 8, 10], bw: 1, shadow: 0, pad: 1, font: 'geist' },
  { id: 'boxed', name: 'Boxed', note: '', r: [4, 6, 6, 8], bw: 1, shadow: .3, pad: 1, font: 'system' },
  { id: 'soft', name: 'Soft', note: '', r: [10, 14, 20, 28], bw: 0, shadow: 1.2, pad: 1.2, font: 'geist' },
  { id: 'terminal', name: 'Terminal', note: '', r: [0, 0, 2, 2], bw: 1, shadow: 0, pad: .9, font: 'mono', mono: true },
  { id: 'western', name: 'Western', note: '', r: [4, 6, 10, 14], bw: 1, shadow: 1, pad: 1, font: 'inter' },
];
export const lookOf = (id?: string) => LOOKS.find((l) => l.id === id) || LOOKS[0];

/** Each theme's fonts: interface, chat text and code. "Theme default" in Settings
 *  follows these; picking a theme resets all three to its own. */
type FontSet = { ui: string; read: string; mono: string; icons: string };
const LOOK_FONTS: Record<string, FontSet> = {
  default: { ui: 'inter', read: 'serif', mono: 'jetbrains', icons: 'lucide' },
  editor: { ui: 'system', read: 'system', mono: 'consolas', icons: 'codicons' },
  minimal: { ui: 'geist', read: 'geist', mono: 'geistmono', icons: 'heroicons' },
  boxed: { ui: 'plex', read: 'plex', mono: 'plexmono', icons: 'tabler' },
  soft: { ui: 'nunito', read: 'figtree', mono: 'fira', icons: 'ionicons' },
  terminal: { ui: 'mono', read: 'mono', mono: 'jetbrains', icons: 'feather' },
  western: { ui: 'inter', read: 'serif', mono: 'jetbrains', icons: 'remix' },
};
export const THEME_FONTS: Record<string, Partial<FontSet>> = {
  xmas: { ui: 'figtree', read: 'lora', mono: 'jetbrains', icons: 'tabler' }, halloween: { ui: 'grotesk', read: 'crimson', mono: 'spacemono', icons: 'remix' },
  summer: { ui: 'outfit', read: 'outfit', mono: 'fira', icons: 'ionicons' }, 'sakura-bloom': { ui: 'nunito', read: 'lora', mono: 'fira', icons: 'ionicons' },
  claude: { ui: 'dmsans', read: 'serif', mono: 'jetbrains', icons: 'lucide' }, 'claude-light': { ui: 'dmsans', read: 'serif', mono: 'jetbrains', icons: 'lucide' },
  codex: { ui: 'inter', read: 'inter', mono: 'geistmono', icons: 'heroicons' },
  vscode: { ui: 'system', read: 'system', mono: 'consolas', icons: 'codicons' }, 'vscode-light': { ui: 'system', read: 'system', mono: 'consolas', icons: 'codicons' },
  vercel: { ui: 'geist', read: 'geist', mono: 'geistmono', icons: 'heroicons' }, 'vercel-light': { ui: 'geist', read: 'geist', mono: 'geistmono', icons: 'heroicons' },
  'github-dark': { ui: 'system', read: 'system', mono: 'consolas', icons: 'bootstrap' }, 'github-light': { ui: 'system', read: 'system', mono: 'consolas', icons: 'bootstrap' },
  cursor: { ui: 'inter', read: 'inter', mono: 'jetbrains', icons: 'lucide' }, zed: { ui: 'plex', read: 'plex', mono: 'plexmono', icons: 'tabler' },
  warp: { ui: 'manrope', read: 'manrope', mono: 'fira', icons: 'remix' }, linear: { ui: 'inter', read: 'inter', mono: 'geistmono', icons: 'heroicons' },
  dracula: { ui: 'figtree', read: 'figtree', mono: 'fira', icons: 'tabler' }, nord: { ui: 'worksans', read: 'worksans', mono: 'sourcecode', icons: 'feather' },
  'tokyo-night': { ui: 'jakarta', read: 'jakarta', mono: 'jetbrains', icons: 'tabler' }, catppuccin: { ui: 'nunito', read: 'nunito', mono: 'fira', icons: 'ionicons' },
  'catppuccin-latte': { ui: 'nunito', read: 'nunito', mono: 'fira', icons: 'ionicons' }, gruvbox: { ui: 'plex', read: 'merriweather', mono: 'plexmono', icons: 'remix' },
  solarized: { ui: 'worksans', read: 'literata', mono: 'sourcecode', icons: 'material' }, 'one-dark': { ui: 'inter', read: 'inter', mono: 'fira', icons: 'codicons' },
  monokai: { ui: 'grotesk', read: 'dmsans', mono: 'spacemono', icons: 'remix' }, 'rose-pine': { ui: 'outfit', read: 'lora', mono: 'martian', icons: 'ionicons' },
  saloon: { ui: 'rye', read: 'garamond', mono: 'jetbrains', icons: 'remix' }, westcode: { ui: 'inter', read: 'fraunces', mono: 'jetbrains', icons: 'remix' },
  desert: { ui: 'grotesk', read: 'crimson', mono: 'spacemono', icons: 'remix' }, matrix: { ui: 'mono', read: 'mono', mono: 'jetbrains', icons: 'feather' },
  'amber-crt': { ui: 'mono', read: 'mono', mono: 'jetbrains', icons: 'feather' }, 'synth-night': { ui: 'outfit', read: 'outfit', mono: 'martian', icons: 'tabler' },
  sakura: { ui: 'nunito', read: 'lora', mono: 'fira', icons: 'ionicons' }, linen: { ui: 'worksans', read: 'newsreader', mono: 'plexmono', icons: 'feather' },
  'oat-milk': { ui: 'dmsans', read: 'literata', mono: 'jetbrains', icons: 'heroicons' }, oled: { ui: 'geist', read: 'geist', mono: 'geistmono', icons: 'heroicons' },
  kanagawa: { ui: 'jakarta', read: 'newsreader', mono: 'fira', icons: 'remix' }, everforest: { ui: 'figtree', read: 'figtree', mono: 'sourcecode', icons: 'material' },
};
export const themeIconPack = () => { const t = themeOf(prefs.theme); return fontsOf(t.id, t.look).icons; };
export const fontsOf = (themeId: string, look?: string): FontSet => ({ ...LOOK_FONTS.default, ...(LOOK_FONTS[look || 'default'] || {}), ...(THEME_FONTS[themeId] || {}) });

export const UI_FONTS = [
  { id: 'auto', name: 'Theme default', css: '' },
  { id: 'inter', name: 'Inter', css: "'Inter Variable', system-ui, sans-serif" },
  { id: 'geist', name: 'Geist', css: "'Geist Variable', system-ui, sans-serif" },
  { id: 'system', name: 'System (Segoe UI)', css: "system-ui, 'Segoe UI', sans-serif" },
  { id: 'jakarta', name: 'Plus Jakarta Sans', css: "'Plus Jakarta Sans Variable', sans-serif" },
  { id: 'outfit', name: 'Outfit', css: "'Outfit Variable', sans-serif" },
  { id: 'dmsans', name: 'DM Sans', css: "'DM Sans Variable', sans-serif" },
  { id: 'manrope', name: 'Manrope', css: "'Manrope Variable', sans-serif" },
  { id: 'figtree', name: 'Figtree', css: "'Figtree Variable', sans-serif" },
  { id: 'grotesk', name: 'Space Grotesk', css: "'Space Grotesk Variable', sans-serif" },
  { id: 'plex', name: 'IBM Plex Sans', css: "'IBM Plex Sans', sans-serif" },
  { id: 'worksans', name: 'Work Sans', css: "'Work Sans Variable', sans-serif" },
  { id: 'nunito', name: 'Nunito', css: "'Nunito Variable', sans-serif" },
  { id: 'mono', name: 'JetBrains Mono', css: "'JetBrains Mono Variable', monospace" },
  { id: 'pixel', name: 'Press Start 2P', css: "'Press Start 2P', monospace" },
  { id: 'rye', name: 'Rye (Western)', css: "'Rye', serif" },
];
export const READ_FONTS = [
  { id: 'auto', name: 'Theme default', css: '' },
  { id: 'serif', name: 'Source Serif 4', css: "'Source Serif 4 Variable', Georgia, serif" },
  { id: 'inter', name: 'Inter', css: "'Inter Variable', system-ui, sans-serif" },
  { id: 'geist', name: 'Geist', css: "'Geist Variable', system-ui, sans-serif" },
  { id: 'lora', name: 'Lora', css: "'Lora Variable', serif" },
  { id: 'merriweather', name: 'Merriweather', css: "'Merriweather Variable', serif" },
  { id: 'newsreader', name: 'Newsreader', css: "'Newsreader Variable', serif" },
  { id: 'literata', name: 'Literata', css: "'Literata Variable', serif" },
  { id: 'fraunces', name: 'Fraunces', css: "'Fraunces Variable', serif" },
  { id: 'garamond', name: 'EB Garamond', css: "'EB Garamond Variable', serif" },
  { id: 'crimson', name: 'Crimson Pro', css: "'Crimson Pro Variable', serif" },
  { id: 'dmsans', name: 'DM Sans', css: "'DM Sans Variable', sans-serif" },
  { id: 'figtree', name: 'Figtree', css: "'Figtree Variable', sans-serif" },
  { id: 'mono', name: 'JetBrains Mono', css: "'JetBrains Mono Variable', monospace" },
];
export const MONO_FONTS = [
  { id: 'auto', name: 'Theme default', css: '' },
  { id: 'jetbrains', name: 'JetBrains Mono', css: "'JetBrains Mono Variable', monospace" },
  { id: 'fira', name: 'Fira Code', css: "'Fira Code Variable', monospace" },
  { id: 'plexmono', name: 'IBM Plex Mono', css: "'IBM Plex Mono', monospace" },
  { id: 'sourcecode', name: 'Source Code Pro', css: "'Source Code Pro Variable', monospace" },
  { id: 'geistmono', name: 'Geist Mono', css: "'Geist Mono Variable', monospace" },
  { id: 'spacemono', name: 'Space Mono', css: "'Space Mono', monospace" },
  { id: 'martian', name: 'Martian Mono', css: "'Martian Mono Variable', monospace" },
  { id: 'consolas', name: 'Consolas', css: "Consolas, monospace" },
];

export type Prefs = {
  theme: string;
  uiFont: string;
  readFont: string;
  textSize: number;          // reply text size in px
  width: 'narrow' | 'normal' | 'wide';
  sendKey: 'enter' | 'ctrl-enter';
  showThinking: boolean;     // open thoughts by default
  showDiffs: boolean;        // show edit diffs under tool rows
  autoContinue: boolean;     // retry passing failures, nudge on when the model stops early
  compactTools: boolean;     // hide tool output until clicked
  motion: boolean;
  wallpaper: string;
  wallSpeed: number;         // 0 = still
  wallStrength: number;      // 0..1
  /** agent permissions: manual / edits / auto / bypass */
  permMode: 'manual' | 'edits' | 'auto' | 'bypass';
  /** Agent Team: pick a model per message */
  team: boolean;
  /** let WestCode think less on short questions; off = always the effort you set */
  autoEffort: boolean;
  /** compact a chat by itself when it is this full (percent); 0 = never */
  autoCompact: number;
  seats: { hard: string; ask: string; fix: string };
  sound: boolean;
  wallDim: number;           // 0..0.8 darkens the backdrop
  mediaBlur: number;         // px, your own image or video only
  glass: number;             // px frost behind panels when a wallpaper is on
  tint: number;              // 0.1..0.92 panel opacity over the wallpaper
  grainAmt: number;          // 0..0.12 film grain on top
  wallCursor: boolean;       // scenes follow the pointer
  quality: 'eco' | 'balanced' | 'sharp';
  fps: number;               // 30 / 60 / 120 / 0 = max
  autoUpdate: boolean;
  pauseUnfocused: boolean;
  lightweight: boolean;      // always still, no frost
  splash: boolean;           // hat splash at start
  showEmpty: boolean;        // list chats with no messages
  notify: boolean;           // Windows notification when a reply finishes in the background
  mode: 'dark' | 'light' | 'auto';
  accent: string; density: 'compact' | 'cozy' | 'roomy'; sidebarWidth: number; uiSize: number; bubbleStyle: 'auto' | 'filled' | 'outline' | 'none';
  darkTheme: string; lightTheme: string;
  profileName: string; callMe: string; work: string; personal: string;
  glassMode: 'off' | 'frost' | 'liquid' | 'harsh' | 'lens'; lgBlur: number; lgSat: number; lgSpec: number; lgRefract: number; lgTint: number;
  iconPack: string; iconStroke: number; iconSize: number;
  monoFont: string; ligatures: boolean; letterSpacing: number; lineHeight: number;
  fxMsg: boolean; fxRipple: boolean; fxGlow: boolean; fxSlide: boolean; fxShimmer: boolean; fxConfetti: boolean; fxParallax: boolean; fxTilt: boolean; fxIntensity: number;
  cursorTrail: 'off' | 'sparkle' | 'dust' | 'neon'; corners: number;
  secrets: boolean; secretsFound: string[]; appIcon: 'ascii' | 'classic' | 'themed';
};

const DEFAULTS: Prefs = {
  theme: 'oled', uiFont: 'auto', readFont: 'auto', textSize: 16, width: 'normal',
  sendKey: 'enter', showThinking: false, showDiffs: true, autoContinue: true, compactTools: false, motion: true, wallpaper: 'none', sound: false,
  wallSpeed: 1, wallStrength: 0.8, wallDim: 0.25, mediaBlur: 0, glass: 14, tint: 0.7, grainAmt: 0, wallCursor: true,
  quality: 'balanced', fps: 60, autoUpdate: true, pauseUnfocused: true, lightweight: false, splash: true, showEmpty: false, notify: true,
  accent: '', density: 'cozy', sidebarWidth: 278, uiSize: 14, bubbleStyle: 'auto',
  glassMode: 'off', lgBlur: 22, lgSat: 1.6, lgSpec: 0.7, lgRefract: 14, lgTint: 0.35,
  iconPack: 'auto', iconStroke: 1.75, iconSize: 16, monoFont: 'auto', ligatures: true, letterSpacing: 0, lineHeight: 1.6,
  fxMsg: true, fxRipple: false, fxGlow: false, fxSlide: true, fxShimmer: true, fxConfetti: false, fxParallax: false, fxTilt: false, fxIntensity: 1,
  cursorTrail: 'off', corners: 1, secrets: true, secretsFound: [], appIcon: 'themed',
  mode: 'dark', darkTheme: 'oled', lightTheme: 'desert', profileName: '', callMe: '', work: '', personal: '', permMode: 'manual', team: false, autoEffort: false, autoCompact: 0, seats: { hard: '', ask: '', fix: '' },
};

const load = (): Prefs => {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('oc:prefs') || '{}') }; } catch { return { ...DEFAULTS }; }
};

const [prefs, setPrefsRaw] = createStore<Prefs>(load());
// one time: wallpapers run at 60 fps by default
if (!localStorage.getItem('oc:fps120')) { localStorage.setItem('oc:fps120', '1'); if (prefs.fps === 30) { setPrefsRaw('fps', 60); localStorage.setItem('oc:prefs', JSON.stringify(prefs)); } }
// one time: move everyone to the new default look, OLED Black
if (!localStorage.getItem('oc:oled-default')) {
  localStorage.setItem('oc:oled-default', '1');
  if (prefs.theme === 'westcode' || prefs.darkTheme === 'westcode') { setPrefsRaw('theme', 'oled'); setPrefsRaw('darkTheme', 'oled'); localStorage.setItem('oc:prefs', JSON.stringify(prefs)); }
}
export { prefs };
export const setPref = <K extends keyof Prefs>(k: K, v: Prefs[K]) => {
  setPrefsRaw(k, v as any);
  localStorage.setItem('oc:prefs', JSON.stringify(prefs));
};
export const LOOK_KEYS: (keyof Prefs)[] = ['wallpaper', 'wallSpeed', 'wallStrength', 'wallDim', 'mediaBlur', 'glass', 'tint', 'grainAmt', 'wallCursor', 'quality', 'fps', 'pauseUnfocused', 'lightweight',
  'glassMode', 'lgBlur', 'lgSat', 'lgSpec', 'lgRefract', 'lgTint', 'iconPack', 'iconStroke', 'iconSize', 'monoFont', 'ligatures', 'letterSpacing', 'lineHeight',
  'fxMsg', 'fxRipple', 'fxGlow', 'fxSlide', 'fxShimmer', 'fxConfetti', 'fxParallax', 'fxTilt', 'fxIntensity', 'cursorTrail', 'corners'];
export const resetLooks = () => { for (const k of LOOK_KEYS) setPref(k, DEFAULTS[k] as any); };
export const resetPrefs = () => { setPrefsRaw({ ...DEFAULTS }); localStorage.removeItem('oc:prefs'); };

export const themeOf = (id: string) => themeList().find((t) => t.id === id) || BASE[0];

// ---- readability: every theme's text must stand out from its background ----
const rgbOf = (h: string): [number, number, number] | null => { const m = /^#?([0-9a-f]{6})$/i.exec(h.trim()); if (!m) return null; const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const lumOf = ([r, g, b]: number[]) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a: number[], b: number[]) => { const x = lumOf(a), y = lumOf(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const hexOf = (c: number[]) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
/** move a colour toward black or white (whichever the background is not) until it reads */
export function readable(fg: string, bg: string, min: number): string {
  const f = rgbOf(fg), g = rgbOf(bg);
  if (!f || !g || ratio(f, g) >= min) return fg;
  const to = lumOf(g) > 0.4 ? [0, 0, 0] : [255, 255, 255];
  for (let k = 0.05; k <= 1; k += 0.05) { const c = f.map((v, i) => v + (to[i] - v) * k); if (ratio(c, g) >= min) return hexOf(c); }
  return hexOf(to);
}

/** Writes the chosen look onto :root; runs again whenever a pref changes. */
export function applyPrefs() {
  createEffect(() => {
    const r = document.documentElement.style;
    let t = themeOf(prefs.theme);
    // themes are fixed up for contrast here, so no theme can be hard to read
    const bg = t.c.bg;
    // greys sit on menus and cards too, so they must read on every surface
    const over = (c: string, min: number) => [bg, t.c.panel, t.c.raised, t.c.hover].reduce((x, s) => readable(x, s, min), c);
    const fixed: Record<string, string> = { ...t.c,
      text: readable(t.c.text, bg, 9), dim: over(t.c.dim, 5), faint: over(t.c.faint, 4),
      accent: readable(t.c.accent, bg, 3.2), accentText: over(readable(t.c.accent, bg, 3.2), 4.6), onAccent: readable(t.c.onAccent ?? (t.c as any).on_accent ?? '#ffffff', readable(t.c.accent, bg, 3.2), 4.5),
    };
    t = { ...t, c: fixed as any };
    for (const [k, v] of Object.entries(t.c)) r.setProperty('--' + k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase()), v);
    document.documentElement.style.colorScheme = t.light ? 'light' : 'dark'; document.documentElement.dataset.scheme = t.light ? 'light' : 'dark';
    document.documentElement.dataset.theme = t.id;
    // remember the colours so index.html can paint the splash in this theme before any script loads
    try { localStorage.setItem('oc:boot-theme', JSON.stringify({ v: Object.fromEntries(Object.entries(t.c).map(([k, v]) => ['--' + k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase()), v])), light: !!t.light })); } catch { /* full storage */ }
    const lk = lookOf(t.look);
    document.documentElement.dataset.look = lk.id;
    const font = (id: string) => UI_FONTS.find((f) => f.id === id && f.css)?.css;
    const fs = fontsOf(t.id, lk.id);
    const readCss = (id: string) => READ_FONTS.find((f) => f.id === id && f.css)?.css || font(id);
    const monoCss = (id: string) => MONO_FONTS.find((f) => f.id === id && f.css)?.css;
    r.setProperty('--ui', font(prefs.uiFont) || font(fs.ui) || font(lk.font) || UI_FONTS[1].css);
    r.setProperty('--read', readCss(prefs.readFont) || readCss(fs.read) || READ_FONTS[1].css);
    r.setProperty('--mono', monoCss(prefs.monoFont) || monoCss(fs.mono) || MONO_FONTS[1].css);
    ['xs', 's', 'm', 'l'].forEach((k, i) => r.setProperty('--r-' + k, Math.round(lk.r[i] * prefs.corners) + 'px'));
    r.setProperty('--bw', lk.bw + 'px');
    r.setProperty('--sh', String(lk.shadow));
    r.setProperty('--pad', String(lk.pad));
    r.setProperty('--read-size', prefs.textSize + 'px');
    r.setProperty('--col', { narrow: '640px', normal: '760px', wide: '940px' }[prefs.width]);
    document.documentElement.dataset.motion = prefs.motion ? 'on' : 'off';
    document.documentElement.dataset.wall = prefs.wallpaper;
    const on = prefs.wallpaper !== 'none' && prefs.wallpaper !== 'glow' && prefs.wallpaper !== 'grain';
    document.documentElement.dataset.wallOn = on ? '1' : '';
    document.documentElement.dataset.lite = prefs.lightweight ? '1' : '';
    r.setProperty('--wall-dim', String(prefs.wallDim));
    r.setProperty('--media-blur', prefs.mediaBlur + 'px');
    r.setProperty('--glass', (prefs.lightweight ? 0 : prefs.glass) + 'px');
    r.setProperty('--tint', Math.round(prefs.tint * 100) + '%');
    r.setProperty('--grain', String(prefs.grainAmt));
    if (prefs.accent) { t = { ...t, c: { ...t.c, accent: prefs.accent } }; r.setProperty('--accent', prefs.accent); }
    r.setProperty('--side-w', prefs.sidebarWidth + 'px');
    const d = document.documentElement.dataset;
    d.lg = prefs.lightweight ? 'off' : prefs.glassMode;
    r.setProperty('--lg-blur', prefs.lgBlur + 'px'); r.setProperty('--lg-sat', String(prefs.lgSat));
    r.setProperty('--lg-spec', String(prefs.lgSpec)); r.setProperty('--lg-tint', Math.round(prefs.lgTint * 100) + '%');
    r.setProperty('--liga', prefs.ligatures ? 'normal' : 'none');
    r.setProperty('--ls', prefs.letterSpacing + 'em'); r.setProperty('--lh', String(prefs.lineHeight));
    r.setProperty('--fx', String(prefs.fxIntensity)); r.setProperty('--corner', String(prefs.corners));
    for (const k of ['fxMsg', 'fxRipple', 'fxGlow', 'fxSlide', 'fxShimmer', 'fxParallax', 'fxTilt'] as const) d[k] = prefs[k] && prefs.motion ? '1' : '';
    d.trail = prefs.motion ? prefs.cursorTrail : 'off';
    r.setProperty('--ui-size', prefs.uiSize + 'px');
    r.setProperty('--dens', String({ compact: .75, cozy: 1, roomy: 1.3 }[prefs.density]));
    document.documentElement.dataset.bubble = prefs.bubbleStyle;
    // the pet, the account panel and the wallpapers read the accent as "r g b"
    const n = parseInt(t.c.accent.slice(1), 16);
    r.setProperty('--ocm-accent', `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`);
    const m = parseInt(secondOf(t).slice(1), 16);
    r.setProperty('--link', linkOf(t));
    r.setProperty('--sel', `color-mix(in srgb, ${t.c.accent} 35%, transparent)`);
    r.setProperty('--warn', t.light ? '#9a6200' : '#e5b04a'); r.setProperty('--info', t.light ? '#1767c2' : '#6cb2ff');
    r.setProperty('--ok-strong', t.light ? '#1f883d' : '#238636');
    r.setProperty('--ocm-accent-2', `${(m >> 16) & 255} ${(m >> 8) & 255} ${m & 255}`);
    const k = parseInt(t.c.text.slice(1), 16);
    r.setProperty('--ocm-ink', `${(k >> 16) & 255} ${(k >> 8) & 255} ${k & 255}`);
  });
}

/** colour mode: remembers one dark and one light theme; Auto follows Windows */
const sysDark = matchMedia('(prefers-color-scheme: dark)');
export function setMode(m: Prefs['mode']) {
  setPref('mode', m);
  const dark = m === 'auto' ? sysDark.matches : m === 'dark';
  setPref('theme', dark ? prefs.darkTheme : prefs.lightTheme);
}
export function pickTheme(id: string) {
  const t = themeOf(id);
  setPref(t.light ? 'lightTheme' : 'darkTheme', id);
  if (prefs.mode !== 'auto') setPref('mode', t.light ? 'light' : 'dark');
  setPref('theme', id);
  // a theme brings its own fonts
  setPref('uiFont', 'auto'); setPref('readFont', 'auto'); setPref('monoFont', 'auto'); setPref('iconPack', 'auto');
  // seasonal themes bring their own wallpaper too
  const SEASON_WALL: Record<string, string> = { xmas: 'snow', halloween: 'fog', summer: 'sunny', 'sakura-bloom': 'petals' };
  if (SEASON_WALL[id]) setPref('wallpaper', SEASON_WALL[id]);
  else if (Object.values(SEASON_WALL).includes(prefs.wallpaper)) setPref('wallpaper', 'none');
}
sysDark.addEventListener('change', () => { if (prefs.mode === 'auto') setMode('auto'); });

/** the theme's second wallpaper colour: its own, or the accent turned 40 degrees (grey accents get a cool blue-grey) */
export function secondOf(t: Theme): string {
  if (t.b) return t.b;
  const n = parseInt(t.c.accent.slice(1), 16);
  let r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (d < 0.08) return t.light ? '#8a94a6' : '#5b6578';
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 40 + 360) % 360; const s = d / (1 - Math.abs(2 * l - 1));
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [a, bb, cc] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  const hx = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return '#' + hx(a) + hx(bb) + hx(cc);
}
/** a link colour readable on the background */
export function linkOf(t: Theme): string {
  const grey = (() => { const n = parseInt(t.c.accent.slice(1), 16); const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255; return Math.max(r, g, b) - Math.min(r, g, b) < 20; })();
  if (grey) return t.light ? '#0969da' : '#7fb0ff';
  return `color-mix(in srgb, ${t.c.accent} 75%, ${t.c.text})`;
}
