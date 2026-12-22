import { snapshot, remember } from './checkpoints';
// App state: chats, their messages and what the agent is doing right now.
// The backend's event stream keeps it live; full reloads only happen when a
// step ends, so long replies never re-download.
import { createStore, produce, reconcile } from 'solid-js/store';
import { createSignal } from 'solid-js';
import * as api from './api';
import type { RawMessage, RawPart, Session, Model, ModelRef } from './api';
export { fail };
import { prefs } from './prefs';
import { invoke } from '@tauri-apps/api/core';
import { preamble } from './account';
import { applyTo, prefixFor } from './instructions';
import { appPrefixFor, ungive } from './appAgent';
import { cleanPrompt } from './hidden';
import type { Form } from './harness';
import { askOf, askReply } from './ask';
import { isShared } from './teamGuard';

/** chats that should not ping when they finish (swarm agents report through their card) */
export const quiet = new Set<string>();
const turnFns: ((sid: string) => void)[] = [];
export const onTurnDone = (fn: (sid: string) => void) => { turnFns.push(fn); return () => { const i = turnFns.indexOf(fn); if (i >= 0) turnFns.splice(i, 1); }; };
const backFns: ((type: string, d: any) => void)[] = [];
/** every engine event, for parts that keep their own state */
export const onBackend = (fn: (type: string, d: any) => void) => { backFns.push(fn); };
function done(sid: string) {
  if (document.hasFocus() || quiet.has(sid)) return;
  if (prefs.notify) {
    const x = s.sessions.find((y) => y.id === sid);
    invoke('notify', { title: 'WestCode', body: `${x ? titleOf(x) : 'Your chat'} is ready` }).catch(() => {});
  }
  chime();
}
function chime() {
  if (!prefs.sound) return;
  const a = new AudioContext(), o = a.createOscillator(), g = a.createGain();
  o.frequency.setValueAtTime(880, a.currentTime); o.frequency.exponentialRampToValueAtTime(1320, a.currentTime + 0.12);
  g.gain.setValueAtTime(0.0001, a.currentTime); g.gain.exponentialRampToValueAtTime(0.12, a.currentTime + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + 0.5);
  o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + 0.5); o.onended = () => a.close();
}

export type Retry = { until: number; attempt?: number; why?: string };
export type Live = { since: number; /** when this verb began */ at: number; verb: string; retry?: Retry };

type AgentNews = 'working' | 'done' | 'error' | 'interrupted';
const agentFns: ((n: AgentNews) => void)[] = [];
export const onAgent = (fn: (n: AgentNews) => void) => { agentFns.push(fn); };
const tell = (n: AgentNews) => agentFns.forEach((f) => f(n));

type State = {
  sessions: Session[];
  active: string | null;
  msgs: Record<string, RawMessage[]>;
  live: Record<string, Live | undefined>;
  liveMsg: Record<string, string | undefined>;
  models: Model[];
  draftModel: ModelRef | null;
  online: boolean;
  /** the folder new chats work in; '' shows chats from every folder */
  project: string;
  /** folders you opened, newest first */
  folders: string[];
  /** permission requests waiting for an answer, by chat */
  perms: Record<string, api.Permission[] | undefined>;
  /** questions the agent is waiting on, by chat */
  forms: Record<string, Form[] | undefined>;
  /** chat / build (code) / plan, for chats not started yet */
  agent: string;
  /** names you gave chats (the backend cannot rename) */
  titles: Record<string, string>;
  freebuff: api.Freebuff | null;
};

const savedFolders = (): string[] => { try { return JSON.parse(localStorage.getItem('oc:folders') || '[]'); } catch { return []; } };
const [s, set] = createStore<State>({
  sessions: [], active: null, msgs: {}, live: {}, liveMsg: {}, models: [], draftModel: null, online: false,
  project: localStorage.getItem('oc:project') ?? '', folders: savedFolders(), perms: {}, forms: {},
  agent: localStorage.getItem('oc:agent') || 'build', freebuff: null, titles: (() => { try { return JSON.parse(localStorage.getItem('oc:titles') || '{}'); } catch { return {}; } })(),
});
export const state = s;

const [error, setError] = createSignal<string | null>(null);
export { error };
const fail = (e: unknown) => setError(api.plain(e));
export const clearError = () => setError(null);

