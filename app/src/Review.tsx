// Review changes: every file this chat changed, with its diff, side panel style.
import { createEffect, createMemo, createResource, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { invoke } from '@tauri-apps/api/core';
import { sessionPatches, baseName } from './api';
import { state } from './store';
import { editedFiles, fileDiffs, undoPlanFor, type DiffLine } from './feed';
import { Icon, FileIcon } from './icons';
import { highlightLines, langOf } from './highlight';

export function parse(patch: string): DiffLine[] {
  const out: DiffLine[] = []; let a = 0, b = 0;
  for (const l of patch.split('\n')) {
    if (l.startsWith('+++') || l.startsWith('---') || l.startsWith('diff ') || l.startsWith('index ')) continue;
    const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(l);
    if (h) { a = +h[1]; b = +h[2]; out.push({ k: 'hunk', t: l }); continue; }
    if (l.startsWith('+')) out.push({ k: 'add', t: l.slice(1), b: b++ });
    else if (l.startsWith('-')) out.push({ k: 'del', t: l.slice(1), a: a++ });
    else if (l.startsWith(' ') || l === '') out.push({ k: 'ctx', t: l.slice(1), a: a++, b: b++ });
  }
  return out;
}

/** highlighted unified diff with old/new line numbers */
export function DiffTable(props: { lines: DiffLine[]; file: string }) {
  const html = createMemo(() => highlightLines(props.lines.map((l) => (l.k === 'hunk' ? '' : l.t)), langOf(props.file)));
  return (
    <table class="rv-t"><tbody>
      <For each={props.lines}>{(l, i) => (
        <tr class={l.k}>
          <td class="n">{l.k === 'hunk' ? '' : l.a ?? ''}</td><td class="n">{l.k === 'hunk' ? '' : l.b ?? ''}</td>
          <td class="s">{l.k === 'add' ? '+' : l.k === 'del' ? '−' : ''}</td>
          <Show when={l.k !== 'hunk'} fallback={<td class="c">{l.t}</td>}><td class="c hljs" innerHTML={html()[i()] || ' '} /></Show>
        </tr>
      )}</For>
    </tbody></table>
  );
}

export function Review(props: { sid: string; onClose: () => void; file?: string }) {
  const [data] = createResource(() => props.sid, (sid) => sessionPatches(sid).catch(() => []));
  const msgs = () => state.msgs[props.sid] || [];
  const local = createMemo(() => fileDiffs(msgs()));
  const files = () => { const d = data() || []; return d.length ? d : editedFiles(msgs()).map((f) => ({ ...f, patch: undefined as string | undefined })); };
  const [sel, setSel] = createSignal(0);
  createEffect(() => { const i = props.file ? files().findIndex((f) => f.file === props.file) : -1; if (i >= 0) setSel(i); });
  const cur = () => files()[sel()];
  const lines = (f: { file: string; patch?: string }) => (f.patch ? parse(f.patch) : local().get(f.file) || []);
  const root = () => state.sessions.find((x) => x.id === props.sid)?.location?.directory;
  const [reverted, setReverted] = createSignal<Record<string, boolean>>({});
  const [busy, setBusy] = createSignal(false);
  const revert = async (file: string) => {
    const r = root(); const plan = undoPlanFor(msgs(), file);
    if (!r || busy() || !plan.undo.length) return;
    setBusy(true);
    const back = reverted()[file];
    try {
      await invoke('apply_file_ops', { root: r, ops: back ? plan.redo : plan.undo });
      setReverted({ ...reverted(), [file]: !back });
      if (plan.partial) dispatchEvent(new CustomEvent('oc:toast', { detail: 'Some changes to this file could not be reverted.' }));
    } catch (e) { dispatchEvent(new CustomEvent('oc:toast', { detail: String(e instanceof Error ? e.message : e) })); }
    setBusy(false);
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') props.onClose();
    else if (e.key === 'ArrowDown' || e.key === 'j') setSel((i) => Math.min(files().length - 1, i + 1));
    else if (e.key === 'ArrowUp' || e.key === 'k') setSel((i) => Math.max(0, i - 1));
  };
  onMount(() => addEventListener('keydown', key)); onCleanup(() => removeEventListener('keydown', key));
  return (
    <div class="scrim rv-scrim" onClick={(e) => e.target === e.currentTarget && props.onClose()}>
      <div class="rv" role="dialog" aria-label="Review changes">
        <header class="rv-h">
          <Icon.diff /><b>Review changes</b><small>{files().length} file{files().length === 1 ? '' : 's'}</small>
          <div class="spacer" />
          <button class="tb-btn" aria-label="Close" onClick={props.onClose}><Icon.close /></button>
        </header>
        <div class="rv-b">
          <nav class="rv-files">
            <For each={files()}>{(f, i) => (
              <button classList={{ on: i() === sel() }} onClick={() => setSel(i())} title={f.file}>
                <span class={'rv-st ' + f.status}><FileIcon name={f.file} size={14} /></span>
                <span class="rv-fn"><b>{baseName(f.file)}</b><small>{f.file.split(/[\\/]/).slice(0, -1).join('/')}</small></span>
                <small class="diffn"><ins>+{f.additions}</ins> <del>−{f.deletions}</del></small>
              </button>
            )}</For>
          </nav>
          <div class="rv-diff">
            <Show when={cur()} fallback={<div class="rv-none">{data.loading ? 'Loading…' : 'No changes yet.'}</div>}>
              {(f) => (
                <>
                  <div class="rv-path">
                    <FileIcon name={f().file} size={14} /><span>{f().file}</span><span class="spacer" />
                    <Show when={root() && undoPlanFor(msgs(), f().file).undo.length}>
                      <button class="btn rv-rev" disabled={busy()} onClick={() => revert(f().file)}><Icon.undo />{reverted()[f().file] ? 'Reapply' : 'Revert'}</button>
                    </Show>
                  </div>
                  <Show when={lines(f()).length} fallback={<div class="rv-none">No line changes were recorded for this file. Open the file to see it.</div>}>
                    <DiffTable lines={lines(f())} file={f().file} />
                  </Show>
                </>
              )}
            </Show>
          </div>
        </div>
      </div>
    </div>
  );
}
