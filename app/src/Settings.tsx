import { update, updating, checked, checkUpdate, installUpdate } from './updates';
declare const __V: string;
import { Avatar, choosePic, clearPic, myPic } from './Avatar';
import { ask } from './dialog';
import { Usage, McpServers } from './SettingsX';
import { ConnectedApps } from './Apps';
import { createEffect, createResource, createSignal, For, JSX, Show, lazy, on, Suspense } from 'solid-js';
import { prefs, setPref, type Prefs } from './prefs';
import { PERM_MODES, setPerm } from './Composer';
import { freebuffStart, freebuffPoll, freebuffLogout } from './api';
import { loadFreebuff } from './store';
import { account, offline, setMode as setAppMode } from './account';
import { invoke } from '@tauri-apps/api/core';
import { ci, setOn, choose, saveSet, removeSet, MAX } from './instructions';
import { state, pickModel, currentModel } from './store';
import { connect, api } from './api';
import { Icon } from './icons';
import { PickerSelect } from './Picker';

export type Tab = 'profile' | 'general' | 'appearance' | 'models' | 'agent' | 'instructions' | 'accounts' | 'pets' | 'keyboard' | 'usage' | 'mcp' | 'about';
const TABS: { id: Tab; name: string; icon: () => JSX.Element }[] = [
  { id: 'profile', name: 'Profile', icon: Icon.user },
  { id: 'general', name: 'General', icon: Icon.sliders },
  { id: 'appearance', name: 'Appearance', icon: Icon.palette },
  { id: 'models', name: 'Models', icon: Icon.cpu },
  { id: 'agent', name: 'Permissions & Team', icon: Icon.shield },
  { id: 'instructions', name: 'Custom instructions', icon: Icon.pencil },
  { id: 'accounts', name: 'Accounts', icon: Icon.link },
  { id: 'pets', name: 'Pets', icon: Icon.paw },
  { id: 'usage', name: 'Usage', icon: Icon.bolt },
  { id: 'mcp', name: 'MCP servers', icon: Icon.layers },
  { id: 'keyboard', name: 'Keyboard', icon: Icon.keyboard },
  { id: 'about', name: 'About', icon: Icon.info },
];

function Row(props: { title: string; note?: string; children: JSX.Element }) {
  return (
    <div class="row">
      <div class="row-copy"><div class="row-t">{props.title}</div></div>
      <div class="row-c">{props.children}</div>
    </div>
  );
}

function Toggle(props: { k: keyof Prefs }) {
  const on = () => prefs[props.k] as boolean;
  return <button class="switch" role="switch" aria-checked={on()} onClick={() => setPref(props.k, !on() as any)}><i /></button>;
}

function Select<T extends string>(props: { value: T; options: { id: T; name: string }[]; onChange: (v: T) => void }) {
  return <PickerSelect value={props.value} items={props.options.map((o) => ({ id: o.id, label: o.name }))} onChange={(v) => props.onChange(v as T)} recent={props.options.length > 8 ? 'settings-' + props.options.length : undefined} />;
}

function Segmented<T extends string | number>(props: { value: T; options: { id: T; name: string }[]; onChange: (v: T) => void }) {
  return (
    <div class="seg">
      <For each={props.options}>{(o) => <button classList={{ on: o.id === props.value }} onClick={() => props.onChange(o.id)}>{o.name}</button>}</For>
    </div>
  );
}

const WORK = ['Software engineering', 'Web development', 'Game development', 'Data science', 'Design', 'Product', 'Student', 'Research', 'Other'];

function Profile() {
  return (
    <>
      <h2>Profile</h2>
      <div class="group">
        <Row title="Profile photo">
          <label class="pfp-pick" title="Change photo"><Avatar src={account.me?.avatar_url} size={40} /><span class="pfp-edit"><Icon.pencil /></span>
            <input type="file" hidden accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) choosePic(f); e.currentTarget.value = ''; }} /></label>
          <Show when={myPic()}><button class="link" onClick={clearPic}>Remove</button></Show>
        </Row>
        <Row title="Full name"><input class="inp" value={prefs.profileName} placeholder="Your name" onChange={(e) => setPref('profileName', e.currentTarget.value.trim())} /></Row>
        <Row title="What should WestCode call you?"><input class="inp" value={prefs.callMe} placeholder="Nickname" onChange={(e) => setPref('callMe', e.currentTarget.value.trim())} /></Row>
        <Row title="What best describes your work?"><PickerSelect value={prefs.work} onChange={(v) => setPref('work', v)} items={[{ id: '', label: 'Select' }, ...WORK.map((w) => ({ id: w, label: w }))]} /></Row>
      </div>
      <h3 class="s-h3">Personal preferences</h3>
      <textarea class="inp wide" rows={4} maxLength={2000} value={prefs.personal} placeholder="e.g. I use TypeScript and Rust. Keep explanations short." onChange={(e) => setPref('personal', e.currentTarget.value.trim())} />
    </>
  );
}