let refreshVersion = 0;
let refreshTimer: number | undefined;
export function refreshSessions(delay = 0) {
  const version = ++refreshVersion;
  clearTimeout(refreshTimer);
  refreshTimer = window.setTimeout(() => api.listSessions().then((l) => { if (version === refreshVersion) set('sessions', reconcile(l, { key: 'id' })); }).catch(fail), delay);
}

// back / forward through the chats you opened
const hist: (string | null)[] = [null];
let at = 0;
const [historyVersion, invalidateHistory] = createSignal(0);
export const canBack = () => (historyVersion(), at > 0);
export const canForward = () => (historyVersion(), at < hist.length - 1);
export function back() { if (at > 0) { at--; open(hist[at], false); } }
export function forward() { if (at < hist.length - 1) { at++; open(hist[at], false); } }

export const titleOf = (x: Session) => cleanPrompt(s.titles[x.id] || '') || cleanPrompt(x.title || '') || 'New chat';
export function rename(sid: string, title: string) {
  title = title.trim();
  set('titles', sid, title || undefined!);
  localStorage.setItem('oc:titles', JSON.stringify(s.titles));
}

/** the agent of the open chat, or the one a new chat will use */
export const agentNow = () => (s.active && s.sessions.find((x) => x.id === s.active)?.agent) || s.agent;
export async function pickAgent(agent: string) {
  set('agent', agent);
  localStorage.setItem('oc:agent', agent);
  const sid = s.active;
  if (sid) {
    const i = s.sessions.findIndex((x) => x.id === sid);
    if (i >= 0) set('sessions', i, 'agent', agent);
    api.setAgent(sid, agent).catch(fail);
  }
}

export async function open(sid: string | null, record = true) {
  if (record && hist[at] !== sid) { hist.splice(at + 1); hist.push(sid); at = hist.length - 1; }
  set('active', sid);
  invalidateHistory(v => v + 1);
  if (sid) { loadPerms(sid); loadForms(sid); }
  if (sid && !s.msgs[sid]) await loadMessages(sid);
}

// ---- projects: every chat works in one folder ----
const dirOf = (x: Session) => x.location?.directory || '';
const same = (a: string, b: string) => a.toLowerCase().replace(/[\\/]+$/, '') === b.toLowerCase().replace(/[\\/]+$/, '');

/** folders that have chats, plus the ones you opened */
export const projects = (): string[] => {
  const out: string[] = [];
  for (const d of [...s.folders, ...s.sessions.map(dirOf)].filter((x) => !isShared('', x))) if (d && !out.some((o) => same(o, d))) out.push(d);
  return out;
};
/** several at once, without opening any */
export function addFolders(dirs: string[]) {
  set('folders', (l) => [...l, ...dirs.filter((d) => !l.some((f) => same(f, d)))].slice(0, 80));
  localStorage.setItem('oc:folders', JSON.stringify(s.folders));
}
export const inProject = (x: Session) => !s.project || same(dirOf(x), s.project);

export function setProject(dir: string) {
  set('project', dir);
  import('./commands').then((c) => c.loadProjectCommands(dir || s.sessions[0]?.location?.directory || ''));
  localStorage.setItem('oc:project', dir);
  if (dir && !s.folders.some((f) => same(f, dir))) {
    set('folders', (l) => [dir, ...l].slice(0, 80));
    localStorage.setItem('oc:folders', JSON.stringify(s.folders));
  }
  const cur = s.sessions.find((x) => x.id === s.active);
  if (cur && !inProject(cur)) open(null);
}

export function forgetFolder(dir: string) {
  set('folders', (l) => l.filter((f) => !same(f, dir)));
  localStorage.setItem('oc:folders', JSON.stringify(s.folders));
  if (same(s.project, dir)) setProject('');
}

// ---- permission requests ----
// the permission mode (Settings, or the chip by the composer) answers what it may;
// the rest become cards in the chat
/** a chat that may carry someone else's words: nothing is answered, run or remembered for it automatically */
const shared = (sid: string) => isShared(sid, s.sessions.find((x) => x.id === sid)?.location?.directory);
async function gate(sid: string, p: api.Permission) {
  if (shared(sid)) { set('perms', sid, (l) => [...(l || []).filter((x) => x.id !== p.id), p]); return; }
  // the whole request goes along: for Freebuff's "execute" calls the code is what matters
  const resources = [...(p.resources || []), JSON.stringify(p).slice(0, 40000)];
  const { mustAsk } = await import('./harness');
  const ok = !mustAsk(p) && prefs.permMode !== 'manual' && await invoke<boolean>('auto_approve', { mode: prefs.permMode, action: p.action, resources }).catch(() => false);
  if (ok) { api.replyPermission(sid, p.id, 'once').catch(() => set('perms', sid, (l) => [...(l || []), p])); return; }
  set('perms', sid, (l) => [...(l || []).filter((x) => x.id !== p.id), p]);
}

