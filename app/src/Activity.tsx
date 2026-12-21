// Above the composer: the files this chat changed.
import { createEffect, createMemo, createResource, createSignal, For, on, Show } from 'solid-js';
import { quiet } from './quiet';
import { state } from './store';
import { sessionDiff, baseName } from './api';
import { Icon } from './icons';
import { editedFiles } from './feed';
import { Review } from './Review';

export function Activity(props: { sid: string }) {
  const [filesOpen, setFilesOpen] = createSignal(false);
  const [review, setReview] = createSignal(false);
  // changed files: read when the chat opens and whenever a turn ends
  const [diff, { refetch }] = createResource(() => props.sid, (sid) => sessionDiff(sid).catch(() => []));
  // the backend's diff when it has one; Freebuff edits on its own side, so fall back to the tool calls
  const files = createMemo(() => { const d = quiet(diff) || []; return d.length ? d : editedFiles(state.msgs[props.sid] || []); });
  createEffect(on(() => !!state.live[props.sid], (busy, was) => { if (was && !busy) refetch(); }, { defer: true }));
  const total = () => (files() || []).reduce((a, f) => [a[0] + f.additions, a[1] + f.deletions], [0, 0]);
  return (
    <Show when={files()?.length}>
      <div class="activity">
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