function General() {
  return (
    <>
      <h2>General</h2>
      <div class="group">
        <Row title={update() ? `WestCode ${update()!.version} is available` : 'WestCode is up to date'} note={update() ? `You have ${update()!.current}. Your chats, pets and settings are kept.` : `Version ${__V}${checked() ? ' · checked ' + checked() : ''}`}>
          <Show when={update()} fallback={<button class="btn" onClick={() => checkUpdate(true)}>Check for updates</button>}>
            <button class="btn primary" disabled={updating() != null} onClick={installUpdate}>{updating() != null ? `Downloading ${updating()}%` : 'Update now'}</button>
          </Show>
        </Row>
        <Row title="Auto update" note="Install new versions when WestCode starts">
          <Toggle k="autoUpdate" />
        </Row>
      </div>
      <div class="group">
        <Row title="Send messages with" note="The other combination adds a new line">
          <Segmented value={prefs.sendKey} onChange={(v) => setPref('sendKey', v)} options={[{ id: 'enter', name: 'Enter' }, { id: 'ctrl-enter', name: 'Ctrl + Enter' }]} />
        </Row>
        <Row title="Show thinking" note="Open the model's reasoning by default instead of folding it">
          <Toggle k="showThinking" />
        </Row>
        <Row title="Keep the agent going" note="Retry failed steps, continue when it stops with tasks left, and compact long chats automatically">
          <Toggle k="autoContinue" />
        </Row>
        <Row title="Show edit diffs" note="Open the added and removed lines under each file edit">
          <Toggle k="showDiffs" />
        </Row>
        <Row title="Compact tool output" note="Show only the tool line; click it to see the output">
          <Toggle k="compactTools" />
        </Row>
        <Row title="Notify when a reply finishes" note="A Windows notification while you are in another app">
          <Toggle k="notify" />
        </Row>
        <Row title="Sound when a reply finishes" note="A soft chime if the window is in the background">
          <Toggle k="sound" />
        </Row>
      </div>
    </>
  );
}


function Models() {
  const cur = () => currentModel();
  const providers = () => [...new Set(state.models.map((m) => m.providerID))];
  return (
    <>
      <h2>Models</h2>
      <div class="group">
        <Row title="Default for new chats" note="Each chat keeps its own model after that">
          <Select value={cur() ? `${cur()!.providerID}/${cur()!.id}` : ''} onChange={(v) => { const [p, ...id] = v.split('/'); pickModel({ providerID: p, id: id.join('/') }); }}
            options={state.models.map((m) => ({ id: `${m.providerID}/${m.id}`, name: `${m.name} · ${m.providerID}` }))} />
        </Row>
        <Row title="Available" note={`${state.models.length} models from ${providers().length} providers`}>
          <span class="muted small">{providers().join(', ')}</span>
        </Row>
      </div>
    </>
  );
}

function Agent() {
  const opts = () => [{ id: '', name: 'Current model' }, ...state.models.map((m) => ({ id: `${m.providerID}/${m.id}`, name: `${m.name} · ${m.providerID}` }))];
  const seat = (k: 'hard' | 'ask' | 'fix') => (v: string) => setPref('seats', { ...prefs.seats, [k]: v });
  return (
    <>
      <h2>Permissions</h2>
      <div class="group">
        <For each={PERM_MODES}>{(m) => (
          <button class="row pick" classList={{ on: prefs.permMode === m.id }} style={{ '--c': m.color }} onClick={() => setPerm(m.id)}>
            <i class="perm-dot" /><div class="row-copy"><div class="row-t">{m.name}</div><div class="row-n">{m.note}</div></div>
            <Show when={prefs.permMode === m.id}><Icon.check /></Show>
          </button>
        )}</For>
      </div>
      <h2>Agent Team</h2>
      <div class="group">
        <Row title="Use Agent Team" note="Or type /team on"><Toggle k="team" /></Row>
        <Row title="Architect" note="Features, refactors, debugging, multi-step work"><Select value={prefs.seats.hard} options={opts()} onChange={seat('hard')} /></Row>
        <Row title="Explainer" note="Questions, how-tos, quick answers"><Select value={prefs.seats.ask} options={opts()} onChange={seat('ask')} /></Row>
        <Row title="Fixer" note="Typos, renames, one-line tweaks"><Select value={prefs.seats.fix} options={opts()} onChange={seat('fix')} /></Row>
      </div>
    </>
  );
}

