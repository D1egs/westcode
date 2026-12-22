// Brings chats, projects and memory from other agents into WestCode. The
// reading happens in import.rs; a chat becomes a normal one you can go on with.
import { invoke } from '@tauri-apps/api/core';
import { api } from './api';
import { addFolders, refreshSessions, state } from './store';
import { factsOf, learn } from './harness';

export type Chat = { id: string; title: string; dir: string; gone: boolean; at: number };
export type Fact = { text: string; dir: string };
export type Source = { id: string; name: string; chats: Chat[]; facts: Fact[]; projects: string[]; note: string };
type Transcript = { said: { who: 'user' | 'assistant'; text: string; at: string }[]; skipped: number };
export const scan = () => invoke<Source[]>('import_scan');
/** the same chat always gets the same id, so it cannot come in twice */
export const newId = (src: string, id: string) => `ses_imp${src}${id.replace(/[^A-Za-z0-9]/g, '')}`;
export const known = (src: string, id: string) => state.sessions.some((x) => x.id === newId(src, id));

const RECENT = 120_000; // what the model reads again; everything stays visible to you
export async function importChat(src: Source, c: Chat, fallback: string): Promise<'done' | 'had'> {
  const t = await invoke<Transcript>('import_chat', { source: src.id, id: c.id }); const sid = newId(src.id, c.id); const dir = c.gone ? fallback : c.dir;
  const model = state.draftModel ?? { id: 'imported', providerID: src.id }; let last = 0; let n = 0;
  const key = sid.slice(4).slice(-40); const mid = () => `msg_${key}${String(n++).padStart(6, '0')}`;
  // the view pages by time, so no two messages may share one
  const tick = (at: string) => { const x = Date.parse(at); last = Math.max(last + 1, Number.isFinite(x) ? x : last + 1); return last; };
  last = Math.max(0, (Date.parse(t.said[0].at) || c.at) - 1);
  let cut = t.said.length, size = 0; while (cut > 0 && size + t.said[cut - 1].text.length <= RECENT) size += t.said[--cut].text.length; if (cut === t.said.length) cut--;
  const messages: unknown[] = [];
  t.said.forEach((m, i) => {
    if (i === cut && cut > 0) messages.push({ id: mid(), type: 'compaction', status: 'completed', reason: 'manual', time: { created: tick('') }, summary: `This chat was imported from ${src.name}. It is long, so only the newest part follows. It began with this request:\n\n${(t.said.find((x) => x.who === 'user')?.text || '').slice(0, 1500)}` });
    const created = tick(m.at);
    messages.push(m.who === 'user' ? { id: mid(), type: 'user', text: m.text, time: { created } } : { id: mid(), type: 'assistant', agent: 'build', model, content: [{ type: 'text', text: m.text }], finish: 'stop', time: { created, completed: created } });
  });
  const first = Date.parse(t.said[0].at) || c.at;
  try {
    await api('/api/experimental/session/import', { method: 'POST', body: JSON.stringify({ location: { directory: dir }, messages, info: { id: sid, projectID: 'global', title: c.title, cost: 0, tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } }, time: { created: first, updated: c.at }, location: { directory: dir }, metadata: { imported: { from: src.id, at: c.at, on: Date.now() } }, ...(state.draftModel ? { model: state.draftModel } : {}) } }) });
  } catch (e) { if (/already exists|409/i.test(String((e as Error)?.message || e))) return 'had'; throw e; }
  return 'done';
}
const ROOM = 60; // memory.projects and memory.everywhere keep this many each
/** never pushes out what is already remembered */
export function importFacts(facts: Fact[]) { let added = 0, full = 0; for (const f of facts) { if (factsOf(f.dir || undefined).length >= ROOM) full++; else if (learn(f.text, f.dir || undefined)) added++; } return { added, full }; }
export const hasFact = (f: Fact) => factsOf(f.dir || undefined).some((x) => x.toLowerCase() === f.text.toLowerCase());
export { addFolders, refreshSessions };

/** ask any other assistant for this, then paste its answer */
export const ASK = 'List everything you remember about me and how I like to work: preferences, tools, coding style, projects, and standing instructions. One fact per line, each starting with "- ". Use my own words where you can. Leave out passwords, keys, and anything private I would not want shared. No introduction, only the list.';
export function pasted(t: string): string[] { return t.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^(#|```|---)/.test(l)).map((l) => l.replace(/^([-*+•]|\d+[.)])\s+/, '').replace(/\*\*/g, '').trim()).filter((l) => l.length > 3).slice(0, ROOM); }
