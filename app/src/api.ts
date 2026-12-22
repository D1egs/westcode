// Talks to the opencode backend (v2 API under /api). The Rust shell starts it
// and hands over its address and credentials; the UI never stores them.
import { invoke } from '@tauri-apps/api/core';

export type Backend = { url: string; auth: string; pid: number };
export type ModelRef = { id: string; providerID: string; variant?: string };
export type Location = { directory?: string };

export type Session = {
  id: string;
  title?: string;
  agent?: string;
  model?: ModelRef;
  time: { created: number; updated: number };
  location?: Location;
  metadata?: { imported?: { from: string; at: number; on: number } };
};

export type Model = {
  id: string;
  providerID: string;
  name: string;
  enabled?: boolean;
  status?: string;
  variants?: { id: string }[];
  limit?: { context: number; input?: number; output: number };
  cost?: { input: number; output: number }[];
  capabilities?: { tools?: boolean; input?: string[] };
};

export type ToolState = { status: 'streaming' | 'running' | 'completed' | 'error'; input?: unknown; content?: unknown[]; metadata?: Record<string, unknown>; error?: unknown };
export type RawPart =
  | { type: 'text'; text: string }
  | { type: 'reasoning'; text: string; time?: { created: number; completed?: number } }
  | { type: 'tool'; id: string; name: string; state: ToolState; time?: { created: number; completed?: number } };

export type RawMessage = {
  id: string;
  type: string;
  time: { created: number; completed?: number };
  text?: string;
  files?: { name?: string; mime?: string; source?: { uri?: string } }[];
  metadata?: { displayText?: string } & Record<string, unknown>;
  content?: RawPart[];
  model?: ModelRef;
  error?: { message?: string; name?: string } & Record<string, unknown>;
  outcome?: string;
  finish?: string;
  cost?: number;
  tokens?: { input: number; output: number; reasoning?: number; cache?: { read: number; write: number } };
};

let backend: Promise<Backend> | null = null;

export function connect(): Promise<Backend> {
  backend ??= invoke<Backend>('backend').catch((e) => {
    backend = null;
    throw e;
  });
  return backend;
}

/** what went wrong, in words for people */
export function plain(e: unknown): string {
  const t = e instanceof Error ? e.message : String(e);
  if (/failed to fetch|networkerror|load failed/i.test(t)) return 'The WestCode engine is not answering. It restarts by itself; try again in a moment.';
  const m = /^(\d{3}) on \S+: ?([\s\S]*)$/.exec(t); if (!m) return t;
  if (m[1] === '401') return 'WestCode lost its connection to the engine. Try again; if it stays, restart WestCode.';
  let said = ''; try { const j = JSON.parse(m[2]); said = j.message || j.data?.message || j.error?.message || (typeof j.error === 'string' ? j.error : ''); } catch { if (!/^\s*[{<[]/.test(m[2])) said = m[2]; }
  return said || `Something went wrong (${m[1]}). Try again.`;
}
/** forget the engine's address; many requests may fail at once, so only the first one counts */
const renew = (used: Promise<Backend> | null) => { if (!used || backend === used) backend = null; };

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const ask = async () => { const b = await connect(); return fetch(b.url + path, {
    ...init,
    headers: { Authorization: b.auth, 'Content-Type': 'application/json', ...(init.headers || {}) },
  }); };
  const used = connect(); let res = await ask();
  // the engine was restarted and has a new password: fetch it once and go on
  if (res.status === 401) { renew(used); res = await ask(); }
  if (!res.ok) throw new Error(`${res.status} on ${path}: ${(await res.text()).slice(0, 200)}`);
  return res.status === 204 ? (undefined as T) : (res.json() as Promise<T>);
}

const post = <T>(path: string, body: unknown = {}) => api<T>(path, { method: 'POST', body: JSON.stringify(body) });

export async function listSessions(): Promise<Session[]> {
  const r = await api<{ data: Session[] }>('/api/session?limit=500');
  // an imported chat keeps its own date until you go on with it
  for (const x of r.data || []) { const i = x.metadata?.imported; if (i && x.time.updated < i.on + 60_000) x.time.updated = i.at; }
  return (r.data || []).sort((a, b) => b.time.updated - a.time.updated);
}

export async function listMessages(sid: string): Promise<RawMessage[]> {
  // long chats: ask for a large page and, if the server caps it, keep paging back by time
  const PAGE = 200; // the server rejects anything above 200
  const all: RawMessage[] = [];
  const ids = new Set<string>();
  let before: number | undefined;
  for (let i = 0; i < 20; i++) {
    const r = await api<{ data: RawMessage[] }>(`/api/session/${sid}/message?limit=${PAGE}&order=desc${before != null ? `&before=${before}` : ''}`);
    const got = r.data || [];
    const page = got.filter((m) => !ids.has(m.id));
    page.forEach((m) => ids.add(m.id));
    all.push(...page);
    // a short answer means we have everything; an unchanged one means paging isn't supported
    if (got.length < PAGE || !page.length) break;
    const oldest = page[page.length - 1]?.time?.created;
    if (oldest == null || oldest === before) break;
    before = oldest;
  }
  return all.reverse();
}

export const getMessage = (sid: string, mid: string) =>
  api<{ data: RawMessage }>(`/api/session/${sid}/message/${mid}`).then((r) => r.data);

export const createSession = (body: { title?: string; location?: Location; model?: ModelRef; agent?: string }) =>
  post<{ data: Session }>('/api/session', body).then((r) => r.data);

export const deleteSession = (sid: string) => api<void>(`/api/session/${sid}`, { method: 'DELETE' });

export const baseName = (path: string) => path.split(/[\\/]/).pop() || path;
export const fileUri = (path: string) => 'file:///' + path.split(/[\\/]/).map(encodeURIComponent).join('/').replace(/^([A-Za-z])%3A/, '$1:');

export const prompt = (sid: string, text: string, files: string[] = [], metadata?: Record<string, unknown>) =>
  post<{ data: { id: string; time: { created: number }; payload?: { text: string } } }>(`/api/session/${sid}/prompt`, {
    text,
    ...(metadata ? { metadata } : {}),
    ...(files.length ? { files: files.map((f) => ({ uri: fileUri(f), name: baseName(f) })) } : {}),
  }).then((r) => r.data);

export type Permission = { id: string; sessionID: string; action: string; resources: string[]; save?: string[]; message?: string; metadata?: Record<string, unknown> };
export const listPermissions = (sid: string) =>
  api<{ data: Permission[] } | Permission[]>(`/api/session/${sid}/permission`).then((r) => (Array.isArray(r) ? r : r.data || []));
export const replyPermission = (sid: string, id: string, decision: 'once' | 'always' | 'reject') =>
  post<unknown>(`/api/session/${sid}/permission/${id}/reply`, { decision });

export const interrupt = (sid: string) => post<unknown>(`/api/session/${sid}/interrupt`);
export const setModel = (sid: string, model: ModelRef) => post<unknown>(`/api/session/${sid}/model`, { model });

export async function listModels(): Promise<Model[]> {
  const r = await api<{ data: Model[] }>('/api/model');
  return (r.data || []).filter((m) => m.enabled !== false).map(({ id, providerID, name, enabled, status, variants, limit, cost, capabilities }) => ({ id, providerID, name, enabled, status, limit, cost, capabilities, variants: variants?.map((v) => ({ id: v.id })) }));
}

export const defaultModel = () => api<{ data: Model }>('/api/model/default').then((r) => r.data);

export type BackendEvent = { id?: string; type: string; data: Record<string, any> };

/** One long-lived event stream; reconnects with a short backoff. */
export function subscribe(onEvent: (e: BackendEvent) => void, onState?: (up: boolean) => void): () => void {
  let stop = false;
  let ctl: AbortController | null = null;
  (async () => {
    let wait = 500;
    while (!stop) {
      try {
        const used = connect(); const b = await used;
        ctl = new AbortController();
        const res = await fetch(b.url + '/api/event', { headers: { Authorization: b.auth }, signal: ctl.signal });
        if (res.status === 401) renew(used);
        if (!res.ok || !res.body) throw new Error('event stream ' + res.status);
        onState?.(true);
        wait = 500;
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i: number;
          while ((i = buf.indexOf('\n\n')) >= 0) {
            const chunk = buf.slice(0, i);
            buf = buf.slice(i + 2);
            for (const line of chunk.split('\n')) {
              if (!line.startsWith('data: ')) continue;
              try { onEvent(JSON.parse(line.slice(6))); } catch { /* partial or non-JSON line */ }
            }
          }
        }
      } catch { /* dropped: retry below */ }
      onState?.(false);
      if (stop) break;
      await new Promise((r) => setTimeout(r, wait));
      wait = Math.min(wait * 2, 8000);
    }
  })();
  return () => { stop = true; ctl?.abort(); };
}