async function loadPerms(sid: string) {
  try { set('perms', sid, []); for (const p of await api.listPermissions(sid)) gate(sid, p); } catch { /* older backends have none */ }
}

async function loadForms(sid: string) {
  try { set('forms', sid, reconcile((await api.api<{ data: Form[] }>(`/api/session/${sid}/form`)).data || [])); } catch { /* older engines have none */ }
}

export async function answer(sid: string, id: string, decision: 'once' | 'always' | 'reject') {
  try {
    await api.replyPermission(sid, id, decision === 'always' && shared(sid) ? 'once' : decision);
    set('perms', sid, l => (l || []).filter(p => p.id !== id));
  } catch (e) { fail(e); }
}

/** start following a chat that is not open, so its stream lands in state.msgs */
export const watch = (sid: string) => (s.msgs[sid] ? Promise.resolve() : loadMessages(sid));
const reads = new Map<string, symbol>();
const [loadState, setLoadState] = createStore<Record<string, 'busy' | 'error' | undefined>>({});
export { loadState };
export async function loadMessages(sid: string) {
  const request = Symbol();
  reads.set(sid, request);
  if (!s.msgs[sid]) setLoadState(sid, 'busy');
  try {
    const list = await api.listMessages(sid);
    if (reads.get(sid) !== request) return;
    const pending = (s.msgs[sid] || []).filter(m => m.id.startsWith('tmp-'));
    set('msgs', sid, reconcile([...list,...pending], { key: 'id' }));
    setLoadState(sid, undefined);
  } catch (e) {
    if (reads.get(sid) !== request) return;
    if (s.msgs[sid]) fail(e);
    else setLoadState(sid, 'error');
  } finally {
    if (reads.get(sid) === request) reads.delete(sid);
  }
}

const pending = new Map<string, number>();
function reloadMessage(sid: string, mid: string) {
  if (pending.has(mid)) return;
  pending.set(mid, window.setTimeout(async () => {
    pending.delete(mid);
    try { upsert(sid, await api.getMessage(sid, mid)); } catch { /* it may not exist yet */ }
  }, 250));
}

function upsert(sid: string, m: RawMessage, at?: number) {
  if (!s.msgs[sid]) return;
  const i = s.msgs[sid].findIndex((x) => x.id === m.id);
  if (i >= 0) set('msgs', sid, i, reconcile(m));
  else set('msgs', sid, (l) => { if (at != null && at <= l.length) { const c = [...l]; c.splice(at, 0, m); return c; } return [...l, m]; });
}

/** Streaming deltas go straight into the open assistant message. */
function part(sid: string, mid: string, kind: 'text' | 'reasoning', ordinal: number, fn: (p: RawPart & { text: string }) => void) {
  const list = s.msgs[sid];
  if (!list) return;
  let i = list.at(-1)?.id === mid ? list.length - 1 : list.findIndex((x) => x.id === mid);
  if (i < 0) {
    upsert(sid, { id: mid, type: 'assistant', time: { created: Date.now() }, content: [] });
    i = s.msgs[sid].findIndex((x) => x.id === mid);
  }
  set('msgs', sid, i, produce((m) => {
    m.content ??= [];
    let index = 0;
    let p = m.content.find(p => p.type === kind && index++ === ordinal) as (RawPart & { text: string }) | undefined;
    if (!p) { p = kind === 'reasoning' ? { type: 'reasoning', text: '', time: { created: Date.now() } } : { type: 'text', text: '' }; m.content.push(p); }
    fn(p);
  }));
}

/** the answer being written now. Until a new one has begun there is none: the last answer belongs to your previous message */
export const liveAnswer = (sid: string): string | undefined => {
  if (s.liveMsg[sid]) return s.liveMsg[sid];
  const l = s.msgs[sid] || [];
  for (let i = l.length - 1; i >= 0; i--) { if (l[i].type === 'assistant') return l[i].id; if (l[i].type === 'user') return undefined; }
  return undefined;
};

