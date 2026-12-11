// Artifacts: pages the agent makes, kept per chat with versions, shown beside the chat.
import { createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { createStore } from 'solid-js/store';
import { invoke } from '@tauri-apps/api/core';
import { Icon } from './icons';
import { state } from './store';
import { themeOf, prefs } from './prefs';

export type Art = { title: string; html: string };
type Item = { key: string; title: string; versions: string[]; at: number };

const KEY = 'oc:artifacts';
const load = (): Record<string, Item[]> => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
const [lib, setLib] = createStore<Record<string, Item[]>>(load());
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(lib)); } catch { /* full: keep in memory */ } };

const [cur, setCur] = createSignal<{ sid: string; key: string; v: number } | null>(null);
const [full, setFull] = createSignal(false);
export const artifactOpen = () => !!cur();

const keyOf = (t: string) => t.trim().toLowerCase().replace(/\s+/g, '-') || 'artifact';

/** add a page to the active chat; the same title becomes a new version */
export function addArtifact(a: Art, sid = state.active || '_') {
  const key = keyOf(a.title);
  const list = lib[sid] || [];
  const i = list.findIndex((x) => x.key === key);
  if (i >= 0) {
    if (list[i].versions[list[i].versions.length - 1] !== a.html) setLib(sid, i, 'versions', (v) => [...v, a.html].slice(-20));
    setLib(sid, i, 'at', Date.now());
  } else setLib(sid, (l) => [...(l || []), { key, title: a.title, versions: [a.html], at: Date.now() }]);
  save();
  const it = lib[sid].find((x) => x.key === key)!;
  setCur({ sid, key, v: it.versions.length - 1 });
}
export const showArtifact = (a: Art | null) => (a ? addArtifact(a) : setCur(null));

// the frame starts in the theme's colours until the page paints its own
const themed = (html: string) => {
  const t = themeOf(prefs.theme);
  const css = `<style>:root{color-scheme:${t.light ? 'light' : 'dark'}}html{background:${t.c.bg};color:${t.c.text}}</style>`;
  return /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + css) : css + html;
};

export function ArtifactPanel() {
  const [view, setView] = createSignal<'preview' | 'code'>('preview');
  const [src, setSrc] = createSignal('');
  const [menu, setMenu] = createSignal(false);
  const [w, setW] = createSignal(+(localStorage.getItem('oc:art-w') || 0) || Math.round(innerWidth * 0.45));
  const item = createMemo(() => { const c = cur(); return c ? lib[c.sid]?.find((x) => x.key === c.key) : undefined; });
  const html = () => { const c = cur(), it = item(); return c && it ? it.versions[Math.min(c.v, it.versions.length - 1)] : ''; };
  const list = () => [...(lib[state.active || '_'] || [])].sort((a, b) => b.at - a.at);
  const render = async () => { const h = html(); if (!h) return; const id = crypto.randomUUID(); await invoke('set_artifact', { id, html: themed(h) }); setSrc(`http://artifact.localhost/${id}`); };
  const go = (d: number) => { const c = cur(), it = item(); if (c && it) { setCur({ ...c, v: Math.max(0, Math.min(it.versions.length - 1, c.v + d)) }); render(); } };
  const onArt = (e: Event) => { addArtifact((e as CustomEvent).detail as Art); setView('preview'); render(); };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && full()) setFull(false); };
  onMount(() => { addEventListener('oc:artifact', onArt); addEventListener('keydown', onKey); render(); });
  onCleanup(() => { removeEventListener('oc:artifact', onArt); removeEventListener('keydown', onKey); });
  const drag = (e: PointerEvent) => {
    const x0 = e.clientX, w0 = w();
    const mv = (m: PointerEvent) => setW(Math.min(innerWidth - 360, Math.max(320, w0 + (x0 - m.clientX))));
    const up = () => { removeEventListener('pointermove', mv); localStorage.setItem('oc:art-w', String(w())); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up, { once: true });
  };
  const pick = (x: Item) => { setCur({ sid: state.active || '_', key: x.key, v: x.versions.length - 1 }); setMenu(false); render(); };
  return (
    <Show when={item()}>{(it) => (
      <aside class="art" classList={{ full: full() }} style={{ width: full() ? undefined : w() + 'px' }}>
        <div class="art-grip" onPointerDown={drag} />
        <header class="art-h">
          <button class="art-title" onClick={() => setMenu(!menu())}><Icon.layers /><b>{it().title}</b><Show when={list().length > 1}><Icon.down /></Show></button>
          <Show when={it().versions.length > 1}>
            <span class="art-ver"><button class="tb-btn" onClick={() => go(-1)}><Icon.back /></button><span>v{cur()!.v + 1}</span><button class="tb-btn" onClick={() => go(1)}><Icon.fwd /></button></span>
          </Show>
          <div class="seg"><button classList={{ on: view() === 'preview' }} onClick={() => { setView('preview'); render(); }}>Preview</button><button classList={{ on: view() === 'code' }} onClick={() => setView('code')}>Code</button></div>
          <button class="tb-btn" title="Reload" onClick={render}><Icon.retry /></button>
          <button class="tb-btn" title="Copy" onClick={() => navigator.clipboard.writeText(html())}><Icon.copy /></button>
          <button class="tb-btn" title="Save" onClick={() => invoke('save_text', { name: it().title.replace(/[\\/:*?"<>|]+/g, ' ').trim() + '.html', text: html() })}><Icon.download /></button>
          <button class="tb-btn" title="Open in browser" onClick={() => invoke('open_artifact', { title: it().title, html: html() })}><Icon.ext /></button>
          <button class="tb-btn" title={full() ? 'Exit full screen' : 'Full screen'} onClick={() => setFull(!full())}>{full() ? <Icon.unfull /> : <Icon.full />}</button>
          <button class="tb-btn" title="Close" onClick={() => { setCur(null); setFull(false); }}><Icon.close /></button>
          <Show when={menu()}>
            <div class="art-menu" onMouseLeave={() => setMenu(false)}>
              <For each={list()}>{(x) => (
                <button classList={{ on: x.key === it().key }} onClick={() => pick(x)}>
                  <span>{x.title}</span><small>{x.versions.length > 1 ? `v${x.versions.length}` : ''}</small>
                </button>
              )}</For>
            </div>
          </Show>
        </header>
        <Show when={view() === 'preview'} fallback={<pre class="art-code">{html()}</pre>}>
          <iframe class="art-frame" src={src()} sandbox="allow-scripts allow-forms allow-modals allow-popups" title={it().title} />
        </Show>
      </aside>
    )}</Show>
  );
}

/** reopens this chat's newest artifact */
export function ArtifactsButton() {
  const list = () => lib[state.active || '_'] || [];
  return (
    <Show when={list().length && !cur()}>
      <button class="tb-btn" title="Artifacts" onClick={() => { const x = [...list()].sort((a, b) => b.at - a.at)[0]; setCur({ sid: state.active || '_', key: x.key, v: x.versions.length - 1 }); }}><Icon.layers /></button>
    </Show>
  );
}

/** html/svg blocks in a finished reply open on their own */
export function autoOpen(text: string) {
  const m = [...text.matchAll(/```(html|svg)\s*\n([\s\S]*?)```/g)].pop();
  if (!m || m[2].length < 200) return;
  const html = m[1] === 'svg' ? `<!doctype html><body style="margin:0;display:grid;place-items:center;min-height:100vh">${m[2]}</body>` : m[2];
  const title = /<title>([^<]*)<\/title>/i.exec(html)?.[1] || 'Page';
  dispatchEvent(new CustomEvent('oc:artifact', { detail: { title, html } }));
}
