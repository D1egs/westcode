// Checkpoints: before each message the project is snapshotted (shadow git, Rust side).
// Each of your messages can roll every file back to how it was right before it.
import { invoke } from '@tauri-apps/api/core';
import { createSignal } from 'solid-js';

const KEY = 'oc:cp:';
const [ver, setVer] = createSignal(0);
const read = (sid: string): Record<string, string> => { try { return JSON.parse(localStorage.getItem(KEY + sid) || '{}'); } catch { return {}; } };

/** snapshot the folder; resolves to an id, or null if git is missing or it took too long */
// a whole user folder or drive root is too big to snapshot
const tooBig = (d: string) => /^[a-z]:[\\/]*$/i.test(d) || /^[a-z]:[\\/]users[\\/][^\\/]+[\\/]*$/i.test(d);
export const snapshot = (dir?: string) => !dir || tooBig(dir) ? Promise.resolve(null) :
  Promise.race([invoke<string>('cp_snapshot', { dir }).catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 6000))]);

export function remember(sid: string, msgId: string, cp: string | null) {
  if (!cp) return;
  const m = read(sid); m[msgId] = cp;
  localStorage.setItem(KEY + sid, JSON.stringify(m)); setVer(ver() + 1);
}
export const checkpointFor = (sid: string, msgId: string) => (ver(), read(sid)[msgId]);
export const restore = (dir: string, cp: string) => invoke<string>('cp_restore', { dir, id: cp });
