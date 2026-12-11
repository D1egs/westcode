// The right side pane: an empty pane offers what can open in it (like Claude Code),
// plus two views that live only here: a side chat and the background tasks list.
import { createSignal, For, Show } from 'solid-js';
import { FileDiff, Globe, Folder, SquareTerminal, MessageSquareText, Layers, Plus, X, ArrowUp, Loader } from 'lucide-solid';
import { setPanel, toggleTerm, termOpen } from './ui';
import { state, open, watch } from './store';
import * as api from './api';
import { Chat } from './Chat';

const openChanges = () => { if (state.active) dispatchEvent(new CustomEvent('oc:review', { detail: { sid: state.active } })); };
export const ITEMS = [
  { k: 'changes', label: 'Changes', key: 'Ctrl+Shift+D', icon: FileDiff, run: openChanges },
  { k: 'browser', label: 'Browser', key: 'Ctrl+Shift+B', icon: Globe, run: () => setPanel('browser') },
  { k: 'files', label: 'Files', key: 'Ctrl+Shift+F', icon: Folder, run: () => setPanel('files') },
  { k: 'terminal', label: 'Terminal', key: 'Ctrl+`', icon: SquareTerminal, run: () => { if (!termOpen()) toggleTerm(); setPanel(null); } },
  { k: 'side', label: 'Side chat', key: 'Ctrl+;', icon: MessageSquareText, run: () => setPanel('side') },
  { k: 'tasks', label: 'Background tasks', key: '', icon: Layers, run: () => setPanel('tasks') },
] as const;

export function Launcher() {
  return (
    <aside class="side-panel sp">
      <div class="sp-h"><button class="tb-btn" title="Open…" disabled><Plus size={16} /></button><span style={{ flex: 1 }} /><button class="tb-btn" title="Close" onClick={() => setPanel(null)}><X size={15} /></button></div>
      <div class="sp-launch">
        <For each={ITEMS}>{(it) => (
          <button class="sp-item" onClick={() => it.run()}>
            <it.icon size={16} /><span>{it.label}</span><kbd>{it.key}</kbd>
          </button>
        )}</For>
      </div>
    </aside>
  );
}

// side chats stay out of the sidebar
const sideIds = (): string[] => { try { return JSON.parse(localStorage.getItem('oc:side-ids') || '[]'); } catch { return []; } };
export const isSide = (id: string) => sideIds().includes(id);
const markSide = (id: string) => localStorage.setItem('oc:side-ids', JSON.stringify([...sideIds(), id].slice(-200)));

// a quick question in its own chat, without touching the one you are in
const [sideSid, setSideSid] = createSignal<string | null>(null);
export function SideChat() {
  const [text, setText] = createSignal('');
  const [busy, setBusy] = createSignal(false);
  const send = async () => {
    const t = text().trim(); if (!t || busy()) return;
    setBusy(true); setText('');
    try {
      let sid = sideSid();
      if (!sid) {
        const loc = state.sessions.find((x) => x.id === state.active)?.location || (state.project ? { directory: state.project } : state.sessions.find((x) => !isSide(x.id))?.location);
        const ses = await api.createSession({ title: 'Side chat', location: loc as any, model: state.sessions.find((x) => x.id === state.active)?.model });
        sid = ses.id; markSide(sid); await watch(sid).catch(() => {}); setSideSid(sid);
      }
      await api.prompt(sid, t);
    } catch (e) { setText(t); dispatchEvent(new CustomEvent('oc:toast', { detail: 'Side chat failed: ' + e })); }
    setBusy(false);
  };
  return (
    <aside class="side-panel sp sp-chat">
      <div class="sp-h"><b>Side chat</b><span style={{ flex: 1 }} />
        <button class="tb-btn" title="New side chat" onClick={() => setSideSid(null)}><Plus size={15} /></button>
        <button class="tb-btn" title="Close" onClick={() => setPanel(null)}><X size={15} /></button></div>
      <div class="sp-body">
        <Show when={sideSid()} keyed fallback={<div class="sp-empty"><MessageSquareText size={20} /><b>Side chat</b><span>Ask a quick question without interrupting the main chat. It sees the same project.</span></div>}>{(sid) => <Chat sid={sid} />}</Show>
      </div>
      <form class="sp-in" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <textarea rows={1} placeholder="Ask a side question…" value={text()} onInput={(e) => { setText(e.currentTarget.value); e.currentTarget.style.height = 'auto'; e.currentTarget.style.height = Math.min(160, e.currentTarget.scrollHeight) + 'px'; }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
        <button class="sp-send" disabled={!text().trim() || busy()}>{busy() ? <Loader size={14} class="spin" /> : <ArrowUp size={14} />}</button>
      </form>
    </aside>
  );
}

// every chat with a turn running right now
export function Tasks() {
  const running = () => state.sessions.filter((x) => state.live[x.id]);
  return (
    <aside class="side-panel sp">
      <div class="sp-h"><b>Background tasks</b><span style={{ flex: 1 }} /><button class="tb-btn" title="Close" onClick={() => setPanel(null)}><X size={15} /></button></div>
      <div class="sp-list">
        <For each={running()} fallback={<p class="sp-empty">Nothing is running.</p>}>{(s) => (
          <button class="sp-task" onClick={() => open(s.id)}>
            <Loader size={14} class="spin" /><span class="t">{s.title || 'Chat'}</span><small>{state.live[s.id]?.verb}</small>
          </button>
        )}</For>
      </div>
    </aside>
  );
}
