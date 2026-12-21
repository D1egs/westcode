// Swarm: several agents work on one task at once, each in its own chat, and
// report back through a live card in the chat that started them.
import { createStore } from 'solid-js/store';
import { createEffect, createRoot } from 'solid-js';
import * as api from './api';
import { state, open, rename, send, currentModel, quiet, watch, titleOf } from './store';

const extractText = (m: api.RawMessage) => (m.content || []).filter((p) => p.type === 'text').map((p) => (p as { text: string }).text).join('\n').trim();

export type Role = { id: string; name: string; agent: 'build' | 'plan'; color: string; brief: string };
export const ROLES: Role[] = [
  { id: 'builder', name: 'Builder', agent: 'build', color: 'var(--warn)', brief: 'You are the Builder. Implement the task end to end. Make the changes, keep them small and clean, and finish with a short summary of what you changed.' },
  { id: 'architect', name: 'Architect', agent: 'plan', color: 'var(--info)', brief: 'You are the Architect. Do not edit files. Study the code and design the best approach: the files involved, the steps, and the trade-offs. Finish with a clear numbered plan.' },
  { id: 'reviewer', name: 'Reviewer', agent: 'plan', color: 'var(--bad)', brief: 'You are the Reviewer. Do not edit files. Look for bugs, risks and edge cases the task could hit in this code. Finish with a ranked list of concerns and how to address each.' },
  { id: 'researcher', name: 'Researcher', agent: 'plan', color: 'var(--ok)', brief: 'You are the Researcher. Do not edit files. Find everything relevant in the codebase and explain how it works today. Finish with the facts someone needs before changing it.' },
  { id: 'tester', name: 'Tester', agent: 'build', color: 'var(--accent)', brief: 'You are the Tester. Write or update tests that prove the task works, run them, and report what passes and fails.' },
  { id: 'solo', name: 'Solo', agent: 'build', color: 'var(--dim)', brief: 'Do the task as well as you can, then summarise your result.' },
];
export const roleOf = (id: string) => ROLES.find((r) => r.id === id) || ROLES[0];

export type Member = { role: string; model: api.ModelRef | null; name?: string; job?: string };
export type Lane = Member & { sid: string; name?: string };
export type TeamMsg = { from: string; to: string; text: string; at: number };
export type Swarm = { id: string; parent: string; task: string; lanes: Lane[]; started: number; merged?: boolean; auto: boolean; chat?: TeamMsg[]; total?: number };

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
// after load: store.ts may not be initialised yet when this module runs (import cycle)
queueMicrotask(() => { for (const sw of swarms.list) for (const l of sw.lanes) quiet.add(l.sid); });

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
  // what it is doing right now: the running tool, Claude Code style ("Read src/app.ts")
  const parts = (last?.content || []) as any[];
  const t = [...parts].reverse().find((p) => p.type === 'tool');
  const arg = (i: any) => String(i?.filePath || i?.path || i?.command || i?.pattern || i?.url || i?.query || i?.description || '').split(/[\\/]/).slice(-2).join('/').slice(0, 70);
  const doing = live && t && t.state?.status !== 'completed' ? `${t.name.replace(/^.*[_.]/, '').replace(/^\w/, (c: string) => c.toUpperCase())} ${arg(t.state?.input)}`.trim() : '';
  return { status, verb: live?.verb || '', text, tools, asks, doing };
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
  // big swarms queue: only RUN_AT_ONCE agents work at the same time, the rest start as slots free up
  const id = crypto.randomUUID();
  setSwarms('list', (l) => [...l, { id, parent: parent!, task, lanes: [], started: Date.now(), auto, total: members.length }]);
  persist();
  const roles = [...new Set(members.map((m) => roleOf(m.role).name))].join(', ');
  const roster = [...new Set(members.map((m) => m.name ? `${m.name} (${roleOf(m.role).name})` : ''))].filter(Boolean);
  const rosterLine = roster.length ? `\nYour teammates: ${roster.slice(0, 40).join(', ')}${roster.length > 40 ? ` and ${roster.length - 40} more` : ''}.` : '';
  const count: Record<string, number> = {};
  const alive = () => swarms.list.some((x) => x.id === id && !x.merged);
  const busy = () => (swarms.list.find((x) => x.id === id)?.lanes || []).filter((l) => ['working', 'asking'].includes(laneState(l).status)).length;
  for (let i = 0; i < members.length; i++) {
    while (alive() && busy() >= RUN_AT_ONCE) await new Promise((ok) => setTimeout(ok, 1500));
    if (!alive()) break; // dismissed or merged: stop starting agents
    const m = members[i]; const r = roleOf(m.role);
    const n = (count[r.id] = (count[r.id] || 0) + 1);
    // the AI may name its own team members; otherwise role + number
    const taken = new Set((swarms.list.find((x) => x.id === id)?.lanes || []).map((l) => l.name));
    let name = m.name || (members.filter((x) => x.role === m.role).length > 1 ? `${r.name} ${n}` : r.name);
    for (let k = 2; taken.has(name); k++) name = `${m.name || r.name}${k}`;
    try {
      const model = m.model || currentModel() || undefined;
      const c = await api.createSession({ location: dir ? { directory: dir } : undefined, model, agent: r.agent });
      quiet.add(c.id);
      rename(c.id, `${name} · ${task.slice(0, 40)}`);
      await watch(c.id);
      const body = `${r.brief}${m.job ? `\n\nYour job on this team: ${m.job}` : ''}\n\nYou are ${name}, one of ${members.length} agents on this task (roles: ${roles}). Stay inside your role. Before working, load the skills whose descriptions fit your job (combine several when useful) and follow their quality bar.${rosterLine}\n\nYou can message teammates: put a line on its own starting with @Name: or @RoleName: (for example @Nova: please check the auth change) or @Team: for everyone. Messages from teammates arrive as [Team] notes; use them, and reply the same way when it helps.\n\nTask: ${task}`;
      setSwarms('list', (x) => x.id === id, 'lanes', (ls) => [...ls, { ...m, model: model || null, sid: c.id, name }]);
      persist();
      await api.prompt(c.id, body, [], { displayText: task });
      await new Promise((ok) => setTimeout(ok, 800));
    } catch (e) { console.warn('swarm agent failed to start', e); await new Promise((ok) => setTimeout(ok, 5000)); }
  }
}
export const RUN_AT_ONCE = 100;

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


