// Engine download progress (first launch) and app updates from GitHub releases.
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { createSignal } from 'solid-js';
import { prefs } from './prefs';
import { toast } from './ui';

export type Update = { version: string; current: string; url: string; notes: string; size: number };
const [update, setUpdate] = createSignal<Update | null>(null);
const [updating, setUpdating] = createSignal<number | null>(null); // percent while downloading
const [checked, setChecked] = createSignal<string>('');
export { update, updating, checked };

const TRIED = 'oc:update-tried';
const mb = (n: number) => (n / 1048576).toFixed(0);

/** a small card while the engine downloads on first launch */
function engineCard() {
  let el: HTMLDivElement | null = null;
  listen<[number, number]>('engine:progress', ({ payload: [got, total] }) => {
    if (!el) {
      el = document.createElement('div');
      el.className = 'engine-card';
      document.body.append(el);
    }
    if (total === 0 && got === 1) { el.innerHTML = '<b>Setting up WestCode</b><span>Unpacking the engine…</span><i><u style="width:100%"></u></i>'; setTimeout(() => el?.remove(), 4000); return; }
    const p = total ? Math.round((100 * got) / total) : 0;
    el.innerHTML = `<b>Setting up WestCode</b><span>Downloading the engine, one time only · ${mb(got)}${total ? ' / ' + mb(total) : ''} MB</span><i><u style="width:${p}%"></u></i>`;
  });
}

export async function checkUpdate(manual = false) {
  try {
    const u = await invoke<Update | null>('update_check');
    setUpdate(u); setChecked(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    if (!u) { if (manual) toast('WestCode is up to date'); return; }
    // one automatic try per version: an update that did not take must never close WestCode again and again
    if (prefs.autoUpdate && !manual && localStorage.getItem(TRIED) !== u.version) { localStorage.setItem(TRIED, u.version); installUpdate(); }
    else toast(`WestCode ${u.version} is available. Settings → General to update.`);
  } catch (e) { if (manual) toast(`Couldn't check for updates: ${e}`); }
}

export async function installUpdate() {
  const u = update(); if (!u || updating() != null) return;
  setUpdating(0);
  toast(`Updating to WestCode ${u.version}…`);
  const off = await listen<[number, number]>('update:progress', ({ payload: [g, t] }) => setUpdating(t ? Math.round((100 * g) / t) : 0));
  try { await invoke('update_install', { url: u.url }); }
  catch (e) {
    setUpdating(null);
    const missing = /\b404\b|not found/i.test(String(e));
    toast(missing ? `Couldn't download WestCode ${u.version}: the release file isn't available yet. Try again later.` : `Update to WestCode ${u.version} failed. Try again from Settings → General.`);
    console.warn('update failed', e);
    // the release may have been withdrawn: check again so a stale "available" banner goes away
    if (missing) setTimeout(() => checkUpdate(), 1500);
  }
  finally { off(); }
}

export function initUpdates() {
  engineCard();
  setTimeout(() => checkUpdate(), 8000);
  setInterval(() => checkUpdate(), 6 * 3600_000);
}
