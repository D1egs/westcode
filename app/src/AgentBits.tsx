// Small agent widgets: queued messages above the composer, context meter, git branch.
import { createResource, createSignal, For, onCleanup, Show } from 'solid-js';
import { quiet } from './quiet';
import { state } from './store';
import { Icon } from './icons';
import { listInbox, cancelInbox, inboxText, gitBranches, type InboxItem } from './agentx';
import { deliver } from './harness';

export function Queue() {
  const [items, setItems] = createSignal<InboxItem[]>([]);
  const load = async () => { const sid = state.active; setItems(sid ? (await listInbox(sid)).filter((x) => inboxText(x) && (x.item?.type || x.type) !== 'synthetic' && !/^User requested that active blocking work/.test(inboxText(x))) : []); };
  // only worth asking while a turn runs (that's when messages queue up)
  const t = setInterval(() => { if (!document.hidden && state.active && state.live[state.active]) load(); else if (items().length) load(); }, 6000);
  const onEnq = () => load(); addEventListener('oc:inbox', onEnq);
  load(); onCleanup(() => { clearInterval(t); removeEventListener('oc:inbox', onEnq); });
  return (
    <Show when={items().length}>
      <div class="queue">
        <span class="q-h">Waiting · {items().length}</span>
        <For each={items()}>{(x) => (
          <div class="q-i"><Icon.chat /><span>{inboxText(x)}</span>
            <button class="q-when" title="Choose when the agent reads this" onClick={async () => { await deliver(state.active!, x.id, x.delivery === 'queue' ? 'steer' : 'queue').catch(() => {}); load(); }}>{x.delivery === 'queue' ? 'After this turn' : 'Next step'}</button>
            <button class="tb-btn" title="Remove from queue" onClick={async () => { await cancelInbox(state.active!, x.id).catch(() => {}); load(); }}><Icon.close /></button></div>
        )}</For>
      </div>
    </Show>
  );
}

export function GitBranch() {
  const dir = () => state.project || state.sessions.find((x) => x.id === state.active)?.location?.directory;
  const [b] = createResource(dir, async (d) => { const l = await gitBranches(d); const c = l.find((x: any) => x.current || x.head) || null; return c ? (c.name || c.branch) : null; });
  return <Show when={quiet(b)}><span class="sb-git"><Icon.code />{quiet(b)}</span></Show>;
}

