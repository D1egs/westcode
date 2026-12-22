// Your OllieCode account (Supabase): the panel itself is the original
// public/account/account.js; this keeps the sidebar in step with it and asks
// it for your preferences when a new chat starts.
import { createStore } from 'solid-js/store';

export type Mine = { username?: string; avatar_url?: string | null; call_me?: string | null; name: string; bio: string; links: string[]; is_public: boolean; changed: string | null; email: string; twoStep: boolean };
type Me = Mine | null;
const [account, setAccount] = createStore<{ me: Me }>({ me: null });
export { account };

import { invoke } from '@tauri-apps/api/core';
import { createSignal } from 'solid-js';
const [offline, setOffline] = createSignal(localStorage.getItem('oc:offline') === '1');
export { offline };
/** switch between Offline (no account) and Online; reloads so the account side starts or stops */
export async function setMode(m: 'online' | 'offline') { await invoke('set_app_mode', { mode: m }).catch(() => {}); localStorage.setItem('oc:offline', m === 'offline' ? '1' : '0'); location.reload(); }
export async function loadAccount() {
  const m = await invoke<string>('app_mode').catch(() => 'online');
  setOffline(m === 'offline'); localStorage.setItem('oc:offline', m === 'offline' ? '1' : '0');
  if (m === 'offline') return;
  addEventListener('ocm:account', (e) => setAccount('me', (e as CustomEvent).detail ?? null));
  await newerSession();
  const css = document.createElement('link');
  css.rel = 'stylesheet'; css.href = '/account/account.css';
  document.head.append(css);
  const js = document.createElement('script');
  js.src = '/account/account.js';
  document.body.append(js);
}

/** after an update the web view may hold an older sign-in than the app's own copy: the newer one wins */
async function newerSession() {
  const SK = 'ocm:session';
  const text = await invoke<string | null>('session_read').catch(() => null); if (!text) return;
  try {
    const kept = JSON.parse(text), at = +(localStorage.getItem(SK + ':at') || 0);
    if (!(kept.at > at)) return;
    kept.out ? localStorage.removeItem(SK) : localStorage.setItem(SK, JSON.stringify(kept));
    localStorage.setItem(SK + ':at', String(kept.at));
  } catch { /* unreadable: the web view's own copy stays */ }
}
type Acct = { open: (tab?: string) => void; signOut: () => Promise<void>; saveProfile: (p: Record<string, unknown>) => Promise<void>; savePicture: (b: Blob | null) => Promise<void>; deleteAccount: (username: string) => Promise<void> };
export const acct = () => (window as any).OllieCodeAccount as Acct | undefined;

type Bridge = { rpc: <T>(fn: string, body: Record<string, unknown>) => Promise<T>; token: () => Promise<string | null>; uid: () => string | null; url: string; key: string };
/** the signed-in account's line to the server, or null while signed out or offline */
export const bridge = (): Bridge | null => { const b = (window as any).OllieCodeAccount as Bridge | undefined; return b?.uid?.() ? b : null; };

/** "Call me…, custom instructions and memories, for the first message of a chat */
export async function preamble(): Promise<string> {
  try { return (await (window as any).OllieCodeAccount?.preamble?.()) || ''; } catch { return ''; }
}
