// Files: the project tree beside the chat. Folders load as you open them,
// git status shows as M / A / ? badges, a file opens in a read-only preview.
import { createEffect, createMemo, createResource, createSignal, For, on, onCleanup, Show } from 'solid-js';
import { quiet } from './quiet';
import { createStore } from 'solid-js/store';
import { invoke } from '@tauri-apps/api/core';
import { ChevronRight, RefreshCw, X, AtSign, FolderSearch, Globe, ArrowLeft, FolderOpen, Folder } from 'lucide-solid';
import { state } from './store';
import { FileIcon } from './icons';
import { highlightLines, langOf } from './highlight';
import { openLightbox, preview, setPanel, toast } from './ui';

type Entry = { name: string; dir: boolean; size: number };
const join = (a: string, b: string) => (a ? a + '/' + b : b);
const kb = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`);

export default function FilesPanel() {
  const root = () => state.project || state.sessions.find((x) => x.id === state.active)?.location?.directory || '';
  const [dirs, setDirs] = createStore<Record<string, Entry[] | undefined>>({});
  const [open, setOpen] = createStore<Record<string, boolean>>({});
  const [q, setQ] = createSignal('');
  const [hits, setHits] = createSignal<string[]>([]);
  const [sel, setSel] = createSignal<string | null>(null);
  const [git, { refetch: regit }] = createResource(root, (r) => invoke<[string, string][]>('git_status', { root: r }).catch(() => [] as [string, string][]));
  const badges = createMemo(() => {
    const m = new Map<string, string>();
    for (const [c, p] of quiet(git) || []) {
      const code = c === '??' ? '?' : c.includes('A') ? 'A' : c.includes('D') ? 'D' : 'M';
      const path = p.replace(/^"|"$/g, '').split(' -> ').pop()!.replace(/\/$/, '');
      m.set(path, code);
      for (let i = path.lastIndexOf('/'); i > 0; i = path.lastIndexOf('/', i - 1)) if (!m.has(path.slice(0, i))) m.set(path.slice(0, i), '•');
    }
    return m;
  });
  const load = async (rel: string) => {
    try { setDirs(rel, await invoke<Entry[]>('list_dir', { root: root(), rel })); }
    catch (e) { setDirs(rel, []); toast(String(e)); }
  };
  const refresh = () => { for (const k of Object.keys(dirs)) setDirs(k, undefined); load(''); for (const k of Object.keys(open)) if (open[k]) load(k); regit(); };
  createEffect(on(root, (r) => { for (const k of Object.keys(dirs)) setDirs(k, undefined); setSel(null); if (r) load(''); }));
  const toggle = (rel: string) => { const n = !open[rel]; setOpen(rel, n); if (n && !dirs[rel]) load(rel); };

  let seq = 0;
  createEffect(on(q, (t) => {
    const n = ++seq;
    if (!t.trim()) { setHits([]); return; }
    setTimeout(async () => { if (n !== seq) return; const r = await invoke<string[]>('list_files', { root: root(), q: t }).catch(() => []); if (n === seq) setHits(r); }, 90);
  }));

  // live updates after the agent edits something
  const onDone = () => refresh();
  addEventListener('oc:files-changed', onDone);
  onCleanup(() => removeEventListener('oc:files-changed', onDone));

  const Row = (p: { rel: string; e: Entry; depth: number }) => {
    const path = join(p.rel, p.e.name);
    const b = () => badges().get(path);
    return (
      <>
        <button class="ft-row" classList={{ on: sel() === path, dir: p.e.dir }} style={{ '--d': p.depth }} title={path}
          onClick={() => (p.e.dir ? toggle(path) : setSel(path))}
          onDblClick={() => !p.e.dir && mention(path)}>
          <span class="ft-chev" classList={{ open: !!open[path], hide: !p.e.dir }}><ChevronRight size={13} /></span>
          <Show when={p.e.dir} fallback={<FileIcon name={p.e.name} size={14} />}><Show when={open[path]} fallback={<Folder size={14} />}><FolderOpen size={14} /></Show></Show>
          <span class="ft-name">{p.e.name}</span>
          <Show when={b()}><i class="ft-badge" data-b={b()}>{b()}</i></Show>
        </button>
        <Show when={p.e.dir && open[path]}>
          <Show when={dirs[path]} fallback={<div class="ft-row ft-load" style={{ '--d': p.depth + 1 }}><span class="spin" /></div>}>
            <For each={dirs[path]}>{(c) => <Row rel={path} e={c} depth={p.depth + 1} />}</For>
          </Show>
        </Show>
      </>
    );
  };

  const mention = (rel: string) => {
    dispatchEvent(new CustomEvent('oc:attach', { detail: { paths: [root().replace(/[\\/]$/, '') + '/' + rel], text: '@' + rel + ' ' } }));
  };

  return (
    <aside class="side-panel files-panel" aria-label="Files">
      <header class="sp-h">
        <b>Files</b><span class="sp-sub" title={root()}>{root().split(/[\\/]/).pop()}</span>
        <span class="sp-sp" />
        <button class="tb-btn" title="Refresh" aria-label="Refresh" onClick={refresh}><RefreshCw size={14} /></button>
        <button class="tb-btn" title="Close (Ctrl+Shift+E)" aria-label="Close" onClick={() => setPanel(null)}><X size={15} /></button>
      </header>
      <Show when={root()} fallback={<div class="empty-state"><FolderOpen size={22} /><b>No folder open</b><span>Open a project folder to browse its files.</span></div>}>
        <Show when={sel()} fallback={
          <>
            <div class="sp-search"><input class="inp" placeholder="Filter files" value={q()} onInput={(e) => setQ(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === 'Escape') setQ(''); if (e.key === 'Enter' && hits()[0]) setSel(hits()[0]); }} /></div>
            <div class="ft">
              <Show when={q().trim()} fallback={
                <Show when={dirs['']} fallback={<div class="ft-row ft-load"><span class="spin" /></div>}>
                  <For each={dirs['']} fallback={<div class="empty-state small">This folder is empty.</div>}>{(e) => <Row rel="" e={e} depth={0} />}</For>
                </Show>
              }>
                <For each={hits()} fallback={<div class="empty-state small">No file matches</div>}>{(h) => (
                  <button class="ft-row" style={{ '--d': 0 }} onClick={() => setSel(h)} title={h}>
                    <FileIcon name={h} size={14} /><span class="ft-name">{h.split('/').pop()}</span><small class="ft-dim">{h.split('/').slice(0, -1).join('/')}</small>
                  </button>
                )}</For>
              </Show>
            </div>
          </>
        }>
          {(rel) => <FilePreview root={root()} rel={rel()} onBack={() => setSel(null)} onMention={() => mention(rel())} />}
        </Show>
      </Show>
    </aside>
  );
}

function FilePreview(props: { root: string; rel: string; onBack: () => void; onMention: () => void }) {
  const abs = () => props.root.replace(/[\\/]$/, '') + '/' + props.rel;
  const [data] = createResource(abs, (p) => preview(p).catch((e) => ({ kind: 'error' as const, text: String(e), size: 0, truncated: false })));
  const lines = createMemo(() => { const d = quiet(data); if (!d || d.kind !== 'text') return []; return highlightLines((d.text || '').split('\n').slice(0, 5000), langOf(props.rel)); });
  const html = /\.html?$/i.test(props.rel);
  return (
    <div class="fp">
      <div class="fp-h">
        <button class="tb-btn" title="Back" aria-label="Back" onClick={props.onBack}><ArrowLeft size={15} /></button>
        <FileIcon name={props.rel} size={14} /><b title={props.rel}>{props.rel.split('/').pop()}</b>
        <span class="sp-sp" />
        <Show when={html}><button class="tb-btn" title="Preview page" aria-label="Preview page" onClick={() => { const d = quiet(data); if (d?.text) dispatchEvent(new CustomEvent('oc:artifact', { detail: { title: props.rel.split('/').pop(), html: d.text } })); }}><Globe size={14} /></button></Show>
        <button class="tb-btn" title="Mention in chat" aria-label="Mention in chat" onClick={props.onMention}><AtSign size={14} /></button>
        <button class="tb-btn" title="Show in Explorer" aria-label="Show in Explorer" onClick={() => invoke('reveal_file', { path: abs() }).catch((e) => toast(String(e)))}><FolderSearch size={14} /></button>
      </div>
      <Show when={quiet(data)} fallback={<div class="empty-state small"><span class="spin" /></div>}>{(d) => (
        <Show when={d().kind === 'text'} fallback={
          <Show when={d().kind === 'image'} fallback={<div class="empty-state small">{d().kind === 'binary' ? `Binary file · ${kb(d().size)}` : d().text}</div>}>
            <button class="fp-img" onClick={() => openLightbox([{ path: abs() }])}><img src={(d() as any).data} alt={props.rel} /></button>
            <div class="fp-meta">{kb(d().size)}</div>
          </Show>
        }>
          <pre class="fp-code hljs"><For each={lines()}>{(l, i) => <div class="fp-l"><span class="fp-n">{i() + 1}</span><span innerHTML={l || ' '} /></div>}</For></pre>
          <Show when={d().truncated}><div class="fp-meta">Showing the first 512 KB of {kb(d().size)}</div></Show>
        </Show>
      )}</Show>
    </div>
  );
}
