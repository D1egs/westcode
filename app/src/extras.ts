// Small chat tools: export a chat as Markdown, copy a turn, resend.
import { invoke } from '@tauri-apps/api/core';
import { listMessages, type RawMessage } from './api';
import { state, titleOf } from './store';
import { cleanPrompt } from './hidden';

/** the readable text of one message, as it appeared in the chat */
export function textOf(m: RawMessage): string {
  if (m.type === 'user' || m.type === 'synthetic') return String(m.metadata?.displayText ?? cleanPrompt(String(m.text ?? '')));
  return (m.content || []).filter((p) => p.type === 'text').map((p) => (p as { text: string }).text).join('\n\n').trim();
}

export async function exportChat(sid: string) {
  const msgs = state.msgs[sid] || (await listMessages(sid));
  const s = state.sessions.find((x) => x.id === sid);
  const title = s ? titleOf(s) : 'Chat';
  const out = [`# ${title}`, ''];
  for (const m of msgs) {
    const t = textOf(m);
    if (!t) continue;
    out.push(m.type === 'assistant' ? '## Assistant' : '## You', '', t, '');
  }
  const name = title.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'chat';
  await invoke('save_text', { name: name + '.md', text: out.join('\n') });
}

/** put text in the composer so it can be changed and sent again */
export const editInComposer = (text: string) => dispatchEvent(new CustomEvent('oc:insert', { detail: { text, replace: true } }));
