// Team page: friends, group chats and shared agent chats. Everything other
// people write is rendered as text nodes here, never as HTML.
import { createEffect, createMemo, createSignal, For, Index, on, onCleanup, onMount, Show, type JSX } from 'solid-js';
import { invoke } from '@tauri-apps/api/core';
import { ArrowLeft, ArrowUp, Ban, Bell, BellOff, Bot, Check, ChevronDown, CircleAlert, Clock, FileDiff, FolderOpen, GitMerge, ListTodo, LogOut, MessageSquare, NotebookPen, Pencil, Play, Plus, Reply, RotateCw, Settings2, ShieldCheck, Square, Trash2, UserPlus, Users, X, ChartColumn, CornerDownRight, Mic, Pause, Phone, PhoneMissed, Search, Video, CheckCheck } from 'lucide-solid';
import { Face } from './Face';
import { startCall, call } from './call';
import { clock, playing, playVoice, record, sendVoice, speed, type Recorder, type Take } from './voiceNote';
import { Ask } from './Chat';
import { DiffTable, parse as parsePatch } from './Review';
import { ask } from './dialog';
import { baseName } from './api';
import { state, open } from './store';
import { offline } from './account';
import { LinkIcon, linkName } from './links';
import './profile.css';
import { toast } from './ui';
import { team, me, act, rpc, refresh, openRoom, older, seen, typing, roomName, who, hostHere, hosting, dirs, setDir, modelFor, setModelFor, runOf, apply, resolve, revise, retry, overlap, touchy, busy, OPEN, setTeamOn, briefOf, chatTitle, msgOf, lastLine, type Room, type Task, type Msg, type Person, type RoomLine, type Status } from './team';
import './team.css';

const kilo = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace('.0', '') + 'M' : n >= 1000 ? Math.round(n / 1000) + 'k' : String(n));
const time = (s: string) => { const d = new Date(s); return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString([], { day: 'numeric', month: 'short' }); };
const ago = (s: string) => { const m = (Date.now() - Date.parse(s)) / 60000; return m < 1 ? 'now' : m < 60 ? Math.floor(m) + 'm' : m < 1440 ? Math.floor(m / 60) + 'h' : Math.floor(m / 1440) + 'd'; };
type Draft = { title: string; dir: string; brief: string; kind: 'agent' | 'group' };
const [draft, setDraft] = createSignal<Draft | null>(null);
/** "Share with friends" on an existing chat: nothing leaves this computer before you press Create */
export function shareChat(sid: string) { const s = state.sessions.find((x) => x.id === sid); setDraft({ title: chatTitle(sid).slice(0, 80), dir: s?.location?.directory || '', brief: briefOf(sid), kind: 'agent' }); void openRoom(null); setTeamOn(true); }

