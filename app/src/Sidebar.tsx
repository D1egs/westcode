import { Portal } from 'solid-js/web';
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
import { askFor, state, open, fail, deleting, remove, projects, setProject, forgetFolder, titleOf, rename, back, forward, canBack, canForward, agentNow, pickAgent, watch } from './store';
import { badge, setTeamOn } from './team';
import { isShared } from './teamGuard';
import { baseName, type Session } from './api';
import { Icon } from './icons';
import { setDesigning } from './design';
import { account } from './account';
import { prefs, setPref } from './prefs';
import { exportChat } from './extras';
import { RoleIcon } from './RoleIcon';
import { swarmChildren, swarmsOf, laneState, laneTitle, roleOf } from './swarm';
import { PenTool, SquarePen, Search as SearchIc, Palette, PawPrint, FolderOpen, FolderPlus, Settings as Gear, ChevronDown, LibraryBig, Users } from 'lucide-solid';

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
  const down = (e: MouseEvent) => { const t = e.target as Element; if (!box.contains(t) && !(box.parentElement?.contains(t) && t.closest?.('[data-pop-toggle]'))) props.onClose(); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); props.onClose(); } };
  onMount(() => { document.addEventListener('mousedown', down); document.addEventListener('keydown', key, true); });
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

// Portalling keeps the menu above transformed rows and outside the scroll clip.
type Anchor = { trigger: HTMLElement; x?: number; y?: number };
function RowMenu(p: { anchor: Anchor; close: () => void; children: any }) {
  let menu!: HTMLDivElement;
  const items = () => Array.from(menu.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
  const close = () => p.close();
  const outside = (e: Event) => {
    if (!menu.contains(e.target as Node) && !p.anchor.trigger.contains(e.target as Node)) close();
  };
  const key = (e: KeyboardEvent) => {
    const buttons = items();
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.stopPropagation();
      p.anchor.trigger.focus({preventScroll:true});
      close();
      return;
    }
    const next = ({ArrowDown:i+1,ArrowUp:i-1,Home:0,End:buttons.length-1} as Record<string,number>)[e.key];
    if (next == null) return;
    e.preventDefault(); e.stopPropagation();
    buttons[(next+buttons.length)%buttons.length]?.focus();
  };
  onMount(() => {
    const r = p.anchor.trigger.getBoundingClientRect();
    const x = p.anchor.x ?? r.right - menu.offsetWidth;
    const y = p.anchor.y ?? r.bottom + 3;
    menu.style.left = Math.max(6, Math.min(x, innerWidth-menu.offsetWidth-6)) + 'px';
    menu.style.top = Math.max(6, y+menu.offsetHeight+6 > innerHeight ? (p.anchor.y ?? r.top)-menu.offsetHeight-3 : y) + 'px';
    for (const b of items()) b.setAttribute('role','menuitem');
    items()[0]?.focus({preventScroll:true});
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', key, true);
    window.addEventListener('resize', close);
    document.querySelector('.chats')?.addEventListener('scroll', close);
  });
  onCleanup(() => {
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('keydown', key, true);
    window.removeEventListener('resize', close);
    document.querySelector('.chats')?.removeEventListener('scroll', close);
  });
  return <Portal><div ref={menu} class="pop row-menu session-menu" role="menu" aria-label="Chat options">{p.children}</div></Portal>;
}

