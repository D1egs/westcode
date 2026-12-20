// Project hooks: .westcode/hooks.json { "onTurnDone": "<shell command>" } runs after a turn.
import { invoke } from '@tauri-apps/api/core';
import { createStore } from 'solid-js/store';
import { onTurnDone, state } from './store';

export type HookRun = { cmd: string; stdout: string; stderr: string; code: number | null; at: number };
const [runs, setRuns] = createStore<Record<string, HookRun[]>>({});
export const hookRuns = runs;

onTurnDone(async (sid) => {
  const root = state.sessions.find((x) => x.id === sid)?.location?.directory;
  if (!root) return;
  try {
    // a project's hook is code from that folder: run it only after the user approved this exact command
    const cmd = await invoke<string | null>('hook_peek', { root });
    if (!cmd) return;
    const key = 'oc:hook-ok:' + root;
    if (localStorage.getItem(key) !== cmd) {
      const { ask } = await import('./dialog');
      if (!(await ask(`This project wants to run a command after every turn (.westcode/hooks.json):\n\n${cmd}\n\nOnly allow it if you trust this project.`, { ok: 'Allow and run', cancel: 'Not now', danger: true }))) return;
      localStorage.setItem(key, cmd);
    }
    const r = await invoke<HookRun | null>('run_hook', { root, cmd });
    if (r) setRuns(sid, (l) => [...(l || []), { ...r, at: Date.now() }]);
  } catch (e) { console.warn('hook failed', e); }
});
