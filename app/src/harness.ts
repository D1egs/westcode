// The agent harness: what the engine can do beyond sending messages.
// Context sizes, project memory, permission rules, background jobs, schedules, questions.
// Everything here talks to a real engine endpoint; nothing is simulated.
import { createStore } from 'solid-js/store';
import { api, baseName, type Model, type ModelRef, type RawMessage } from './api';
import { state, onBackend } from './store';
import { prefs } from './prefs';
import { designNote } from './design';
import { is3D, note3D, isVisible, TASTE } from './craft';
import { pickGuides } from './guides';
import { appDetails } from './appAgent';

const send = <T>(method: string, path: string, body?: unknown) => api<T>(path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
export const toast = (t: string) => dispatchEvent(new CustomEvent('oc:toast', { detail: t }));
export const why = (e: unknown) => (e instanceof Error ? e.message.replace(/^\d+ on \S+: /, '') : String(e));

// ---- models ----
export const modelOf = (r?: ModelRef | null): Model | undefined => (r ? state.models.find((m) => m.id === r.id && m.providerID === r.providerID) : undefined);
export const EFFORT: Record<string, string> = { none: 'Off', minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' };
const ORDER = Object.keys(EFFORT);
export const effortName = (v?: string) => (!v || v === 'default' ? 'Default' : EFFORT[v] || v[0].toUpperCase() + v.slice(1));
export const effortsOf = (m?: Model) => (m?.variants || []).map((v) => v.id).filter((v) => v !== 'default').sort((a, b) => (ORDER.indexOf(a) + 99) % 99 - (ORDER.indexOf(b) + 99) % 99);
export const kilo = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(n % 1e6 ? 1 : 0) + 'M' : n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '') + 'k' : String(Math.round(n)));

// ---- context: the engine's own token counts, not a guess ----
export type Usage = { used: number; limit: number; fresh: number; cached: number; output: number; exact: boolean };
const compacted = (m: any) => m.type === 'compaction' && (m.status === 'completed' || m.summary);
export function usageOf(sid: string, guess: (sid: string) => number): Usage {
  const msgs = state.msgs[sid] || [];
  let fresh = 0, cached = 0, output = 0, exact = false;
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i] as RawMessage;
    if (compacted(m)) break; // older counts describe a conversation the model no longer sees
    const t = m.type === 'assistant' ? m.tokens : undefined;
    if (t && t.input + (t.cache?.read || 0) + (t.cache?.write || 0) > 0) {
      fresh = t.input + (t.cache?.write || 0); cached = t.cache?.read || 0; output = t.output + (t.reasoning || 0); exact = true; break;
    }
  }
  const model = modelOf(state.sessions.find((x) => x.id === sid)?.model || state.draftModel);
  return { used: exact ? fresh + cached + output : guess(sid), limit: model?.limit?.context || 0, fresh, cached, output, exact };
}