/** message text: code fences, inline code and bold; all of it as plain text nodes */
function Lite(p: { t: string }) {
  const bits = (s: string): JSX.Element[] => s.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*|https?:\/\/[^\s<>\"'`]*[^\s<>\"'`.,;:!?)\]}])/g).map((x) => (/^https?:\/\/[^`*]/.test(x) ? <a href={x} title={x} onClick={(e) => { e.preventDefault(); invoke('open_external', { url: x }).catch((er) => toast(msgOf(er))); }}>{x}</a> : /^`.+`$/.test(x) ? <code>{x.slice(1, -1)}</code> : /^\*\*.+\*\*$/.test(x) ? <b>{x.slice(2, -2)}</b> : x));
  const parts = () => p.t.split(/```[^\n`]*\n?([\s\S]*?)(?:```|$)/g);
  return <div class="cw-text"><For each={parts()}>{(x, i) => (i() % 2 ? <pre>{x.replace(/\n$/, '')}</pre> : <Show when={x.trim()}><p>{bits(x.trim().replace(/^#{1,4} +(.+)$/gm, '**$1**').replace(/^[-*] /gm, '• '))}</p></Show>)}</For></div>;
}

export function Team(props: { onClose: () => void }) {
  onMount(() => { void refresh(); if (team.open) seen(team.open); });
  const signedIn = () => !!team.home;
  const room = () => (team.open ? team.rooms[team.open] : undefined);
  const show = (id: string | null) => { setDraft(null); void openRoom(id); };
  const [find, setFind] = createSignal('');
  const chats = () => { const q = find().trim().toLowerCase(); return (team.home?.rooms || []).filter((r) => !q || roomName(r).toLowerCase().includes(q)); };
  const Line = (p: { r: RoomLine }) => (
    <button class="cw-line" classList={{ on: team.open === p.r.id && !draft(), new: !!p.r.unread && !p.r.mute }} onClick={() => show(p.r.id)}>
      <Show when={p.r.kind === 'direct'} fallback={<span class="cw-ic big">{p.r.kind === 'agent' ? <Bot size={19} /> : <Users size={19} />}</span>}><Face p={p.r.with} size={40} /></Show>
      <span class="cw-lt"><b>{roomName(p.r)}</b><small>{p.r.running ? `${p.r.running} task${p.r.running > 1 ? 's' : ''} running` : p.r.last ? (p.r.last.who === me() && ['text', 'voice'].includes(p.r.last.kind) ? 'You: ' : '') + (lastLine(p.r.last) || '…') : 'No messages yet'}</small></span>
      <span class="cw-lr"><time>{p.r.last ? time(p.r.last.at) : ''}</time><span>
        <Show when={p.r.mute}><BellOff size={13} class="cw-mute" /></Show>
        <Show when={p.r.waiting}><i class="cw-n warn" title="Needs your decision">{p.r.waiting}</i></Show>
        <Show when={p.r.unread && !p.r.mute}><i class="cw-n">{p.r.unread > 99 ? '99+' : p.r.unread}</i></Show></span></span>
    </button>);
  const asks = () => (team.home ? team.home.asked.length + team.home.invites.length : 0);
  return (
    <div class="lib cw" role="region" aria-label="Team">
      <aside class="lib-rail cw-rail">
        <button class="s-back" onClick={props.onClose}><ArrowLeft size={15} /> Back</button>
        <h1>Team</h1>
        <Show when={signedIn()}>
          <button classList={{ on: !team.open && !draft() }} onClick={() => show(null)}><UserPlus size={16} /><span>Friends</span><Show when={asks()}><i>{asks()}</i></Show></button>
          <button classList={{ on: !!draft() }} onClick={() => { void openRoom(null); setDraft({ title: '', dir: state.project || '', brief: '', kind: 'agent' }); }}><Plus size={16} /><span>New chat</span></button>
          <Show when={(team.home?.rooms.length || 0) > 6}><label class="cw-find"><Search size={14} /><input value={find()} onInput={(e) => setFind(e.currentTarget.value)} placeholder="Search chats" aria-label="Search chats" /></label></Show>
          <div class="cw-lines"><For each={chats()} fallback={<p class="cw-hint">{find() ? 'No chat with that name.' : 'Your chats appear here.'}</p>}>{(r) => <Line r={r} />}</For></div>
          <Show when={!team.up}><p class="lib-foot" role="status">Reconnecting. Messages may arrive late.</p></Show>
        </Show>
      </aside>
      <section class="lib-main cw-main">
        <Show when={signedIn()} fallback={<SignedOut />}>
          <Show when={draft()} keyed fallback={<Show when={team.open} fallback={<Friends />}><Show when={room()?.id} keyed fallback={<div class="cw-empty"><span class="lib-spin" /></div>}>{(id) => <RoomView id={id} />}</Show></Show>}>{(d) => <NewChat d={d} onClose={() => setDraft(null)} />}</Show>
        </Show>
      </section>
      <Show when={looking()} keyed>{(x) => <ProfileCard p={x} />}</Show>
    </div>);
}

function SignedOut() {
  const acct = () => (window as any).OllieCodeAccount;
  return <div class="cw-empty"><Users size={26} /><b>{offline() ? 'You are in offline mode' : team.error && acct()?.uid?.() ? 'Team is not reachable' : 'Sign in to work with friends'}</b>
    <p>{offline() ? 'Switch to Online in Settings to use friends and shared chats.' : team.error && acct()?.uid?.() ? team.error : 'Friends, group chats and shared agent chats need a WestCode account.'}</p>
    <Show when={!offline()}><button class="btn primary" onClick={() => (acct()?.uid?.() ? refresh() : acct()?.open?.())}>{acct()?.uid?.() ? 'Try again' : 'Sign in'}</button></Show></div>;
}

type Shown = Person & { open: boolean; bio?: string | null; links?: string[]; since?: string };
const [looking, setLooking] = createSignal<Person | null>(null);
/** someone's profile: bio and links when they share them with you */
function ProfileCard(q: { p: Person }) {
  const [x, setX] = createSignal<Shown | null>(null); const [err, setErr] = createSignal(''); let box!: HTMLDivElement;
  const shut = () => setLooking(null);
  onMount(() => {
    const was = document.activeElement as HTMLElement | null; box.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); shut(); }
      if (e.key !== 'Tab') return; // stay inside the card
      const all = [...box.querySelectorAll<HTMLElement>('button, a[href]')], first = all[0], last = all[all.length - 1], at = document.activeElement;
      if (e.shiftKey ? at === first || at === box : at === last) { e.preventDefault(); (e.shiftKey ? last : first).focus(); } };
    addEventListener('keydown', key, true); onCleanup(() => { removeEventListener('keydown', key, true); was?.focus?.(); });
    rpc<Shown>('profile', { person: q.p.id }).then(setX, (e) => setErr(msgOf(e)));
  });
  return <div class="cw-prof" onPointerDown={(e) => { if (e.target === e.currentTarget) shut(); }}><div role="dialog" aria-modal="true" aria-label={`Profile of ${q.p.name}`} tabIndex={-1} ref={box}>
    <button class="tb-btn x" aria-label="Close" title="Close" onClick={shut}><X size={16} /></button>
    <header><Face p={q.p} size={84} /><b>{x()?.name || q.p.name}</b><small>@{x()?.username || q.p.username}</small></header>
    <Show when={x()} fallback={<small style={{ 'text-align': 'center' }}>{err() || 'Loading…'}</small>}>
      <Show when={x()!.open} fallback={<small style={{ 'text-align': 'center' }}>This profile is only open to friends.</small>}>
        <Show when={x()!.bio}><p>{x()!.bio}</p></Show>
        <Show when={x()!.links?.length}><div class="cw-links"><For each={x()!.links}>{(l) => <a href={l} title={l} onClick={(e) => { e.preventDefault(); invoke('open_external', { url: l }).catch((er) => toast(msgOf(er))); }}><LinkIcon url={l} /><span>{linkName(l)}</span></a>}</For></div></Show>
        <Show when={!x()!.bio && !x()!.links?.length}><small style={{ 'text-align': 'center' }}>Nothing here yet.</small></Show>
      </Show>
    </Show></div></div>;
}
const Look = (q: { p: Person; children: JSX.Element }) => <button class="cw-open" title={`Profile of ${q.p.name}`} aria-label={`Profile of ${q.p.name}`} onClick={() => setLooking(q.p)}>{q.children}</button>;

function PersonRow(p: { p: Person; note?: string; children?: JSX.Element; on?: boolean }) {
  return <div class="cw-person"><Look p={p.p}><Face p={p.p} size={32} on={p.on} /></Look><span class="cw-lt"><b>{p.p.name}</b><small>{p.note || '@' + p.p.username}</small></span><span class="cw-acts">{p.children}</span></div>;
}

function Friends() {
  const [name, setName] = createSignal(''); const [wait, setWait] = createSignal(false); const h = () => team.home!;
  const add = async () => { const n = name().trim(); if (!n || wait()) return; setWait(true); try { const r = await rpc<string>('friend_add', { handle: n }); toast(r === 'friends' ? 'You are friends now' : 'Request sent'); setName(''); await refresh(); } catch (e) { toast(msgOf(e)); } setWait(false); };
  const talk = async (id: string) => { try { const r = await rpc<string>('direct', { person: id }); await refresh(); void openRoom(r); } catch (e) { toast(msgOf(e)); } };
  const S = (p: { t: string; n: number; children: JSX.Element }) => <Show when={p.n}><div class="lib-h">{p.t}</div><div class="cw-list">{p.children}</div></Show>;
  return (
    <div class="lib-scroll cw-friends">
      <h2>Friends</h2>
      <form class="cw-add" onSubmit={(e) => { e.preventDefault(); void add(); }}><input value={name()} onInput={(e) => setName(e.currentTarget.value)} placeholder="Add a friend by username" aria-label="Username" maxlength="21" spellcheck={false} /><button class="btn primary" disabled={!name().trim() || wait()}>Send request</button></form>
      <small class="cw-hint">Your username is @{h().me.username}. People can only find you by typing it exactly.</small>
      <S t="Invitations" n={h().invites.length}><For each={h().invites}>{(i) => <PersonRow p={i.from} note={`${i.title}${i.project ? ' · ' + i.project : ''} · ${i.role === 'viewer' ? 'you can watch' : i.kind === 'agent' ? 'you can start tasks' : 'group'}`}><button class="btn primary" onClick={async () => { try { const r = await rpc<string>('invite_answer', { invite: i.id, yes: true }); await refresh(); if (r) void openRoom(r); } catch (e) { toast(msgOf(e)); void refresh(); } }}>Join</button><button class="btn" onClick={() => act('invite_answer', { invite: i.id, yes: false })}>Decline</button></PersonRow>}</For></S>
      <S t="Friend requests" n={h().asked.length}><For each={h().asked}>{(p) => <PersonRow p={p}><button class="btn primary" onClick={() => act('friend_answer', { person: p.id, yes: true }, 'You are friends now')}>Accept</button><button class="btn" onClick={() => act('friend_answer', { person: p.id, yes: false })}>Decline</button><button class="tb-btn" title="Block" aria-label={'Block ' + p.name} onClick={() => act('block', { person: p.id, on_: true }, 'Blocked')}><Ban size={15} /></button></PersonRow>}</For></S>
      <S t="Your friends" n={h().friends.length}><For each={h().friends}>{(p) => <PersonRow p={p}><button class="btn" onClick={() => talk(p.id)}><MessageSquare size={14} /> Message</button>
        <button class="tb-btn" title="Remove friend" aria-label={'Remove ' + p.name} onClick={async () => { if (await ask(`Remove ${p.name}?\n\nYou can no longer message or invite each other. Shared chats you are both in stay.`, { ok: 'Remove', danger: true })) act('friend_remove', { person: p.id }); }}><X size={15} /></button>
        <button class="tb-btn" title="Block" aria-label={'Block ' + p.name} onClick={async () => { if (await ask(`Block ${p.name}?\n\nThey are removed from your friends and from every chat you own, and can no longer message or call you. In groups owned by someone else you still see each other.`, { ok: 'Block', danger: true })) act('block', { person: p.id, on_: true }); }}><Ban size={15} /></button></PersonRow>}</For></S>
      <Show when={!h().friends.length && !h().asked.length && !h().invites.length}><div class="cw-none"><b>No friends yet</b><p>Send a request above. Once they accept, you can message them and work on projects together.</p></div></Show>
      <S t="Sent" n={h().sent.length}><For each={h().sent}>{(p) => <PersonRow p={p} note="Waiting for an answer"><button class="btn" onClick={() => act('friend_remove', { person: p.id })}>Cancel</button></PersonRow>}</For></S>
      <S t="Blocked" n={h().blocked.length}><For each={h().blocked}>{(p) => <PersonRow p={p}><button class="btn" onClick={() => act('block', { person: p.id, on_: false })}>Unblock</button></PersonRow>}</For></S>
    </div>);
}

function NewChat(props: { d: Draft; onClose: () => void }) {
  const [d, setD] = createSignal(props.d); const up = (x: Partial<Draft>) => setD({ ...d(), ...x });
  const [pick, setPick] = createSignal<Record<string, 'member' | 'viewer' | undefined>>({}); const [wait, setWait] = createSignal(false);
  const [repo, setRepo] = createSignal(true); createEffect(() => { const x = d().dir; if (x) invoke<boolean>('team_repo', { dir: x }).then(setRepo).catch(() => {}); });
  const folder = async () => { const x = await invoke<string | null>('pick_folder', { start: d().dir || null }); if (x) up({ dir: x }); };
  const make = async () => {
    if (wait()) return; setWait(true);
    try {
      const a = d().kind === 'agent';
      if (a && !repo()) await invoke('team_init', { dir: d().dir });
      const r = await rpc<string>('room_create', { kind_: d().kind, title_: d().title, ...(a ? { project_: baseName(d().dir), brief_: d().brief } : {}) });
      if (a) setDir(r, d().dir);
      for (const [person, role] of Object.entries(pick())) if (role) await rpc('invite', { r, person, role_: role }).catch((e) => toast(msgOf(e)));
      await refresh(); props.onClose(); void openRoom(r);
    } catch (e) { toast(msgOf(e)); } setWait(false);
  };
  return (
    <div class="lib-scroll cw-new">
      <h2>New chat</h2>
      <div class="cw-seg" role="radiogroup" aria-label="Kind"><button role="radio" aria-checked={d().kind === 'agent'} onClick={() => up({ kind: 'agent' })}><Bot size={15} /> With an agent</button><button role="radio" aria-checked={d().kind === 'group'} onClick={() => up({ kind: 'group' })}><Users size={15} /> People only</button></div>
      <label>Name<input value={d().title} maxlength="80" onInput={(e) => up({ title: e.currentTarget.value })} placeholder={d().kind === 'agent' ? 'What you are building' : 'Group name'} /></label>
      <Show when={d().kind === 'agent'}>
        <label>Project folder<button type="button" class="cw-folder" onClick={folder}><FolderOpen size={15} /><span>{d().dir || 'Choose a folder'}</span></button></label>
        <Show when={d().dir && !repo()}><p class="cw-note"><CircleAlert size={14} /> This folder is not a git project yet. WestCode sets that up when you create the chat; no commit is made.</p></Show>
        <label>Shared notes<textarea rows="7" maxlength="6000" value={d().brief} onInput={(e) => up({ brief: e.currentTarget.value })} placeholder="Goals, rules and decisions every agent and person should know" /></label>
        <p class="cw-note"><ShieldCheck size={14} /> Friends see the chat, these notes, the folder's name and the changes agents make. They also see what the agent writes while it works. They never get your other files, keys or account. Tasks run on this computer with your model, each in its own copy, and you decide what reaches the project.</p>
      </Show>
      <div class="lib-h">Invite</div>
      <div class="cw-list"><For each={team.home?.friends} fallback={<p class="cw-hint">Add friends first. You can also invite them later.</p>}>{(p) => { const v = () => pick()[p.id]; const flip = (r?: 'member' | 'viewer') => setPick({ ...pick(), [p.id]: v() === r ? undefined : r }); return <PersonRow p={p}><button class="lib-tg" classList={{ on: v() === 'member' }} aria-pressed={v() === 'member'} onClick={() => flip('member')}>{d().kind === 'agent' ? 'Can start tasks' : 'Invite'}</button><Show when={d().kind === 'agent'}><button class="lib-tg" classList={{ on: v() === 'viewer' }} aria-pressed={v() === 'viewer'} onClick={() => flip('viewer')}>Can watch</button></Show></PersonRow>; }}</For></div>
      <div class="cw-foot"><button class="btn" onClick={props.onClose}>Cancel</button><button class="btn primary" disabled={wait() || !d().title.trim() || (d().kind === 'agent' && !d().dir)} onClick={make}>Create</button></div>
    </div>);
}

type Side = 'tasks' | 'people' | 'usage' | 'notes' | null;
function RoomView(props: { id: string }) {
  const r = createMemo<Room>((was) => team.rooms[props.id] || was, team.rooms[props.id]); /* you may be removed while looking at it */ const line = () => team.home?.rooms.find((x) => x.id === r().id); const own = () => r().owner === me(); const agent = () => r().kind === 'agent';
  const [side, setSide] = createSignal<Side>(null); const [now, setNow] = createSignal(Date.now()); const [reply, setReply] = createSignal<Msg | null>(null); const [edit, setEdit] = createSignal<Msg | null>(null);
  const tick = setInterval(() => setNow(Date.now()), 1500); onCleanup(() => clearInterval(tick));
  const here = () => (team.here[r().id] || []).filter((x) => r().members.some((m) => m.id === x)); const writers = () => r().members.filter((m) => m.id !== me() && now() - (team.typing[`${r().id}:${m.id}`] || 0) < 4000);
  const other = () => (r().kind === 'direct' ? line()?.with || r().members.find((m) => m.id !== me()) : undefined); const friend = () => !!other() && !!team.home?.friends.some((f) => f.id === other()!.id);
  let log!: HTMLDivElement; let stick = true; let size = 0;
  const down = () => requestAnimationFrame(() => { if (log) log.scrollTop = log.scrollHeight; });
  onMount(() => { down(); const o = new ResizeObserver(() => { size = log.clientWidth * 1e5 + log.clientHeight; if (stick) log.scrollTop = log.scrollHeight; }); o.observe(log); onCleanup(() => o.disconnect()); }); createEffect(on(() => r().messages.length, () => { const l = r().messages.at(-1); if (stick || (l?.who === me() && Date.now() - Date.parse(l.created_at) < 10_000)) down(); seen(r().id); }));
  const task = (id: number | null) => r().tasks.find((t) => t.id === id);
  // a task shows once, where it was asked for; what the agent says about it lives on its card
  const items = createMemo(() => { const shown = new Set<number>(); return r().messages.filter((m) => { if (m.kind === 'agent' && m.task && task(m.task)) return false; if (m.kind === 'event' && m.task) { if (shown.has(m.task) || !task(m.task)) return !task(m.task); shown.add(m.task); } return true; }); });
  const lastMine = createMemo(() => r().messages.filter((m) => m.who === me() && talk(m) && !m.deleted).at(-1)?.id);
  const seenBy = (id: number) => { const n = r().members.filter((m) => m.id !== me() && m.read >= id).length; return !n ? 'Sent' : r().members.length === 2 ? 'Seen' : `Seen by ${n}`; };
  const openTasks = () => r().tasks.filter((t) => OPEN.includes(t.status));
  const Tab = (p: { id: Side; ic: JSX.Element; t: string; n?: number }) => <button class="cw-tab" classList={{ on: side() === p.id }} aria-pressed={side() === p.id} title={p.t} onClick={() => setSide(side() === p.id ? null : p.id)}>{p.ic}<span>{p.t}</span><Show when={p.n}><i>{p.n}</i></Show></button>;
  return (
    <div class="cw-room" classList={{ sided: !!side() }}>
      <header class="cw-head">
        <Show when={other()} fallback={<span class="cw-ic big">{agent() ? <Bot size={18} /> : <Users size={18} />}</span>}><Look p={other()!}><Face p={other()} size={36} on={here().includes(other()!.id)} /></Look></Show>
        <div class="cw-ht"><b>{line() ? roomName(line()!) : r().title}</b><small><Show when={agent()} fallback={r().kind === 'direct' ? (here().some((x) => x !== me()) ? 'Here now' : '@' + (other()?.username || '')) : `${r().members.length} people`}>{r().project}<span class="cw-host" classList={{ on: hostHere(r()) }}>{hostHere(r()) ? 'Agent ready' : own() ? (dirs[r().id] ? 'Agent starting' : 'No folder on this computer') : 'Owner is away, tasks wait'}</span></Show></small></div>
        <Show when={r().kind !== 'direct'}><div class="cw-faces"><For each={r().members.slice(0, 5)}>{(m) => <span title={`${m.name}${here().includes(m.id) ? ' is here' : ''}`}><Face p={m} size={24} on={here().includes(m.id)} /></span>}</For></div></Show>
        <Show when={friend()}><button class="tb-btn" title="Video call" aria-label="Video call" disabled={!!call()} onClick={() => void startCall(r().id, other()!, true)}><Video size={17} /></button><button class="tb-btn" title="Call" aria-label="Call" disabled={!!call()} onClick={() => void startCall(r().id, other()!, false)}><Phone size={16} /></button></Show>
        <Show when={agent()}><Tab id="tasks" ic={<ListTodo size={15} />} t="Tasks" n={openTasks().length} /></Show>
        <Show when={r().kind !== 'direct'}><Tab id="people" ic={<Users size={15} />} t="People" /></Show>
        <Show when={agent()}><Tab id="usage" ic={<ChartColumn size={15} />} t="Usage" /><Tab id="notes" ic={<NotebookPen size={15} />} t="Notes" /></Show>
        <button class="tb-btn" title={r().me.mute ? 'Turn notifications on' : 'Mute'} aria-label={r().me.mute ? 'Turn notifications on' : 'Mute'} onClick={() => act('mute', { r: r().id, on_: !r().me.mute })}>{r().me.mute ? <BellOff size={15} /> : <Bell size={15} />}</button>
      </header>
      <div class="cw-mid">
        <div class="cw-log" ref={log} role="log" aria-label="Messages" onScroll={() => { if (size !== log.clientWidth * 1e5 + log.clientHeight) return; /* the window changed, not you */ stick = log.scrollHeight - log.scrollTop - log.clientHeight < 80; }}>
          <Show when={team.more[r().id]}><button class="btn cw-older" onClick={async () => { const h = log.scrollHeight; stick = false; await older(r().id).catch((e) => toast(msgOf(e))); requestAnimationFrame(() => { log.scrollTop += log.scrollHeight - h; }); }}>Show older messages</button></Show>
          <Show when={own() && agent() && !dirs[r().id]}><NeedFolder r={r()} /></Show>
          <For each={items()} fallback={<div class="cw-none"><b>{agent() ? 'Give the agent its first task' : 'Say hello'}</b><p>{agent() ? 'Everyone here can start tasks. Several run at once, each in its own copy of the project.' : 'Messages here are seen by the people in this chat.'}</p></div>}>{(m, i) => {
            const prev = () => items()[i() - 1]; const joined = () => talk(m) && !!prev() && talk(prev()!) && prev()!.who === m.who && Date.parse(m.created_at) - Date.parse(prev()!.created_at) < 300_000 && !m.reply_to && !newDay(); const newDay = () => !prev() || new Date(prev()!.created_at).toDateString() !== new Date(m.created_at).toDateString();
            return <><Show when={newDay()}><div class="cw-day"><span>{day(m.created_at)}</span></div></Show><Show when={m.kind === 'event'} fallback={<Bubble m={m} r={r()} joined={joined()} onReply={() => setReply(m)} onEdit={() => setEdit(m)} seen={m.id === lastMine() ? seenBy(m.id) : ''} />}><Show when={task(m.task)} fallback={<div class="cw-event">{who(r(), m.who)?.name || 'Someone'} {m.body} · {time(m.created_at)}</div>}>{(t) => <TaskCard t={t()} r={r()} />}</Show></Show></>; }}</For>
        </div>
        <div class="cw-typing" aria-live="polite">{writers().length ? writers().map((w) => w.name).join(', ') + (writers().length > 1 ? ' are typing' : ' is typing') : ''}</div>
        <Write r={r()} reply={reply()} edit={edit()} clear={() => { setReply(null); setEdit(null); }} />
      </div>
      <Show when={side()}><aside class="cw-side"><Show when={side() === 'tasks'}><Tasks r={r()} /></Show><Show when={side() === 'people'}><People r={r()} here={here()} /></Show><Show when={side() === 'usage'}><Usage r={r()} /></Show><Show when={side() === 'notes'}><Notes r={r()} /></Show></aside></Show>
    </div>);
}

function NeedFolder(p: { r: Room }) {
  return <div class="cw-need"><FolderOpen size={16} /><span>Choose where “{p.r.project || p.r.title}” is on this computer, so tasks can run here.</span><button class="btn primary" onClick={async () => { const x = await invoke<string | null>('pick_folder', { start: state.project || null }); if (!x) return; if (!(await invoke<boolean>('team_repo', { dir: x }))) { if (!(await ask('Set up git here?\n\nShared tasks need a git project. WestCode only creates it; no commit is made.', { ok: 'Set up' }))) return; try { await invoke('team_init', { dir: x }); } catch (e) { return toast(msgOf(e)); } } setDir(p.r.id, x); }}>Choose folder</button></div>;
}

const talk = (m: Msg) => m.kind === 'text' || m.kind === 'voice';
const day = (t: string) => { const d = new Date(t), n = new Date(); const back = Math.round((new Date(n.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 864e5); return back === 0 ? 'Today' : back === 1 ? 'Yesterday' : d.toLocaleDateString([], { weekday: back < 7 ? 'long' : undefined, day: back < 7 ? undefined : 'numeric', month: back < 7 ? undefined : 'long', year: d.getFullYear() === n.getFullYear() ? undefined : 'numeric' }); };
const short = (m: Msg) => (m.deleted ? 'deleted message' : m.kind === 'voice' ? 'Voice message' : m.body);
function Bubble(p: { m: Msg; r: Room; joined: boolean; seen: string; onReply: () => void; onEdit: () => void }) {
  const mine = () => p.m.who === me() && talk(p.m); const w = () => who(p.r, p.m.who); const quoted = () => p.r.messages.find((x) => x.id === p.m.reply_to); const solo = () => p.r.kind === 'direct';
  const del = async () => { if (await ask('Delete this message?\n\nIt is removed for everyone.', { ok: 'Delete', danger: true })) act('message_change', { message: p.m.id, text_: null }).then(() => import('./team').then((x) => x.loadRoom(p.r.id))); };
  return <Show when={p.m.kind !== 'call'} fallback={<CallLine m={p.m} />}>
    <div class="cw-msg" classList={{ mine: mine(), joined: p.joined, solo: solo() }}>
      <Show when={!mine() && !solo()}><span class="cw-side-face"><Show when={!p.joined}>{p.m.kind === 'agent' ? <span class="cw-ic"><Bot size={15} /></span> : <Face p={w()} size={28} />}</Show></span></Show>
      <div class="cw-b">
        <Show when={!p.joined && !mine() && !solo()}><b class="cw-by">{p.m.kind === 'agent' ? 'Agent' : w()?.name || 'Former member'}</b></Show>
        <div class="cw-bub" classList={{ voice: p.m.kind === 'voice' && !p.m.deleted, gone: p.m.deleted }} title={new Date(p.m.created_at).toLocaleString()}>
          <Show when={quoted()}>{(q) => <div class="cw-quote"><CornerDownRight size={12} /><span>{who(p.r, q().who)?.name}: {short(q()).slice(0, 120)}</span></div>}</Show>
          <Show when={!p.m.deleted} fallback="Message deleted"><Show when={p.m.kind === 'voice'} fallback={<Lite t={p.m.body} />}><VoiceNote m={p.m} /></Show></Show>
        </div>
        <small class="cw-meta" classList={{ show: !!p.seen }}>{time(p.m.created_at)}{p.m.edited_at && !p.m.deleted ? ' · edited' : ''}<Show when={p.seen}> · {p.seen}<Show when={p.seen !== 'Sent'}> <CheckCheck size={13} /></Show></Show></small>
      </div>
      <Show when={!p.m.deleted}><div class="cw-tools"><button class="tb-btn" title="Reply" aria-label="Reply" onClick={p.onReply}><Reply size={14} /></button><Show when={mine()}><Show when={p.m.kind === 'text'}><button class="tb-btn" title="Edit" aria-label="Edit" onClick={p.onEdit}><Pencil size={13} /></button></Show><button class="tb-btn" title="Delete" aria-label="Delete" onClick={del}><Trash2 size={13} /></button></Show></div></Show>
    </div></Show>;
}
function CallLine(p: { m: Msg }) {
  return <div class="cw-event cw-call" classList={{ missed: p.m.body === 'missed' && p.m.who !== me() }}>{p.m.body === 'ended' ? (p.m.meta?.video ? <Video size={14} /> : <Phone size={13} />) : <PhoneMissed size={13} />} {lastLine({ who: p.m.who || '', kind: 'call', body: p.m.body, meta: p.m.meta, at: '' })} · {new Date(p.m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>;
}
function VoiceNote(p: { m: Msg }) {
  const now = () => (playing().id === p.m.id ? playing() : null); const len = () => p.m.meta?.s || 1; const at = () => Math.min(1, (now()?.at || 0) / len());
  const bars = () => { const l = p.m.meta?.p || []; const top = Math.max(12, ...l); return (l.length ? l : [10]).map((x) => Math.max(12, (x / top) * 100)); };
  const jump = (e: MouseEvent) => { const b = (e.currentTarget as HTMLElement).getBoundingClientRect(); void playVoice(p.m.id, Math.max(0, Math.min(0.99, (e.clientX - b.left) / b.width)) * len()); };
  return <div class="cw-voice"><button class="cw-play" aria-label={now()?.on ? 'Pause' : 'Play voice message'} onClick={() => void playVoice(p.m.id)}>{now()?.busy ? <span class="spin" /> : now()?.on ? <Pause size={15} /> : <Play size={15} />}</button>
    <div class="cw-wave" role="slider" tabindex="0" aria-label="Position" aria-valuemin="0" aria-valuemax={Math.round(len())} aria-valuenow={Math.round(now()?.at || 0)} onClick={jump} onKeyDown={(e) => { const d = e.key === 'ArrowRight' ? 2 : e.key === 'ArrowLeft' ? -2 : 0; if (d) { e.preventDefault(); void playVoice(p.m.id, Math.max(0, Math.min(len() - 0.1, (now()?.at || 0) + d))); } }}><Index each={bars()}>{(h, i) => <i style={{ height: h() + '%' }} classList={{ on: !!now() && (i + 0.5) / bars().length <= at() }} />}</Index></div>
    <time>{clock(now() && now()!.at ? now()!.at : len())}</time><Show when={now()?.on}><button class="cw-rate" aria-label="Speed" onClick={speed}>{playing().rate}×</button></Show></div>;
}

const drafts: Record<string, string> = {};
function Write(p: { r: Room; reply: Msg | null; edit: Msg | null; clear: () => void }) {
  const id = p.r.id;
  let box!: HTMLTextAreaElement; const agent = () => p.r.kind === 'agent' && p.r.me.role !== 'viewer';
  const [t, setT] = createSignal(drafts[p.r.id] || ''); const [mode, setMode] = createSignal<'say' | 'task'>(agent() ? 'task' : 'say'); const [after, setAfter] = createSignal(0); const [wait, setWait] = createSignal(false);
  const [rec, setRec] = createSignal<Recorder | null>(null); let asking = false; let gone = false;
  const talkNow = async () => { if (rec() || asking || p.edit) return; asking = true; try { const x = await record(() => void sendRec()); if (gone) x.cancel(); else setRec(x); } catch (e) { toast(msgOf(e)); } asking = false; };
  const dropRec = () => { rec()?.cancel(); setRec(null); };
  const [held, setHeld] = createSignal<Take | null>(null); // recorded but not sent, for example without internet
  const sendRec = async () => { const x = rec(); if (wait() || (!x && !held())) return; setWait(true); const room = p.r.id, q = p.reply; const take = x ? await x.stop() : held(); setRec(null); if (!take) toast('Hold on a little longer to record'); else try { await sendVoice(room, take, q?.id); setHeld(null); p.clear(); await refresh(); await import('./team').then((m) => m.loadRoom(room)); } catch (e) { setHeld(take); toast(msgOf(e)); } setWait(false); };
  const task = () => agent() && !p.edit && !p.reply && (mode() === 'task'); const before = () => p.r.tasks.filter((x) => OPEN.includes(x.status));
  const fit = () => { box.style.height = 'auto'; box.style.height = Math.min(box.scrollHeight, 200) + 'px'; };
  createEffect(on(() => p.edit, (e) => { if (e) { setT(e.body); requestAnimationFrame(() => { fit(); box.focus(); }); } }, { defer: true })); createEffect(on(() => p.reply, (e) => { if (e) box.focus(); }, { defer: true }));
  onMount(() => { fit(); box.focus({ preventScroll: true }); }); onCleanup(() => { gone = true; rec()?.cancel(); drafts[id] = p.edit ? '' : t(); });
  const send = async () => {
    const x = t().trim(); if (!x || wait()) return; const e = p.edit, q = p.reply, isTask = task(), dep = after(); if (e) setWait(true); setT(''); setAfter(0); p.clear(); fit();
    const ok = e ? await act('message_change', { message: e.id, text_: x }) : isTask
      ? await act('task_add', { r: p.r.id, title_: x.split('\n')[0].replace(/[`*#]/g, '').slice(0, 100), prompt_: x, ...(dep ? { after_: dep } : {}) }) : await act('say', { r: p.r.id, text_: x, ...(q ? { reply: q.id } : {}) });
    if (ok && e) import('./team').then((m) => m.loadRoom(p.r.id));
    if (!ok && !t()) { setT(x); requestAnimationFrame(fit); } // it did not go through: give the text back
    setWait(false);
  };
  return (
    <div class="cw-write">
      <Show when={p.reply || p.edit}><div class="cw-quote"><CornerDownRight size={12} /><span>{p.edit ? 'Editing your message' : `Reply to ${who(p.r, p.reply!.who)?.name || 'message'}: ${short(p.reply!).slice(0, 90)}`}</span><button class="tb-btn" aria-label="Cancel" onClick={() => { if (p.edit) setT(''); p.clear(); }}><X size={13} /></button></div></Show>
      <Show when={rec()}>{(x) => <div class="cw-rec" role="timer" aria-label="Recording"><i class="dot" /><time>{clock(x().seconds())}</time><div class="cw-wave live"><Index each={x().level()}>{(h) => <i style={{ height: Math.max(8, h()) + '%' }} />}</Index></div><button class="tb-btn" title="Discard" aria-label="Discard recording" onClick={dropRec}><Trash2 size={15} /></button><button class="send" title="Send" aria-label="Send voice message" disabled={wait()} onClick={() => void sendRec()}><ArrowUp size={16} /></button></div>}</Show>
      <Show when={!rec() && held()}>{(x) => <div class="cw-rec" role="status"><span class="cw-held">Voice message, {clock(x().seconds)}, not sent</span><button class="tb-btn" title="Discard" aria-label="Discard recording" onClick={() => setHeld(null)}><Trash2 size={15} /></button><button class="send" title="Try again" aria-label="Send voice message" disabled={wait()} onClick={() => void sendRec()}><ArrowUp size={16} /></button></div>}</Show>
      <div class="cw-in" classList={{ off: !!rec() || !!held(), chat: !agent() }}>
      <textarea ref={box} rows="1" maxlength={task() ? 12000 : 8000} value={t()} aria-label={task() ? 'Task for the agent' : 'Message'} placeholder={task() ? 'What should the agent do?' : 'Message'} onInput={(e) => { setT(e.currentTarget.value); fit(); if (!task()) typing(p.r.id); }} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); void send(); } if (e.key === 'Escape' && (p.reply || p.edit)) { e.stopPropagation(); if (p.edit) setT(''); p.clear(); } }} />
      <div class="cw-wr">
        <Show when={agent() && !p.edit && !p.reply}><div class="cw-seg small" role="radiogroup" aria-label="Send as"><button role="radio" aria-checked={mode() === 'task'} onClick={() => setMode('task')}><Bot size={14} /> Task</button><button role="radio" aria-checked={mode() === 'say'} onClick={() => setMode('say')}><MessageSquare size={14} /> Message</button></div></Show>
        <Show when={task() && before().length}><label class="cw-after"><Clock size={13} /><select aria-label="When to start" value={after()} onChange={(e) => setAfter(Number(e.currentTarget.value))}><option value="0">Start now</option><For each={before()}>{(x) => <option value={x.id}>After: {x.title.slice(0, 40)}</option>}</For></select></label></Show>
        <span class="cw-sp" /><Show when={task() && p.r.me.role !== 'owner' && p.r.me.run === 'ask'}><small class="cw-hint">The owner approves it first</small></Show>
        <Show when={!task() && !p.edit && !t().trim()}><button class="tb-btn cw-mic" title="Record a voice message" aria-label="Record a voice message" onClick={() => void talkNow()}><Mic size={17} /></button></Show>
        <button class="send" aria-label={task() ? 'Start task' : 'Send'} disabled={!t().trim() || wait()} onClick={send}><ArrowUp size={16} /></button>
      </div></div>
    </div>);
}

