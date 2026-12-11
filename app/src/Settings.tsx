import { update, updating, checked, checkUpdate, installUpdate } from './updates';
declare const __V: string;
import { Avatar, choosePic, clearPic, myPic } from './Avatar';
import { ask } from './dialog';
import { Usage, McpServers } from './SettingsX';
import { createEffect, createResource, createSignal, For, JSX, Show, lazy, on, Suspense } from 'solid-js';
import { themeOf, setMode, pickTheme, prefs, setPref, resetPrefs, themeList, WALLPAPERS, UI_FONTS, READ_FONTS, type Prefs, type Theme } from './prefs';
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

function ThemeCard(props: { t: Theme }) {
  const c = props.t.c;
  return (
    <button class="theme" classList={{ on: prefs.theme === props.t.id }} onClick={() => pickTheme(props.t.id)}>
      <div class="theme-p" style={{ background: c.bg }}>
        <div class="tp-side" style={{ background: c.panel }}><i style={{ background: c.faint }} /><i style={{ background: c.faint }} /><i style={{ background: c.faint }} /></div>
        <div class="tp-main">
          <i class="tp-bub" style={{ background: c.raised }} />
          <i style={{ background: c.dim }} /><i style={{ background: c.dim, width: '70%' }} />
          <i class="tp-box" style={{ background: c.raised, 'border-color': c.line }}><b style={{ background: c.accent }} /></i>
        </div>
      </div>
      <div class="theme-n"><span>{props.t.name}</span><Show when={prefs.theme === props.t.id}><Icon.check /></Show></div>
    </button>
  );
}

const WORK = ['Software engineering', 'Web development', 'Game development', 'Data science', 'Design', 'Product', 'Student', 'Research', 'Other'];

function Field(props: { label: string; children: JSX.Element }) {
  return <label class="field"><span>{props.label}</span>{props.children}</label>;
}