const CI_TPL: [string, string][] = [
  ['Concise', 'Answer briefly. No intros or recaps. Use bullet points for lists. Show code only when it changes.'],
  ['Senior engineer', 'Act like a senior engineer. Read the code before changing it. Prefer small, focused diffs. Run the tests or the app to check your work, and say what you verified.'],
  ['Roblox developer', 'I build Roblox games in Luau. Keep the server authoritative, validate every RemoteEvent, use the newest Roblox APIs, and test in Studio before saying it works.'],
  ['Teacher', 'Explain like I am learning. Say why, not just what. Give one small example per idea and end with a short check question.'],
  ['Game designer', 'Think about player fun first: core loop, feedback, juice, pacing. Suggest one bold idea per answer.'],
];
function Instructions() {
  const [sel, setSel] = createSignal(ci.active);
  const [name, setName] = createSignal(ci.active);
  const [text, setText] = createSignal(ci.sets[ci.active] || '');
  const [note, setNote] = createSignal('');
  let timer: number | undefined;
  const names = () => Object.keys(ci.sets);
  const load = (n: string) => { setSel(n); setName(n); setText(ci.sets[n] || ''); setNote(''); };
  const save = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      const old = sel(), nn = name().trim() || old;
      saveSet(nn, text());
      if (nn !== old) { removeSet(old); if (ci.active === old || !(old in ci.sets)) choose(nn); setSel(nn); }
      setNote('Saved');
    }, 400);
  };
  const add = (n0 = 'New set', body = '') => { let n = n0, i = 2; while (n in ci.sets) n = `${n0} ${i++}`; saveSet(n, body); load(n); };
  return (
    <>
      <h2>Custom instructions</h2>
      <div class="group">
        <Row title="Use custom instructions" note="Added to every message, from the next one on"><button class="switch" role="switch" aria-checked={ci.on} onClick={() => setOn(!ci.on)}><i /></button></Row>
      </div>
      <div class="ci2" classList={{ off: !ci.on }} aria-disabled={!ci.on} inert={!ci.on ? true : undefined}>
        <div class="ci2-list">
          <For each={names()}>{(n) => (
            <button class="ci2-set" classList={{ 'ci2-cur': sel() === n }} onClick={() => load(n)}>
              <span class="ci2-dot" classList={{ on: ci.active === n }} title={ci.active === n ? 'In use' : 'Use this set'} onClick={(e) => { e.stopPropagation(); choose(n); }} />
              <span class="ci2-t"><b>{n}</b><small>{(ci.sets[n] || 'Empty').slice(0, 70)}</small></span>
            </button>
          )}</For>
          <button class="ci2-new" onClick={() => add()}>+ New set</button>
        </div>
        <div class="ci2-ed">
          <div class="ci2-top">
            <input class="ci2-name" value={name()} maxLength={60} placeholder="Set name" onInput={(e) => { setName(e.currentTarget.value); setNote('Saving…'); save(); }} />
            <Show when={ci.active !== sel()} fallback={<span class="ci2-use on">In use</span>}><button class="ci2-use" onClick={() => choose(sel())}>Use this set</button></Show>
          </div>
          <textarea class="ci2-text" maxLength={MAX} placeholder="Tell the agent how to work for you. For example: answer in English, prefer small focused changes, explain risky commands first."
            value={text()} onInput={(e) => { setText(e.currentTarget.value); setNote('Saving…'); save(); }} />
          <div class="ci2-foot">
            <span>{note()}</span><span>{text().length.toLocaleString()} / {MAX.toLocaleString()}</span>
            <Show when={names().length > 1}><button class="ci2-del" onClick={async () => { if (await ask(`Delete “${sel()}”?`, { ok: 'Delete', danger: true })) { removeSet(sel()); load(ci.active); } }}>Delete</button></Show>
          </div>
        </div>
      </div>
      <h3 class="ci2-h">Start from a template</h3>
      <div class="ci2-tpl">
        <For each={CI_TPL}>{([n, b]) => <button onClick={() => add(n, b)}><b>{n}</b><small>{b}</small></button>}</For>
      </div>
    </>
  );
}

