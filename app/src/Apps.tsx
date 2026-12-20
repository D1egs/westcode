// Connected apps: give other AI apps WestCode's computer-use tools through their own MCP config.
import { createResource, For, Show } from 'solid-js';
import { invoke } from '@tauri-apps/api/core';
import { toast } from './ui';

type AppState = { id: string; name: string; installed: boolean; connected: boolean };
const NOTE: Record<string, string> = {
  workbuddy: 'Tencent WorkBuddy gets screenshots, clicks and typing from WestCode. Then turn it on under Connections → My MCP.',
  cursor: 'Cursor gets screenshots, clicks and typing from WestCode while WestCode is open.',
};

export function ConnectedApps() {
  const [list, { refetch }] = createResource(() => invoke<AppState[]>('apps_list').catch(() => []));
  const flip = async (a: AppState) => {
    try { await invoke('apps_connect', { id: a.id, on: !a.connected }); toast(a.connected ? `${a.name} disconnected` : `${a.name} can now use WestCode's computer tools`); }
    catch (e) { toast(String(e)); }
    refetch();
  };
  return (
    <>
      <h2>Connected apps</h2>
      <p class="s-note">Share WestCode's computer use with other AI apps. WestCode writes one entry into the app's MCP settings, keeps a backup next to it, and removes the entry when you disconnect.</p>
      <div class="group apps">
        <For each={list.latest || []}>{(a) => (
          <div class="app-row">
            <img class="app-ic" src={`/prov/${a.id}.png`} alt="" />
            <div class="app-t"><b>{a.name}</b><small>{a.installed ? NOTE[a.id] : 'Not installed on this PC'}</small></div>
            <Show when={a.installed && a.id === 'workbuddy'}><button class="btn ghost" onClick={() => invoke('apps_open', { id: a.id }).catch((e) => toast(String(e)))}>Open</button></Show>
            <button class="btn" classList={{ primary: !a.connected }} disabled={!a.installed} onClick={() => flip(a)}>{a.connected ? 'Disconnect' : 'Connect'}</button>
          </div>
        )}</For>
      </div>
    </>
  );
}
