// Small agent widgets: queued messages above the composer, context meter, git branch.
import { createMemo, createResource, createSignal, For, onCleanup, Show } from 'solid-js';
import { state, currentModel } from './store';
import { Icon } from './icons';
import { listInbox, cancelInbox, inboxText, contextTokens, compact, gitBranches, type InboxItem } from './agentx';
import { latestTodos } from './feed';

export function Queue() {
  const [items, setItems] = createSignal<InboxItem[]>([]);
  const load = async () => { const sid = state.active; setItems(sid ? (await listInbox(sid)).filter((x) => inboxText(x)) : []); };
  // only worth asking while a turn runs (that's when messages queue up)
  const t = setInterval(() => { if (!document.hidden && state.active && (state.live[state.active] || items().length)) load(); }, 3000);
  load(); onCleanup(() => clearInterval(t));
  return (
    <Show when={items().length}>
      <div class="queue">
        <span class="q-h">Queued · {items().length}</span>
        <For each={items()}>{(x) => (
          <div class="q-i"><Icon.chat /><span>{inboxText(x)}</span>
            <button class="tb-btn" title="Remove from queue" onClick={async () => { await cancelInbox(state.active!, x.id).catch(() => {}); load(); }}><Icon.close /></button></div>
        )}</For>
      </div>
    </Show>
  );
}


export function ContextMeter() {
  const used = () => (state.active ? contextTokens(state.active) : 0);
  const limit = createMemo(() => {
    const m = currentModel();
    return state.models.find(x => x.providerID === m?.providerID && x.id === m?.id)?.limit?.context;
  });
  const p = () => Math.min(1, used() / (limit() || 128_000));
  const [open, setOpen] = createSignal(false);
  const close = () => setOpen(false);
  const escape = (e: KeyboardEvent) => {
    if (open() && e.key === 'Escape') { e.stopPropagation(); close(); }
  };
  addEventListener('click', close);
  document.addEventListener('keydown', escape, true);
  onCleanup(() => {
    removeEventListener('click', close);
    document.removeEventListener('keydown', escape, true);
  });
  const fmt = (n: number) => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(n));
  return (
    <Show when={state.active && used() > 0}>
      <div class="ctx-wrap">
        <button class="ctx" aria-expanded={open()} classList={{ warn: p() > 0.7 }} title="Estimated context usage" onClick={(e) => { e.stopPropagation(); setOpen(!open()); }}>
          <svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="8" /><circle cx="10" cy="10" r="8" class="v" style={{ 'stroke-dasharray': `${p() * 50.3} 50.3` }} /></svg>
          <span>≈{Math.round(p() * 100)}%</span>
        </button>
        <Show when={open()}>
          <div class="ctx-pop" onClick={(e) => e.stopPropagation()}>
            <div class="ctx-line"><span>Estimated context</span><b>{fmt(used())} / {fmt(limit() || 128_000)}</b></div>
            <div class="ctx-bar"><i style={{ width: `${p() * 100}%` }} /></div>
            <button class="ctx-compact" onClick={() => { setOpen(false); compact(state.active!); }}>Compact</button>
          </div>
        </Show>
      </div>
    </Show>
  );
}

export function GitBranch() {
  const dir = () => state.project || state.sessions.find((x) => x.id === state.active)?.location?.directory;
  const [b] = createResource(dir, async (d) => { const l = await gitBranches(d); const c = l.find((x: any) => x.current || x.head) || null; return c ? (c.name || c.branch) : null; });
  return <Show when={b()}><span class="sb-git"><Icon.code />{b()}</span></Show>;
}

/** the agent's current task list, pinned over the message box like Claude's */
export function PinnedTodos() {
  const [min, setMin] = createSignal(false);
  const items = createMemo(() => (state.active ? latestTodos(state.msgs[state.active] || []) : null));
  const open = () => { const l = items(); return !!l && l.length > 0 && l.some((t) => t.status !== 'completed'); };
  const done = () => (items() || []).filter((t) => t.status === 'completed').length;
  return (
    <Show when={open()}>
      <div class="todos pin" classList={{ min: min() }}>
        <div class="todos-h" onClick={() => setMin(!min())}><Icon.check /><b>Tasks</b><span>{done()}/{items()!.length} · {min() ? 'show all' : 'hide done'}</span></div>
        <For each={items()!}>{(t) => <div class="todo" data-s={t.status}><i />{t.text}</div>}</For>
      </div>
    </Show>
  );
}
