// Agent extras: message queue, fork, compact, context size, usage, MCP, git.
import { api } from './api';
import { state, open, refreshSessions, loadMessages } from './store';

const post = <T>(p: string, b: unknown = {}) => api<T>(p, { method: 'POST', body: JSON.stringify(b) });
const loc = (dir?: string) => (dir ? '?location[directory]=' + encodeURIComponent(dir.split(String.fromCharCode(92)).join('/')) : '');
const toast = (t: string) => dispatchEvent(new CustomEvent('oc:toast', { detail: t }));

export type InboxItem = { id: string; delivery?: 'steer' | 'queue'; type?: string; item?: { type?: string; payload?: { text?: string } }; payload?: { text?: string }; text?: string };
export const listInbox = (sid: string) => api<{ data: InboxItem[] }>(`/api/session/${sid}/inbox`).then((r) => r.data || []).catch(() => [] as InboxItem[]);
export const cancelInbox = (sid: string, id: string) => api(`/api/session/${sid}/inbox/${id}`, { method: 'DELETE' });
export const inboxText = (x: InboxItem) => x.item?.payload?.text ?? x.payload?.text ?? x.text ?? '';

/** New chat holding everything up to and including message `id`. */
export async function forkAt(sid: string, id: string) {
  const msgs = state.msgs[sid] || [];
  const i = msgs.findIndex((m) => m.id === id);
  const next = i >= 0 ? msgs.slice(i + 1).find((m) => m.type === 'user' || m.type === 'assistant') : undefined;
  try {
    const r = await post<{ data: { id: string } }>(`/api/session/${sid}/fork`, next ? { before: next.id } : {});
    refreshSessions(); await open(r.data.id); toast('Branched into a new chat');
  } catch (e) { toast('Could not branch: ' + (e instanceof Error ? e.message : e)); }
}

const compacting = new Set<string>();
export async function compact(sid: string) {
  if (compacting.has(sid)) return;
  compacting.add(sid);
  const before = [...(state.msgs[sid] || [])].reverse().find((m: any) => m.type === 'compaction')?.id;
  try {
    await post(`/api/session/${sid}/compact`, {});
    toast('Compacting the conversation…');
    // the summary arrives as a "compaction" message; reload until it is there
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      await loadMessages(sid).catch(() => {});
      const c = [...(state.msgs[sid] || [])].reverse().find((m: any) => m.type === 'compaction') as any;
      if (c && c.id !== before && c.status === 'failed') { toast('Could not compact: ' + (c.error?.message || 'the model gave no usable summary') + '. Nothing was lost.'); break; }
      if (c && c.id !== before && (c.status === 'completed' || c.summary)) { toast('Compacted'); break; }
    }
  } catch (e) { toast('Could not compact: ' + (e instanceof Error ? e.message : e)); }
  compacting.delete(sid);
}

/** after a compaction the model only sees its summary and what came later */
const sinceCompaction = (msgs: any[]) => {
  for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i].type === 'compaction' && (msgs[i].status === 'completed' || msgs[i].summary)) return msgs.slice(i);
  return msgs;
};

/** Rough context size: characters / 4 over everything the model sees. */
const ctxCache = new Map<string, { at: number; len: number; n: number }>();
export function contextTokens(sid: string) {
  // walking every part is costly; while a reply streams, refresh at most every 2s
  const all = state.msgs[sid] || [];
  const c = ctxCache.get(sid);
  if (c && c.len === all.length && Date.now() - c.at < 2000) return c.n;
  const v = countTokens(sid);
  ctxCache.set(sid, { at: Date.now(), len: all.length, n: v });
  return v;
}
function countTokens(sid: string) {
  let n = 0;
  for (const m of sinceCompaction(state.msgs[sid] || [])) {
    n += String((m as any).text || (m as any).summary || '').length;
    for (const p of (m as any).content || []) n += String(p.text || '').length + JSON.stringify(p.state?.input || '').length + JSON.stringify(p.state?.content || '').length * 0.5;
  }
  return Math.round(n / 4);
}

export type Stats = { sessions: number; prompts: number; steps: number; tokens: { input: number; output: number; reasoning: number; cache: { read: number; write: number } }; cost: number; activeDays: number; streak: number; activity: { date: string; steps: number }[]; models?: { model: { id: string; providerID?: string }; steps?: number; tokens?: any; cost?: number }[]; tools?: { totals?: { calls: number; succeeded: number; failed: number } } };
export const getStats = (from?: number) => api<{ data: Stats }>('/api/experimental/session/stats' + (from ? `?from=${from}` : '')).then((r) => r.data)
  .catch((e) => { if (from) return api<{ data: Stats }>(`/api/experimental/session/stats?from=${encodeURIComponent(new Date(from).toISOString())}`).then((r) => r.data); throw e; });

export type Mcp = { name: string; title?: string; status: { status: string; error?: string } };
export const listMcp = () => api<{ data: Mcp[] }>('/api/mcp').then((r) => r.data || []);
export const mcpToggle = (name: string, on: boolean) => post(`/api/experimental/mcp/${encodeURIComponent(name)}/${on ? 'connect' : 'disconnect'}`);

export type Branch = { name: string; current?: boolean; remote?: boolean };
export const gitBranches = (dir?: string) => api<{ data: any[] }>('/api/vcs/branch' + loc(dir)).then((r) => r.data || []).catch(() => []);
export const gitStatus = (dir?: string) => api<{ data: any[] }>('/api/vcs/status' + loc(dir)).then((r) => r.data || []).catch(() => []);