const [skipped, setSkipped] = createStore<Record<string, true>>({});
/** a question Freebuff is waiting on in this chat (its ask_user tool), unless you skipped it */
export const askFor = (sid: string): Form | null => { const f = askOf(s.msgs[sid] || [], !!s.live[sid], sid); return f && !skipped[f.id] ? f : null; };
const ending = new Set<string>(); // chats whose wait we end ourselves: not an interruption worth a warning
/** end Freebuff's wait, so what you say next is the answer and not a queued message */
async function endAsk(sid: string) {
  const f = askFor(sid); if (!f) return;
  if (s.live[sid]) {
    ending.add(sid); setTimeout(() => ending.delete(sid), 8000);
    await api.interrupt(sid);
    for (let i = 0; i < 60 && s.live[sid]; i++) await new Promise((r) => setTimeout(r, 100));
    if (s.live[sid]) { setLive(sid, null); set('liveMsg', sid, undefined!); }
  }
  setSkipped(f.id, true);
}
export const skipAsk = (f: Form) => endAsk(f.sessionID);
export const answerAsk = (f: Form, answer: Record<string, unknown>) => send(askReply(f, answer));

const setLive = (sid: string, verb: string | null, retry?: Retry) =>
  set('live', sid, verb === null ? undefined : { since: s.live[sid]?.since ?? Date.now(), at: s.live[sid]?.verb === verb ? s.live[sid]!.at : Date.now(), verb, retry });

// a model that never answers must not leave the chat on "Thinking" forever
const lastAct: Record<string, number> = {};
export const stalled: Record<string, boolean> = {};
const sig: Record<string, string> = {};
const stallCheck = () => {
  for (const sid of Object.keys(s.live)) {
    if (!s.live[sid]) { delete sig[sid]; continue; }
    const msgs = s.msgs[sid] || [];
    const last: any = msgs[msgs.length - 1];
    // anything changing (thinking included) counts as the model being alive
    const parts = (last?.content || []) as any[];
    const k = msgs.length + ':' + parts.length + ':' + parts.reduce((n, c) => n + String(c.text || '').length, 0);
    if (sig[sid] !== k) { sig[sid] = k; lastAct[sid] = Date.now(); }
    const answered = last && last.type === 'assistant' && parts.length > 0;
    if (!answered && !s.perms[sid]?.length && !s.forms[sid]?.length && Date.now() - Math.max(s.live[sid]!.since, lastAct[sid] || 0) > 90000) {
      stalled[sid] = true; delete sig[sid];
      api.interrupt(sid).catch(() => {});
      setLive(sid, null);
      dispatchEvent(new CustomEvent('oc:toast', { detail: 'The model didn\u2019t respond. Try another model.' }));
    }
  }
};
let stallTimer = 0, fbTimer = 0;