/* ---------- team channel: agents message each other ---------- */
const sent = new Set<string>(JSON.parse(localStorage.getItem('oc:team-sent') || '[]'));
const mark = (k: string) => { sent.add(k); localStorage.setItem('oc:team-sent', JSON.stringify([...sent].slice(-400))); };
const AT = /^\s*@([A-Za-z]+\d*)\s*:\s*(.+)$/gm;

const HOPS = 40; // a swarm stops relaying after this many messages, so agents cannot chat forever
async function deliver(sw: Swarm, from: Lane, toRole: string, text: string) {
  if ((sw.chat?.length || 0) >= HOPS) return;
  const fromName = from.name || roleOf(from.role).name;
  const live = (l: Lane) => laneState(l).status !== 'done' && laneState(l).status !== 'failed';
  const targets = sw.lanes.filter((l) => l.sid !== from.sid && live(l) && (toRole === 'team' || roleOf(l.role).name.toLowerCase() === toRole || l.role === toRole || l.name?.toLowerCase().replace(/\s+/g, '') === toRole))
    .sort((a, b) => Number(b.role === from.role) - Number(a.role === from.role)).slice(0, 12);
  if (!targets.length) return;
  const msg: TeamMsg = { from: fromName, to: toRole === 'team' ? 'Team' : targets[0].name || roleOf(targets[0].role).name, text, at: Date.now() };
  setSwarms('list', (x) => x.id === sw.id, 'chat', (c) => [...(c || []), msg]); persist();
  for (const t of targets) { try { await api.prompt(t.sid, `[Team] ${fromName}: ${text}`, [], { displayText: `${fromName}: ${text.slice(0, 80)}` }); } catch (e) { console.warn('team message failed', e); } }
}

createRoot(() => createEffect(() => {
  for (const sw of swarms.list) {
    if (sw.merged) continue;
    for (const l of sw.lanes) {
      const msgs = state.msgs[l.sid] || [];
      for (const m of msgs) {
        if (m.type !== 'assistant' || !m.time?.completed || m.time.completed < sw.started) continue;
        const text = extractText(m);
        for (const [, to, body] of text.matchAll(AT)) {
          const k = `${m.id}:${to}:${body.slice(0, 40)}`;
          if (sent.has(k)) continue; mark(k);
          void deliver(sw, l, to.toLowerCase(), body.trim());
        }
      }
      // a finished agent shares its result with the ones still working
      const st = laneState(l);
      const k = `done:${l.sid}`;
      if (st.status === 'done' && !sent.has(k)) {
        mark(k);
        if (sw.lanes.some((o) => o.sid !== l.sid && laneState(o).status === 'working')) void deliver(sw, l, 'team', `I finished. My result:\n${st.text.slice(0, 1500)}`);
      }
    }
  }
}));
