import { forkAt } from './agentx';
import './chat2.css';
import './turn.css';
import { Dynamic } from 'solid-js/web';
import * as L from 'lucide-solid';
import { checkpointFor, restore } from './checkpoints';
import { createEffect, createMemo, createSignal, For, Match, on, onCleanup, onMount, Show, Switch, Index } from 'solid-js';
import { ask } from './dialog';
import { liveAnswer, askFor, state, answer, send, loadState, loadMessages } from './store';
import { SwarmCards } from './SwarmUI';
import { textOf, editInComposer } from './extras';
import { Icon, FileIcon } from './icons';
import { isShared } from './teamGuard';
import { highlightLines, langOf } from './highlight';
import type { Permission } from './api';
import { blocksOf, editedFiles, undoPlan, type Block, type Todo } from './feed';
import { invoke } from '@tauri-apps/api/core';
import { Markdown } from './Markdown';
import { boardsIn, designOf } from './design';
// in a design chat the boards are on the canvas; the transcript only names them
const boardLine = (t: string) => t.replace(/```html[^\n]*\n[\s\S]*?(```|$)/g, (m) => { const b = boardsIn(m)[0]; return b ? `\n**${b.name}** ${b.open ? 'is being drawn' : 'is on the canvas'}\n` : m.endsWith('```') ? m : ''; });
import type { RawMessage } from './api';
import { prefs } from './prefs';
import { ProvIcon, cleanName, provName } from './ModelPicker';
import { askOf } from './ask';
import { LiveStatus, Question } from './HarnessUI';
import { effortName } from './harness';
import { cleanPrompt } from './hidden';
import { hookRuns, type HookRun } from './hooks';
import { Thumbs } from './Thumb';
import { absPath, isImage, openBrowser } from './ui';