function Accounts() {
  const fb = () => state.freebuff;
  const [busy, setBusy] = createSignal<string | null>(null);
  const signIn = async () => {
    setBusy('Opening the Freebuff sign-in page…');
    try {
      const r = await freebuffStart();
      if (!r.loginUrl) throw new Error(r.error || 'Freebuff did not return a sign-in page');
      await invoke('open_external', { url: r.loginUrl });
      setBusy('Approve the sign-in in the browser; this finishes on its own.');
      for (let i = 0; i < 100; i++) {
        await new Promise((ok) => setTimeout(ok, 3000));
        const st = await freebuffPoll().catch(() => null);
        if (st?.status === 'connected') { await loadFreebuff(); setBusy(null); return; }
        if (st && st.ok === false) throw new Error(st.error || 'sign-in failed');
      }
      setBusy('Timed out. Try again.');
    } catch (e) { setBusy(String(e instanceof Error ? e.message : e)); }
  };
  const signOut = async () => { if (!(await ask('Sign out of Freebuff?\n\nFree models stop working until you sign in again.', { ok: 'Sign out', danger: true }))) return; await freebuffLogout().catch(() => {}); loadFreebuff(); };
  const q = () => fb()?.quota;
  const reset = () => { const r = q()?.resetAt; return r ? new Date(r).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''; };
  return (
    <>
      <ConnectedApps />
      <h2>Accounts</h2>
      <div class="group apps">
        <div class="app-row">
          <img class="app-ic" src="/prov/freebuff.png" alt="" />
          <div class="app-t"><b>Freebuff</b><small>{fb()?.connected ? `Signed in${fb()?.email ? ' as ' + fb()!.email : ''}` : 'Sign in on freebuff.com to use the free models. No key to paste.'}</small>
            <Show when={q() && fb()?.connected}>
              <span class="app-meter"><span class="meter"><i style={{ width: `${Math.round(100 * (q()!.hoursRemaining ?? 0) / (q()!.hoursLimit || 1))}%` }} /></span><small>{q()!.hoursRemaining ?? '?'} of {q()!.hoursLimit ?? '?'} free hours left today{reset() ? ` · resets ${reset()}` : ''}</small></span>
            </Show>
            <Show when={busy()}><small class="app-busy">{busy()}</small></Show>
          </div>
          <Show when={fb()?.connected} fallback={<button class="btn primary" onClick={signIn}>Sign in</button>}>
            <button class="btn" onClick={signOut}>Sign out</button>
          </Show>
        </div>
      </div>
      <h2>WestCode account</h2>
      <div class="group">
        <Row title="Mode" note={offline() ? 'Offline: no account, everything stays on this PC.' : 'Online: an account for your profile and friends.'}>
          <div class="seg">
            <button classList={{ on: offline() }} onClick={() => !offline() && setAppMode('offline')}>Offline</button>
            <button classList={{ on: !offline() }} onClick={() => offline() && setAppMode('online')}>Online</button>
          </div>
        </Row>
        <Show when={!offline()}>
          <Row title={account.me?.username ? '@' + account.me.username : 'Not signed in'} note="Profile, friends, direct chats, memory and custom instructions. Your preferences lead each new chat.">
            <button class="btn" onClick={() => (window as any).OllieCodeAccount?.open()}>{account.me ? 'Open' : 'Sign in'}</button>
          </Row>
        </Show>
      </div>
    </>
  );
}

const KEYS: [string, string][] = [
  ['Send message', 'Enter'], ['New line', 'Shift + Enter'], ['Stop the agent', 'Esc'],
  ['New chat', 'Ctrl + N'], ['Command palette', 'Ctrl + K'], ['Files panel', 'Ctrl + Shift + E'], ['Browser panel', 'Ctrl + Shift + O'], ['Keyboard shortcuts', 'Ctrl + /'], ['Toggle sidebar', 'Ctrl + B'], ['Settings', 'Ctrl + ,'],
  ['Commands', '/'], ['Mention a file', '@'], ['Change permissions', 'Shift + Tab'], ['Back / forward', 'Alt + ← / →'],
  ['Looks', 'Ctrl + Shift + K'], ['Show or hide pet', 'Ctrl + Shift + Y'],
];

