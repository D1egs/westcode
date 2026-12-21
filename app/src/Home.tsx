// The new-chat screen, laid out like Codex: one question, the composer, and where the work happens.
import { createResource, createSignal, For, Show } from 'solid-js';
import { quiet } from './quiet';
import { invoke } from '@tauri-apps/api/core';
import { Folder, Laptop, GitBranch, ChevronDown, Check, FolderPlus } from 'lucide-solid';
import { state, projects, setProject } from './store';
import { baseName } from './api';
import { Pop } from './Sidebar';
import { Buddy } from './Buddy';
import { startCall, chosenCast } from './VoiceCall';


export function HomeTitle(props: { season?: string }) {
  const name = () => (state.project ? baseName(state.project) : '');
  // a different opener each time the home screen shows
  return <><button class="home-orb" title="Start a voice call" aria-label="Start a voice call" onClick={startCall}><Buddy cast={chosenCast()} size={64} /></button><h1>{props.season || (name() ? <>What should we build in <span class="h-proj">{name()}</span>?</> : 'What should we build?')}</h1></>;
}

export function HomeContext() {
  const [menu, setMenu] = createSignal(false);
  const [branch] = createResource(() => state.project || null, (dir) => invoke<string | null>('git_branch', { dir }).catch(() => null));
  const pick = async () => {
    setMenu(false);
    const dir = await invoke<string | null>('pick_folder', { start: state.project || null });
    if (dir) setProject(dir);
  };
  return (
    <div class="home-ctx">
      <div class="hc-wrap">
        <button class="hc" onClick={() => setMenu(!menu())} title={state.project || 'Pick a folder to work in'}>
          <Folder size={14} /><span>{state.project ? baseName(state.project) : 'No folder'}</span><ChevronDown size={13} />
        </button>
        <Show when={menu()}>
          <Pop class="hc-menu" onClose={() => setMenu(false)}>
            <For each={projects()}>{(d) => (
              <button class="menu-i" onClick={() => { setMenu(false); setProject(d); }} title={d}>
                <Folder size={14} /><span>{baseName(d)}</span><Show when={d === state.project}><Check size={14} /></Show>
              </button>
            )}</For>
            <hr class="pop-sep" />
            <button class="menu-i" onClick={pick}><FolderPlus size={14} /><span>Open folder…</span></button>
          </Pop>
        </Show>
      </div>
      <span class="hc static" title="Runs on this computer"><Laptop size={14} /><span>Work locally</span></span>
      <Show when={quiet(branch)}><span class="hc static" title="Current git branch"><GitBranch size={14} /><span>{quiet(branch)}</span></span></Show>
    </div>
  );
}
