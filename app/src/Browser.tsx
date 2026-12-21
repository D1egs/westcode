// The built-in browser panel: tabs, address bar, back / forward / reload,
// open in the system browser. Each tab is a native child webview the shell
// places over the page area; it is plain web content (no app access, nothing
// injected). History is kept here from the URLs the pages report.
import { createEffect, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { createStore, produce } from 'solid-js/store';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { ArrowLeft, ArrowRight, RotateCw, ExternalLink, Plus, X, Globe } from 'lucide-solid';
import { covered, setPanel } from './ui';

type Tab = { id: string; url: string; title: string; loading: boolean; hist: string[]; at: number; made: boolean };
const [tabs, setTabs] = createStore<Tab[]>([]);
const [cur, setCur] = createSignal<string | null>(null);
let n = 0;

const normal = (raw: string) => {
  const t = raw.trim();
  if (!t) return '';
  if (/^https?:\/\//i.test(t)) return t;
  if (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(t)) return 'http://' + t;
  if (/^[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/.test(t)) return 'https://' + t;
  return 'https://duckduckgo.com/?q=' + encodeURIComponent(t);
};

/** open a URL: in the current tab, or a new one */
export function browse(url: string, newTab = true) {
  const u = normal(url);
  if (!u) return;
  if (!newTab && cur()) { navigate(cur()!, u); return; }
  const id = 't' + (++n) + Date.now().toString(36).slice(-4);
  setTabs(tabs.length, { id, url: u, title: u.replace(/^https?:\/\//, ''), loading: true, hist: [u], at: 0, made: false });
  setCur(id);
}
function navigate(id: string, u: string, push = true) {
  setTabs((t) => t.id === id, produce((t) => { if (push) { t.hist = [...t.hist.slice(0, t.at + 1), u]; t.at = t.hist.length - 1; } t.url = u; t.loading = true; }));
  const t = tabs.find((x) => x.id === id);
  if (t?.made) invoke('browser_open', { id, url: u, x: 0, y: 0, w: 1, h: 1 }).catch(() => {});
}

export default function BrowserPanel() {
  let host!: HTMLDivElement;
  const [addr, setAddr] = createSignal('');
  const tab = () => tabs.find((t) => t.id === cur());
  createEffect(() => setAddr(tab()?.url || ''));
  const rect = () => { const r = host.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };

  // create, place and show the current tab's webview; hide the others
  const sync = () => {
    if (!host) return;
    const show = !covered() && host.isConnected && host.offsetParent !== null;
    for (const t of tabs) {
      const mine = t.id === cur() && show;
      if (mine && !t.made) { setTabs((x) => x.id === t.id, 'made', true); invoke('browser_open', { id: t.id, url: t.url, ...rect() }).catch((e) => console.error(e)); }
      else if (t.made) { if (mine) invoke('browser_bounds', { id: t.id, ...rect() }).catch(() => {}); invoke('browser_show', { id: t.id, visible: mine }).catch(() => {}); }
    }
  };
  createEffect(() => { cur(); covered(); tabs.length; queueMicrotask(sync); });
  const ro = new ResizeObserver(() => sync());
  const unlisten: (() => void)[] = []; let gone = false;
  const keep = (u: () => void) => { if (gone) u(); else unlisten.push(u); };
  onCleanup(() => { gone = true; unlisten.forEach((u) => u()); });
  onMount(async () => {
    ro.observe(host); addEventListener('resize', sync);
    if (!tabs.length) browse('https://duckduckgo.com/');
    keep(await listen<{ id: string; url: string; loading: boolean }>('browser:page', (e) => {
      const { id, url, loading } = e.payload;
      setTabs((t) => t.id === id, produce((t) => {
        t.loading = loading;
        if (url && url !== t.url) { if (t.hist[t.at] !== url) { t.hist = [...t.hist.slice(0, t.at + 1), url]; t.at = t.hist.length - 1; } t.url = url; }
      }));
    }));
    keep(await listen<{ id: string; title: string }>('browser:title', (e) => setTabs((t) => t.id === e.payload.id, 'title', e.payload.title || 'Page')));
  });
  // the panel closing hides every webview (they keep their pages)
  onCleanup(() => { ro.disconnect(); removeEventListener('resize', sync); for (const t of tabs) if (t.made) invoke('browser_show', { id: t.id, visible: false }).catch(() => {}); });

  const step = (d: number) => {
    const t = tab(); if (!t) return;
    const at = t.at + d; if (at < 0 || at >= t.hist.length) return;
    setTabs((x) => x.id === t.id, 'at', at); navigate(t.id, t.hist[at], false);
  };
  const close = (id: string) => {
    const i = tabs.findIndex((t) => t.id === id);
    const t = tabs[i]; if (t?.made) invoke('browser_close', { id }).catch(() => {});
    setTabs((l) => l.filter((x) => x.id !== id));
    if (cur() === id) setCur(tabs[Math.min(i, tabs.length - 1)]?.id || null);
    if (!tabs.length) setPanel(null);
  };

  return (
    <aside class="side-panel browser-panel" aria-label="Browser">
      <div class="bp-tabs" role="tablist">
        <For each={tabs}>{(t) => (
          <div class="bp-tab" role="tab" aria-selected={t.id === cur()} classList={{ on: t.id === cur() }} onClick={() => setCur(t.id)} title={t.url}>
            <Show when={t.loading} fallback={<Globe size={12} />}><span class="spin xs" /></Show>
            <span>{t.title}</span>
            <button aria-label="Close tab" onClick={(e) => { e.stopPropagation(); close(t.id); }}><X size={12} /></button>
          </div>
        )}</For>
        <button class="tb-btn" title="New tab" aria-label="New tab" onClick={() => browse('https://duckduckgo.com/')}><Plus size={14} /></button>
        <span class="sp-sp" />
        <button class="tb-btn" title="Close browser" aria-label="Close browser" onClick={() => setPanel(null)}><X size={15} /></button>
      </div>
      <form class="bp-bar" onSubmit={(e) => { e.preventDefault(); const u = normal(addr()); if (u && cur()) navigate(cur()!, u); else browse(addr()); }}>
        <button type="button" class="tb-btn" aria-label="Back" title="Back" disabled={!tab() || tab()!.at <= 0} onClick={() => step(-1)}><ArrowLeft size={15} /></button>
        <button type="button" class="tb-btn" aria-label="Forward" title="Forward" disabled={!tab() || tab()!.at >= tab()!.hist.length - 1} onClick={() => step(1)}><ArrowRight size={15} /></button>
        <button type="button" class="tb-btn" aria-label="Reload" title="Reload" onClick={() => cur() && invoke('browser_reload', { id: cur() })}><RotateCw size={14} /></button>
        <input class="inp bp-addr" value={addr()} onInput={(e) => setAddr(e.currentTarget.value)} onFocus={(e) => e.currentTarget.select()} spellcheck={false} aria-label="Address" />
        <button type="button" class="tb-btn" aria-label="Open in system browser" title="Open in system browser" onClick={() => tab() && invoke('open_external', { url: tab()!.url })}><ExternalLink size={14} /></button>
      </form>
      <div class="bp-page" ref={host}>
        <Show when={covered()}><div class="empty-state small">Page hidden while a dialog is open</div></Show>
      </div>
    </aside>
  );
}