function onEvent(e: api.BackendEvent) {
  const d = e.data || {};
  const sid: string | undefined = d.sessionID;
  if (sid) lastAct[sid] = Date.now();
  backFns.forEach((f) => f(e.type, d));
  switch (e.type) {
    case 'session.created': case 'session.updated': case 'session.deleted': case 'session.title.updated':
      refreshSessions(200); return;
    case 'session.inbox.enqueued':
      dispatchEvent(new CustomEvent('oc:inbox'));
      if (sid && d.item?.type === 'user') upsert(sid, { id: d.inboxID, type: 'user', time: { created: Date.now() }, text: d.item.payload?.text ?? '', metadata: d.item.payload?.metadata, files: d.item.payload?.files });
      return;
    case 'permission.asked':
      if (sid) gate(sid, d as api.Permission);
      return;
    case 'form.created':
      if (d.form?.sessionID) { set('forms', d.form.sessionID, (l) => [...(l || []).filter((x) => x.id !== d.form.id), d.form]); if (!document.hasFocus()) done(d.form.sessionID); }
      return;
    case 'form.replied': case 'form.cancelled': {
      const id = d.id || d.formID || d.form?.id;
      for (const k of Object.keys(s.forms)) if (s.forms[k]?.some((x) => x.id === id)) set('forms', k, (l) => (l || []).filter((x) => x.id !== id));
      return;
    }
    case 'session.retry.scheduled':
      // the engine is waiting to try again: say so, and why, instead of a silent "Thinking"
      if (sid) { const at = Number(d.at) || Date.now(); lastAct[sid] = Math.max(Date.now(), at); setLive(sid, d.error?.type === 'provider.rate-limit' ? 'Rate limited' : 'Provider error', { until: at, attempt: d.attempt, why: String(d.error?.message || '').slice(0, 200) }); }
      return;
    case 'session.compaction.started': if (sid) setLive(sid, 'Compacting'); return;
    case 'session.compaction.ended': case 'session.compaction.failed':
      if (sid) loadMessages(sid);
      return;
    case 'permission.replied':
      if (sid) set('perms', sid, (l) => (l || []).filter((p) => p.id !== d.requestID));
      return;
    case 'session.execution.started': if (sid) { setLive(sid, 'Thinking'); tell('working'); } return;
    case 'session.step.started': if (sid) { setLive(sid, 'Thinking'); if (d.assistantMessageID) set('liveMsg', sid, d.assistantMessageID); upsert(sid, { id: d.assistantMessageID, type: 'assistant', time: { created: d.started || Date.now() }, model: d.model, content: [] }); } return;
    case 'session.reasoning.delta': if (sid) { setLive(sid, 'Thinking'); part(sid, d.assistantMessageID, 'reasoning', d.ordinal ?? 0, (p) => { p.text += d.delta; }); } return;
    case 'session.reasoning.ended': if (sid) part(sid, d.assistantMessageID, 'reasoning', d.ordinal ?? 0, (p) => { p.text = d.text ?? p.text; if (p.type === 'reasoning') p.time = { created: p.time?.created ?? Date.now(), completed: Date.now() }; }); return;
    case 'session.text.delta': if (sid) { setLive(sid, 'Writing'); part(sid, d.assistantMessageID, 'text', d.ordinal ?? 0, (p) => { p.text += d.delta; }); } return;
    case 'session.text.ended': if (sid) part(sid, d.assistantMessageID, 'text', d.ordinal ?? 0, (p) => { p.text = d.text ?? p.text; }); return;
    case 'session.step.ended': if (sid && d.assistantMessageID) reloadMessage(sid, d.assistantMessageID); return;
    case 'session.execution.succeeded': case 'session.execution.failed': case 'session.execution.interrupted':
      if (sid) { setLive(sid, null); set('liveMsg', sid, undefined!); if (s.msgs[sid]) loadMessages(sid).then(() => { if (shared(sid)) return; if (e.type.endsWith('succeeded')) turnFns.forEach((f) => f(sid)); afterTurn(sid, e.type, d); }); refreshSessions(300); if (e.type.endsWith('succeeded')) done(sid); else if (e.type.endsWith('interrupted') && ending.delete(sid)) return; else dispatchEvent(new CustomEvent('oc:turn-failed', { detail: { sid, text: e.type.endsWith('failed') ? String(d?.error?.message || (typeof d?.error === 'string' && d.error) || 'The turn failed.').slice(0, 160) : 'The turn was interrupted.' } })); tell(e.type.endsWith('succeeded') ? 'done' : e.type.endsWith('failed') ? 'error' : 'interrupted'); }
      return;
  }
  if (sid && e.type.startsWith('session.tool')) {
    // progress events carry no name: the step that is running keeps its label
    const v = s.live[sid]?.verb || '';
    if (d.name === 'question') setLive(sid, 'Waiting for your answer');
    else if (d.name) setLive(sid, `Running ${d.name}`);
    else if (/\.(success|succeeded|failed|completed)$/.test(e.type)) setLive(sid, 'Thinking');
    else if (!/^(Running|Waiting)/.test(v)) setLive(sid, 'Working');
    if (d.assistantMessageID) reloadMessage(sid, d.assistantMessageID);
  }
}

// a backend that has just started lists no models for a few seconds: keep asking
export async function loadModels(tries = 15) {
  for (let i = 0; i < tries; i++) {
    const list = await api.listModels().catch(() => []);
    const keys = (l: { providerID: string; id: string }[]) => l.map((m) => m.providerID + '/' + m.id).join();
    if (list.length) { if (keys(list) !== keys(s.models)) set('models', list); return; }
    await new Promise((r) => setTimeout(r, 1000 + i * 500));
  }
}

/** the engine names no default model either until its list is ready */
async function firstModel(): Promise<ModelRef | null> {
  for (let i = 0; i < 15; i++) {
    const m = await api.defaultModel().catch(() => null);
    if (m?.id) return { id: m.id, providerID: m.providerID };
    if (s.draftModel) return null;
    await new Promise((r) => setTimeout(r, 1000 + i * 500));
  }
  return null;
}

