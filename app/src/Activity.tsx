// Above the composer: the agent's checklist and the files this chat changed.
import { createEffect, createMemo, createResource, createSignal, For, on, Show } from 'solid-js';
import { state } from './store';
import { sessionDiff, baseName } from './api';
import { Icon } from './icons';
import { editedFiles } from './feed';
import { Review } from './Review';

type Todo = { text: string; status: 'done' | 'doing' | 'todo' };
const MARK = /→ \*\*([\w.-]*todo[\w.-]*)\*\*\s*```(?:json)?\s*([\s\S]*?)```/gi;

function readTodos(v: any): Todo[] | null {
  const list = Array.isArray(v) ? v : v?.todos;
  if (!Array.isArray(list)) return null;
  return list.map((t: any) => {
    const s = String(t.status ?? (t.completed === true ? 'completed' : t.completed === false ? 'pending' : '')).toLowerCase();
    return { text: String(t.content ?? t.task ?? t.text ?? t.title ?? ''), status: /complete|done/.test(s) ? 'done' : /progress|doing|active/.test(s) ? 'doing' : 'todo' } as Todo;
  }).filter((t) => t.text);
}

/** the newest checklist the agent wrote, from a tool call or from Freebuff's reasoning */
function latestTodos(sid: string): Todo[] | null {
  const msgs = state.msgs[sid] || [];
  for (let i = msgs.length - 1; i >= 0; i--) {
    const parts = msgs[i].content || [];
    for (let j = parts.length - 1; j >= 0; j--) {
      const p = parts[j] as any;
      if (p.type === 'tool' && /todo/i.test(p.name)) { const t = readTodos(p.state?.input); if (t) return t; }
      if (p.type === 'reasoning' && p.text?.includes('todo')) {
        let found: Todo[] | null = null;
        for (const m of p.text.matchAll(MARK)) { try { found = readTodos(JSON.parse(m[2])) || found; } catch { /* half-streamed */ } }
        if (found) return found;
      }
    }
  }
  return null;
}

export function Activity(props: { sid: string }) {
  const todos = createMemo(() => latestTodos(props.sid));
  const [planOpen, setPlanOpen] = createSignal(true);
  const [filesOpen, setFilesOpen] = createSignal(false);
  const [review, setReview] = createSignal(false);
  // changed files: read when the chat opens and whenever a turn ends
  const [diff, { refetch }] = createResource(() => props.sid, (sid) => sessionDiff(sid).catch(() => []));
  // the backend's diff when it has one; Freebuff edits on its own side, so fall back to the tool calls
  const files = createMemo(() => { const d = diff() || []; return d.length ? d : editedFiles(state.msgs[props.sid] || []); });
  createEffect(on(() => !!state.live[props.sid], (busy, was) => { if (was && !busy) refetch(); }, { defer: true }));
  const done = () => (todos() || []).filter((t) => t.status === 'done').length;
  const total = () => (files() || []).reduce((a, f) => [a[0] + f.additions, a[1] + f.deletions], [0, 0]);
  const allDone = () => !!todos() && done() === todos()!.length;
  return (
    <Show when={(todos()?.length && !(allDone() && !state.live[props.sid])) || files()?.length}>
      <div class="activity">
        <Show when={todos()?.length && !(allDone() && !state.live[props.sid])}>
          <section class="act">
            <button class="act-h" onClick={() => setPlanOpen(!planOpen())}>
              <Icon.check /><span>Plan</span><small>{done()}/{todos()!.length}</small><i classList={{ shut: !planOpen() }}><Icon.down /></i>
            </button>
            <Show when={planOpen()}>
              <ul class="todos">
                <For each={todos()}>{(t) => <li data-s={t.status}><i />{t.text}</li>}</For>
              </ul>
            </Show>
          </section>
        </Show>
        <Show when={files()?.length}>
          <section class="act">
            <button class="act-h" onClick={() => setFilesOpen(!filesOpen())}>
              <Icon.file /><span>{files()!.length} file{files()!.length === 1 ? '' : 's'} changed</span>
              <small class="diffn"><ins>+{total()[0]}</ins> <del>−{total()[1]}</del></small>
              <span class="act-review" role="button" tabIndex={0} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.currentTarget as HTMLElement).click()} tabindex="0" onClick={(e) => { e.stopPropagation(); setReview(true); }}><Icon.diff />Review</span>
              <i classList={{ shut: !filesOpen() }}><Icon.down /></i>
            </button>
            <Show when={filesOpen()}>
              <ul class="changed">
                <For each={files()}>{(f) => (
                  <li title={f.file}><span class="fn">{baseName(f.file)}</span><em>{f.file.split(/[\\/]/).slice(0, -1).join('/')}</em>
                    <Show when={f.status !== 'modified'}><small class={'tag ' + f.status}>{f.status === 'added' ? 'new' : 'deleted'}</small></Show>
                    <small class="diffn"><ins>+{f.additions}</ins> <del>−{f.deletions}</del></small></li>
                )}</For>
              </ul>
            </Show>
          </section>
        </Show>
      </div>
      <Show when={review()}><Review sid={props.sid} onClose={() => setReview(false)} /></Show>
    </Show>
  );
}