export const setAgent = (sid: string, agent: string) => post<unknown>(`/api/session/${sid}/agent`, { agent });
export type FileDiff = { file: string; additions: number; deletions: number; status: 'added' | 'deleted' | 'modified' };
export const sessionDiff = (sid: string) =>
  api<{ data: (FileDiff & { patch?: string })[] }>(`/api/session/${sid}/diff`).then((r) => (r.data || []).map(({ file, additions, deletions, status }) => ({ file, additions, deletions, status })));

/** Freebuff account: who is signed in and how much free time is left */
export type Freebuff = { connected: boolean; email?: string | null; quota?: { hoursRemaining?: number; hoursLimit?: number; freebucksRemaining?: number; freebucksLimit?: number; resetAt?: string; sessionStatus?: string; sessionRemainingMs?: number } | null };
export const freebuff = () => api<Freebuff>('/_olliecode/freebuff');
export const freebuffStart = () => post<{ loginUrl?: string; ok?: boolean; error?: string }>('/_olliecode/freebuff/start');
export const freebuffPoll = () => post<{ status?: string; ok?: boolean; error?: string; email?: string }>('/_olliecode/freebuff/status');
export const freebuffLogout = () => post<unknown>('/_olliecode/freebuff/logout');

export const setInstructions = (sid: string, value: string) =>
  api<unknown>(`/api/experimental/session/${sid}/instructions/entries/custom-instructions`, { method: 'PUT', body: JSON.stringify({ value }) });
export const clearInstructions = (sid: string) =>
  api<unknown>(`/api/experimental/session/${sid}/instructions/entries/custom-instructions`, { method: 'DELETE' });

/** the same diff with each file's patch text, for the review pane */
export const sessionPatches = (sid: string) =>
  api<{ data: (FileDiff & { patch?: string })[] }>(`/api/session/${sid}/diff`).then((r) => r.data || []);

/** rewind the files a turn changed (reversible until another message is sent) */
export const stageRevert = (sid: string, messageID: string) => post<unknown>(`/api/session/${sid}/revert/stage`, { messageID, files: true });
export const clearRevert = (sid: string) => api<void>(`/api/session/${sid}/revert`, { method: 'DELETE' });