export async function loadFreebuff() {
  try { set('freebuff', await api.freebuff()); } catch { set('freebuff', null); }
  // signed in but its models are not listed here: the engine added them after this window asked
  if (s.freebuff?.connected && s.models.length && !s.models.some((m) => m.providerID === 'freebuff')) await loadModels(1);
}

export async function start() {
  loadFreebuff();
  if (!fbTimer) fbTimer = window.setInterval(() => { if (!document.hidden) loadFreebuff(); }, 60_000);
  if (!stallTimer) stallTimer = window.setInterval(stallCheck, 5000);
  // after a dropped connection, events were missed: reload what was running
  let wasUp = false;
  api.subscribe(onEvent, (up) => {
    set('online', up);
    if (up && wasUp === false && s.active) for (const sid of new Set([s.active, ...Object.keys(s.live).filter((k) => s.live[k])])) loadMessages(sid).catch(() => {});
    wasUp = up;
  });
  refreshSessions();
  setTimeout(() => import('./commands').then((c) => c.loadProjectCommands(s.project || s.sessions[0]?.location?.directory || '')).catch(() => {}), 2500);
  try {
    // providers join the engine's list one after another, so the first answer may be incomplete
    loadModels().then(() => { for (const t of [3000, 10_000, 30_000]) setTimeout(() => loadModels(1), t); });
    const saved = localStorage.getItem('oc:model');
    // a new chat uses the model you last picked, else your latest chat's model, else the backend default
    const recent = (await api.listSessions().catch(() => []))[0]?.model;
    const def = saved ? JSON.parse(saved) : recent ?? (await firstModel());
    if (def && !s.draftModel) set('draftModel', def); // keep one you picked while this waited
  } catch (e) { fail(e); }
}

export const currentModel = (): ModelRef | null =>
  (s.active && s.sessions.find((x) => x.id === s.active)?.model) || s.draftModel;

export async function pickModel(m: ModelRef) {
  localStorage.setItem('oc:model', JSON.stringify(m));
  set('draftModel', m);
  const sid = s.active;
  if (sid) {
    const i = s.sessions.findIndex((x) => x.id === sid);
    if (i >= 0) set('sessions', i, 'model', m);
    api.setModel(sid, m).catch(fail);
  }
}

export type SendOpts = {
  /** sent by the app itself (retry, continue), not by you */
  auto?: boolean;
  onFailure?: (sid: string | null) => void;
  /** what your bubble shows when the text sent is longer (slash commands, preferences) */
  display?: string;
  /** Agent Team seat to use instead of guessing */
  seat?: 'hard' | 'ask' | 'fix';
};

