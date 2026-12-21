import { ProjIcon, EditProject, metaOf, saveMeta, meta } from './ProjectMeta';
import { Pin, PinOff, Settings2, X } from 'lucide-solid';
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
import { RoleIcon } from './RoleIcon';
import { swarmChildren, swarmsOf, laneState, laneTitle, roleOf } from './swarm';
import { SquarePen, Search as SearchIc, Palette, PawPrint, FolderOpen, FolderPlus, Settings as Gear, ChevronDown, LibraryBig } from 'lucide-solid';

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
  const lanes = () => swarmsOf(props.s.id).flatMap((sw) => sw.lanes);
  return (
    <Show when={lanes().length} fallback={<ChatRow s={props.s} />}>
      <div class="agroup" classList={{ 'ag-live': lanes().some((l) => laneState(l).status === 'working') }}>
        <ChatRow s={props.s} group />
        <For each={lanes()}>{(l) => {
          const st = () => laneState(l);
          return (
            <div class="row-chat sub" classList={{ on: state.active === l.sid }} onClick={() => open(l.sid)} title={laneTitle(l.sid)}>
              <RoleIcon role={l.role} color={roleOf(l.role).color} />
              <span class="t">{l.name || roleOf(l.role).name}<small>{st().verb || laneTitle(l.sid)}</small></span>
              <span class={'lane-st ' + st().status}>{st().status === 'working' ? <span class="spin" /> : st().status}</span>
            </div>
          );
        }}</For>
      </div>
    </Show>
  );
}

function ChatRow(props: { s: Session; group?: boolean }) {
  const [menu, setMenu] = createSignal(false);
  const [editing, setEditing] = createSignal(false);
  const live = () => !!state.live[props.s.id];
  const asks = () => (state.perms[props.s.id] || []).length > 0;
  return (
    <div class="row-chat" role="button" tabIndex={0} onKeyDown={e => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); open(props.s.id); } }} classList={{ on: state.active === props.s.id, open: menu(), grp: !!props.group }} onClick={() => !editing() && open(props.s.id)} title={titleOf(props.s)}>
      <Show when={editing()} fallback={<span class="t">{titleOf(props.s)}</span>}>
        <input class="rename" value={titleOf(props.s)} ref={(el) => queueMicrotask(() => { el.focus(); el.select(); })}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => { if (e.key === 'Enter') { rename(props.s.id, e.currentTarget.value); setEditing(false); } else if (e.key === 'Escape') setEditing(false); }}
          onBlur={(e) => { rename(props.s.id, e.currentTarget.value); setEditing(false); }} />
      </Show>
      <span class="ago">{ago(props.s.time.updated)}</span>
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

/** a stable colour per project, from its path */
export const hueOf = (d: string) => { let h = 0; for (const c of d.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0; return String(h % 360); };

const shut = (): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem('oc:shut') || '{}'); } catch { return {}; } };

