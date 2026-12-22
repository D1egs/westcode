// Your OllieCode account (Supabase): the panel itself is the original
// public/account/account.js; this keeps the sidebar in step with it and asks
// it for your preferences when a new chat starts.
import { createStore } from 'solid-js/store';

type Me = { username?: string; avatar_url?: string | null; call_me?: string | null } | null;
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
  const css = document.createElement('link');
  css.rel = 'stylesheet'; css.href = '/account/account.css';
  document.head.append(css);
  const js = document.createElement('script');
  js.src = '/account/account.js';
  document.body.append(js);
}

type Bridge = { rpc: <T>(fn: string, body: Record<string, unknown>) => Promise<T>; token: () => Promise<string | null>; uid: () => string | null; url: string; key: string };
/** the signed-in account's line to the server, or null while signed out or offline */
export const bridge = (): Bridge | null => { const b = (window as any).OllieCodeAccount as Bridge | undefined; return b?.uid?.() ? b : null; };

/** "Call me…, custom instructions and memories, for the first message of a chat */
export async function preamble(): Promise<string> {
  try { return (await (window as any).OllieCodeAccount?.preamble?.()) || ''; } catch { return ''; }
}
