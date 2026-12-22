// Pets in the main window: loads the pet engine (src/pet/engine.ts), gives it
// the bridge to the Rust shell, and tells it what the agent is doing. The
// same news goes to the desktop pet window when "Show Anywhere" is on.
import { blocksOf, cleanForPet } from './feed';
import { emitTo } from '@tauri-apps/api/event';
import { createEffect, on } from 'solid-js';
import { liveAnswer, askFor, state, onAgent } from './store';
import { bridge } from './bridge';
import { loadOldPet } from './oldpet';

const local = (type: string, detail: unknown) => dispatchEvent(new CustomEvent(type, { detail }));
const both = (type: string, detail: unknown) => { local(type, detail); emitTo('pet', type, detail).catch(() => {}); };

export function loadPets() {
  bridge();
  // the engine is its own chunk, loaded after the app is up
  loadOldPet();
  // the desktop pet comes back on with the app
  if (localStorage.getItem('ocm:pet:desk') === '1') (window as any).ocmDesk.send('desktop', true);

  onAgent((what) => both('ocm:agent', what));

  // the speech bubble: the newest live reply, typed out by the pet
  let timer = 0;
  createEffect(on(() => {
    const sid = Object.keys(state.live).find((k) => state.live[k]) || state.active;
    if (!sid) return null;
    const live = state.live[sid];
    const msgs = state.msgs[sid] || [];
    // while you wait for a new answer, the pet must not repeat the old one
    const now = live ? liveAnswer(sid) : undefined;
    const last = live ? msgs.find((m) => m.id === now) : [...msgs].reverse().find((m) => m.type === 'assistant');
    const blocks = blocksOf(last?.content || [], !!live, last?.id || sid);
    const tool = [...blocks].reverse().find((b) => b.kind === 'tool' && b.status === 'running') as any;
    const reply = [...blocks].reverse().find((b) => b.kind === 'text') as any;
    const wants = !!state.forms[sid]?.length || !!askFor(sid) || /^Waiting for your/.test(live?.verb || '') ? 'I have a question' : state.perms[sid]?.length ? 'Can I do this?' : '';
    const verb = wants ? wants : !live ? '' : tool ? `${tool.verb} ${String(tool.arg || '').split(/[\\/]/).pop()}`.trim().slice(0, 40) : reply ? 'Writing' : 'Thinking';
    return { live: !!live, sid, verb, wants: !!wants, text: reply ? cleanForPet(reply.text) : '' };
  }, (d) => {
    if (!d) return;
    clearTimeout(timer);
    timer = window.setTimeout(() => both('ocm:say', d), 120);
  }));
}