function Keyboard() {
  return (
    <>
      <h2>Keyboard</h2>
      <div class="group">
        <For each={KEYS}>{([a, k]) => <Row title={a}><span class="kbds"><For each={k.split(' + ')}>{(x) => <kbd>{x}</kbd>}</For></span></Row>}</For>
      </div>
    </>
  );
}

const PetsPage = lazy(() => import('./PetsPage'));
const Pets = () => <><h2>Pets</h2><Suspense fallback={null}><PetsPage /></Suspense></>;

const [appVer, setAppVer] = createSignal('');
import('@tauri-apps/api/app').then((m) => m.getVersion()).then(setAppVer).catch(() => {});
function About() {
  const [info, { refetch }] = createResource(async () => {
    const b = await connect();
    const i = await api<{ version: string; pid: number }>('/api/info');
    return { url: b.url, ...i };
  });
  const [copied, setCopied] = createSignal(false);
  return (
    <>
      <h2>About</h2>
      <div class="ab-hero">
        <img src="/logo.png" alt="" onError={(e) => (e.currentTarget.style.display = 'none')} />
        <div><b>WestCode</b><span>Version {appVer() || '…'} · engine {info()?.version || '…'}</span></div>
        <span class="ab-st" classList={{ ok: state.online }}><i />{state.online ? 'Engine running' : 'Engine offline'}</span>
      </div>
      <div class="group">
        <Row title="Backend" note={info.error ? String(info.error) : info() ? `Local engine · process ${info()!.pid}` : 'Checking…'}><span class="muted small">{info()?.url?.replace(/^https?:\/\//, '') || ''}</span></Row>
        <Row title="Diagnostics" note="Copies versions and connection state, never keys or chats">
          <button class="btn" onClick={() => {
            navigator.clipboard.writeText(JSON.stringify({ app: appVer(), engine: info()?.version, online: state.online, theme: prefs.theme, models: state.models.length }, null, 2));
            setCopied(true); setTimeout(() => setCopied(false), 1200); refetch();
          }}>{copied() ? 'Copied' : 'Copy'}</button>
        </Row>
      </div>
    </>
  );
}

export function Settings(props: { onClose: () => void; tab?: Tab }) {
  const [tab, setTab] = createSignal<Tab>(props.tab || 'profile');
  createEffect(on(() => props.tab, (t) => { if (t) setTab(t as any); }, { defer: true }));
  // Appearance lives in Looks now
  createEffect(() => { if (tab() === 'appearance') dispatchEvent(new CustomEvent('oc:looks', { detail: 'interface' })); });
  const [q, setQ] = createSignal('');
  return (
    <div class="s-scrim" onClick={(e) => e.target === e.currentTarget && props.onClose()} onKeyDown={(e) => e.key === 'Escape' && props.onClose()}>
    <div class="settings">
      <header class="s-head"><b>Settings</b><button class="tb-btn" title="Close" onClick={props.onClose}><Icon.close /></button></header>
      <div class="s-main">
      <nav class="s-nav">
        <label class="s-search"><Icon.search /><input placeholder="Search" value={q()} onInput={(e) => setQ(e.currentTarget.value)} /></label>
        <For each={TABS.filter((t) => t.name.toLowerCase().includes(q().toLowerCase()))}>{(t, i) => (
          <>
            <Show when={!q() && (t.id === 'appearance' || t.id === 'pets')}><hr class="s-sep" /></Show>
            <button class="s-tab" classList={{ on: tab() === t.id }} onClick={() => setTab(t.id)}><t.icon />{t.name}</button>
          </>
        )}</For>
      </nav>
      <section class="s-body">
        <div class="s-inner">
          <Suspense fallback={<div class="s-loading"><span /><span /><span /></div>}>
          <Show when={tab() === 'profile'}><Profile /></Show>
          <Show when={tab() === 'general'}><General /></Show>
          
          <Show when={tab() === 'models'}><Models /></Show>
          <Show when={tab() === 'agent'}><Agent /></Show>
          <Show when={tab() === 'instructions'}><Instructions /></Show>
          <Show when={tab() === 'accounts'}><Accounts /></Show>
          <Show when={tab() === 'pets'}><Pets /></Show>
          <Show when={tab() === 'keyboard'}><Keyboard /></Show>
          <Show when={tab() === 'usage'}><Usage /></Show>
          <Show when={tab() === 'mcp'}><McpServers /></Show>
          <Show when={tab() === 'about'}><About /></Show>
          </Suspense>
        </div>
      </section>
      </div>
    </div>
    </div>
  );
}
