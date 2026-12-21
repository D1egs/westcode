// Small shared UI state: which side panel is open, overlays that cover native
// child webviews, image previews, and helpers to open things from anywhere.
import { createSignal } from 'solid-js';
import { invoke } from '@tauri-apps/api/core';

export type SidePanel = 'files' | 'browser' | 'launch' | 'side' | 'tasks' | 'summary' | 'agents' | null;
// the browser never reopens by itself at startup
export const [panel, setPanel] = createSignal<SidePanel>(((p) => (p === 'browser' ? null : p))(localStorage.getItem('oc:panel') as SidePanel) || null);
export const togglePanel = (p: Exclude<SidePanel, null>) => { const n = panel() === p ? null : p; setPanel(n); localStorage.setItem('oc:panel', n || ''); };

/** overlays drawn by the page; the native browser webview hides while any is up */
const [covers, setCovers] = createSignal(0);
export const covered = () => covers() > 0;
export const cover = () => { setCovers((n) => n + 1); let done = false; return () => { if (!done) { done = true; setCovers((n) => n - 1); } }; };

export const IMG_RE = /\.(png|jpe?g|gif|webp|svg|bmp|avif|ico)$/i;
export const isImage = (p: string) => IMG_RE.test(p.split('?')[0]);

type Preview = { kind: 'image' | 'text' | 'binary'; text?: string; data?: string; size: number; truncated: boolean };
const cache = new Map<string, Promise<Preview>>();
/** read-only file contents through the shell; images come back as data URLs (small LRU) */
export function preview(path: string): Promise<Preview> {
  const hit = cache.get(path);
  if (hit) { cache.delete(path); cache.set(path, hit); return hit; }
  const p = invoke<Preview>('read_preview', { path });
  cache.set(path, p); p.catch(() => cache.delete(path));
  while (cache.size > 30) cache.delete(cache.keys().next().value!);
  return p;
}

export type LbItem = { src?: string; path?: string; name?: string };
export const openLightbox = (items: LbItem[], index = 0) => dispatchEvent(new CustomEvent('oc:lightbox', { detail: { items, index } }));
export const openBrowser = (url: string) => dispatchEvent(new CustomEvent('oc:browse', { detail: url }));
/** true for messages that report something going wrong; they get the error style */
export const isErrorText = (t: string) => /\b(fail(ed|s)?|couldn[’']?t|could not|can[’']?t|cannot|error|not installed|unable|denied|broken|status code)\b/i.test(t);
export const toast = (t: string) => dispatchEvent(new CustomEvent('oc:toast', { detail: t }));
export const absPath = (root: string | undefined, p: string) => (/^([a-z]:[\\/]|[\\/]{2}|\/)/i.test(p) || !root ? p : root.replace(/[\\/]$/, '') + '/' + p.replace(/^\.[\\/]/, ''));

// bottom terminal panel
export const [termOpen, setTermOpen] = createSignal(localStorage.getItem('oc:term') === '1');
export const toggleTerm = () => { const v = !termOpen(); setTermOpen(v); localStorage.setItem('oc:term', v ? '1' : ''); };