const LABEL: Record<Status, string> = { waiting: 'Needs approval', queued: 'Queued', running: 'Running', review: 'Ready to review', conflict: 'Conflict', merged: 'Added', declined: 'Declined', cancelled: 'Stopped', failed: 'Failed' };
function TaskCard(p: { t: Task; r: Room; small?: boolean }) {
  const t = () => p.t; const r = () => p.r; const own = () => r().owner === me(); const mineHost = () => own() && hosting(r().id); const live = () => (t().status === 'running' ? team.live[t().id] : undefined);
  const [more, setMore] = createSignal(false); const [diff, setDiff] = createSignal<string | null>(null); const [fix, setFix] = createSignal<string | null>(null);
  const sum = () => t().files.reduce((a, f) => ({ add: a.add + f.add, del: a.del + f.del }), { add: 0, del: 0 }); const run = () => runOf(t().id); const wait = () => busy[t().id];
  const load = async () => { try { setDiff((await rpc<string>('task_diff', { task_: t().id })) || ''); } catch (e) { toast(msgOf(e)); } };
  createEffect(on(() => t().status, () => { if (diff() !== null) void load(); }, { defer: true })); // an open diff keeps up with the task
  const see = () => (diff() !== null ? setDiff(null) : void load());
  const stop = async () => { if (t().status === 'waiting' || (await ask(`Stop “${t().title}”?\n\nThe agent's changes for this task are discarded. Your project stays as it is.`, { ok: 'Stop task', danger: true }))) act('task_cancel', { task_: t().id }).then(() => import('./team').then((x) => x.loadRoom(r().id))); };
  const dep = () => r().tasks.find((x) => x.id === t().after && OPEN.includes(x.status)); const answered = () => t().status === 'merged' && !t().files.length;
  const cards = () => (mineHost() && run() ? state.perms[run()!.sid] || [] : []);
  return (
    <article class={'cw-task ' + t().status} aria-label={'Task: ' + t().title}>
      <div class="cw-th"><Face p={who(r(), t().who)} size={22} /><span class="cw-lt"><b>{t().title}</b><small>{who(r(), t().who)?.name || 'Former member'} · {ago(t().created_at)}{t().model ? ' · ' + t().model.split('/').pop() : ''}{t().tokens_in + t().tokens_out ? ` · ${kilo(t().tokens_in + t().tokens_out)} tokens` : ''}</small></span>
        <span class="cw-st"><Show when={t().status === 'running'}><span class="spin" /></Show>{answered() ? 'Answered' : cards().length ? 'Needs you' : LABEL[t().status]}</span></div>
      <Show when={t().prompt.trim() !== t().title.trim() && !p.small}><div class="cw-prompt" classList={{ full: more() }} onClick={() => setMore(!more())}>{t().prompt}</div></Show>
      <Show when={dep()}><p class="cw-note"><Clock size={13} /> Starts after “{dep()!.title}”</p></Show>
      <Show when={t().status === 'queued' && !dep() && !hostHere(r())}><p class="cw-note"><Clock size={13} /> Starts when the owner's app is open</p></Show>
      <Show when={live()}>{(l) => <div class="cw-live"><b>{l().verb}</b><Show when={l().text}><p>{l().text}</p></Show></div>}</Show>
      <For each={cards()}>{(a) => <Ask sid={run()!.sid} p={a} />}</For>
      <Show when={!p.small && t().result && ['review', 'conflict', 'merged', 'failed'].includes(t().status)}><Lite t={t().result} /></Show>
      <Show when={t().files.length}><button class="cw-files" onClick={see} aria-expanded={diff() !== null}><FileDiff size={14} /><span>{t().files.length === 1 ? t().files[0].file : `${t().files.length} files`}</span><em class="add">+{sum().add}</em><em class="del">−{sum().del}</em><ChevronDown size={14} class={diff() !== null ? 'up' : ''} /></button></Show>
      <Show when={overlap(r(), t()).length}><p class="cw-note"><CircleAlert size={13} /> Also changing these files: {overlap(r(), t()).map((x) => `“${x.title}”`).join(', ')}</p></Show>
      <Show when={diff() !== null}><Diff t={diff()!} /></Show>
      <Show when={t().status === 'review' && touchy(t()).length}><p class="cw-note warn"><CircleAlert size={13} /> Look closely before adding: these files can run code on your computer. {touchy(t()).slice(0, 6).join(', ')}</p></Show>
      <Show when={t().status === 'conflict'}><p class="cw-note warn"><CircleAlert size={13} /> The project changed in the same place{team.clash[t().id]?.length ? ': ' + team.clash[t().id].slice(0, 6).join(', ') : ''}. Nothing was changed yet.</p></Show>
      <Show when={fix() !== null}><form class="cw-add" onSubmit={(e) => { e.preventDefault(); const x = fix()!.trim(); if (x) { setFix(null); void revise(r(), t(), x); } }}><input autofocus value={fix()!} onInput={(e) => setFix(e.currentTarget.value)} placeholder="What should change?" aria-label="What should change?" /><button class="btn primary">Send</button></form></Show>
      <div class="cw-ta">
        <Show when={t().status === 'waiting' && own()}><button class="btn primary" onClick={() => act('task_decide', { task_: t().id, yes: true }).then(() => import('./team').then((x) => x.loadRoom(r().id)))}><Play size={13} /> Run it</button><button class="btn" onClick={() => act('task_decide', { task_: t().id, yes: false }).then(() => import('./team').then((x) => x.loadRoom(r().id)))}>Decline</button></Show>
        <Show when={mineHost() && run()}>
          <Show when={t().status === 'review'}><button class="btn primary" disabled={wait()} onClick={() => apply(r(), t())}><GitMerge size={13} /> Add to project</button><button class="btn" disabled={wait()} onClick={() => setFix(fix() === null ? '' : null)}>Ask for changes</button></Show>
          <Show when={t().status === 'conflict'}><button class="btn primary" disabled={wait()} onClick={() => resolve(r(), t())}><Bot size={13} /> Let the agent combine both</button><button class="btn" disabled={wait()} onClick={() => apply(r(), t())}>Try again</button></Show>
          <button class="btn" title="See every step the agent took" onClick={() => { setTeamOn(false); void open(run()!.sid); }}>Open agent</button>
        </Show>
        <Show when={mineHost() && t().status === 'failed'}><button class="btn" disabled={wait()} onClick={() => retry(r(), t())}><RotateCw size={13} /> Try again</button></Show>
        <Show when={OPEN.includes(t().status) && (own() || t().who === me())}><button class="btn" onClick={stop}><Square size={11} /> {['review', 'conflict'].includes(t().status) ? 'Discard' : t().status === 'waiting' ? 'Withdraw' : 'Stop'}</button></Show>
      </div>
    </article>);
}
function Diff(p: { t: string }) {
  const parts = createMemo(() => p.t.split(/^(?=diff --git )/m).filter((x) => x.trim()).slice(0, 60).map((x) => ({ f: /^\+\+\+ b\/(.+)$/m.exec(x)?.[1] || /^--- a\/(.+)$/m.exec(x)?.[1] || /^diff --git a\/(.+?) b\//.exec(x)?.[1] || 'file', bin: /^(Binary files|GIT binary)/m.test(x), lines: parsePatch(x.slice(Math.max(0, x.search(/^@@/m)))) })));
  return <div class="cw-diff"><For each={parts()} fallback={<p class="cw-hint">The changes appear here when the agent is done.</p>}>{(x) => <><div class="cw-df">{x.f}</div><Show when={!x.bin} fallback={<p class="cw-hint">Not a text file.</p>}><DiffTable lines={x.lines} file={x.f} /></Show></>}</For></div>;
}

function Tasks(p: { r: Room }) {
  const col = (l: Status[]) => p.r.tasks.filter((t) => l.includes(t.status)).slice().reverse();
  const S = (q: { t: string; l: Status[]; max?: number }) => <Show when={col(q.l).length}><div class="cw-sec">{q.t}</div><For each={col(q.l).slice(0, q.max || 50)}>{(t) => <TaskCard t={t} r={p.r} small />}</For></Show>;
  return <><h3>Tasks</h3><Show when={p.r.tasks.length} fallback={<p class="cw-hint">No tasks yet.</p>}><S t="Needs a decision" l={['waiting', 'review', 'conflict']} /><S t="Running" l={['running']} /><S t="Queued" l={['queued']} /><S t="Done" l={['merged', 'failed', 'cancelled', 'declined']} max={20} /></Show></>;
}

function People(p: { r: Room; here: string[] }) {
  const own = () => p.r.owner === me(); const agent = () => p.r.kind === 'agent'; const free = () => (team.home?.friends || []).filter((f) => !p.r.members.some((m) => m.id === f.id) && !p.r.invited.some((i) => i.to.id === f.id));
  const put = (id: string, x: Record<string, unknown>) => act('member_set', { r: p.r.id, person: id, ...x });
  return <><h3>People</h3>
    <For each={p.r.members}>{(m) => <div class="cw-mem"><PersonRow p={m} on={p.here.includes(m.id)} note={m.role === 'owner' ? 'Owner' : m.role === 'viewer' ? 'Can watch' : agent() ? (m.run === 'auto' ? 'Tasks start right away' : 'Tasks need approval') : '@' + m.username}><Show when={own() && m.role !== 'owner'}><button class="tb-btn" title="Remove from chat" aria-label={'Remove ' + m.name} onClick={async () => { if (await ask(`Remove ${m.name}?\n\nThey lose access to this chat at once and their waiting tasks stop.`, { ok: 'Remove', danger: true })) act('member_remove', { r: p.r.id, person: m.id }); }}><X size={15} /></button></Show></PersonRow>
      <Show when={own() && agent() && m.role !== 'owner'}><div class="cw-opts"><select aria-label={'What ' + m.name + ' may do'} value={m.role === 'viewer' ? 'viewer' : m.run} onChange={(e) => { const v = e.currentTarget.value; void put(m.id, v === 'viewer' ? { role_: 'viewer' } : { role_: 'member', run_: v }); }}><option value="viewer">Can watch</option><option value="ask">I approve each task</option><option value="auto">Tasks start right away</option></select>
        <Show when={m.role === 'member'}><select aria-label={'Daily share for ' + m.name} value={String(m.day_limit)} onChange={(e) => void put(m.id, { day_limit_: Number(e.currentTarget.value) })}><For each={[...new Set([100000, 500000, 2000000, 10000000, m.day_limit])].sort((a, b) => a - b)}>{(n) => <option value={n}>{kilo(n)} tokens a day</option>}</For></select></Show></div></Show></div>}</For>
    <Show when={p.r.invited.length}><div class="cw-sec">Invited</div><For each={p.r.invited}>{(i) => <PersonRow p={i.to} note="Has not answered yet"><button class="btn" onClick={() => act('invite_cancel', { invite: i.id }).then(() => import('./team').then((x) => x.loadRoom(p.r.id)))}>Cancel</button></PersonRow>}</For></Show>
    <Show when={own()}><div class="cw-sec">Invite a friend</div><For each={free()} fallback={<p class="cw-hint">All your friends are here or invited.</p>}>{(f) => <PersonRow p={f}><button class="btn" onClick={() => act('invite', { r: p.r.id, person: f.id, role_: 'member' }, 'Invitation sent')}>Invite</button></PersonRow>}</For></Show>
    <div class="cw-end"><Show when={own()} fallback={<button class="btn" onClick={async () => { if (await ask('Leave this chat?\n\nYou need a new invitation to come back.', { ok: 'Leave', danger: true })) act('leave', { r: p.r.id }); }}><LogOut size={14} /> Leave chat</button>}><button class="btn" onClick={async () => { if (await ask(`Delete “${p.r.title}”?\n\nMessages, tasks and usage are deleted for everyone and cannot be brought back. Changes already in your project stay.`, { ok: 'Delete chat', danger: true })) act('room_delete', { r: p.r.id }); }}><Trash2 size={14} /> Delete chat</button></Show></div></>;
}

function Usage(p: { r: Room }) {
  const [days, setDays] = createSignal(1); const today = () => p.r.now.slice(0, 10); const from = () => new Date(Date.parse(today()) - (days() - 1) * 864e5).toISOString().slice(0, 10);
  const rows = () => p.r.usage.filter((u) => u.day >= from()); const sum = (l: typeof p.r.usage) => l.reduce((n, u) => n + u.in + u.out, 0); const top = () => Math.max(1, ...ppl().map((x) => x.n));
  const ppl = () => [...new Set([...p.r.members.map((m) => m.id), ...rows().map((u) => u.who)])].map((id) => { const l = rows().filter((u) => u.who === id); return { id, n: sum(l), tasks: l.reduce((n, u) => n + u.tasks, 0) }; }).sort((a, b) => b.n - a.n);
  const mods = () => Object.entries(rows().reduce((o, u) => { if (u.in + u.out) o[u.model || 'Unknown model'] = (o[u.model || 'Unknown model'] || 0) + u.in + u.out; return o; }, {} as Record<string, number>)).sort((a, b) => b[1] - a[1]);
  return <><h3>Usage</h3><div class="cw-seg small" role="radiogroup" aria-label="Period"><For each={[[1, 'Today'], [7, '7 days'], [14, '14 days']] as [number, string][]}>{([n, l]) => <button role="radio" aria-checked={days() === n} onClick={() => setDays(n)}>{l}</button>}</For></div>
    <div class="cw-total"><b>{kilo(sum(rows()))}</b><small>tokens by everyone</small></div>
    <For each={ppl()}>{(x) => { const m = () => p.r.members.find((y) => y.id === x.id); const lim = () => (days() === 1 && m() && m()!.role === 'member' ? m()!.day_limit : 0); return <div class="cw-use"><Face p={who(p.r, x.id)} size={22} /><div><div class="cw-ul"><b>{who(p.r, x.id)?.name || 'Former member'}</b><small>{kilo(x.n)}{lim() ? ` of ${kilo(lim())}` : ''}{x.tasks ? ` · ${x.tasks} task${x.tasks > 1 ? 's' : ''}` : ''}</small></div><div class="cw-bar"><i style={{ width: Math.min(100, (x.n / (lim() || top())) * 100) + '%' }} classList={{ over: !!lim() && x.n >= lim() }} /></div></div></div>; }}</For>
    <Show when={mods().length}><div class="cw-sec">Models</div><For each={mods()}>{([m, n]) => <div class="cw-mod"><span>{m}</span><small>{kilo(n)}</small></div>}</For></Show>
    <p class="cw-hint">Counted by the owner's app, without cached input. Days start at midnight UTC.</p></>;
}

function Notes(p: { r: Room }) {
  const [t, setT] = createSignal(p.r.brief); const own = () => p.r.owner === me(); const [title, setTitle] = createSignal(p.r.title); let base = p.r.brief;
  createEffect(on(() => p.r.brief, (b) => { if (t() === base) setT(b); base = b; }, { defer: true }));
  return <><h3>Shared notes</h3><p class="cw-hint">Every agent in this chat reads these before it starts.</p>
    <textarea class="cw-notes" rows="12" maxlength="6000" readonly={p.r.me.role === 'viewer'} value={t()} onInput={(e) => setT(e.currentTarget.value)} aria-label="Shared notes" placeholder="Goals, rules and decisions" />
    <Show when={t() !== p.r.brief}><div class="cw-foot"><button class="btn" onClick={() => setT(p.r.brief)}>Undo</button><button class="btn primary" onClick={() => act('room_edit', { r: p.r.id, brief_: t() }, 'Notes saved')}>Save</button></div></Show>
    <Show when={own()}><div class="cw-sec"><Settings2 size={13} /> This chat</div>
      <label class="cw-f">Name<input value={title()} maxlength="80" onInput={(e) => setTitle(e.currentTarget.value)} onChange={() => title().trim() && act('room_edit', { r: p.r.id, title_: title() })} /></label>
      <label class="cw-f">Tasks at once<select value={p.r.parallel} onChange={(e) => act('room_edit', { r: p.r.id, parallel_: Number(e.currentTarget.value) })}><Index each={Array.from({ length: 8 })}>{(_, i) => <option value={i + 1}>{i + 1}</option>}</Index></select></label>
      <label class="cw-f">Model on this computer<select value={JSON.stringify([modelFor(p.r.id)?.providerID, modelFor(p.r.id)?.id])} onChange={(e) => { const [providerID, id] = JSON.parse(e.currentTarget.value); setModelFor(p.r.id, { providerID, id }); }}><For each={state.models}>{(m) => <option value={JSON.stringify([m.providerID, m.id])}>{m.name}</option>}</For></select></label>
      <label class="cw-f">Folder on this computer<button class="cw-folder" onClick={async () => { const x = await invoke<string | null>('pick_folder', { start: dirs[p.r.id] || null }); if (x) { if (await invoke<boolean>('team_repo', { dir: x })) setDir(p.r.id, x); else toast('That folder is not a git project yet'); } }}><FolderOpen size={15} /><span>{dirs[p.r.id] || 'Choose a folder'}</span></button></label></Show></>;
}