const clock = (ms?: number) => (ms ? new Date(ms).toLocaleString(undefined, { hour: 'numeric', minute: '2-digit', month: 'short', day: 'numeric' }) : '');
const DEV_URL = /\bhttps?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]):\d{2,5}[^\s'"<>)\]]*/i;

const secs = (ms: number) => (ms < 60000 ? `${Math.max(1, Math.round(ms / 1000))}s` : `${Math.floor(ms / 60000)}m ${Math.round((ms % 60000) / 1000)}s`);

function Thought(props: { text: string; ms?: number; live: boolean }) {
  const [open, setOpen] = createSignal(prefs.showThinking);
  const [ever, setEver] = createSignal(open());
  return (
    <div class="thought tl-row" classList={{ open: open() }}>
      <button class="thought-h" aria-expanded={open()} onClick={() => { setEver(true); setOpen(!open()); }}>
        <span class="tl-node"><Show when={props.live} fallback={<i class="tl-pip" />}><i class="tl-ring" /></Show></span>
        <span class="th-t">{props.live ? 'Thinking' : props.ms ? `Thought for ${secs(props.ms)}` : 'Reasoning'}</span>
        <span class="tool-chev"><Icon.fwd /></span>
      </button>
      <div class="collapse" classList={{ open: open() }}><div><Show when={ever()}><div class="thought-b">{props.text}</div></Show></div></div>
    </div>
  );
}

const toolIcon = (v: string) => {
  const k = v.toLowerCase();
  if (/bash|shell|run|command|terminal|powershell/.test(k)) return L.SquareTerminal;
  if (/^write|create/.test(k)) return L.FilePlus2;
  if (/edit|update|patch|replace/.test(k) && !/todo/.test(k)) return L.FilePen;
  if (/grep|search/.test(k)) return k.includes('web') ? L.Globe : L.TextSearch;
  if (/glob|list|ls/.test(k)) return L.FolderTree;
  if (/read|view|open/.test(k)) return L.FileText;
  if (/screenshot|image|look/.test(k)) return L.Image;
  if (/click|type|key|scroll|move|computer/.test(k)) return L.MousePointerClick;
  if (/browser|navigate|playwright|page/.test(k)) return L.AppWindow;
  if (/web|fetch|http/.test(k)) return L.Globe;
  if (/task|agent|swarm/.test(k)) return L.Bot;
  if (/todo|plan/.test(k)) return L.ListTodo;
  if (/think|reason/.test(k)) return L.Sparkles;
  return L.Wrench;
};

const SHOW = 12;
function DiffView(props: { b: Block & { kind: 'tool' } }) {
  const [all, setAll] = createSignal(false);
  const rows = createMemo(() => {
    const b = props.b;
    if (b.patch) return b.patch.flatMap((h, i) => (i ? [{ t: '~' as const, s: '' }, ...h.rows] : h.rows));
    if (b.content != null) return b.content.split('\n').map((s) => ({ t: '+' as const, s }));
    return [];
  });
  const shown = () => (all() ? rows() : rows().slice(0, SHOW));
  // highlighted only while the row is open (this view mounts on expand); memoized per snippet
  const html = createMemo(() => highlightLines(shown().map((r) => (r.t === '~' ? '' : r.s)), langOf(props.b.arg)));
  return (
    <Show when={rows().length}>
      <div class="dv">
        <For each={shown()}>{(r, i) => (
          <div class="dv-r" data-t={r.t}><span class="dv-g">{r.t === '-' ? '−' : r.t === '+' ? '+' : ''}</span><span class="dv-s hljs" innerHTML={r.t === '~' ? '' : html()[i()] || ' '} /></div>
        )}</For>
        <Show when={rows().length > SHOW}>
          <button class="dv-more" onClick={() => setAll(!all())}>{all() ? 'Show less' : `Show ${rows().length - SHOW} more lines`}</button>
        </Show>
      </div>
    </Show>
  );
}

const summary = (b: Block & { kind: 'tool' }) => {
  if (b.status === 'running') return '';
  if (b.verb === 'Write' && b.add) return `Wrote ${b.add} ${b.add === 1 ? 'line' : 'lines'}`;
  if (b.verb === 'Update' && (b.add || b.del)) return '';
  const o = (b.output || '').trim();
  if (!o) return b.status === 'error' ? 'Failed' : '';
  const first = o.split('\n')[0];
  return first.length > 140 ? first.slice(0, 139) + '…' : first;
};

function Tool(props: { b: Block & { kind: 'tool' }; root?: string }) {
  const edit = () => !!(props.b.patch || props.b.content != null);
  const [open, setOpen] = createSignal<boolean>(edit() && prefs.showDiffs !== false);
  const out = () => props.b.output;
  const more = () => edit() || (out() && out().split('\n').length > 1) || props.b.status === 'error';
  const I = () => toolIcon(props.b.verb);
  const [ever, setEver] = createSignal(open());
  // how long the call took, when we watched it run
  const [dur, setDur] = createSignal(0);
  const t0 = Date.now(); let watched = props.b.status === 'running';
  createEffect(() => { const st = props.b.status; if (st === 'running') watched = true; else if (watched) { watched = false; setDur(Date.now() - t0); } });
  const img = () => (props.b.status !== 'running' && props.b.arg && /write|update|edit|create/i.test(props.b.verb) && isImage(props.b.arg) ? [absPath(props.root, props.b.arg)] : []);
  const dev = () => (props.b.status !== 'running' ? DEV_URL.exec(props.b.output || '')?.[0]?.replace('0.0.0.0', 'localhost') : undefined);
  return (
    <div class="tool" data-s={props.b.status} data-v={props.b.verb} classList={{ open: open() }}>
      <button class="tool-h" aria-expanded={more() ? open() : undefined} onClick={() => { if (!more()) return; setEver(true); setOpen(!open()); }}>
        <span class="tl-node" data-s={props.b.status}>
          <Switch fallback={<L.Check size={9} stroke-width={3.2} />}>
            <Match when={props.b.status === 'running'}><i class="tl-ring" /></Match>
            <Match when={props.b.status === 'error'}><L.X size={9} stroke-width={3.2} /></Match>
          </Switch>
        </span>
        <span class="wc-tic" data-s={props.b.status}><Dynamic component={I()} size={14} /></span>
        <b>{props.b.verb}</b>
        <Show when={props.b.arg}><span class="arg">{props.b.arg}</span></Show>
        <Show when={props.b.add || props.b.del}>
          <span class="diff"><Show when={props.b.add}><ins>+{props.b.add}</ins></Show><Show when={props.b.del}><del>−{props.b.del}</del></Show></span>
        </Show>
        <span class="tool-sp" />
        <Show when={dur() >= 1000}><span class="tl-dur">{(dur() / 1000).toFixed(dur() < 10000 ? 1 : 0)}s</span></Show>
        <Show when={more()}><span class="tool-chev"><Icon.down /></span></Show>
      </button>
      <Show when={summary(props.b)}><div class="tool-sum"><span class="tree"><Icon.tree /></span>{summary(props.b)}</div></Show>
      <Thumbs paths={img()} />
      <Show when={dev()}>{(u) => <button class="chip-btn" onClick={() => openBrowser(u())}><Icon.globe /> Preview {u().replace(/^https?:\/\//, '')}</button>}</Show>
      <div class="collapse" classList={{ open: open() }}><div>
        <Show when={ever()}>
          <Show when={edit()} fallback={<Show when={out()}><pre class="tool-o">{out()}</pre></Show>}>
            <DiffView b={props.b} />
            <Show when={props.b.status === 'error' && out()}><pre class="tool-o err">{out()}</pre></Show>
          </Show>
        </Show>
      </div></div>
    </div>
  );
}

function Compacted(props: { m: { status?: string; summary?: string; reason?: string } }) {
  const done = () => props.m.status === 'completed' || !!props.m.summary;
  return (
    <div class="compacted"><span class="ln" /><span class="compacted-t">{done() ? 'Compacted' : props.m.status === 'failed' ? 'Compacting failed, the chat is unchanged' : 'Compacting…'}</span><span class="ln" /></div>
  );
}

export function TodoList(props: { items: Todo[]; title?: string }) {
  const done = () => props.items.filter((t) => t.status === 'completed').length;
  return (
    <div class="todos">
      <div class="todos-h"><Icon.check /><b>{props.title || 'Tasks'}</b><span>{done()}/{props.items.length}</span></div>
      <For each={props.items}>{(t) => (
        <div class="todo" data-s={t.status}><i />{t.text}</div>
      )}</For>
    </div>
  );
}

function CopyBtn(props: { text: () => string }) {
  const [done, setDone] = createSignal(false);
  return <button class="act-btn" title="Copy" onClick={async () => { try { await navigator.clipboard.writeText(props.text()); setDone(true); setTimeout(() => setDone(false), 1200); } catch { dispatchEvent(new CustomEvent('oc:toast', { detail: "Couldn't copy to the clipboard" })); } }}>{done() ? <Icon.check /> : <Icon.copy />}</button>;
}

function Changes(props: { sid: string; m: RawMessage; before?: string }) {
  const files = createMemo(() => editedFiles([props.m]));
  const [undone, setUndone] = createSignal(false);
  const [busy, setBusy] = createSignal(false);
  const plan = createMemo(() => undoPlan([props.m]));
  const root = () => state.sessions.find((x) => x.id === props.sid)?.location?.directory;
  const flip = async () => {
    const r = root();
    if (!r || busy() || !plan().undo.length) return;
    setBusy(true);
    try {
      await invoke('apply_file_ops', { root: r, ops: undone() ? plan().redo : plan().undo });
      setUndone(!undone());
      if (plan().partial) dispatchEvent(new CustomEvent('oc:toast', { detail: 'Some changes in this turn could not be undone.' }));
    } catch (e) { dispatchEvent(new CustomEvent('oc:toast', { detail: String(e instanceof Error ? e.message : e) })); }
    setBusy(false);
  };
  const base = (f: string) => f.split(/[\\/]/).pop();
  return (
    <Show when={files().length}>
      <div class="fchips" classList={{ undone: undone() }}>
        <For each={files()}>{(f, i) => (
          <div class="fchip">
            <FileIcon name={f.file} size={13} />
            <button class="fn" title={f.file} onClick={() => dispatchEvent(new CustomEvent('oc:review', { detail: { sid: props.sid, file: f.file } }))}>{base(f.file)}</button>
            <Show when={f.additions}><ins>+{f.additions}</ins></Show><Show when={f.deletions}><del>−{f.deletions}</del></Show>
            <span class="fsp" />
            <Show when={i() === 0 && plan().undo.length && root()}><button class="undo" disabled={busy()} onClick={flip}>{undone() ? 'Redo' : 'Undo'}</button></Show>
          </div>
        )}</For>
      </div>
    </Show>
  );
}

type ToolB = Block & { kind: 'tool' };

/** what a run of steps did, as short phrases ("edited 2 files", "ran 3 commands") */
function bitsOf(items: Block[]) {
  const n: Record<string, number> = {}; const files: string[] = []; let thought = false, ms = 0, failed = 0;
  for (const b of items as any[]) {
    if (b.kind === 'thought') { thought = true; ms += b.ms || 0; continue; }
    if (b.status === 'error') failed++;
    const v = String(b.verb || '').toLowerCase();
    const k = /write|create/.test(v) ? 'created' : /edit|update|patch/.test(v) ? 'edited' : /bash|run|shell|command/.test(v) ? 'cmd' : /read|view/.test(v) ? 'read' : /search|grep|glob|find|list/.test(v) ? 'search' : /fetch|web|browse|navigate/.test(v) ? 'web' : 'tool';
    n[k] = (n[k] || 0) + 1;
    if ((k === 'created' || k === 'edited') && b.arg) files.push(String(b.arg).split(/[\\/]/).pop()!);
  }
  const pl = (c: number, one: string, many: string) => (c === 1 ? one : `${c} ${many}`);
  const bits: string[] = [];
  if (n.created) bits.push('created ' + (n.created === 1 && files[0] ? files[0] : `${n.created} files`));
  if (n.edited) bits.push('edited ' + (n.edited === 1 && !n.created && files[0] ? files[0] : `${n.edited} files`));
  if (n.cmd) bits.push('ran ' + pl(n.cmd, 'a command', 'commands'));
  if (n.read) bits.push('read ' + pl(n.read, 'a file', 'files'));
  if (n.search) bits.push(n.search === 1 ? 'searched' : `searched ${n.search} times`);
  if (n.web) bits.push('browsed ' + pl(n.web, 'a page', 'pages'));
  if (n.tool) bits.push('used ' + pl(n.tool, 'a tool', 'tools'));
  return { bits, thought, ms, failed, tools: items.some((b) => b.kind === 'tool') };
}

const isScan = (b: Block): b is ToolB => b.kind === 'tool' && /^(Read|Search|List)$/.test(b.verb) && b.status !== 'error';

/** consecutive reads and searches fold into one expandable row */
function ScanGroup(props: { bs: ToolB[]; root?: string }) {
  const [open, setOpen] = createSignal(false);
  const [ever, setEver] = createSignal(false);
  const running = () => props.bs.some((b) => b.status === 'running');
  const label = () => {
    const r = props.bs.filter((b) => b.verb === 'Read').length, o = props.bs.length - r, run = running();
    const parts: string[] = [];
    if (r) parts.push(`${run ? 'reading' : 'read'} ${r} ${r === 1 ? 'file' : 'files'}`);
    if (o) parts.push(`${run ? 'searching' : 'searched'}${o > 1 ? ` ${o} times` : ''}`);
    const t = parts.join(', ');
    return t[0].toUpperCase() + t.slice(1);
  };
  return (
    <div class="tool tl-group tl-row" data-s={running() ? 'running' : 'done'} classList={{ open: open() }}>
      <button class="tool-h" aria-expanded={open()} onClick={() => { setEver(true); setOpen(!open()); }}>
        <span class="tl-node" data-s={running() ? 'running' : 'done'}><Show when={running()} fallback={<L.Check size={9} stroke-width={3.2} />}><i class="tl-ring" /></Show></span>
        <span class="wc-tic"><L.TextSearch size={14} /></span>
        <b>{label()}</b>
        <span class="tool-sp" />
        <span class="tool-chev"><Icon.down /></span>
      </button>
      <div class="collapse" classList={{ open: open() }}><div>
        <Show when={ever()}><div class="tl-sub"><Index each={props.bs}>{(b) => <Tool b={b()} root={props.root} />}</Index></div></Show>
      </div></div>
    </div>
  );
}

type Row = { k: 't' | 'one' | 'grp'; b?: Block; bs?: ToolB[] };

function Timeline(props: { items: Block[]; live: boolean; root?: string }) {
  const rows = createMemo(() => {
    const out: Row[] = []; let run: ToolB[] = [];
    const flush = () => { if (run.length > 1) out.push({ k: 'grp', bs: run }); else if (run.length) out.push({ k: 'one', b: run[0] }); run = []; };
    for (const b of props.items) {
      if (isScan(b)) { run.push(b); continue; }
      flush();
      out.push(b.kind === 'thought' ? { k: 't', b } : { k: 'one', b });
    }
    flush();
    return out;
  });
  return (
    <div class="tl">
      <Index each={rows()}>{(r) => (
        <Switch>
          <Match when={r().k === 't'}><Thought text={(r().b as any).text} ms={(r().b as any).ms} live={false} /></Match>
          <Match when={r().k === 'grp'}><ScanGroup bs={r().bs!} root={props.root} /></Match>
          <Match when={r().k === 'one'}><div class="tl-row"><Tool b={r().b as ToolB} root={props.root} /></div></Match>
        </Switch>
      )}</Index>
    </div>
  );
}

const clockMs = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

/** the phrase for what the agent is doing right now, from the latest running tool */
function nowDoing(bs: Block[]): { v: string; a: string; mono: boolean } {
  const tools = bs.filter((b): b is ToolB => b.kind === 'tool');
  const cur = [...tools].reverse().find((b) => b.status === 'running');
  if (!cur) {
    const l = bs[bs.length - 1];
    return { v: l?.kind === 'text' ? 'Writing' : l?.kind === 'thought' ? 'Thinking' : 'Working', a: '', mono: false };
  }
  const arg = cur.arg || '';
  if (cur.verb === 'Read') {
    let n = 0; for (let i = tools.length - 1; i >= 0 && tools[i].verb === 'Read'; i--) n++;
    return n > 1 ? { v: 'Reading', a: `${n} files`, mono: false } : { v: 'Reading', a: arg, mono: true };
  }
  const v = ({ Update: 'Editing', Write: 'Writing', Bash: 'Running', Search: 'Searching', List: 'Listing', Fetch: 'Fetching', 'Web Search': 'Searching the web', Agent: 'Delegating', 'Update Todos': 'Planning' } as Record<string, string>)[cur.verb] || cur.verb;
  return { v, a: arg, mono: cur.verb !== 'Agent' && cur.verb !== 'Update Todos' };
}

/** the living line at the top of a turn: live while it works, a quiet summary once it is done */
function TurnHead(props: { blocks: Block[]; steps: Block[]; live: boolean; since?: number; time?: { created?: number; completed?: number }; open: boolean; toggle: () => void }) {
  const [now, setNow] = createSignal(Date.now());
  const [frozen, setFrozen] = createSignal(0);
  createEffect(() => {
    if (!props.live) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    onCleanup(() => { clearInterval(id); setFrozen(Date.now() - (props.since || Date.now())); });
  });
  const elapsed = () => Math.max(0, now() - (props.since || now()));
  // keep the last action on screen while the strip folds away
  const [last, setLast] = createSignal({ v: 'Working', a: '', mono: false });
  createEffect(() => { if (props.live) setLast(nowDoing(props.blocks)); });
  const sum = createMemo(() => {
    const d = bitsOf(props.steps);
    const t = props.time; const ms = t?.completed && t.created ? t.completed - t.created : frozen();
    const parts: string[] = [];
    if (d.tools && ms >= 1000) parts.push(`Worked for ${secs(ms)}`);
    else if (!d.tools && d.thought) parts.push(d.ms ? `Thought for ${secs(d.ms)}` : 'Reasoning');
    parts.push(...d.bits);
    if (!parts.length) return { text: '', failed: 0 };
    parts[0] = parts[0][0].toUpperCase() + parts[0].slice(1);
    return { text: parts.join(' · '), failed: d.failed };
  });
  return (
    <>
      <div class="collapse tl-livewrap" classList={{ open: props.live }} aria-hidden={!props.live}><div>
        <div class="tl-live" role="status">
          <i class="tl-dot" />
          <span class="tl-verb"><b>{last().v}</b><Show when={last().a}><span classList={{ mono: last().mono }}>{last().a}</span></Show></span>
          <span class="tl-time">{clockMs(elapsed())}</span>
        </div>
      </div></div>
      <div class="collapse tl-sumwrap" classList={{ open: !props.live && !!sum().text }}><div>
        <button class="tl-sum" classList={{ open: props.open }} aria-expanded={props.open} onClick={props.toggle} disabled={!props.steps.length}>
          <span>{sum().text}</span>
          <Show when={sum().failed}><em class="tl-fail">{sum().failed} failed</em></Show>
          <Show when={props.steps.length}><span class="tool-chev"><Icon.down /></span></Show>
        </button>
      </div></div>
    </>
  );
}

/** a run of steps: mounted lazily, folds smoothly when the summary line is closed */
function StepsBox(props: { items: Block[]; live: boolean; show: boolean; root?: string }) {
  const [ever, setEver] = createSignal(props.show);
  createEffect(() => { if (props.show) setEver(true); });
  return (
    <div class="collapse tl-box" classList={{ open: props.show }}><div>
      <Show when={ever()}><Timeline items={props.items} live={props.live} root={props.root} /></Show>
    </div></div>
  );
}

function Assistant(props: { m: RawMessage; live: boolean; last: boolean; retry?: () => void; sid?: string; before?: string; since?: number }) {
  const blocks = createMemo(() => blocksOf(props.m.content || [], props.live, props.m.id));
  // Claude Code style: a run of thoughts and tool calls folds into one summary line
  const groups = createMemo(() => {
    const out: { kind: 'text' | 'todos' | 'steps'; items: Block[] }[] = [];
    for (const b of blocks()) {
      if (b.kind === 'thought' && !String((b as any).text || '').trim()) continue;
      const k = b.kind === 'tool' || b.kind === 'thought' ? 'steps' : (b.kind as 'text' | 'todos');
      const last = out[out.length - 1];
      if (k === 'steps' && last?.kind === 'steps') last.items.push(b); else out.push({ kind: k, items: [b] });
    }
    return out;
  });
  // one agent turn is many messages: show the model name on the first and the actions on the last only
  const near = (dir: 1 | -1) => {
    const ms = (props.sid && state.msgs[props.sid]) || []; const k = ms.findIndex((x: any) => x.id === props.m.id);
    for (let j = k + dir; j >= 0 && j < ms.length; j += dir) { const t = (ms[j] as any).type; if (t === 'assistant' || t === 'user') return t; }
    return '';
  };
  const head = () => near(-1) !== 'assistant';
  const tail = () => near(1) !== 'assistant';
  const aborted = () => /abort|interrupt/i.test(String(props.m.error?.name || '') + (props.m.error?.message || ''));
  const empty = () => !props.live && !blocks().length && (!props.m.error || aborted());
  const steps = createMemo(() => blocks().filter((b) => b.kind === 'tool' || (b.kind === 'thought' && String((b as any).text || '').trim())));
  // finished turns keep their steps folded behind the summary line; a live one shows them
  const [open, setOpen] = createSignal(false);
  const show = () => props.live || open();
  const root = () => (props.sid ? state.sessions.find((x) => x.id === props.sid)?.location?.directory : undefined);
  const narr = (gi: number) => !tail() || groups().slice(gi + 1).some((x) => x.kind === 'steps');
  return (
    <Show when={!empty() || (props.last && !aborted())} fallback={null}>
    <div class="turn" classList={{ streaming: props.live, mid: !tail() }}>
      <Show when={head() && props.m.model}>{(md) => (
        <div class="turn-who"><ProvIcon p={md().providerID} m={md().id} /><span>{cleanName(state.models.find((x) => x.id === md().id && x.providerID === md().providerID)?.name || md().id)}</span><span class="tw-m">{provName(md().providerID)}{md().variant && md().variant !== 'default' ? ` · ${effortName(md().variant)}` : ''}</span></div>
      )}</Show>
      <Show when={empty()}><div class="err quiet">No response from the model.</div></Show>
      <Show when={props.live || steps().length}>
        <TurnHead blocks={blocks()} steps={steps()} live={props.live} since={props.since} time={props.m.time} open={open()} toggle={() => setOpen(!open())} />
      </Show>
      {/* Index keeps each row mounted while the reply streams, so nothing flickers or resets */}
      <Index each={groups()}>
        {(g, gi) => (
          <Switch>
            <Match when={g().kind === 'text'}><Markdown text={props.sid && designOf(props.sid) ? boardLine((g().items[0] as any).text) : (g().items[0] as any).text} class={narr(gi) ? 'reply narr' : 'reply final'} /></Match>
            <Match when={g().kind === 'todos'}><TodoList items={(g().items[0] as any).items} /></Match>
            <Match when={g().kind === 'steps'}><StepsBox items={g().items} live={props.live && gi === groups().length - 1} show={show()} root={root()} /></Match>
          </Switch>
        )}
      </Index>
      <Show when={props.m.error && !/abort|interrupt/i.test(String(props.m.error?.name || '') + (props.m.error?.message || ''))}>
        <div class="err">{props.m.error?.message || props.m.error?.name || 'The model returned an error.'}</div>
      </Show>
      <Show when={!props.live && props.sid && props.last}><Changes sid={props.sid!} m={props.m} before={props.before} /></Show>
      <Show when={!props.live && tail()}>
        <div class="msg-acts">
          <CopyBtn text={() => textOf(props.m)} />
          <span class="msg-time">{clock(props.m.time?.created)}</span>
          <Show when={props.sid}><button class="act-btn" title="Branch into a new chat from here" onClick={() => forkAt(props.sid!, props.m.id)}><Icon.layers /></button></Show>
          <Show when={props.last && props.retry}><button class="act-btn" title="Try again" onClick={props.retry}><Icon.retry /></button></Show>
        </div>
      </Show>
    </div>
    </Show>
  );
}

function HookRow(props: { r: HookRun }) {
  const [open, setOpen] = createSignal(false);
  const out = () => [props.r.stdout, props.r.stderr].filter((s) => s && s.trim()).join('\n').trim();
  return (
    <div class="tool" data-s={props.r.code === 0 ? 'done' : 'error'} classList={{ open: open() }}>
      <button class="tool-h" onClick={() => out() && setOpen(!open())}>
        <i class="tdot" /><b>Hook</b><span class="arg">{props.r.cmd}</span>
        <span class="tool-sp" />
        <small class="hook-code">{props.r.code == null ? 'timed out' : `exit ${props.r.code}`}</small>
        <Icon.hook />
        <Show when={out()}><span class="tool-chev"><Icon.down /></span></Show>
      </button>
      <Show when={open()}><pre class="tool-o" classList={{ err: props.r.code !== 0 }}>{out()}</pre></Show>
    </div>
  );
}

// what the agent wants to do, in words: "Run a command", "Edit a file", ...
const ACTIONS: Record<string, string> = {
  bash: 'Run a command', shell: 'Run a command', edit: 'Edit files', write: 'Write files', read: 'Read files',
  webfetch: 'Open a web page', websearch: 'Search the web', external_directory: 'Work outside this folder', task: 'Start a helper agent',
};
export function Ask(props: { sid: string; p: Permission }) {
  const what = () => ACTIONS[props.p.action] || props.p.action.replace(/[_.]/g, ' ');
  const res = () => (props.p.resources || []).filter(Boolean).map(r => r === '*' ? 'All resources (*)' : r);
  const [pending, setPending] = createSignal(false);
  const pick = async (d: 'once' | 'always' | 'reject') => {
    if (pending()) return;
    setPending(true);
    try { await answer(props.sid, props.p.id, d); } finally { setPending(false); }
  };
  return (
    <div class="ask" role="alertdialog" aria-label="Permission needed">
      <div class="ask-h"><Icon.shield /><b>{what()}?</b></div>
      <Show when={props.p.message}><div class="ask-m">{props.p.message}</div></Show>
      <Show when={res().length}><pre class="ask-r">{res().slice(0, 6).join('\n')}{res().length > 6 ? `\n… ${res().length - 6} more` : ''}</pre></Show>
      <div class="ask-b">
        <button class="btn primary" disabled={pending()} onClick={() => pick('once')}>Allow once</button>
        <Show when={props.p.save?.length && !isShared(props.sid)}><button class="btn" disabled={pending()} onClick={() => pick('always')} title={props.p.save!.join(', ')}>Always allow</button></Show>
        <button class="btn" disabled={pending()} onClick={() => pick('reject')}>Deny</button>
      </div>
    </div>
  );
}

export function Chat(props: { sid: string }) {
  let scroller!: HTMLDivElement;
  let stick = true;
  const msgs = () => state.msgs[props.sid] || [];
  // long chats: render the newest messages only, older ones on demand
  const [lim, setLim] = createSignal(40);
  createEffect(on(() => props.sid, () => setLim(40)));
  const off = () => Math.max(0, msgs().length - lim());
  const view = createMemo(() => msgs().slice(off()));
  const prevUser = (k: number) => { const a = msgs(); for (let j = k - 1; j >= 0; j--) if (a[j].type === 'user') return a[j].id; return undefined; };
  const more = () => { const h = scroller.scrollHeight; setLim(lim() + 40); requestAnimationFrame(() => { scroller.scrollTop += scroller.scrollHeight - h; }); };
  const live = () => state.live[props.sid];
  const asking = createMemo(() => askFor(props.sid), null, { equals: (a, b) => a?.id === b?.id });
  const lastAssistant = createMemo(() => [...msgs()].reverse().find((m) => m.type === 'assistant')?.id);
  const lastUser = createMemo(() => [...msgs()].reverse().find((m) => m.type === 'user'));
  // resend the last thing you asked, exactly as it was sent
  const retry = () => { const u = lastUser(); if (!u || live()) return; const shown = String(u.metadata?.displayText ?? u.text ?? ''); send(String(u.text ?? ''), (u.files || []).map((f) => decodeURIComponent((f.source?.uri || '').replace(/^file:\/\/\//, ''))).filter(Boolean), shown !== u.text ? { display: shown } : {}); };
  const next = (i: number) => msgs()[i + 1]?.time.created;
  // the failed/interrupted toast's Retry button
  const onRetry = (e: Event) => { if ((e as CustomEvent).detail === props.sid) retry(); };
  onMount(() => addEventListener('oc:retry', onRetry));
  onCleanup(() => removeEventListener('oc:retry', onRetry));
  const bubble = (m: RawMessage) => {
    const t = String(m.metadata?.displayText ?? cleanPrompt(String(m.text ?? '')));
    return t.startsWith('↻ ') ? <span class="auto-msg"><Icon.retry />{t.slice(2)}</span> : t;
  };

  // follow the stream unless the user scrolled up to read
  const [away, setAway] = createSignal(false);
  const onScroll = () => { stick = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80; if (away() === stick) setAway(!stick); };
  const toBottom = () => { stick = true; setAway(false); scroller.scrollTo({ top: scroller.scrollHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
  const follow = () => { if (stick) scroller.scrollTop = scroller.scrollHeight; };
  const ro = new ResizeObserver(follow);
  onCleanup(() => ro.disconnect());

  return (
    <>
    <div class="scroll" ref={(el) => { scroller = el; queueMicrotask(() => { ro.observe(el.firstElementChild!); el.scrollTop = el.scrollHeight; }); }} onScroll={onScroll}>
      <div class="column">
        <Show when={loadState[props.sid] === "busy"}><div class="note" role="status">Loading conversation…</div></Show>
        <Show when={loadState[props.sid] === "error"}><div class="note err" role="alert">Couldn’t load this conversation. <button class="btn" onClick={() => loadMessages(props.sid)}>Retry</button></div></Show>
        <Show when={!msgs().length}><SwarmCards sid={props.sid} /></Show>
        <Show when={off() > 0}><button class="more-earlier" onClick={more}>Show {Math.min(40, off())} earlier</button></Show>
        <For each={view()}>
          {(m, i) => (<>
            <Switch>
              <Match when={m.type === 'synthetic'}><details class="sys-note"><summary>{/moved to the background/.test(textOf(m)) ? 'Moved to the background' : (textOf(m).split(/[\n.]/)[0] || 'Note from the engine').slice(0, 90)}</summary><p>{textOf(m)}</p></details></Match>
              <Match when={m.type === 'user'}><div class="user">
                <Thumbs paths={(m.files || []).map((f) => decodeURIComponent((f.source?.uri || '').replace(/^file:\/\/\/?/, ''))).filter(isImage)} />
                <Show when={m.files?.length}><div class="files"><For each={m.files}>{(f) => <span class="file"><FileIcon name={f.name || ''} size={13} />{f.name || 'file'}</span>}</For></div></Show>
                <div class="bubble">{bubble(m)}</div>
                <div class="msg-acts">
                  <CopyBtn text={() => textOf(m)} />
                  <Show when={m.id === lastUser()?.id && !live()}><button class="act-btn" title="Edit and send again" onClick={() => editInComposer(textOf(m))}><Icon.pencil /></button></Show>
                  <Show when={checkpointFor(props.sid, m.id)}>{(cp) => (
                    <button class="act-btn" title="Restore files to before this message" onClick={async () => {
                      const dir = state.sessions.find((x) => x.id === props.sid)?.location?.directory;
                      if (!dir || !await ask('Restore project files?\n\nChanges made after this message will be lost.', {ok:'Restore', danger:true})) return;
                      try { const st = await restore(dir, cp()); dispatchEvent(new CustomEvent('oc:toast', { detail: st ? 'Restored · ' + st : 'Restored, nothing had changed' })); }
                      catch (e) { dispatchEvent(new CustomEvent('oc:toast', { detail: 'Could not restore: ' + e })); }
                    }}><Icon.retry /></button>
                  )}</Show>
                  <span class="msg-time">{clock(m.time?.created)}</span>
                </div>
              </div></Match>
              <Match when={m.type === 'assistant'}><Assistant m={m} live={!!live() && !asking() && m.id === liveAnswer(props.sid)} last={m.id === lastAssistant()} retry={retry} sid={props.sid} before={prevUser(off() + i())} since={live()?.since} /></Match>
              <Match when={m.type === 'idle' && m.outcome === 'interrupted' && !askOf(msgs().slice(0, off() + i()) as any, true, props.sid)}><div class="note">Interrupted</div></Match>
              <Match when={m.type === 'idle' && m.outcome === 'failed' && !(state.msgs[props.sid] || []).some((x: any) => x.type === 'assistant' && x.error && (x.error.message || x.error.name) === ((m as any).error?.message || (m as any).error?.name))}><div class="note err">{(m as any).error?.message || 'The turn failed.'}</div></Match>
              <Match when={m.type === 'compaction'}><Compacted m={m as any} /></Match>
              <Match when={m.type === 'shell'}><div class="tool" data-s="done"><div class="tool-h"><span class="wc-tic"><L.SquareTerminal size={15} /></span><b>Bash</b><span class="arg">({(m as any).command})</span></div></div></Match>
            </Switch>
            <SwarmCards sid={props.sid} from={off() + i() === 0 ? 0 : m.time.created} to={next(off() + i())} />
          </>)}
        </For>
        <For each={hookRuns[props.sid] || []}>{(r) => <HookRow r={r} />}</For>
        <For each={state.perms[props.sid] || []}>{(p) => <Ask sid={props.sid} p={p} />}</For>
        <For each={state.forms[props.sid] || []}>{(f) => <Question f={f} />}</For>
        <Show when={asking()} keyed>{(f) => <Question f={f} />}</Show>
        <Show when={live() && !asking() && !(state.perms[props.sid] || []).length && !(state.forms[props.sid] || []).length}>{(_) => <LiveStatus sid={props.sid} />}</Show>
      </div>
      <Show when={away()}><button class="jump" classList={{ live: !!live() }} aria-label="Jump to latest" title="Jump to latest" onClick={toBottom}><Icon.down /></button></Show>
    </div>
    </>
  );
}
