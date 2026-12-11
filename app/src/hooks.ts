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
    // cmd null: the command reads .westcode/hooks.json itself and returns null when there is none
    const r = await invoke<HookRun | null>('run_hook', { root, cmd: null });
    if (r) setRuns(sid, (l) => [...(l || []), { ...r, at: Date.now() }]);
  } catch (e) { console.warn('hook failed', e); }
});
