// Freebuff's ask_user tool. It writes the question into the model's thinking and then waits, so the
// app shows it as a question and sends your answer as the next message.
import type { Form } from './harness';

type Msg = { id: string; type: string; content?: { type: string; text?: string }[]; error?: unknown };
const CALL = /→ \*\*ask_user\*\*\s*\n```[\w-]*\n([\s\S]*?)\n```/g;

/** the question a chat is stuck on, or null. Only the newest answer counts, and only while it has no reply */
export function askOf(msgs: Msg[], live: boolean, sid: string): Form | null {
  let m: Msg | undefined;
  for (let i = msgs.length - 1; i >= 0 && !m; i--) { if (msgs[i].type === 'user' && !live) return null; if (msgs[i].type === 'assistant') m = msgs[i]; }
  if (!m || (!live && !m.error)) return null;
  const text = (m.content || []).filter((p) => p.type === 'reasoning' && p.text).map((p) => p.text).join('\n');
  const at = text.lastIndexOf('→ **ask_user**');
  if (at < 0 || text.indexOf('← **ask_user**', at) >= 0) return null;
  const hit = [...text.slice(at).matchAll(CALL)][0];
  if (!hit) return null; // still being written
  try {
    const list = JSON.parse(hit[1])?.questions;
    const fields = (Array.isArray(list) ? list : []).filter((q) => typeof q?.question === 'string').map((q, i) => ({
      key: 'q' + i, title: String(q.header || ''), description: q.question as string, required: true,
      type: (q.multiSelect ? 'multiselect' : 'string') as 'multiselect' | 'string',
      options: (Array.isArray(q.options) ? q.options : []).map((o: any) => (typeof o === 'string' ? { value: o, label: o } : { value: String(o?.label ?? ''), label: String(o?.label ?? ''), description: o?.description ? String(o.description) : undefined })).filter((o: { label: string }) => o.label),
    }));
    return fields.length ? { id: 'ask:' + m.id, sessionID: sid, title: 'Question', fields } : null;
  } catch { return null; }
}

/** your answer in words: just the answer to one question, or each question with its answer */
export function askReply(f: Form, answer: Record<string, unknown>): string {
  const say = (v: unknown) => (Array.isArray(v) ? v.join(', ') : String(v ?? '')) || 'No answer';
  return f.fields.length === 1 ? say(answer[f.fields[0].key]) : f.fields.map((x) => `${x.description}\n${say(answer[x.key])}`).join('\n\n');
}
