// The new-chat screen, laid out like Codex: one question, the composer, and where the work happens.
import { createResource, createSignal, For, Show } from 'solid-js';
import { invoke } from '@tauri-apps/api/core';
import { Folder, Laptop, GitBranch, ChevronDown, Check, FolderPlus } from 'lucide-solid';
import { state, projects, setProject } from './store';
import { baseName } from './api';
import { Pop } from './Sidebar';

export function HomeTitle() {
  const name = () => baseName(state.project || state.sessions[0]?.location?.directory || '');
  return <div class="workspace-heading">
    <div class="workspace-label" classList={{ready:state.online}} role="status">{state.online ? 'Connected' : 'Connecting'} · {state.agent === 'chat' ? 'Chat' : state.agent === 'plan' ? 'Plan' : 'Code'}</div>
    <h1 title={name()}>{name() || 'New workspace'}</h1>
    <button onClick={() => dispatchEvent(new CustomEvent('oc:search'))}>Search chats <kbd>Ctrl K</kbd></button>
  </div>;
}

export function HomeContext() {
  const [menu, setMenu] = createSignal(false);
  const folder = () => state.project || state.sessions[0]?.location?.directory || '';
  const [branch] = createResource(() => folder() || null, (dir) => invoke<string | null>('git_branch', { dir }).catch(() => null));
  const pick = async () => {
    setMenu(false);
    const dir = await invoke<string | null>('pick_folder', { start: state.project || null });
    if (dir) setProject(dir);
  };
  return (
    <div class="home-ctx">
      <div class="hc-wrap">
        <button class="hc" onClick={() => setMenu(!menu())} title={folder() || 'Pick a folder to work in'}>
          <Folder size={14} /><span>{folder() ? baseName(folder()) : 'No folder'}</span><ChevronDown size={13} />
        </button>
        <Show when={menu()}>
          <Pop class="hc-menu" onClose={() => setMenu(false)}>
            <For each={projects()}>{(d) => (
              <button class="menu-i" onClick={() => { setMenu(false); setProject(d); }} title={d}>
                <Folder size={14} /><span>{baseName(d)}</span><Show when={d === folder()}><Check size={14} /></Show>
              </button>
            )}</For>
            <hr class="pop-sep" />
            <button class="menu-i" onClick={pick}><FolderPlus size={14} /><span>Open folder…</span></button>
          </Pop>
        </Show>
      </div>
      <span class="hc static" title="Runs on this computer"><Laptop size={14} /><span>Work locally</span></span>
      <Show when={branch()}><span class="hc static" title="Current git branch"><GitBranch size={14} /><span>{branch()}</span></span></Show>
    </div>
  );
}