// ---- project memory: facts the agent keeps, stored on this computer ----
type Memory = { everywhere: string[]; projects: Record<string, string[]> };
const read = <T,>(k: string, d: T): T => { try { return { ...d, ...JSON.parse(localStorage.getItem(k) || '{}') }; } catch { return d; } };
const [memory, setMemory] = createStore<Memory>(read('oc:memory', { everywhere: [], projects: {} }));
export { memory };
const saveMemory = () => localStorage.setItem('oc:memory', JSON.stringify(memory));
export const dirKey = (d?: string) => (d || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
export const factsOf = (dir?: string) => (dir ? memory.projects[dirKey(dir)] || [] : memory.everywhere);
const put = (dir: string | undefined, list: string[]) => { if (dir) setMemory('projects', dirKey(dir), list); else setMemory('everywhere', list); saveMemory(); };
/** false when it is already known */
export function learn(text: string, dir?: string) {
  const t = text.replace(/\s+/g, ' ').trim().slice(0, 400);
  const had = factsOf(dir);
  if (!t || had.some((x) => x.toLowerCase() === t.toLowerCase())) return false;
  put(dir, [...had, t].slice(-60));
  return true;
}
export const forget = (i: number, dir?: string) => put(dir, factsOf(dir).filter((_, k) => k !== i));
export const rewrite = (i: number, text: string, dir?: string) => { const t = text.trim(); if (t) put(dir, factsOf(dir).map((x, k) => (k === i ? t : x))); else forget(i, dir); };
export const memoryText = (dir?: string) => {
  const a = memory.everywhere, b = dir ? factsOf(dir) : [];
  return [a.length ? `What you remember about the user:\n${a.map((x) => '- ' + x).join('\n')}` : '', b.length ? `What you remember about this project:\n${b.map((x) => '- ' + x).join('\n')}` : ''].filter(Boolean).join('\n\n');
};

// ---- permission rules: checked by the engine before the permission mode is ---
export type Rule = { action: string; pattern: string; effect: 'allow' | 'ask' | 'deny' };
export const RULE_ACTIONS = [
  { id: 'shell', label: 'Command', eg: 'git push *' }, { id: 'edit', label: 'Edit file', eg: 'src/legacy/*' },
  { id: 'read', label: 'Read file', eg: '*.env' }, { id: 'webfetch', label: 'Web page', eg: 'https://example.com/*' },
  { id: 'external_directory', label: 'Outside folder', eg: '*' }, { id: 'subagent', label: 'Subagent', eg: '*' },
];
const [rules, setRulesRaw] = createStore<{ list: Rule[] }>({ list: (() => { try { const l = JSON.parse(localStorage.getItem('oc:rules') || '[]'); return Array.isArray(l) ? l : []; } catch { return []; } })() });
export const ruleList = () => rules.list;
export const setRules = (list: Rule[]) => { setRulesRaw('list', list); localStorage.setItem('oc:rules', JSON.stringify(list)); };
const glob = (p: string) => new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i');
/** you asked to be asked: the permission mode may not answer this one */
export const mustAsk = (p: { action: string; resources?: string[] }) => rules.list.some((r) => r.effect === 'ask' && r.action === p.action && (p.resources || []).some((x) => glob(r.pattern).test(x)));

// what each chat was last given, so an unchanged chat costs no extra requests
const synced = new Map<string, { mem: string; rules: string; design: string; three: boolean; extra: string; guides: string[]; taste: boolean; app: boolean }>();
const ruled = (): string[] => { try { return JSON.parse(localStorage.getItem('oc:ruled') || '[]'); } catch { return []; } };
const wantsApp = (t: string) => /\b(themes?|wallpapers?|swarms?|agents?|teams?|models?|commands?|settings?|artifacts?|widgets?|westcode|slider|hintergrund|modell)\b/i.test(t);
/** before a message: hand the chat its memory and rules. A rule that cannot be set stops the send. */
export async function equip(sid: string, dir?: string, text = '') {
  const mem = memoryText(dir), rl = JSON.stringify(rules.list), was = synced.get(sid);
  const path = `/api/experimental/session/${sid}/instructions/entries/westcode-memory`;
  if (was?.mem !== mem) await (mem ? send('PUT', path, { value: mem }) : send('DELETE', path)).catch(() => { /* memory is a help, not a safety net */ });
  if (was?.rules !== rl && (rules.list.length || ruled().includes(sid))) {
    await send('PATCH', `/api/session/${sid}`, { permissions: rules.list.map((r) => ({ action: r.action, resource: r.pattern, effect: r.effect })) });
    if (rules.list.length) localStorage.setItem('oc:ruled', JSON.stringify([...new Set([...ruled(), sid])].slice(-400)));
  }
  const design = designNote(sid);
  if (design && was?.design !== design) await send('PUT', `/api/experimental/session/${sid}/instructions/entries/westcode-design`, { value: design }).catch(() => { /* the first message carries it too */ });
  const three = !!was?.three || is3D(text);
  if (three && !was?.three) await send('PUT', `/api/experimental/session/${sid}/instructions/entries/westcode-3d`, { value: await note3D() }).catch(() => { /* a guide, not a requirement */ });
  // what this request needs, and nothing else: guides that fit, design taste, the app's own controls
  const { SKILLS } = await import('./catalog');
  const off = (() => { try { return JSON.parse(localStorage.getItem('oc:skills-removed') || '[]') as string[]; } catch { return []; } })();
  const fit = pickGuides(text, SKILLS, off).map((g) => g.name);
  const guides = fit.length ? [...new Set([...fit, ...(was?.guides || [])])].slice(0, 3) : (was?.guides || []).filter((n) => !off.includes(n));
  const taste = !!was?.taste || isVisible(text), app = !!was?.app || wantsApp(text);
  const extra = [taste ? TASTE : '', app ? appDetails() : '', ...guides.map((n) => SKILLS.find((s) => s.name === n)?.body.replace(/^---[\s\S]*?---\s*/, '') || '')].filter(Boolean).join('\n\n');
  if ((was?.extra || '') !== extra) await (extra ? send('PUT', `/api/experimental/session/${sid}/instructions/entries/westcode-guides`, { value: extra }) : send('DELETE', `/api/experimental/session/${sid}/instructions/entries/westcode-guides`)).catch(() => { /* help, not a requirement */ });
  synced.set(sid, { mem, rules: rl, design, three, extra, guides, taste, app });
}

export type Saved = { id: string; projectID: string; action: string; resource: string };
export const listSaved = () => api<{ data: Saved[] }>('/api/permission/saved').then((r) => r.data || []);
export const dropSaved = (id: string) => send('DELETE', `/api/permission/saved/${id}`);

// ---- background work ----
export type Job = { id: string; kind: string; sessionID: string; status: 'running' | 'completed' | 'error' | 'cancelled'; title?: string; time: { started: number; completed?: number }; command?: string; description?: string; childSessionID?: string };
export type Auto = { id: string; name: string; sessionID?: string; directory: string; status: 'active' | 'paused' | 'done'; nextDueAt?: number; runCount: number; lastRunAt?: number; lastOutcome?: string; trigger: { type: string; every?: string; cron?: string; at?: string }; action: { type: string; prompt?: string; command?: string } };
const [work, setWork] = createStore<{ jobs: Job[]; autos: Auto[]; error: string }>({ jobs: [], autos: [], error: '' });
export { work };
export async function loadWork() {
  try {
    const [j, a] = await Promise.all([api<{ data: Job[] }>('/api/experimental/job'), api<{ data: Auto[] }>('/api/experimental/automation')]);
    setWork({ jobs: j.data || [], autos: a.data || [], error: '' });
  } catch (e) { setWork('error', why(e)); }
}
export const cancelJob = (id: string) => send('POST', `/api/experimental/job/${id}/cancel`, {}).then(loadWork);
export const toBackground = (sid: string) => send('POST', `/api/session/${sid}/background`, {});
export const setAuto = (a: Auto, on: boolean) => send('POST', `/api/experimental/automation/${a.id}/${on ? 'resume' : 'pause'}`, {}).then(loadWork);
export const dropAuto = (id: string) => send('DELETE', `/api/experimental/automation/${id}`).then(loadWork);
export const addAuto = (sid: string, dir: string, prompt: string, trigger: { type: 'every'; every: string } | { type: 'cron'; cron: string }) =>
  send('POST', '/api/experimental/automation', { sessionID: sid, directory: dir, name: prompt.replace(/\s+/g, ' ').slice(0, 60), trigger, action: { type: 'prompt', prompt, to: { session: sid } } }).then(loadWork);
let workTimer = 0;
onBackend((type) => { if (type === 'experimental.job.updated' || type.startsWith('shell.')) { clearTimeout(workTimer); workTimer = window.setTimeout(loadWork, 300); } });

/** a queued message goes in at the next step, or waits until the turn is over */
export const deliver = (sid: string, id: string, delivery: 'steer' | 'queue') => send('PATCH', `/api/session/${sid}/inbox/${id}`, { delivery });

// ---- questions the agent asks ----
export type Field = { key: string; title?: string; description?: string; required?: boolean; type: 'string' | 'number' | 'integer' | 'boolean' | 'multiselect' | 'external'; placeholder?: string; options?: { value: string; label: string; description?: string }[]; custom?: boolean; default?: unknown; url?: string; hidden?: boolean };
export type Form = { id: string; sessionID: string; title: string; fields: Field[] };
export const replyForm = (f: Form, answer: Record<string, unknown>) => send('POST', `/api/session/${f.sessionID}/form/${f.id}/reply`, { answer });
export const cancelForm = (f: Form) => send('DELETE', `/api/session/${f.sessionID}/form/${f.id}`);

/** short label for where a message went, kept so routing is never a mystery */
export const routeLabel = (r: ModelRef) => { const m = modelOf(r); return (m?.name || r.id) + (r.variant && r.variant !== 'default' ? ` · ${effortName(r.variant)}` : ''); };
export const autoCompactAt = () => prefs.autoCompact;
export const shortDir = (d: string) => baseName(d);
