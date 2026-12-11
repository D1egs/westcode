import { isSide } from './SidePane';
import { offline } from './account';
// The sidebar, laid out like Claude's: a top row of icons, quick actions, chats
// grouped under their folder, and you at the bottom.
import { Avatar } from './Avatar';
import { ask } from './dialog';
import { createSignal, For, onCleanup, onMount, Show, createMemo } from 'solid-js';
import { invoke } from '@tauri-apps/api/core';
import { state, open, remove, projects, setProject, forgetFolder, titleOf, rename, back, forward, canBack, canForward, agentNow, pickAgent } from './store';
import { baseName, type Session } from './api';
import { Icon } from './icons';
import { account } from './account';
import { prefs, setPref } from './prefs';
import { exportChat } from './extras';
import { swarmChildren } from './swarm';

function ago(t: number) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

/** a small menu that closes on any outside click or Escape */
export function Pop(props: { onClose: () => void; class?: string; children: any }) {
  let box!: HTMLDivElement;
  const down = (e: MouseEvent) => { if (!box.contains(e.target as Node)) props.onClose(); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); props.onClose(); } };
  onMount(() => { setTimeout(() => document.addEventListener('mousedown', down)); document.addEventListener('keydown', key, true); });
  onCleanup(() => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key, true); });
  return <div class={'pop ' + (props.class || '')} ref={box} role="menu">{props.children}</div>;
}

function Row(props: { s: Session }) {
  const [menu, setMenu] = createSignal(false);
  const [editing, setEditing] = createSignal(false);
  const live = () => !!state.live[props.s.id];
  const asks = () => (state.perms[props.s.id] || []).length > 0;
  return (
    <div class="row-chat" classList={{ on: state.active === props.s.id, open: menu() }} onClick={() => !editing() && open(props.s.id)} title={titleOf(props.s)}>
      <Show when={editing()} fallback={<span class="t">{titleOf(props.s)}</span>}>
        <input class="rename" value={titleOf(props.s)} ref={(el) => queueMicrotask(() => { el.focus(); el.select(); })}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => { if (e.key === 'Enter') { rename(props.s.id, e.currentTarget.value); setEditing(false); } else if (e.key === 'Escape') setEditing(false); }}
          onBlur={(e) => { rename(props.s.id, e.currentTarget.value); setEditing(false); }} />
      </Show>
      <Show when={asks()}><span class="flag" title="Waiting for your answer"><Icon.warn /></span></Show>
      <Show when={live() && !asks()}><span class="spin" title="Working" /></Show>
      <button class="dots" aria-label="Chat options" onClick={(e) => { e.stopPropagation(); setMenu(!menu()); }}><Icon.more /></button>
      <Show when={menu()}>
        <Pop class="row-menu" onClose={() => setMenu(false)}>
          <button class="menu-i" onClick={(e) => { e.stopPropagation(); setMenu(false); setEditing(true); }}><Icon.pencil /><span>Rename</span></button>
          <button class="menu-i" onClick={(e) => { e.stopPropagation(); setMenu(false); exportChat(props.s.id); }}><Icon.download /><span>Export as Markdown</span></button>
          <button class="menu-i danger" onClick={(e) => { e.stopPropagation(); setMenu(false); ask(`Delete “${titleOf(props.s)}”?\n\nThis cannot be undone.`, { ok: 'Delete', danger: true }).then((y) => { if (y) remove(props.s.id); }); }}><Icon.trash /><span>Delete</span></button>
        </Pop>
      </Show>
    </div>
  );
}

const shut = (): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem('oc:shut') || '{}'); } catch { return {}; } };