function ChatRow(props: { s: Session; group?: boolean }) {
  let row!: HTMLDivElement;
  let trigger!: HTMLButtonElement;
  const [menu, setMenu] = createSignal<Anchor | false>(false);
  const [editing, setEditing] = createSignal(false);
  const live = () => !!state.live[props.s.id];
  const asks = () => (state.perms[props.s.id] || []).length > 0 || (state.forms[props.s.id] || []).length > 0 || !!askFor(props.s.id);
  return (
    <div class="row-chat" ref={row} role="button" tabIndex={0} aria-current={state.active === props.s.id ? 'page' : undefined}
      aria-busy={!!deleting[props.s.id]}
      onContextMenu={e => {
        if (editing()) return;
        e.preventDefault();
        setMenu({trigger, x:e.clientX, y:e.clientY});
      }}
      onKeyDown={e => {
        if (e.target !== row) return;
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(props.s.id); }
        if (e.key === 'F2') { e.preventDefault(); setEditing(true); }
        if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); setMenu({trigger}); }
      }} classList={{ on: state.active === props.s.id, open: !!menu(), grp: !!props.group }} onClick={() => !editing() && open(props.s.id)} title={titleOf(props.s)}>
      <Show when={editing()} fallback={<span class="t">{titleOf(props.s)}</span>}>
        <input class="rename" aria-label="Chat name" value={titleOf(props.s)} ref={(el) => queueMicrotask(() => { el.focus(); el.select(); })}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={e => {
            if (e.isComposing || !['Enter','Escape'].includes(e.key)) return;
            e.preventDefault(); e.stopPropagation();
            const value = e.currentTarget.value.trim();
            setEditing(false);
            if (e.key === 'Enter' && value) rename(props.s.id, value);
            row.focus();
          }}
          onBlur={e => {
            if (!editing()) return;
            const value = e.currentTarget.value.trim();
            setEditing(false);
            if (value) rename(props.s.id, value);
          }} />
      </Show>
      <span class="ago">{ago(props.s.time.updated)}</span>
      <Show when={asks()}><span class="flag" title="Waiting for your answer"><Icon.warn /></span></Show>
      <Show when={live() && !asks()}><span class="spin" title="Working" /></Show>
      <button class="dots" ref={trigger} aria-label="Chat options" aria-haspopup="menu" aria-expanded={!!menu()} disabled={!!deleting[props.s.id]} onClick={(e) => { e.stopPropagation(); setMenu(menu() ? false : {trigger}); }}><Icon.more /></button>
      <Show when={menu()}>
        <RowMenu anchor={menu() as Anchor} close={() => setMenu(false)}>
          <button class="menu-i" onClick={(e) => { e.stopPropagation(); setMenu(false); setEditing(true); }}><Icon.pencil /><span>Rename</span></button>
          <button class="menu-i" onClick={(e) => { e.stopPropagation(); setMenu(false); exportChat(props.s.id).catch(fail); }}><Icon.download /><span>Export as Markdown</span></button>
          <Show when={account.me && !isShared(props.s.id, props.s.location?.directory)}><button class="menu-i" onClick={(e) => { e.stopPropagation(); setMenu(false); const id = props.s.id; watch(id).then(() => import('./TeamPage').then((t) => t.shareChat(id))); }}><Users size={15} /><span>Share with friends</span></button></Show>
          <div class="menu-sep" /><button class="menu-i danger" onClick={(e) => { e.stopPropagation(); setMenu(false); row.focus(); const id = props.s.id; ask('Delete chat?\n\n“' + titleOf(props.s) + '” will be permanently deleted. Project files will stay on disk.', { ok: 'Delete chat', danger: true }).then(y => { if (y) remove(id); }); }}><Icon.trash /><span>Delete</span></button>
        </RowMenu>
      </Show>
    </div>
  );
}

/** a stable colour per project, from its path */
export const hueOf = (d: string) => { let h = 0; for (const c of d.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0; return String(h % 360); };

const shut = (): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem('oc:shut') || '{}'); } catch { return {}; } };

function Group(props: { dir: string; list: Session[] }) {
  const [closed, setClosed] = createSignal(!!shut()[props.dir]);
  const [all, setAll] = createSignal(false);
  // keep the open chat visible even when it is past the first five
  const visible = () => all() ? props.list : props.list.filter((x, i) => i < 5 || x.id === state.active);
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
        <For each={visible()} fallback={<div class="empty">No chats yet</div>}>{(s) => <Row s={s} />}</For>
        <Show when={props.list.length > 5}>
          <button class="more-rows" onClick={() => setAll(!all())}>{all() ? 'Show less' : `Show ${props.list.length - visible().length} more`}</button>
        </Show>
      </Show>
    </div>
  );
}

