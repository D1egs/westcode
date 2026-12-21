// Ctrl+K: the command palette. Actions and settings, files in the project,
// chat titles instantly, and the text of every chat searched by the Rust shell.
// Start with ">" for actions only.
import { createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { invoke } from '@tauri-apps/api/core';
import { open, state, titleOf } from './store';
import { Icon } from './icons';

type Hit = { id: string; title: string; snippet: string; updated: number; title_hit: boolean; kind?: 'chat' | 'action' | 'file'; run?: () => void; hint?: string };
export type Action = { title: string; hint?: string; run: () => void };
let actions: () => Action[] = () => [];
/** the app registers its palette actions once */
export const setActions = (f: () => Action[]) => { actions = f; };

function Mark(props: { text: string; q: string }) {
  const parts = () => {
    const q = props.q.trim().toLowerCase();
    if (!q) return [props.text];
    const out: string[] = []; let rest = props.text;
    for (let i = rest.toLowerCase().indexOf(q); i >= 0 && out.length < 20; i = rest.toLowerCase().indexOf(q)) { out.push(rest.slice(0, i), rest.slice(i, i + q.length)); rest = rest.slice(i + q.length); }
    out.push(rest); return out;
  };
  return <For each={parts()}>{(p, i) => (i() % 2 ? <mark>{p}</mark> : p)}</For>;
}

export function Search(props: { onClose: () => void; initial?: string }) {
  const [q, setQ] = createSignal(props.initial || '');
  const [hits, setHits] = createSignal<Hit[]>([]);
  const [sel, setSel] = createSignal(0);
  const [busy, setBusy] = createSignal(false);
  let seq = 0, timer = 0;
  // titles first, instantly; the full-text pass follows a moment later
  const run = () => {
    clearTimeout(timer);
    const mine = ++seq;
    setBusy(false);
    const raw = q().trim().toLowerCase(), only = raw.startsWith('>'), term = raw.replace(/^>\s*/, '');
    const acts: Hit[] = actions().filter((a) => !term || a.title.toLowerCase().includes(term)).slice(0, only ? 40 : term ? 6 : 4)
      .map((a) => ({ id: 'act:' + a.title, title: a.title, snippet: '', updated: 0, title_hit: true, kind: 'action', run: a.run, hint: a.hint }));
    if (only) { setHits(acts); setSel(0); return; }
    const quick0 = state.sessions.filter((x) => !term || titleOf(x).toLowerCase().includes(term))
      .map((x) => ({ id: x.id, title: titleOf(x), snippet: '', updated: x.time.updated, title_hit: true })).slice(0, 40);
    const quick = [...acts, ...quick0];
    setHits(quick); setSel(0);
    if (term && state.project) invoke<string[]>('list_files', { root: state.project, q: term }).then((fs) => {
      if (q().trim().toLowerCase() !== raw) return;
      const files: Hit[] = fs.slice(0, 5).map((f) => ({ id: 'file:' + f, title: f.split('/').pop()!, snippet: f, updated: 0, title_hit: true, kind: 'file', run: () => dispatchEvent(new CustomEvent('oc:attach', { detail: { paths: [state.project.replace(/[\\/]$/, '') + '/' + f], text: '@' + f + ' ' } })), hint: 'Mention' }));
      setHits((h) => [...h.filter((x) => x.kind === 'action'), ...files, ...h.filter((x) => x.kind !== 'action' && x.kind !== 'file')]);
    }).catch(() => {});
    if (!term) return;
    timer = window.setTimeout(async () => {
      setBusy(true);
      const r = await invoke<Hit[]>('search_chats', { query: term }).catch(() => null);
      if (mine !== seq) return;
      setBusy(false);
      if (r) setHits((old) => [...old.filter((x) => x.kind === 'action' || x.kind === 'file'), ...quick0.filter(x => !r.some(h => h.id === x.id)), ...r.map((h) => ({ ...h, title: titleOf(state.sessions.find((x) => x.id === h.id) || ({ id: h.id, title: h.title } as any)) }))]);
    }, 160);
  };
  const go = (h?: Hit) => { if (!h) return; props.onClose(); if (h.run) h.run(); else open(h.id); };
  let list!: HTMLDivElement;
  const key = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') queueMicrotask(() => list?.querySelector('.on')?.scrollIntoView({block:'nearest'}));
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); props.onClose(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setSel(Math.min(hits().length - 1, sel() + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(Math.max(0, sel() - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); go(hits()[sel()]); }
  };
  onMount(run);
  onCleanup(() => { ++seq; clearTimeout(timer); });
  return (
    <div class="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) props.onClose(); }}>
      <div class="search" role="dialog" aria-label="Command palette">
        <div class="search-in">
          <Icon.search />
          <input placeholder="Search chats, files and actions" value={q()} onInput={(e) => { setQ(e.currentTarget.value); run(); }} onKeyDown={key} ref={(el) => queueMicrotask(() => el.focus())} />
          <Show when={busy()}><span class="spin" /></Show>
          <kbd>Esc</kbd>
        </div>
        <div class="search-l" ref={list}>
          <For each={hits()} fallback={<div class="empty">{q() ? 'Nothing found' : 'No chats yet'}</div>}>{(h, i) => (
            <><Show when={i() === 0 || (hits()[i() - 1].kind || 'chat') !== (h.kind || 'chat')}><div class="search-g">{h.kind === 'action' ? 'Actions' : h.kind === 'file' ? 'Files' : 'Chats'}</div></Show>
            <button classList={{ on: i() === sel(), [h.kind || 'chat']: true }} onMouseEnter={() => setSel(i())} onClick={() => go(h)}>
              <b><Mark text={h.title} q={q().replace(/^>\s*/, '')} /><Show when={h.hint}><kbd class="search-hint">{h.hint}</kbd></Show></b>
              <Show when={h.snippet}><span><Mark text={h.snippet} q={q()} /></span></Show>
            </button></>
          )}</For>
        </div>
        <div class="search-foot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>↵</kbd> open</span><span><kbd>&gt;</kbd> actions</span><span><kbd>Esc</kbd> close</span></div>
      </div>
    </div>
  );
}