function Group(props: { dir: string; list: Session[] }) {
  const [closed, setClosed] = createSignal(!!shut()[props.dir]);
  const [menu, setMenu] = createSignal(false);
  const toggle = () => { const m = shut(); m[props.dir] = !closed(); localStorage.setItem('oc:shut', JSON.stringify(m)); setClosed(!closed()); };
  const name = () => (props.dir ? baseName(props.dir) : 'No folder');
  return (
    <div class="fgroup">
      <div class="group-h" classList={{ cur: state.project === props.dir }}>
        <button class="group-t" title={props.dir || 'Chats without a folder'} onClick={toggle}>
          <span>{name()}</span><i classList={{ shut: closed() }}><Icon.down /></i>
        </button>
        <button class="dots" aria-label={`${name()} options`} onClick={() => setMenu(!menu())}><Icon.more /></button>
        <button class="dots" aria-label={`New chat in ${name()}`} title="New chat here" onClick={() => { setProject(props.dir); open(null); }}><Icon.plus /></button>
        <Show when={menu()}>
          <Pop class="row-menu" onClose={() => setMenu(false)}>
            <button class="menu-i" onClick={() => { setMenu(false); setProject(props.dir); open(null); }}><Icon.plus /><span>New chat here</span></button>
            <Show when={props.dir}><button class="menu-i" onClick={() => { setMenu(false); invoke('reveal', { path: props.dir }); }}><Icon.folder /><span>Show in Explorer</span></button></Show>
            <Show when={props.dir && !props.list.length}><button class="menu-i" onClick={() => { setMenu(false); forgetFolder(props.dir); }}><Icon.close /><span>Remove from list</span></button></Show>
          </Pop>
        </Show>
      </div>
      <Show when={!closed()}>
        <For each={props.list} fallback={<div class="empty">No chats yet</div>}>{(s) => <Row s={s} />}</For>
      </Show>
    </div>
  );
}