export function Sidebar(props: { onSettings: (tab?: string) => void; onSearch: () => void; onHide: () => void }) {
  const [me, setMe] = createSignal(false);
  // one group per folder, newest activity first; empty drafts stay out of the way
  const groups = createMemo(() => {
    const by = new Map<string, Session[]>();
    const kids = swarmChildren();
    for (const d of projects()) by.set(d, []);
    for (const s of state.sessions) {
      if (kids.has(s.id) && s.id !== state.active) continue;
      if (isShared(s.id, s.location?.directory)) continue; // shared tasks live on the Team page
      if ((isSide(s.id) || /^Side chat( \(fork|$)/.test(s.title || '')) && s.id !== state.active) continue;
      // a draft nobody wrote in: default title and never updated after it was made
      if (!prefs.showEmpty && s.id !== state.active && titleOf(s) === 'New chat' && (s.time.updated - s.time.created) < 5000 && !(state.msgs[s.id] || []).length) continue;
      const d = s.location?.directory || '';
      const key = [...by.keys()].find((k) => k.toLowerCase() === d.toLowerCase()) ?? d;
      if (!by.has(key)) by.set(key, []);
      by.get(key)!.push(s);
    }
    return [...by.entries()].sort((a, b) => Number(!!meta[b[0]]?.pinned) - Number(!!meta[a[0]]?.pinned) || (b[1][0]?.time.updated || 0) - (a[1][0]?.time.updated || 0));
  });
  const shown = createMemo(() => groups().filter(([d]) => !(meta[d] as any)?.hidden || d === state.project));
  // chats that no project group above lists: no folder, or a project removed from the sidebar
  const loose = createMemo(() => { const listed = new Set(shown().filter(([d]) => d).map(([d]) => d)); return groups().filter(([d]) => !listed.has(d)).flatMap(([, l]) => l).sort((a, b) => b.time.updated - a.time.updated).slice(0, 40); });
  const openFolder = async () => {
    const dir = await invoke<string | null>('pick_folder', { start: state.project || null });
    if (dir) { if ((meta[dir] as any)?.hidden) saveMeta(dir, { ...metaOf(dir), hidden: false } as any); setProject(dir); open(null); }
  };
  const mode = () => (agentNow() === 'chat' ? 'chat' : 'code');
  return (
    <aside class="sidebar">
      <div class="side-top" data-tauri-drag-region>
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
        <span class="brand">WestCode</span>
        <button class="dots" title="Open a folder" aria-label="Open a folder" onClick={openFolder}><FolderPlus size={15} /></button>
        <button class="dots" title="Search (Ctrl+K)" aria-label="Search" onClick={props.onSearch}><SearchIc size={15} /></button>
      </div>
      <nav class="quick">
        <button onClick={() => { setDesigning(false); open(null); }} title="New chat (Ctrl+N)"><SquarePen size={16} /><span>New chat</span></button>
        <button onClick={() => { open(null); setDesigning(true); }} title="West Design: pages, screens and slides on a canvas"><PenTool size={16} /><span>Design</span></button>
        <button onClick={() => dispatchEvent(new CustomEvent('oc:library'))} title="Skills, MCP servers and vaults"><LibraryBig size={16} /><span>Library</span></button>
        <Show when={!offline()}><button onClick={() => setTeamOn(true)} title="Friends and shared chats"><Users size={16} /><span>Team</span><Show when={badge()}><i class="q-n" aria-label={`${badge()} waiting`}>{badge() > 99 ? '99+' : badge()}</i></Show></button></Show>
      </nav>
      <div class="chats">
        <For each={shown().filter(([d]) => d)}>{([dir, list]) => <Group dir={dir} list={list} />}</For>
        <Show when={loose().length || !shown().some(([d]) => d)}>
          <div class="sec-h"><span>Chats</span></div>
          <For each={loose()} fallback={<div class="empty">No chats yet</div>}>{(s) => <Row s={s} />}</For>
        </Show>
      </div>
      <div class="me-row">
        <button class="me" onClick={() => setMe(!me())}>
          <Avatar src={account.me?.avatar_url} size={22} />
          <span class="me-name">{prefs.callMe || prefs.profileName || account.me?.username || 'You'}</span>
          <ChevronDown size={14} class="me-chev" />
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
            <button class="menu-i" onClick={() => { setMe(false); props.onSettings('pets'); }}><PawPrint size={15} /><span>Pets</span></button>
            <button class="menu-i" onClick={() => { setMe(false); props.onSettings('keyboard'); }}><Icon.keyboard /><span>Keyboard shortcuts</span><kbd>Ctrl /</kbd></button>
            <button class="menu-i" onClick={() => setPref('showEmpty', !prefs.showEmpty)}><Icon.chat /><span>Show empty chats</span><Show when={prefs.showEmpty}><Icon.check /></Show></button>
            <hr class="pop-sep" />
            <button class="menu-i" onClick={() => { setMe(false); props.onSettings('accounts'); }}><Icon.link /><span>Accounts</span></button>
            <button class="menu-i" onClick={() => { setMe(false); props.onSettings('about'); }}><Icon.info /><span>About WestCode</span></button>
            <Show when={(window as any).OllieCodeAccount}><button class="menu-i" onClick={() => { setMe(false); (window as any).OllieCodeAccount.open(); }}><Icon.swarm /><span>{account.me ? 'Account and memory' : 'Sign in to WestCode'}</span></button></Show>
          </Pop>
        </Show>
      </div>
    </aside>
  );
}