// ---- keeping weak models going ----
// After a turn: retry once or twice when it failed for a passing reason, nudge the
// model on when it stopped with its task list unfinished or mid-sentence, and
// compact the chat before it runs out of room. Limited per message you send.
const nudges: Record<string, number> = {};
async function afterTurn(sid: string, type: string, d: any) {
  // send() works on the open chat; never nudge one you've left
  if (!prefs.autoContinue || s.active !== sid) return;
  const n = nudges[sid] ?? 0;
  const msgs = s.msgs[sid] || [];
  const last = [...msgs].reverse().find((m) => m.type === 'assistant');
  if (type.endsWith('failed')) {
    const err = String(d?.error?.message || d?.error || last?.error?.message || '');
    const syntax = /plain JavaScript|SyntaxError|Unexpected token/i.test(err);
    const passing = syntax || /429|rate|overload|timeout|timed out|5\d\d|ECONN|network|temporar/i.test(err);
    if (!passing || n >= 2) return;
    nudges[sid] = n + 1;
    await new Promise((r) => setTimeout(r, syntax ? 800 : 4000 * (n + 1)));
    if (s.active !== sid || !prefs.autoContinue || s.live[sid] || nudges[sid] !== n + 1) return;
    return send(syntax
      ? 'Your last tool call failed with a syntax error. Do it again with plain JavaScript strings only: no backticks or template literals; join lines with "\\n".'
      : 'The last step failed for a temporary reason. Continue where you left off.', [], { display: '↻ Retrying', auto: true });
  }
  if (!type.endsWith('succeeded')) return;
  // compacting only happens when the user asks for it: by hand, or by setting a limit in the context menu
  if (prefs.autoCompact) {
    const [{ contextTokens, compact }, { usageOf }] = await Promise.all([import('./agentx'), import('./harness')]);
    const u = usageOf(sid, contextTokens);
    if (u.exact && u.limit && (u.used / u.limit) * 100 >= prefs.autoCompact) await compact(sid);
  }
  if (n >= 2) return;
  const todos = (await import('./feed')).latestTodos(msgs);
  const open = !!todos?.some((t) => t.status !== 'completed');
  const text = (last?.content || []).filter((p: any) => p.type === 'text').map((p: any) => p.text).join('\n').trim();
  const trailing = /(let me|now i'?ll|next,? i'?ll|i will now|i'll now|ich werde jetzt|als nächstes)[^.!?\n]*[:.]?\s*$/i.test(text.slice(-160)) || /:\s*$/.test(text);
  if ((!open && !trailing) || s.active !== sid || s.live[sid] || (nudges[sid] ?? 0) !== n) return;
  nudges[sid] = n + 1;
  return send(open ? 'Continue with the remaining tasks until everything is done and verified.' : 'Continue.', [], { display: '↻ Continue', auto: true });
}

const parseModel = (key: string): ModelRef | null => { const i = key.indexOf('/'); return i > 0 ? { providerID: key.slice(0, i), id: key.slice(i + 1) } : null; };

export async function send(text: string, files: string[] = [], opts: SendOpts = {}) {
  let sid = s.active;
  const project = s.project;
  const agent = s.agent;
  const selected = currentModel();
  const loc = project ? { directory: project } : s.sessions[0]?.location;
  const tmpId = 'tmp-' + crypto.randomUUID();
  const dropTmp = () => {
    if (sid && s.msgs[sid]) set('msgs', sid, l => l.filter(x => x.id !== tmpId));
  };
  let prepared = false;
  text = text.trim();
  if (!opts.auto && s.active) nudges[s.active] = 0;
  if (!text && !files.length) return;
  if (!text) text = files.length === 1 ? 'Look at the attached file.' : 'Look at the attached files.';
  const shown = opts.display ?? text;
  clearError();
  if (sid && !opts.auto && askFor(sid)) { try { await endAsk(sid); } catch (e) { opts.onFailure?.(sid); return fail(e); } }
  const wasBusy = sid && s.live[sid];
  try {
    // Agent Team: light messages go to a light model, decided locally in Rust
    let teamModel: ModelRef | null = null;
    let seatName = '';
    if (prefs.team) {
      const seat = opts.seat ?? (await invoke<'hard' | 'ask' | 'fix' | null>('classify', { text: shown }).catch(() => null));
      teamModel = seat ? parseModel(prefs.seats[seat]) : null;
      seatName = seat ? { hard: 'Architect', ask: 'Explainer', fix: 'Fixer' }[seat] : 'No seat matched';
      if (seat) setTeamNote(`${{ hard: 'Architect', ask: 'Explainer', fix: 'Fixer' }[seat]} · ${teamModel ? (s.models.find((m) => m.id === teamModel!.id && m.providerID === teamModel!.providerID)?.name || teamModel.id) : 'current model'}`);
    }
    // auto effort (your choice in the model menu): short plain questions think less, the rest use the default
    if (!teamModel && prefs.autoEffort && selected) {
      const info = s.models.find((m) => m.id === selected.id && m.providerID === selected.providerID);
      if (info?.variants?.some((v) => v.id === 'low')) {
        const simple = shown.length < 220 && !/\n|```|\b(build|implement|create|refactor|fix|debug|write|make|add)\b/i.test(shown);
        teamModel = { id: selected.id, providerID: selected.providerID, ...(simple ? { variant: 'low' } : {}) };
      }
    }

    let first = false;
    if (!sid) {
      // a new chat works in the chosen folder, else the folder of your latest chat
      const ses = await api.createSession({ location: loc, model: teamModel ?? selected ?? undefined, agent });
      set('msgs', ses.id, []);
      set('sessions', (l) => [ses, ...l.filter(x => x.id !== ses.id)]);
      sid = ses.id;
      if (!s.active && s.project === project) open(sid);
      first = true;
    } else if (teamModel) {
      const cur = s.sessions.find((x) => x.id === sid)?.model;
      if (!cur || cur.id !== teamModel.id || cur.providerID !== teamModel.providerID || cur.variant !== teamModel.variant) {
        await api.setModel(sid, teamModel);
        const i = s.sessions.findIndex((x) => x.id === sid);
        if (i >= 0) set('sessions', i, 'model', teamModel);
      }
    }
    if (seatName) setTeamPick(sid, seatName);
    // show your message at once; the real one replaces it

    set('msgs', sid, (l) => [...(l || []), { id: tmpId!, type: 'user', time: { created: Date.now() }, text: shown, files: files.map((f) => ({ name: f.split(/[\\/]/).pop() || f, path: f })) } as any]);

    const cpP = snapshot(s.sessions.find((x) => x.id === sid)?.location?.directory || s.project || undefined);
    const mine = !shared(sid); // a shared task keeps its own strict rules and never sees your memory or instructions
    if (mine) { const { equip } = await import('./harness'); await equip(sid, s.sessions.find((x) => x.id === sid)?.location?.directory, shown); }
    // your custom instructions travel with every message's chat
    if (mine) await applyTo(sid);
    // your profile (what to call you, instructions, memories) leads the first message
    const pre = !mine ? '' : (first ? await preamble() : '') + (await appPrefixFor(sid)) + prefixFor(sid);
    prepared = true;
    const body = pre + text;

    if (first) rename(sid, cleanPrompt(shown).replace(/\s+/g, ' ').slice(0, 60));
    setLive(sid, 'Thinking');
    const cp = await cpP;
    const u = await api.prompt(sid, body, files, body !== shown ? { displayText: shown } : undefined);
    // the enqueue event may already have put this message in; keep one, in the place it was sent
    const at = (s.msgs[sid] || []).findIndex(x => x.id === tmpId);
    dropTmp();
    remember(sid, u.id, cp);
    upsert(sid, { id: u.id, type: 'user', time: { created: u.time?.created ?? Date.now() }, text: body, metadata: body !== shown ? { displayText: shown } : undefined, files: files.map((f) => ({ name: api.baseName(f) })) }, at);
  } catch (e) {
    dropTmp();
    if (prepared && sid) ungive(sid);
    if (sid && !wasBusy) setLive(sid, null);
    opts.onFailure?.(sid);
    fail(e);
  }
}

const [teamPick, setTeamPick] = createStore<Record<string, string>>({});
/** the Agent Team seat that took this chat's latest message */
export { teamPick };
const [teamNote, setTeamNoteRaw] = createSignal<string | null>(null);
let noteTimer = 0;
function setTeamNote(t: string) { setTeamNoteRaw(t); clearTimeout(noteTimer); noteTimer = window.setTimeout(() => setTeamNoteRaw(null), 2600); }
export { teamNote };

export async function stop() {
  const sid = s.active;
  if (!sid) return;
  // the engine normally reports the interruption; if it stays quiet, stop showing the turn as running
  api.interrupt(sid).then(() => setTimeout(() => { if (s.live[sid]) { setLive(sid, null); set('liveMsg', sid, undefined!); if (s.msgs[sid]) loadMessages(sid); } }, 5000)).catch(fail);
}

const [deleting, setDeleting] = createStore<Record<string, boolean>>({});
export { deleting };
export async function remove(sid: string) {
  if (deleting[sid]) return;
  setDeleting(sid, true);
  try { await api.deleteSession(sid); }
  catch (e) { fail(e); return; }
  finally { setDeleting(sid, undefined!); }
  ++refreshVersion;
  const visible = s.sessions.filter(inProject);
  const index = visible.findIndex(x => x.id === sid);
  const next = index < 0 ? null : visible[index+1]?.id ?? visible[index-1]?.id ?? null;
  if (s.active === sid) open(next);
  for (let i = hist.length-1; i >= 0; i--) {
    if (hist[i] !== sid) continue;
    hist.splice(i,1);
    if (i <= at) at--;
  }
  for (let i = hist.length-1; i > 0; i--) {
    if (hist[i] !== hist[i-1]) continue;
    hist.splice(i,1);
    if (i <= at) at--;
  }
  invalidateHistory(v => v + 1);
  reads.delete(sid); setLoadState(sid, undefined);
  set('sessions', l => l.filter(x => x.id !== sid));
  set('msgs', sid, undefined!);
  set('perms', sid, undefined);
  set('forms', sid, undefined);
  set('live', sid, undefined);
  set('liveMsg', sid, undefined);
  delete lastAct[sid]; delete stalled[sid]; delete nudges[sid]; delete sig[sid];
  dispatchEvent(new CustomEvent('oc:forget-draft', {detail:sid}));
  rename(sid, '');
}