function Group(props: { dir: string; list: Session[] }) {
  const [closed, setClosed] = createSignal(!!shut()[props.dir]);
  const [menu, setMenu] = createSignal(false);
  const toggle = () => { const m = shut(); m[props.dir] = !closed(); localStorage.setItem('oc:shut', JSON.stringify(m)); setClosed(!closed()); };
  const name = () => metaOf(props.dir).name || (props.dir ? baseName(props.dir) : 'No folder');
  const [edit, setEdit] = createSignal(false);
  const pinned = () => !!metaOf(props.dir).pinned;
  const removeProj = async () => { setEdit(false); setMenu(false); if (await ask(`Remove ${name()} from the sidebar?\n\nIts files and chats stay on disk.`, { ok: 'Remove', danger: true })) { forgetFolder(props.dir); saveMeta(props.dir, { ...metaOf(props.dir), hidden: true } as any); } };
  return (
    <div class="fgroup">
      <div class="group-h" classList={{ cur: state.project === props.dir }}>
        <button class="group-t" title={props.dir || 'Chats without a folder'} onClick={toggle}>
          <ProjIcon dir={props.dir} open={!closed()} /><span>{name()}</span>
        </button>
        <button class="dots" aria-label={`${name()} options`} onClick={() => setMenu(!menu())}><Icon.more /></button>
        <button class="dots" aria-label={`New chat in ${name()}`} title="New chat here" onClick={() => { setProject(props.dir); open(null); }}><Icon.plus /></button>
        <Show when={menu()}>
          <Pop class="row-menu pj-menu" onClose={() => setMenu(false)}>
            <button class="menu-i" onClick={() => { setMenu(false); saveMeta(props.dir, { ...metaOf(props.dir), pinned: !pinned() }); }}><Show when={pinned()} fallback={<Pin size={15} />}><PinOff size={15} /></Show><span>{pinned() ? 'Unpin project' : 'Pin project'}</span></button>
            <Show when={props.dir}><button class="menu-i" onClick={() => { setMenu(false); setEdit(true); }}><Settings2 size={15} /><span>Edit project</span></button></Show>
            <button class="menu-i" onClick={() => { setMenu(false); setProject(props.dir); open(null); }}><SquarePen size={15} /><span>New chat here</span></button>
            <Show when={props.dir}><button class="menu-i" onClick={() => { setMenu(false); invoke('reveal', { path: props.dir }); }}><FolderOpen size={15} /><span>Open in Explorer</span></button></Show>
            <Show when={props.dir}><div class="menu-sep" /><button class="menu-i" onClick={removeProj}><X size={15} /><span>Remove project</span></button></Show>
          </Pop>
        </Show>
      </div>
      <Show when={edit()}><EditProject dir={props.dir} fallbackName={baseName(props.dir)} onClose={() => setEdit(false)} onRemove={removeProj} /></Show>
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
    return [...by.entries()].sort((a, b) => Number(!!meta[b[0]]?.pinned) - Number(!!meta[a[0]]?.pinned) || (b[1][0]?.time.updated || 0) - (a[1][0]?.time.updated || 0));
  });
  const shown = createMemo(() => groups().filter(([d]) => !(meta[d] as any)?.hidden || d === state.project));
  const recents = createMemo(() => shown().flatMap(([dir, l]) => dir ? l.slice(5) : l).sort((a, b) => b.time.updated - a.time.updated).slice(0, 40));
  const openFolder = async () => {
    const dir = await invoke<string | null>('pick_folder', { start: state.project || null });
    if (dir) { if ((meta[dir] as any)?.hidden) saveMeta(dir, { ...metaOf(dir), hidden: false } as any); setProject(dir); open(null); }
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
      <div class="brand-row">
        <span class="brand"><svg width="23" height="19" viewBox="0 0 24 20" aria-hidden="true"><path fill="currentColor" d="M0 3h4l3 10 3-8h4l3 8 3-10h4l-5 15h-4l-3-8-3 8H5z"/></svg> WestCode</span>
        <button class="dots" title="Open a folder" aria-label="Open a folder" onClick={openFolder}><FolderPlus size={15} /></button>
        <button class="dots" title="Search (Ctrl+K)" aria-label="Search" onClick={props.onSearch}><SearchIc size={15} /></button>
        <Show when={more()}>
          <Pop class="more-menu brand-menu" onClose={() => setMore(false)}>
            <button class="menu-i" onClick={() => { setMore(false); props.onSettings('general'); }}><Gear size={15} /><span>Settings</span><kbd>Ctrl ,</kbd></button>
            <button class="menu-i" onClick={() => { setMore(false); dispatchEvent(new CustomEvent('oc:looks', { detail: 'themes' })); }}><Palette size={15} /><span>Looks</span><kbd>Ctrl Shift K</kbd></button>
            <button class="menu-i" onClick={() => { setMore(false); props.onSettings('pets'); }}><PawPrint size={15} /><span>Pets</span></button>
            <button class="menu-i" onClick={() => setPref('showEmpty', !prefs.showEmpty)}><Icon.chat /><span>Show empty chats</span><Show when={prefs.showEmpty}><Icon.check /></Show></button>
            <button class="menu-i" onClick={() => { setMore(false); props.onSettings('keyboard'); }}><Icon.keyboard /><span>Keyboard shortcuts</span></button>
            <button class="menu-i" onClick={() => { setMore(false); props.onSettings('about'); }}><Icon.info /><span>About</span></button>
          </Pop>
        </Show>
      </div>
      <nav class="quick">
        <button onClick={() => open(null)} title="New chat (Ctrl+N)"><SquarePen size={16} /><span>New chat</span></button>
        <button onClick={() => dispatchEvent(new CustomEvent('oc:library'))} title="Skills, MCP servers and vaults"><LibraryBig size={16} /><span>Library</span></button>
      </nav>
      <div class="chats">
        <For each={shown().filter(([d]) => d)}>{([dir, list]) => <Group dir={dir} list={list.slice(0, 5)} />}</For>
        <Show when={recents().length || !shown().length}>
        <div class="sec-h"><span>Other chats</span></div>
        <For each={recents()} fallback={<div class="empty">No chats yet</div>}>{(s) => <Row s={s} />}</For>
        </Show>
      </div>
      <div class="me-row">
        <button class="me" onClick={() => setMe(!me())}>
          <Avatar src={account.me?.avatar_url} size={22} />
          <span class="me-name">{prefs.callMe || prefs.profileName || account.me?.username || 'You'}</span>
          <ChevronDown size={14} class="me-chev" />
        </button>
        <button class="me-av" onClick={() => props.onSettings('general')} title="Settings (Ctrl+,)" aria-label="Settings"><Gear size={16} /></button>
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
