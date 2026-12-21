// Turns an assistant message into what the transcript shows: text, a folded
// thought, and Claude Code style tool rows ("Bash(npm test)", "Update(app.ts)").
// Freebuff's agent runs its tools itself and reports them inside its reasoning
// as "→ **tool** ```json input```" and "← **tool** ```result```" blocks, so
// those are lifted out into tool rows too.
import type { RawPart } from './api';

export type Block =
  | { kind: 'text'; text: string }
  | { kind: 'thought'; text: string; ms?: number }
  | { kind: 'tool'; key: string; verb: string; arg: string; status: 'running' | 'done' | 'error'; output: string; add: number; del: number; patch?: Hunk[]; content?: string; cmd?: string }
  | { kind: 'todos'; key: string; items: Todo[] };

export type Todo = { text: string; status: 'pending' | 'in_progress' | 'completed' };
export type Hunk = { rows: { t: ' ' | '+' | '-'; s: string }[] };

/** a small line diff: unchanged lines around the change are trimmed to 2 of context */
export function lineDiff(from: string, to: string): { add: number; del: number; hunk: Hunk } {
  const a = from.split('\n'), b = to.split('\n');
  let p = 0; while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let q = 0; while (q < a.length - p && q < b.length - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
  const rows: Hunk['rows'] = [];
  for (let i = Math.max(0, p - 2); i < p; i++) rows.push({ t: ' ', s: a[i] });
  const del = a.slice(p, a.length - q), add = b.slice(p, b.length - q);
  del.forEach((s) => rows.push({ t: '-', s })); add.forEach((s) => rows.push({ t: '+', s }));
  for (let i = a.length - q; i < Math.min(a.length, a.length - q + 2); i++) rows.push({ t: ' ', s: a[i] });
  return { add: add.length, del: del.length, hunk: { rows } };
}

const CODE_TOOLS = /^(execute|run_code|code|js|javascript)$/i;
/** Freebuff runs its tools through one "execute" call holding JavaScript
 *  (return await tools.write({...})). The finished call lists what it ran in
 *  metadata.toolCalls; while it streams, the code itself is read. */
export function subCalls(name: string, st: any): { name: string; input: any; status?: string }[] | null {
  const input = typeof st?.input === 'string' ? safeJson(st.input) : st?.input;
  const code = typeof input?.code === 'string' ? input.code : typeof input === 'string' && CODE_TOOLS.test(name) ? input : null;
  if (!CODE_TOOLS.test(name) && code == null) return null;
  const meta = st?.metadata?.toolCalls;
  if (Array.isArray(meta) && meta.length) return meta.map((c: any) => ({ name: String(c.tool || c.name || 'tool'), input: c.input, status: c.status }));
  if (!code) return null;
  const out: { name: string; input: any }[] = [];
  for (const m of code.matchAll(/tools\.([\w.]+)\(\s*\{([\s\S]{0,400})/g)) {
    const path = m[2].match(/\b(?:path|filePath|file_path)\s*:\s*['"`]([^'"`]+)/)?.[1];
    const cmd = m[2].match(/\b(?:command|cmd)\s*:\s*['"`]([^'"`\n]+)/)?.[1];
    out.push({ name: m[1].split('.').pop()!, input: path ? { path } : cmd ? { command: cmd } : {} });
  }
  return out.length ? out : null;
}
const expand = (name: string, st: any): { name: string; input: any }[] =>
  subCalls(name, st) || [{ name, input: typeof st?.input === 'string' ? safeJson(st.input) : st?.input }];

function todosOf(input: any): Todo[] | null {
  const list = input?.todos ?? input?.items;
  if (!Array.isArray(list)) return null;
  return list.map((t: any): Todo => ({
    text: String(t.content ?? t.text ?? t.title ?? t.activeForm ?? ''),
    status: /progress|active|doing/i.test(t.status) ? 'in_progress' : /done|complete/i.test(t.status) || t.done === true ? 'completed' : 'pending',
  })).filter((t) => t.text);
}

const VERBS: Record<string, string> = {
  bash: 'Bash', shell: 'Bash', run_terminal_command: 'Bash', terminal: 'Bash',
  edit: 'Update', str_replace: 'Update', apply_patch: 'Update', patch: 'Update', multiedit: 'Update',
  write: 'Write', write_file: 'Write', create_file: 'Write',
  read: 'Read', read_files: 'Read', read_file: 'Read', view: 'Read',
  grep: 'Search', glob: 'Search', code_search: 'Search', find_files: 'Search', list: 'List', list_directory: 'List',
  webfetch: 'Fetch', web_fetch: 'Fetch', websearch: 'Web Search', web_search: 'Web Search',
  question: 'Asked you', task: 'Agent', spawn_agents: 'Agent', todowrite: 'Update Todos', write_todos: 'Update Todos', skill: 'Skill',
};

export const verbOf = (name: string) =>
  VERBS[String(name || 'tool').toLowerCase()] || String(name || 'tool').replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

const short = (p: unknown) => String((p as any)?.path ?? (p as any)?.file ?? p ?? '').replace(/\\/g, '/').split('/').slice(-2).join('/');

function argOf(name: string, input: any): string {
  if (!input || typeof input !== 'object') return typeof input === 'string' ? input.slice(0, 120) : '';
  const v = VERBS[name.toLowerCase()];
  const path = input.path || input.filePath || input.file_path || input.file;
  if (v === 'Bash') return String(input.command || input.cmd || '').split('\n')[0].slice(0, 120);
  if (path && (v === 'Update' || v === 'Write' || v === 'Read')) return short(String(path));
  if (Array.isArray(input.paths)) return input.paths.map((p: string) => short(p)).join(', ').slice(0, 120);
  if (input.pattern || input.query) return String(input.pattern || input.query).slice(0, 120);
  if (input.url) return String(input.url).slice(0, 120);
  const first = Object.values(input).find((x) => typeof x === 'string') as string | undefined;
  return (first || '').split('\n')[0].slice(0, 120);
}

const lines = (s: unknown) => (typeof s === 'string' && s ? s.split('\n').length : 0);

export function diffOf(input: any): { add: number; del: number; patch?: Hunk[]; content?: string } {
  if (!input || typeof input !== 'object') return { add: 0, del: 0 };
  let add = 0, del = 0; const patch: Hunk[] = []; let content: string | undefined;
  const walk = (o: any) => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) return o.forEach(walk);
    const from = o.old_string ?? o.oldString ?? o.old_str ?? o.old ?? o.find, to = o.new_string ?? o.newString ?? o.new_str ?? o.new ?? o.replace;
    if (typeof from === 'string' && typeof to === 'string') { const d = lineDiff(from, to); add += d.add; del += d.del; patch.push(d.hunk); }
    else if (typeof o.content === 'string' && from === undefined) { add += lines(o.content); content = o.content; }
    for (const k of ['replacements', 'edits', 'changes']) if (o[k]) walk(o[k]);
  };
  walk(input);
  return { add, del, patch: patch.length ? patch : undefined, content };
}

function outputOf(result: unknown): string {
  const pick = (x: any): string => {
    if (x == null) return '';
    if (typeof x === 'string') { const s = x.trim(); if (/^[\[{]/.test(s)) { try { return pick(JSON.parse(s)); } catch { /* plain text */ } } return x; }
    if (Array.isArray(x)) return x.map(pick).filter(Boolean).join('\n');
    if (typeof x === 'object') {
      if (x.type === 'text' && typeof x.text === 'string') return pick(x.text);
      if (typeof x.content === 'string') return x.content;
      if ('value' in x) return pick(x.value);
      const out = [x.stdout, x.stderr, x.output, x.message, x.result].filter((s) => typeof s === 'string' && s.trim());
      if (out.length) return out.join('\n');
      if (typeof x.exitCode === 'number' && x.exitCode !== 0) return `exit code ${x.exitCode}`;
      return '';
    }
    return String(x);
  };
  return pick(result).trim();
}

export const MARK = /(→|←) \*\*([\w.:-]+)\*\*\s*\n```[\w-]*\n([\s\S]*?)\n```/g;

/** Freebuff reasoning: thinking text with tool calls and results mixed in. */
function splitReasoning(text: string, live: boolean, base: string, out: Block[], ms?: number) {
  let last = 0;
  let thought = '';
  const open = new Map<string, Block & { kind: 'tool' }>();
  let n = 0;
  for (const m of text.matchAll(MARK)) {
    thought += text.slice(last, m.index);
    last = m.index! + m[0].length;
    const [, dir, name, body] = m;
    let data: unknown = body;
    try { data = JSON.parse(body); } catch { /* plain text */ }
    if (dir === '→') {
      if (thought.trim()) { out.push({ kind: 'thought', text: thought.trim() }); thought = ''; }
      const row: Block & { kind: 'tool' } = { kind: 'tool', key: `${base}:${n++}`, verb: verbOf(name), arg: argOf(name, data), status: 'running', output: '', ...diffOf(data) };
      out.push(row);
      open.set(name, row);
    } else {
      const row = open.get(name);
      const output = outputOf(data);
      const failed = /"exitCode":\s*[1-9]|"error"\s*:\s*(?!null|false|""|\{\s*\})/.test(body);
      if (row) { row.output = output; row.status = failed ? 'error' : 'done'; open.delete(name); }
      else out.push({ kind: 'tool', key: `${base}:${n++}`, verb: verbOf(name), arg: '', status: failed ? 'error' : 'done', output, add: 0, del: 0 });
    }
  }
  thought += text.slice(last);
  // a call still being typed out shows as running, not as raw JSON
  thought = thought.replace(/(→|←) \*\*[\w.:-]+\*\*[\s\S]*$/, '');
  if (thought.trim()) out.push({ kind: 'thought', text: thought.trim(), ms });
  if (!live) for (const r of open.values()) if (r.status === 'running') r.status = 'done';
}

function tidy(b: Block) {
  if (b.kind !== 'tool' || !b.output) return;
  if (b.status === 'error') return;
  if (b.verb === 'Read') b.output = `Read ${b.output.split('\n').length} lines`;
  else if (b.verb === 'List' || b.verb === 'Search') { const n = b.output.split('\n').filter(Boolean).length; b.output = `Found ${n} ${n === 1 ? 'result' : 'results'}`; }
}

export function blocksOf(parts: RawPart[], live: boolean, base: string): Block[] {
  // one odd tool call must never take the whole chat down
  try { return blocksOfUnsafe(parts, live, base); }
  catch (e) { console.warn('could not read message', base, e); return (parts || []).filter((p: any) => p.type === 'text' && p.text).map((p: any) => ({ kind: 'text', text: p.text })); }
}
/** The engine joins the text a model writes before and after a tool call into one part with no gap
 *  ("…at it.Done — it works"). Start a new paragraph where a sentence ends and the next one begins with
 *  no space; code fences, inline code and links are left as they are. */
export function mendJoins(text: string): string {
  return text.split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`|\[[^\]\n]*\]\([^)\n]*\)|https?:\/\/\S+)/g)
    .map((seg, i) => (i % 2 ? seg : seg.replace(/([a-z0-9)][.!?])(?=[A-Z][a-z]{2,}\b)/g, '$1\n\n')))
    .join('');
}
function blocksOfUnsafe(parts: RawPart[], live: boolean, base: string): Block[] {
  const out: Block[] = [];
  parts.forEach((p, i) => {
    if (p.type === 'text') {
      if (!p.text) return;
      // a ```westcode {"action":"todos"} block becomes a task list in place
      let k = 0;
      const text = mendJoins(p.text).replace(/```westcode\s*\n([\s\S]*?)```/g, (m, body) => {
        try { const a = JSON.parse(body); const t = a?.action === 'todos' ? todosOf(a) : null; if (t) { out.push({ kind: 'text', text: '' }); out.push({ kind: 'todos', key: `${base}:w${i}:${k++}`, items: t }); return '\u0000'; } } catch { /* streaming */ }
        return m;
      });
      const pieces = text.split('\u0000');
      if (pieces.length === 1) { out.push({ kind: 'text', text }); return; }
      // keep text and lists in order
      const lists = out.splice(out.length - (pieces.length - 1) * 2).filter((x) => x.kind === 'todos');
      pieces.forEach((t, j) => { if (t.trim()) out.push({ kind: 'text', text: t }); if (lists[j]) out.push(lists[j]); });
      return;
    }
    if (p.type === 'reasoning') {
      const ms = p.time?.completed && p.time.created ? p.time.completed - p.time.created : undefined;
      splitReasoning(p.text || '', live, `${base}:r${i}`, out, ms);
      return;
    }
    if (p.type === 'tool') {
      const st = p.state || ({} as any);
      const input = typeof st.input === 'string' ? safeJson(st.input) : st.input;
      const todos = /todo/i.test(p.name) ? todosOf(input) : null;
      if (todos) { out.push({ kind: 'todos', key: p.id || `${base}:t${i}`, items: todos }); return; }
      const subs = subCalls(p.name, st);
      if (subs) {
        const output = st.status === 'error' ? outputOf(st.error) || 'failed' : outputOf(st.content);
        const bad = st.status === 'error' || /^\s*(SyntaxError|TypeError|ReferenceError|RangeError|Error):/.test(output);
        subs.forEach((c, k) => {
          const t = /todo/i.test(c.name) ? todosOf(c.input) : null;
          if (t) { out.push({ kind: 'todos', key: `${p.id || base + ':t' + i}:${k}`, items: t }); return; }
          const lastOne = k === subs.length - 1;
          out.push({
            kind: 'tool', key: `${p.id || base + ':t' + i}:${k}`, verb: verbOf(c.name), arg: argOf(c.name, c.input),
            status: c.status === 'error' || (lastOne && bad) ? 'error' : st.status === 'completed' || st.status === 'error' || !live ? 'done' : 'running',
            output: lastOne ? output : '', cmd: VERBS[c.name.toLowerCase()] === 'Bash' ? String(c.input?.command || '') : undefined, ...diffOf(c.input),
          });
        });
        return;
      }
      out.push({
        kind: 'tool', key: p.id || `${base}:t${i}`, verb: verbOf(p.name), arg: argOf(p.name, input),
        status: st.status === 'error' ? 'error' : st.status === 'completed' ? 'done' : live ? 'running' : 'done',
        output: st.status === 'error' ? outputOf(st.error) || 'failed' : outputOf(st.content), ...diffOf(input),
      });
    }
  });
  // consecutive thoughts read as one
  out.forEach(tidy);
  return out.filter((b) => b.kind !== 'text' || b.text).reduce<Block[]>((acc, b) => {
    const prev = acc[acc.length - 1];
    if (b.kind === 'thought' && prev?.kind === 'thought') { prev.text += '\n\n' + b.text; prev.ms = (prev.ms || 0) + (b.ms || 0) || undefined; }
    else acc.push(b);
    return acc;
  }, []);
}

function safeJson(s: string) { try { return JSON.parse(s); } catch { return s; } }

const EDITS = /^(write_file|write|create_file|str_replace|edit|multiedit|apply_patch|patch|edit_file|replace)$/i;

/** files the agent wrote, from tool parts and from Freebuff's reasoning, newest numbers win */
export function editedFiles(msgs: { content?: RawPart[] }[]): { file: string; additions: number; deletions: number; status: 'added' | 'modified' }[] {
  const out = new Map<string, { file: string; additions: number; deletions: number; status: 'added' | 'modified' }>();
  const note = (name: string, input: any) => {
    if (!EDITS.test(name) || !input || typeof input !== 'object') return;
    const file = input.path ?? input.file_path ?? input.filePath ?? input.file;
    if (typeof file !== 'string') return;
    const d = diffOf(input);
    const prev = out.get(file);
    const created = /write|create/i.test(name) && !prev;
    out.set(file, { file, additions: (prev?.additions || 0) + d.add, deletions: (prev?.deletions || 0) + d.del, status: prev?.status || (created ? 'added' : 'modified') });
  };
  for (const m of msgs) for (const p of m.content || []) {
    if (p.type === 'tool') for (const c of expand(p.name, p.state)) note(c.name, c.input);
    else if (p.type === 'reasoning') for (const x of p.text.matchAll(MARK)) if (x[1] === '→') { try { note(x[2], JSON.parse(x[3])); } catch { /* streaming */ } }
  }
  return [...out.values()];
}

/** one short readable sentence for the pet: no code, no JSON, no tool markers */
export function cleanForPet(t: string): string {
  const prose = t.replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/\{[\s\S]*$/, (m) => (/"\s*:/.test(m) ? ' ' : m))
    .split('\n').filter((l) => !/^\s*[[\]{}"]|"\s*:\s*/.test(l)).join(' ')
    .replace(/`[^`]*`/g, (m) => m.slice(1, -1)).replace(/[#*_>|]+/g, '').replace(/\s+/g, ' ').trim();
  const s = prose.match(/[^.!?]+[.!?]+/g) || [prose];
  const last = (s[s.length - 1] || '').trim();
  return last.length > 110 ? last.slice(0, 109).trimEnd() + '…' : last;
}

export type FileOp = { op: 'delete'; path: string } | { op: 'write'; path: string; content: string } | { op: 'replace'; path: string; from: string; to: string; all: boolean };

/** how to take a turn's file edits back, and how to put them back again */
export function undoPlan(msgs: { content?: RawPart[] }[]): { undo: FileOp[]; redo: FileOp[]; partial: boolean } {
  const calls: { name: string; input: any }[] = [];
  for (const m of msgs) for (const p of m.content || []) {
    if (p.type === 'tool') calls.push(...expand(p.name, p.state));
    else if (p.type === 'reasoning') for (const x of p.text.matchAll(MARK)) if (x[1] === '→') { try { calls.push({ name: x[2], input: JSON.parse(x[3]) }); } catch { /* streaming */ } }
  }
  const undo: FileOp[] = [], redo: FileOp[] = [], seen = new Set<string>();
  let partial = false;
  for (const { name, input } of calls) {
    if (!EDITS.test(name) || !input || typeof input !== 'object') continue;
    const path = input.path ?? input.file_path ?? input.filePath ?? input.file;
    if (typeof path !== 'string') continue;
    const edits: any[] = Array.isArray(input.edits) ? input.edits : [input];
    const isWrite = /write|create/i.test(name) && typeof input.content === 'string';
    if (isWrite) {
      if (seen.has(path)) { partial = true; continue; }
      // a file the turn created can be removed; overwriting one that existed can't be reversed
      undo.unshift({ op: 'delete', path });
      redo.push({ op: 'write', path, content: input.content });
    } else {
      for (const e of edits) {
        const from = e.oldString ?? e.old_string ?? e.old_str, to = e.newString ?? e.new_string ?? e.new_str;
        if (typeof from !== 'string' || typeof to !== 'string') { partial = true; continue; }
        const all = !!(e.replaceAll ?? e.replace_all);
        undo.unshift({ op: 'replace', path, from: to, to: from, all });
        redo.push({ op: 'replace', path, from, to, all });
      }
    }
    seen.add(path);
  }
  return { undo, redo, partial };
}

export type DiffLine = { k: 'add' | 'del' | 'ctx' | 'hunk'; t: string; a?: number; b?: number };

/** every write/edit call in a chat, in order, as { file, name, input } */
function editCalls(msgs: { content?: RawPart[] }[]): { file: string; name: string; input: any }[] {
  const out: { file: string; name: string; input: any }[] = [];
  const note = (name: string, input: any) => {
    if (!EDITS.test(name) || !input || typeof input !== 'object') return;
    const file = input.path ?? input.file_path ?? input.filePath ?? input.file;
    if (typeof file === 'string') out.push({ file, name, input });
  };
  for (const m of msgs) for (const p of m.content || []) {
    if (p.type === 'tool') for (const c of expand(p.name, p.state)) note(c.name, c.input);
    else if (p.type === 'reasoning') for (const x of p.text.matchAll(MARK)) if (x[1] === '→') { try { note(x[2], JSON.parse(x[3])); } catch { /* streaming */ } }
  }
  return out;
}

/** a unified diff per file built from the chat's own write/edit calls. Line numbers are
 *  exact while the file's content is known (it was written in this chat), else left out. */
export function fileDiffs(msgs: { content?: RawPart[] }[]): Map<string, DiffLine[]> {
  const out = new Map<string, DiffLine[]>();
  const known = new Map<string, string>();
  for (const { file, name, input } of editCalls(msgs)) {
    const rows = out.get(file) || [];
    out.set(file, rows);
    const prev = known.get(file);
    if (/write|create/i.test(name) && typeof input.content === 'string') {
      const next: string = input.content;
      if (prev == null) {
        rows.push({ k: 'hunk', t: `@@ -0,0 +1,${next.split('\n').length} @@ ${rows.length ? 'rewritten' : 'new file'}` });
        next.split('\n').forEach((t, i) => rows.push({ k: 'add', t, b: i + 1 }));
      } else pushHunk(rows, prev, next, 0);
      known.set(file, next);
      continue;
    }
    const edits: any[] = Array.isArray(input.edits) ? input.edits : [input];
    for (const e of edits) {
      const from = e.oldString ?? e.old_string ?? e.old_str ?? e.old, to = e.newString ?? e.new_string ?? e.new_str ?? e.new;
      if (typeof from !== 'string' || typeof to !== 'string') continue;
      const cur = known.get(file);
      const at = cur != null ? cur.indexOf(from) : -1;
      if (cur != null && at >= 0) {
        const line = cur.slice(0, at).split('\n').length - 1;
        pushHunk(rows, from, to, line);
        known.set(file, (e.replaceAll ?? e.replace_all) ? cur.split(from).join(to) : cur.slice(0, at) + to + cur.slice(at + from.length));
      } else {
        known.delete(file);
        pushHunk(rows, from, to, -1);
      }
    }
  }
  return out;
}

/** a hunk for from→to; `start` is the 0-based line where `from` begins, -1 when unknown */
function pushHunk(rows: DiffLine[], from: string, to: string, start: number) {
  const { hunk } = lineDiff(from, to);
  const a0 = from.split('\n'), b0 = to.split('\n');
  let p = 0; while (p < a0.length && p < b0.length && a0[p] === b0[p]) p++;
  const first = Math.max(0, p - 2);
  let a = start >= 0 ? start + first + 1 : undefined, b = a;
  const dels = hunk.rows.filter((r) => r.t !== '+').length, adds = hunk.rows.filter((r) => r.t !== '-').length;
  rows.push({ k: 'hunk', t: a != null ? `@@ -${a},${dels} +${b},${adds} @@` : '@@ edit @@' });
  for (const r of hunk.rows) {
    if (r.t === '+') rows.push({ k: 'add', t: r.s, b: b != null ? b++ : undefined });
    else if (r.t === '-') rows.push({ k: 'del', t: r.s, a: a != null ? a++ : undefined });
    else rows.push({ k: 'ctx', t: r.s, a: a != null ? a++ : undefined, b: b != null ? b++ : undefined });
  }
}

/** undo ops for one file's edits in a chat */
export function undoPlanFor(msgs: { content?: RawPart[] }[], file: string) {
  const p = undoPlan(msgs);
  const same = (o: FileOp) => o.path === file;
  return { undo: p.undo.filter(same), redo: p.redo.filter(same), partial: p.partial };
}

/** the newest task list in a chat, for the pinned panel over the message box */
export function latestTodos(msgs: { type?: string; id?: string; content?: RawPart[] }[]): Todo[] | null {
  // only the last few replies matter, and most hold no list at all
  for (let i = msgs.length - 1, seen = 0; i >= 0 && seen < 8; i--) {
    const m = msgs[i];
    if (m.type !== 'assistant') continue;
    seen++;
    if (!(m.content || []).some((p: any) => /todo/i.test(p.name || '') || /todo/i.test(p.text || '') || /todo/i.test(JSON.stringify(p.state?.metadata?.toolCalls || '')))) continue;
    const b = blocksOf(m.content || [], false, m.id || String(i)).filter((x) => x.kind === 'todos');
    if (b.length) return (b[b.length - 1] as { items: Todo[] }).items;
  }
  return null;
}
