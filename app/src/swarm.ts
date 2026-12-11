// Swarm: several agents work on one task at once, each in its own chat, and
// report back through a live card in the chat that started them.
import { createStore } from 'solid-js/store';
import * as api from './api';
import { state, open, rename, send, currentModel, quiet, watch, titleOf } from './store';

const extractText = (m: api.RawMessage) => (m.content || []).filter((p) => p.type === 'text').map((p) => (p as { text: string }).text).join('\n').trim();

export type Role = { id: string; name: string; agent: 'build' | 'plan'; color: string; brief: string };
export const ROLES: Role[] = [
  { id: 'builder', name: 'Builder', agent: 'build', color: '#e0a14a', brief: 'You are the Builder. Implement the task end to end. Make the changes, keep them small and clean, and finish with a short summary of what you changed.' },
  { id: 'architect', name: 'Architect', agent: 'plan', color: '#7aa2f7', brief: 'You are the Architect. Do not edit files. Study the code and design the best approach: the files involved, the steps, and the trade-offs. Finish with a clear numbered plan.' },
  { id: 'reviewer', name: 'Reviewer', agent: 'plan', color: '#f7768e', brief: 'You are the Reviewer. Do not edit files. Look for bugs, risks and edge cases the task could hit in this code. Finish with a ranked list of concerns and how to address each.' },
  { id: 'researcher', name: 'Researcher', agent: 'plan', color: '#9ece6a', brief: 'You are the Researcher. Do not edit files. Find everything relevant in the codebase and explain how it works today. Finish with the facts someone needs before changing it.' },
  { id: 'tester', name: 'Tester', agent: 'build', color: '#bb9af7', brief: 'You are the Tester. Write or update tests that prove the task works, run them, and report what passes and fails.' },
  { id: 'solo', name: 'Solo', agent: 'build', color: '#73daca', brief: 'Do the task as well as you can, then summarise your result.' },
];
export const roleOf = (id: string) => ROLES.find((r) => r.id === id) || ROLES[0];

export type Member = { role: string; model: api.ModelRef | null };
export type Lane = Member & { sid: string };
export type Swarm = { id: string; parent: string; task: string; lanes: Lane[]; started: number; merged?: boolean; auto: boolean };

export const PRESETS: { id: string; name: string; note: string; members: (m: api.ModelRef | null) => Member[] }[] = [
  { id: 'trio', name: 'Trio', note: 'Architect, Builder, Reviewer', members: (m) => ['architect', 'builder', 'reviewer'].map((role) => ({ role, model: m })) },
  { id: 'scout', name: 'Scouts', note: 'Research and review, no edits', members: (m) => ['researcher', 'architect', 'reviewer'].map((role) => ({ role, model: m })) },
  { id: 'ship', name: 'Ship it', note: 'Builder and Tester', members: (m) => ['builder', 'tester'].map((role) => ({ role, model: m })) },
  { id: 'race', name: 'Model race', note: 'Same task, three models', members: () => state.models.slice(0, 3).map((x) => ({ role: 'solo', model: { id: x.id, providerID: x.providerID } })) },
];

const saved = (): Swarm[] => { try { return JSON.parse(localStorage.getItem('oc:swarms') || '[]'); } catch { return []; } };
const [swarms, setSwarms] = createStore<{ list: Swarm[] }>({ list: saved() });
export { swarms };
const persist = () => localStorage.setItem('oc:swarms', JSON.stringify(swarms.list.slice(-30)));
for (const sw of swarms.list) for (const l of sw.lanes) quiet.add(l.sid);

export const swarmChildren = () => new Set(swarms.list.flatMap((s) => s.lanes.map((l) => l.sid)));
export const swarmsOf = (parent: string) => swarms.list.filter((s) => s.parent === parent);

/** lane status from the live store */
export function laneState(l: Lane) {
  const live = state.live[l.sid];
  const msgs = state.msgs[l.sid] || [];
  const last = [...msgs].reverse().find((m) => m.type === 'assistant');
  const asks = state.perms[l.sid] || [];
  const tools = msgs.reduce((n, m) => n + (m.content || []).filter((p) => p.type === 'tool').length, 0);
  const failed = !!last?.error || msgs.some((m) => m.type === 'idle' && m.outcome === 'failed');
  const text = last ? extractText(last) : '';
  const status: 'asking' | 'working' | 'done' | 'failed' | 'waiting' = asks.length ? 'asking' : live ? 'working' : failed ? 'failed' : last && text ? 'done' : 'waiting';
  return { status, verb: live?.verb || '', text, tools, asks };
}

export async function launch(task: string, members: Member[], auto = true) {
  let parent = state.active;
  const dir = state.project || undefined;
  if (!parent) {
    const p = await api.createSession({ location: dir ? { directory: dir } : undefined, model: currentModel() || undefined, agent: 'build' });
    parent = p.id;
    rename(parent, 'Swarm: ' + task.slice(0, 48));
    await open(parent);
  }
  const lanes: Lane[] = await Promise.all(members.map(async (m, i) => {
    const r = roleOf(m.role);
    const model = m.model || currentModel() || undefined;
    const c = await api.createSession({ location: dir ? { directory: dir } : undefined, model, agent: r.agent });
    quiet.add(c.id);
    rename(c.id, `${r.name} · ${task.slice(0, 40)}`);
    await watch(c.id);
    const others = members.filter((_, j) => j !== i).map((o) => roleOf(o.role).name).join(', ');
    const body = `${r.brief}\n\nYou are one of ${members.length} agents working on this at the same time${others ? ` (the others: ${others})` : ''}. Stay inside your role.\n\nTask: ${task}`;
    await api.prompt(c.id, body, [], { displayText: task });
    return { ...m, model: model || null, sid: c.id };
  }));
  setSwarms('list', (l) => [...l, { id: crypto.randomUUID(), parent: parent!, task, lanes, started: Date.now(), auto }]);
  persist();
}

/** hand every agent's result to the main chat and ask it to combine them */
export async function merge(sw: Swarm) {
  const parts = sw.lanes.map((l) => {
    const r = roleOf(l.role); const st = laneState(l);
    const m = state.models.find((x) => x.id === l.model?.id)?.name || l.model?.id || 'model';
    return `### ${r.name} (${m})\n${st.text || '(no answer)'}`;
  }).join('\n\n');
  setSwarms('list', (x) => x.id === sw.id, 'merged', true); persist();
  await open(sw.parent);
  await send(`Several agents worked on this task in parallel:\n\n${sw.task}\n\nTheir results follow. Combine them into one answer: what was done, what they agree on, where they disagree and which is right, and the next steps. Be concise.\n\n${parts}`, [], { display: `Merge swarm results · ${sw.lanes.length} agents` });
}

export function forget(sw: Swarm) { setSwarms('list', (l) => l.filter((x) => x.id !== sw.id)); persist(); }
export const laneTitle = (sid: string) => { const s = state.sessions.find((x) => x.id === sid); return s ? titleOf(s) : ''; };

