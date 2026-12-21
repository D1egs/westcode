// A Codex-style summary of the open chat: where it works, what changed, who helped, what it read.
import { createMemo, createResource, For, Show } from 'solid-js';
import { quiet } from './quiet';
import { invoke } from '@tauri-apps/api/core';
import { GitBranch, FileText, Globe, FilePen, PanelRightClose } from 'lucide-solid';
import { state } from './store';
import { baseName } from './api';
import { editedFiles, subCalls } from './feed';
import { swarmsOf, laneState, laneTitle, roleOf } from './swarm';
import { setPanel } from './ui';
import { RoleIcon } from './RoleIcon';

const SRC_TOOLS = /^(read|view|open|webfetch|fetch|web_fetch|browser|grep|glob)/i;

export default function Summary() {
  const sid = () => state.active;
  const msgs = () => (sid() ? state.msgs[sid()!] || [] : []);
  const dir = () => state.sessions.find((s) => s.id === sid())?.location?.directory || state.project || '';
  const [branch] = createResource(dir, (d) => (d ? invoke<string | null>('git_branch', { dir: d }).catch(() => null) : null));
  // paths relative to the project, so absolute and relative edits of one file meet
  const rel = (f: string) => { const r = dir().replace(/\\/g, '/').toLowerCase().replace(/\/$/, ''); const x = f.replace(/\\/g, '/').toLowerCase(); return x.startsWith(r + '/') ? x.slice(r.length + 1) : x.replace(/^\.\//, ''); };
  // one row per file, summed across edits
  const files = createMemo(() => {
    const by = new Map<string, { file: string; additions: number; deletions: number }>();
    for (const f of editedFiles(msgs())) { const k = rel(f.file); const o = by.get(k); if (o) { o.additions += f.additions; o.deletions += f.deletions; } else by.set(k, { ...f }); }
    return [...by.values()];
  });
  const total = () => files().reduce((a, f) => [a[0] + f.additions, a[1] + f.deletions], [0, 0]);
  // two files with one name get their folder added
  const label = (f: string) => { const b = baseName(f); const dup = files().filter((x) => baseName(x.file) === b).length > 1; const parts = f.split(/[\\/]/); return dup && parts.length > 1 ? parts.slice(-2).join('/') : b; };
  const lanes = createMemo(() => (sid() ? swarmsOf(sid()!).flatMap((sw) => sw.lanes) : []));
  const chat = createMemo(() => (sid() ? swarmsOf(sid()!).flatMap((sw) => sw.chat || []) : []).slice(-12));
  const done = () => lanes().filter((l) => laneState(l).status === 'done').length;
  const sources = createMemo(() => {
    const seen = new Map<string, 'file' | 'web'>();
    for (const m of msgs()) for (const p of m.content || []) {
      if (p.type !== 'tool') continue;
      const calls = subCalls(p.name, p.state) || [{ name: p.name, input: (p.state as any)?.input }];
      for (const c of calls) {
        if (!SRC_TOOLS.test(c.name)) continue;
        const i: any = c.input || {};
        const url = i.url || i.href; const f = i.filePath || i.file_path || i.path || (Array.isArray(i.paths) ? i.paths[0] : '');
        if (url) seen.set(String(url), 'web'); else if (f && !/[*?]/.test(f) && /\.[a-z0-9]{1,8}$/i.test(f)) seen.set(String(f), 'file');
      }
    }
    return [...seen.entries()].reverse().slice(0, 12);
  });
  const open = (p: string, k: 'file' | 'web') => (k === 'web' ? invoke('open_external', { url: p }) : invoke('reveal_file', { path: p }).catch(() => {}));
  return (
    <aside class="summary">
      <div class="sm-h"><b>Summary</b><button class="tb-btn" aria-label="Close summary" onClick={() => setPanel(null)}><PanelRightClose size={15} /></button></div>
      <Show when={sid()} fallback={<p class="sm-empty">Open a chat to see what it changed and read.</p>}>
        <section>
          <h4>Changes<Show when={files().length}><small>{files().length} file{files().length === 1 ? '' : 's'} · <em class="add">+{total()[0]}</em> <em class="del">-{total()[1]}</em></small></Show></h4>
          <div class="sm-row"><GitBranch size={14} /><span>{dir() ? baseName(dir()) : 'No folder'}<Show when={quiet(branch)}> · {quiet(branch)}</Show></span></div>
          <For each={files()} fallback={<div class="sm-dim">No files changed yet</div>}>{(f) => (
            <button class="sm-row" title={f.file} onClick={() => dispatchEvent(new CustomEvent('oc:review', { detail: { sid: sid(), file: f.file } }))}>
              <FilePen size={14} /><span class="sm-t">{label(f.file)}</span><em class="add">+{f.additions}</em><em class="del">-{f.deletions}</em>
            </button>
          )}</For>
        </section>
        <Show when={lanes().length}>
          <section>
            <h4>Subagents</h4>
            <div class="sm-row"><span class="dots">{lanes().map((l) => <RoleIcon role={l.role} color={roleOf(l.role).color} size={12} />)}</span><span>{done()} of {lanes().length} done</span></div>
            <Show when={chat().length}>
              <div class="sm-team">
                <For each={chat()}>{(c) => <div class="wc-tm"><b>{c.from}</b><span class="to">→ {c.to}</span><p>{c.text}</p></div>}</For>
              </div>
            </Show>
            <For each={lanes()}>{(l) => <div class="sm-row sub"><RoleIcon role={l.role} color={roleOf(l.role).color} /><span class="sm-t">{laneTitle(l.sid) || roleOf(l.role).name}</span><em>{laneState(l).status}</em></div>}</For>
          </section>
        </Show>
        <section>
          <h4>Sources</h4>
          <For each={sources()} fallback={<div class="sm-dim">Nothing read yet</div>}>{([p, k]) => (
            <button class="sm-row" title={p} onClick={() => open(p, k)}>{k === 'web' ? <Globe size={14} /> : <FileText size={14} />}<span class="sm-t">{k === 'web' ? p.replace(/^https?:\/\//, '') : baseName(p)}</span></button>
          )}</For>
        </section>
      </Show>
    </aside>
  );
}
