// The app icon: ASCII hat, the classic hat, or the ASCII hat in your theme's colours.
import { createEffect, on } from 'solid-js';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { prefs, themeOf } from './prefs';

export const APP_ICONS = [['themed', 'Theme colours'], ['ascii', 'ASCII hat'], ['classic', 'Classic hat']] as const;

const img = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

/** Draws the icon on a canvas: rounded tile in bg, hat in fg. */
export async function drawIcon(kind: string, size = 256): Promise<HTMLCanvasElement> {
  const t = themeOf(prefs.theme).c;
  const accent = prefs.accent || t.accent;
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d')!;
  const bg = kind === 'themed' ? t.panel : kind === 'classic' ? '#ffffff' : '#000000';
  const fg = kind === 'themed' ? accent : kind === 'classic' ? '#000000' : '#ffffff';
  g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, size, size, size * 0.225); g.fill();
  const m = await img(kind === 'classic' ? '/icons/classic.png' : '/icons/ascii-mask.png');
  const pad = kind === 'classic' ? 0.16 : 0.06;
  const tmp = document.createElement('canvas'); tmp.width = tmp.height = size; const h = tmp.getContext('2d')!;
  h.drawImage(m, size * pad, size * pad, size * (1 - 2 * pad), size * (1 - 2 * pad));
  h.globalCompositeOperation = 'source-in'; h.fillStyle = fg; h.fillRect(0, 0, size, size);
  g.drawImage(tmp, 0, 0);
  return c;
}

export function startAppIcon() {
  createEffect(on(() => [prefs.appIcon, prefs.theme, prefs.accent], async () => {
    document.documentElement.dataset.icon = prefs.appIcon;
    try {
      const c = await drawIcon(prefs.appIcon, 256);
      const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/png'));
      await getCurrentWindow().setIcon(new Uint8Array(await blob.arrayBuffer()));
      const link = (document.querySelector('link[rel=icon]') as HTMLLinkElement) || Object.assign(document.head.appendChild(document.createElement('link')), { rel: 'icon' });
      link.href = c.toDataURL();
    } catch (e) { console.warn('icon', e); }
  }));
}