export function Sidebar(props: { onSettings: (tab?: string) => void; onSearch: () => void; onHide: () => void }) {
  const [more, setMore] = createSignal(false);
  const [me, setMe] = createSignal(false);
  // one group per folder, newest activity first; empty drafts stay out of the way
  const groups = createMemo(() => {
    const by = new Map<string, Session[]>();
    const kids = swarmChildren();
    for (const d of projects()) by.set(d, []);
    for (const s of state.sessions) {
      if (kids.has(s.id) && s.id !== state.active) continue;
      if ((isSide(s.id) || /^Side chat( \(fork|$)/.test(s.title || '')) && s.id !== state.active) continue;
      if (!prefs.showEmpty && !s.title && !state.titles[s.id] && s.id !== state.active) continue;
      const d = s.location?.directory || '';
      const key = [...by.keys()].find((k) => k.toLowerCase() === d.toLowerCase()) ?? d;
      if (!by.has(key)) by.set(key, []);
      by.get(key)!.push(s);
    }
    return [...by.entries()].sort((a, b) => (b[1][0]?.time.updated || 0) - (a[1][0]?.time.updated || 0));
  });
  const openFolder = async () => {
    const dir = await invoke<string | null>('pick_folder', { start: state.project || null });
    if (dir) { setProject(dir); open(null); }
  };
  const mode = () => (agentNow() === 'chat' ? 'chat' : 'code');
  return (
    <aside class="sidebar">
      <div class="side-top" data-tauri-drag-region>
        <button class="tb-btn" aria-label="Menu" title="Menu" onClick={() => setMore(!more())}><Icon.menu /></button>
        <button class="tb-btn" aria-label="Hide sidebar" title="Hide sidebar (Ctrl+B)" onClick={props.onHide}><Icon.side /></button>
        <button class="tb-btn" aria-label="Back" disabled={!canBack()} onClick={back}><Icon.back /></button>
        <button class="tb-btn" aria-label="Forward" disabled={!canForward()} onClick={forward}><Icon.fwd /></button>
        <div class="spacer" data-tauri-drag-region />
        <div class="modes" role="radiogroup" aria-label="Mode">
          <button role="radio" aria-checked={mode() === 'chat'} title="Chat: just talk, no edits or commands" onClick={() => pickAgent('chat')}><Icon.chat /></button>
          <button role="radio" aria-checked={mode() === 'code'} title="Code: edit files and run commands" onClick={() => pickAgent('build')}><Icon.code /></button>
        </div>
      </div>
      <nav class="quick">
        <button onClick={() => open(null)} title="New chat (Ctrl+N)"><Icon.plus /><span>New</span></button>
        <button onClick={props.onSearch} title="Search (Ctrl+K)"><Icon.search /><span>Search</span></button>
        <button onClick={openFolder} title="Open a folder to work in"><Icon.stack /><span>Projects</span></button>
        <button onClick={() => dispatchEvent(new CustomEvent('oc:looks', { detail: 'themes' }))} title="Themes and wallpapers (Ctrl+Shift+K)"><Icon.palette /><span>Looks</span></button>
        <button onClick={() => props.onSettings('pets')}><Icon.paw /><span>Pets</span></button>
        <button onClick={() => setMore(!more())}><Icon.more /><span>More</span></button>
        <Show when={more()}>
          <Pop class="more-menu" onClose={() => setMore(false)}>
            <button class="menu-i" onClick={() => { setMore(false); props.onSettings('general'); }}><Icon.gear /><span>Settings</span><kbd>Ctrl ,</kbd></button>
            <button class="menu-i" onClick={() => { setMore(false); props.onSettings('appearance'); }}><Icon.sliders /><span>Appearance settings</span></button>
            <button class="menu-i" onClick={() => setPref('showEmpty', !prefs.showEmpty)}><Icon.chat /><span>Show empty chats</span><Show when={prefs.showEmpty}><Icon.check /></Show></button>
            <button class="menu-i" onClick={() => { setMore(false); props.onSettings('accounts'); }}><Icon.user /><span>Accounts</span></button>
            <button class="menu-i" onClick={() => { setMore(false); props.onSettings('keyboard'); }}><Icon.keyboard /><span>Keyboard shortcuts</span></button>
            <button class="menu-i" onClick={() => { setMore(false); props.onSettings('about'); }}><Icon.info /><span>About</span></button>
          </Pop>
        </Show>
      </nav>
      <div class="chats">
        <For each={groups()}>{([dir, list]) => <Group dir={dir} list={list} />}</For>
      </div>
      <div class="me-row">
        <button class="me" onClick={() => setMe(!me())}>
          <Avatar src={account.me?.avatar_url} size={32} />
          <span class="me-name">{prefs.callMe || prefs.profileName || account.me?.username || 'You'}</span>
          <Icon.down />
        </button>
        <Show when={me()}>
          <Pop class="me-menu" onClose={() => setMe(false)}>
            <div class="me-head">
              <Avatar src={account.me?.avatar_url} size={34} />
              <div><b>{prefs.profileName || account.me?.username || 'You'}</b><small>{account.me?.username ? '@' + account.me.username : offline() ? 'Offline' : 'Not signed in'}</small></div>
            </div>
            <hr class="pop-sep" />
            <button class="menu-i" onClick={() => { setMe(false); props.onSettings('profile'); }}><Icon.user /><span>Profile</span></button>
            <button class="menu-i" onClick={() => { setMe(false); props.onSettings('general'); }}><Icon.gear /><span>Settings</span><kbd>Ctrl ,</kbd></button>
            <button class="menu-i" onClick={() => { setMe(false); dispatchEvent(new CustomEvent('oc:looks', { detail: 'themes' })); }}><Icon.palette /><span>Looks</span><kbd>Ctrl Shift K</kbd></button>
            <button class="menu-i" onClick={() => { setMe(false); props.onSettings('keyboard'); }}><Icon.keyboard /><span>Shortcuts</span></button>
            <hr class="pop-sep" />
            <button class="menu-i" onClick={() => { setMe(false); props.onSettings('accounts'); }}><Icon.link /><span>Accounts</span></button>
            <Show when={(window as any).OllieCodeAccount}><button class="menu-i" onClick={() => { setMe(false); (window as any).OllieCodeAccount.open(); }}><Icon.swarm /><span>{account.me ? 'Friends and memory' : 'Sign in to WestCode'}</span></button></Show>
          </Pop>
        </Show>
      </div>
    </aside>
  );
}
