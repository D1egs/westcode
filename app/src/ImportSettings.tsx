// Settings: bring chats, projects and memory from other agents.
import { createMemo, createResource, createSignal, For, Show } from 'solid-js';
import { invoke } from '@tauri-apps/api/core';
import { Check, Copy } from 'lucide-solid';
import { ASK, addFolders, hasFact, importChat, importFacts, known, pasted, refreshSessions, scan, type Chat, type Fact, type Source } from './importer';
import { baseName } from './api';
import { projects } from './store';
import { toast } from './ui';
import './import.css';

const same = (a: string, b: string) => a.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase() === b.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
const [busy, setBusy] = createSignal(''); // outlives the page: closing Settings does not stop or repeat an import
export function ImportSettings() {
  const [found, { refetch }] = createResource(() => scan().catch((e) => { toast('Could not look for other agents: ' + String(e)); return [] as Source[]; }));
  return <>
    <h2>Import</h2>
    <p class="mem-p">Bring your chats, projects and memory from other agents on this computer. The originals are only read, never changed, and everything stays on this computer.</p>
    <Show when={!found.loading} fallback={<p class="mem-p imp-wait"><span class="spin" /> Looking for other agents…</p>}>
      <For each={found()} fallback={<p class="mem-p">No other agent found. WestCode looks for Claude Code, Codex and Gemini.</p>}>{(s) => <From s={s} again={refetch} />}</For>
    </Show>
    <Paste />
  </>;
}
function From(p: { s: Source; again: () => void }) {
  const newFacts = createMemo(() => p.s.facts.filter((f) => !hasFact(f))); const newProjects = createMemo(() => p.s.projects.filter((d) => !projects().some((x) => same(x, d)))); const newChats = createMemo(() => p.s.chats.filter((c) => !known(p.s.id, c.id)));
  const [tab, setTab] = createSignal<'chats' | 'projects' | 'memory' | ''>('');
  const [off, setOff] = createSignal<Set<unknown>>(new Set()); const has = (x: unknown) => !off().has(x);
  const flip = (x: unknown) => setOff((o) => { const n = new Set(o); if (!n.delete(x)) n.add(x); return n; });
  const list = (k: string): unknown[] => (k === 'chats' ? newChats() : k === 'projects' ? newProjects() : newFacts()); const picked = (k: string) => list(k).filter(has); const total = () => ['chats', 'projects', 'memory'].reduce((n, k) => n + picked(k).length, 0);
  const all = (k: string, on: boolean) => setOff((o) => { const n = new Set(o); list(k).forEach((x) => (on ? n.delete(x) : n.add(x))); return n; });
  const go = async () => {
    if (busy()) return; setBusy(p.s.id); const chats = picked('chats') as Chat[], dirs = picked('projects') as string[], facts = picked('memory') as Fact[]; let ok = 0; const bad: string[] = [];
    try {
      addFolders(dirs); const mem = importFacts(facts); const spare = chats.some((c) => c.gone) ? await invoke<string>('make_dir', { sub: 'imported' }) : '';
      for (const [i, c] of chats.entries()) { setBusy(`${p.s.id}:${i + 1}/${chats.length}`); try { await importChat(p.s, c, spare); ok++; } catch (e) { bad.push(`${c.title}: ${(e as Error)?.message || e}`); } }
      refreshSessions(); toast([ok ? `${ok} chat${ok === 1 ? '' : 's'}` : '', dirs.length ? `${dirs.length} project${dirs.length === 1 ? '' : 's'}` : '', mem.added ? `${mem.added} memor${mem.added === 1 ? 'y' : 'ies'}` : ''].filter(Boolean).join(', ') + ` imported from ${p.s.name}` + (mem.full ? `. ${mem.full} did not fit: memory is full` : '') + (bad.length ? `. ${bad.length} failed, first: ${bad[0].slice(0, 140)}` : ''));
    } catch (e) { toast('Import stopped: ' + ((e as Error)?.message || String(e))); } finally { setBusy(''); }
  };
  const Head = (q: { k: 'chats' | 'projects' | 'memory'; name: string }) => <Show when={list(q.k).length}><button class="imp-t" classList={{ on: tab() === q.k }} aria-expanded={tab() === q.k} onClick={() => setTab(tab() === q.k ? '' : q.k)}>{q.name}<small>{picked(q.k).length === list(q.k).length ? list(q.k).length : `${picked(q.k).length} of ${list(q.k).length}`}</small></button></Show>;
  const Row = (q: { x: unknown; a: string; b?: string; t?: string }) => <label class="imp-r" title={q.t}><input type="checkbox" checked={has(q.x)} onChange={() => flip(q.x)} /><span><b>{q.a}</b><Show when={q.b}><small>{q.b}</small></Show></span></label>;
  return <section class="imp">
    <div class="imp-h"><h3>{p.s.name}</h3><Show when={newChats().length + newProjects().length + newFacts().length} fallback={<Show when={p.s.chats.length + p.s.projects.length + p.s.facts.length}><small class="imp-ok"><Check size={14} /> All imported</small></Show>}><button class="btn main" disabled={!!busy() || !total()} onClick={() => void go()}>{busy().startsWith(p.s.id) ? <><span class="spin" /> {busy().split(':')[1] || 'Importing'}</> : 'Import'}</button></Show></div>
    <div class="imp-ts"><Head k="chats" name="Chats" /><Head k="projects" name="Projects" /><Head k="memory" name="Memory" /></div>
    <Show when={p.s.note}><p class="mem-p">{p.s.note}</p></Show>
    <Show when={tab() && list(tab()).length}><div class="imp-l">
      <label class="imp-r all"><input type="checkbox" checked={picked(tab()).length === list(tab()).length} onChange={(e) => all(tab(), e.currentTarget.checked)} /><span>All</span></label>
      <Show when={tab() === 'chats'}><For each={newChats()}>{(c) => <Row x={c} a={c.title} t={c.dir} b={`${c.gone ? 'Folder no longer exists' : baseName(c.dir)} · ${new Date(c.at).toLocaleDateString()}`} />}</For></Show>
      <Show when={tab() === 'projects'}><For each={newProjects()}>{(d) => <Row x={d} a={baseName(d)} b={d} />}</For></Show>
      <Show when={tab() === 'memory'}><For each={newFacts()}>{(f) => <Row x={f} a={f.text} b={f.dir ? 'Only in ' + baseName(f.dir) : 'Everywhere'} />}</For></Show>
    </div></Show>
  </section>;
}
function Paste() {
  const [t, setT] = createSignal(''); const [ok, setOk] = createSignal(false); const facts = () => pasted(t());
  return <section class="imp"><div class="imp-h"><h3>Another assistant</h3><button class="btn" onClick={() => navigator.clipboard.writeText(ASK).then(() => { setOk(true); setTimeout(() => setOk(false), 1600); }).catch(() => toast('Could not copy'))}>{ok() ? <Check size={14} /> : <Copy size={14} />} Copy question</button></div>
    <p class="mem-p">For ChatGPT, Cursor and others: ask it the copied question, then paste its answer here.</p>
    <textarea class="imp-p" rows="4" value={t()} onInput={(e) => setT(e.currentTarget.value)} placeholder="- I prefer TypeScript" aria-label="Memory from another assistant" />
    <Show when={facts().length}><button class="btn main" onClick={() => { const r = importFacts(facts().map((text) => ({ text, dir: '' }))); setT(''); toast(r.added ? `${r.added} added to memory` + (r.full ? `, ${r.full} did not fit` : '') : r.full ? 'Memory is full. Forget something first.' : 'Already remembered'); }}>Add {facts().length} to memory</button></Show></section>;
}