function Profile() {
  const initial = () => (prefs.callMe || prefs.profileName || account.me?.username || 'Y').slice(0, 1).toUpperCase();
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

function ModeCard(props: { id: 'light' | 'auto' | 'dark'; name: string }) {
  return (
    <button class="mode-card" classList={{ on: prefs.mode === props.id }} onClick={() => setMode(props.id)}>
      <div class={'mode-p ' + props.id}><i /><i /><b /></div>
      <span>{props.name}</span>
    </button>
  );
}
function FontCard(props: { id: string; name: string; css: string }) {
  return (
    <button class="font-card" classList={{ on: prefs.readFont === props.id }} onClick={() => setPref('readFont', props.id)}>
      <b style={{ 'font-family': props.css }}>Aa</b><span>{props.name}</span>
    </button>
  );
}

function Appearance() {
  return (
    <>
      <h2>Appearance</h2>
      <section class="sec">
        <h3>Color mode</h3>
        <div class="cards3"><ModeCard id="light" name="Light" /><ModeCard id="auto" name="Match system" /><ModeCard id="dark" name="Dark" /></div>
      </section>
      <section class="sec">
        <h3>Chat font</h3>
        <div class="cards4"><For each={READ_FONTS}>{(f) => <FontCard id={f.id} name={f.name.split(' ')[0]} css={f.css} />}</For></div>
      </section>
      <section class="sec">
        <div class="sec-h"><h3>Theme</h3><button class="link-btn" onClick={() => dispatchEvent(new CustomEvent('oc:looks', { detail: 'themes' }))}>All themes</button></div>
        <div class="themes"><For each={themeList().filter((t) => !!t.light === (themeOf(prefs.theme).light ?? false)).slice(0, 8)}>{(t) => <ThemeCard t={t} />}</For></div>
      </section>
      <section class="sec">
        <Row title="Accent">
          <span class="accents">
            <button class="sw auto" classList={{ on: !prefs.accent }} title="Theme" onClick={() => setPref('accent', '')} />
            <For each={['#d97757', '#e5484d', '#f5a524', '#30a46c', '#12a594', '#0090ff', '#6e56cf', '#d6409f']}>{(c) => <button class="sw" classList={{ on: prefs.accent === c }} style={{ background: c }} onClick={() => setPref('accent', c)} />}</For>
            <label class="sw pick" title="Custom"><input type="color" value={prefs.accent || '#888888'} onInput={(e) => setPref('accent', e.currentTarget.value)} /></label>
          </span>
        </Row>
        <Row title="Density"><Segmented value={prefs.density} onChange={(v) => setPref('density', v)} options={[{ id: 'compact', name: 'Compact' }, { id: 'cozy', name: 'Cozy' }, { id: 'roomy', name: 'Roomy' }]} /></Row>
        <Row title="Your messages"><Segmented value={prefs.bubbleStyle} onChange={(v) => setPref('bubbleStyle', v)} options={[{ id: 'auto', name: 'Theme' }, { id: 'filled', name: 'Filled' }, { id: 'outline', name: 'Outline' }, { id: 'none', name: 'Plain' }]} /></Row>
        <Row title="Interface size"><Segmented value={prefs.uiSize} onChange={(v) => setPref('uiSize', v)} options={[{ id: 13, name: 'S' }, { id: 14, name: 'M' }, { id: 15, name: 'L' }]} /></Row>
        <Row title="Sidebar width"><input class="range" type="range" min="220" max="360" step="2" value={prefs.sidebarWidth} onInput={(e) => setPref('sidebarWidth', +e.currentTarget.value)} /></Row>
        <Row title="Interface font"><PickerSelect value={prefs.uiFont} onChange={(v) => setPref('uiFont', v)} items={UI_FONTS.map((f) => ({ id: f.id, label: f.name, style: f.css ? { 'font-family': f.css } : undefined }))} /></Row>
        <Row title="Text size"><Segmented value={prefs.textSize} onChange={(v) => setPref('textSize', v)} options={[{ id: 14, name: 'S' }, { id: 16, name: 'M' }, { id: 18, name: 'L' }]} /></Row>
        <Row title="Chat width"><Segmented value={prefs.width} onChange={(v) => setPref('width', v)} options={[{ id: 'narrow', name: 'Narrow' }, { id: 'normal', name: 'Normal' }, { id: 'wide', name: 'Wide' }]} /></Row>
        <Row title="Wallpaper"><button class="link-btn strong" onClick={() => dispatchEvent(new CustomEvent('oc:looks', { detail: 'wallpapers' }))}>{WALLPAPERS.find((w) => w.id === prefs.wallpaper)?.name}</button></Row>
        <Row title="Animations"><Toggle k="motion" /></Row>
      </section>
      <button class="link" onClick={() => ask('Reset all appearance settings?', { ok: 'Reset', danger: true }).then((y) => y && resetPrefs())}>Reset</button>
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

function Instructions() {
  const [name, setName] = createSignal(ci.active);
  const [text, setText] = createSignal(ci.sets[ci.active] || '');
  const [saved, setSaved] = createSignal(true);
  const pick = (n: string) => { choose(n); setName(n); setText(ci.sets[n] || ''); setSaved(true); };
  const names = () => Object.keys(ci.sets);
  return (
    <>
      <h2>Custom instructions</h2>
      <div class="group">
        <Row title="Use custom instructions" note="Applies from the next message in any chat"><button class="switch" role="switch" aria-checked={ci.on} onClick={() => setOn(!ci.on)}><i /></button></Row>
        <Row title="Instruction set"><Select value={ci.active} options={names().map((n) => ({ id: n, name: n }))} onChange={pick} /></Row>
        <div class="row col">
          <div class="ci-head">
            <input class="ci-name" value={name()} maxLength={60} placeholder="Name" onInput={(e) => { setName(e.currentTarget.value); setSaved(false); }} />
            <span class="small muted">{text().length.toLocaleString()} / {MAX.toLocaleString()}</span>
          </div>
          <textarea class="ci-text" rows={14} maxLength={MAX} placeholder="For example: Answer in English. Prefer small, focused changes. Explain risky commands before running them."
            value={text()} onInput={(e) => { setText(e.currentTarget.value); setSaved(false); }} />
          <div class="ci-actions">
            <button class="btn primary" disabled={saved()} onClick={() => { const old = ci.active; saveSet(name(), text()); if (name().trim() && name().trim() !== old) removeSet(old); setSaved(true); }}>{saved() ? 'Saved' : 'Save'}</button>
            <button class="btn" onClick={() => { let n = 'New set', i = 2; while (n in ci.sets) n = `New set ${i++}`; saveSet(n, ''); pick(n); }}>New set</button>
            <Show when={names().length > 1}><button class="btn" onClick={async () => { if (await ask(`Delete “${ci.active}”?`, { ok: 'Delete', danger: true })) { removeSet(ci.active); pick(ci.active); } }}>Delete set</button></Show>
          </div>
        </div>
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
      <h2>Freebuff</h2>
      <div class="group">
        <Row title={fb()?.connected ? 'Signed in' : 'Not signed in'} note={fb()?.connected ? (fb()?.email || '') : 'Sign in on freebuff.com to use the free models. The browser approves it; there is no key to paste.'}>
          <Show when={fb()?.connected} fallback={<button class="btn primary" onClick={signIn}>Sign in</button>}>
            <button class="btn" onClick={signOut}>Sign out</button>
          </Show>
        </Row>
        <Show when={q()}>
          <Row title="Free hours left today" note={reset() ? `Resets at ${reset()}` : ''}>
            <span class="meter"><i style={{ width: `${Math.round(100 * (q()!.hoursRemaining ?? 0) / (q()!.hoursLimit || 1))}%` }} /></span>
            <span class="small muted">{q()!.hoursRemaining ?? '?'} / {q()!.hoursLimit ?? '?'} h</span>
          </Row>
          <Show when={q()!.freebucksLimit}>
            <Row title="Freebucks left">
              <span class="meter"><i style={{ width: `${Math.round(100 * (q()!.freebucksRemaining ?? 0) / (q()!.freebucksLimit || 1))}%` }} /></span>
              <span class="small muted">{q()!.freebucksRemaining} / {q()!.freebucksLimit}</span>
            </Row>
          </Show>
        </Show>
        <Show when={busy()}><div class="row"><div class="row-n">{busy()}</div></div></Show>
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
const Pets = () => <Suspense fallback={null}><PetsPage /></Suspense>;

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
      <div class="group">
        <Row title="WestCode" note="Rust shell with the opencode engine"><span class="muted small">0.1.0</span></Row>
        <Row title="Backend" note={info.error ? String(info.error) : info() ? `${info()!.url} · process ${info()!.pid}` : 'Checking…'}>
          <span class="pill" classList={{ ok: !!info() && state.online }}>{state.online ? 'Connected' : 'Offline'}</span>
        </Row>
        <Row title="Engine version"><span class="muted small">{info()?.version || '—'}</span></Row>
        <Row title="Diagnostics" note="Copies versions and connection state, never keys or chats">
          <button class="btn" onClick={() => {
            navigator.clipboard.writeText(JSON.stringify({ app: '0.1.0', engine: info()?.version, online: state.online, theme: prefs.theme, models: state.models.length }, null, 2));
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
          <Show when={tab() === 'profile'}><Profile /></Show>
          <Show when={tab() === 'general'}><General /></Show>
          <Show when={tab() === 'appearance'}><Appearance /></Show>
          <Show when={tab() === 'models'}><Models /></Show>
          <Show when={tab() === 'agent'}><Agent /></Show>
          <Show when={tab() === 'instructions'}><Instructions /></Show>
          <Show when={tab() === 'accounts'}><Accounts /></Show>
          <Show when={tab() === 'pets'}><Pets /></Show>
          <Show when={tab() === 'keyboard'}><Keyboard /></Show>
          <Show when={tab() === 'usage'}><Usage /></Show>
          <Show when={tab() === 'mcp'}><McpServers /></Show>
          <Show when={tab() === 'about'}><About /></Show>
        </div>
      </section>
      </div>
    </div>
    </div>
  );
}
