import { render } from 'solid-js/web';
import { createSignal, onMount, Show, lazy, Suspense, ErrorBoundary, type JSX, onCleanup, createEffect, on } from 'solid-js';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { invoke } from '@tauri-apps/api/core';
import { state, start, open, error, clearError, titleOf, back, forward, currentModel } from './store';
import { Chat } from './Chat';
import { Composer } from './Composer';
import { Icon } from './icons';
import type { Tab } from './Settings';
import { Sidebar } from './Sidebar';
import { HomeTitle as HomeTitle2, HomeContext } from './Home';
import { Search } from './Search';
import { applyPrefs, loadThemes, prefs } from './prefs';
import { loadPets } from './pets';
import { loadAccount } from './account';
import { teamOn, setTeamOn, initTeam } from './team';
import { CallView } from './CallView';
import { initMake } from './make';
import { initUpdates } from './updates';
import { startWallpaper, loadMedia } from './wallpaper';
import type { LooksTab } from './Looks';
import { ArtifactPanel, autoOpen } from './Artifact';
import { DesignHome, DesignCanvas } from './DesignCanvas';
import { designing, setDesigning, designOf, collect } from './design';
import { WorkBadge } from './HarnessUI';
import { setActions } from './Search';
import { panel, setPanel, togglePanel, cover, termOpen, toggleTerm, toast, isErrorText, type LbItem } from './ui';
import { textOf } from './extras';
import { Bot as BotIc, ListChecks, FolderTree, Globe as GlobeIc, SquareTerminal as TermIc, PanelRight } from 'lucide-solid';
import './ui-system.css';
import './seasons.css';
import { startGlass } from './glass';
import { TreePine, Ghost, Sun, Flower2 } from 'lucide-solid';
import { Dynamic, Portal } from 'solid-js/web';

const SEASON: Record<string, { title: string; icon: any }> = {
  xmas: { title: 'What should we build for the holidays?', icon: TreePine },
  halloween: { title: 'What shall we conjure tonight?', icon: Ghost },
  summer: { title: 'What should we ship this summer?', icon: Sun },
  'sakura-bloom': { title: 'What should we grow today?', icon: Flower2 },
};
function HomeTitle() {
  const s = () => SEASON[prefs.theme];
  return <Show when={s()} fallback={<HomeTitle2 />}>{(x) => <h1><span class="season-mark"><Dynamic component={x().icon} size={26} /></span>{x().title}</h1>}</Show>;
}

// heavy pages and panels load on first use
const Settings = lazy(() => import('./Settings').then((m) => ({ default: m.Settings })));
const Team = lazy(() => import('./TeamPage').then((m) => ({ default: m.Team })));
const Library = lazy(() => import('./Library').then((m) => ({ default: m.Library })));
const Looks = lazy(() => import('./Looks').then((m) => ({ default: m.Looks })));
const Review = lazy(() => import('./Review').then((m) => ({ default: m.Review })));
const FilesPanel = lazy(() => import('./FilesPanel'));
const SummaryPanel = lazy(() => import('./Summary'));
const AgentsPanel = lazy(() => import('./Agents'));
const BrowserPanel = lazy(() => import('./Browser'));
const TerminalPanel = lazy(() => import('./Terminal'));
const Launcher = lazy(() => import('./SidePane').then((m) => ({ default: m.Launcher })));
const SideChat = lazy(() => import('./SidePane').then((m) => ({ default: m.SideChat })));
const Tasks = lazy(() => import('./SidePane').then((m) => ({ default: m.Tasks })));
const Lightbox = lazy(() => import('./Lightbox'));
(window.requestIdleCallback || ((f: () => void) => setTimeout(f, 1500)))(() => { import('./Settings'); import('./Looks'); import('./PetsPage'); });

/** a render error shows a small card instead of taking the whole window down */
export function Safe(props: { children: JSX.Element; name?: string }) {
  return (
    <ErrorBoundary fallback={(err, reset) => { console.error(`[${props.name || 'ui'}]`, err); return (
      <div class="crash" role="alert"><b>Something went wrong{props.name ? ` in ${props.name}` : ''}</b><span>{String(err?.message || err).slice(0, 200)}</span>
        <div><button class="btn" onClick={reset}>Try again</button><button class="btn primary" onClick={() => location.reload()}>Reload</button></div></div>); }}>
      <Suspense fallback={<div class="lazy-wait"><span class="spin" /></div>}>{props.children}</Suspense>
    </ErrorBoundary>
  );
}
addEventListener('error', (e) => console.error('[uncaught]', e.error || e.message));
addEventListener('unhandledrejection', (e) => { console.error('[unhandled]', e.reason); e.preventDefault(); });

const KEYS: [string, string][] = [
  ['Command palette', 'Ctrl + K'], ['New chat', 'Ctrl + N'], ['Toggle sidebar', 'Ctrl + B'], ['Files panel', 'Ctrl + Shift + E'],
  ['Browser panel', 'Ctrl + Shift + O'], ['Terminal', 'Ctrl + `'], ['Settings', 'Ctrl + ,'], ['Looks', 'Ctrl + Shift + K'], ['Keyboard shortcuts', 'Ctrl + /'],
  ['Send message', 'Enter'], ['New line', 'Shift + Enter'], ['Stop the agent', 'Esc'], ['Commands', '/'], ['Mention a file', '@'],
  ['Change permissions', 'Shift + Tab'], ['Back / forward', 'Alt + ← / →'], ['Show or hide pet', 'Ctrl + Shift + Y'],
];
function Shortcuts(props: { onClose: () => void }) {
  const un = cover(); onCleanup(un);
  return (
    <div class="scrim" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()} onKeyDown={(e) => e.key === 'Escape' && props.onClose()}>
      <div class="search keys-sheet" role="dialog" aria-label="Keyboard shortcuts" tabindex="-1" ref={(el) => queueMicrotask(() => el.focus())}>
        <div class="search-in"><b>Keyboard shortcuts</b><span class="sp-sp" /><kbd>Esc</kbd></div>
        <div class="keys-grid">{KEYS.map(([a, k]) => <div class="keys-row"><span>{a}</span><span class="kbds">{k.split(' + ').map((x) => <kbd>{x}</kbd>)}</span></div>)}</div>
      </div>
    </div>
  );
}

/** the whole chat as Markdown, for the clipboard */
function chatMarkdown(sid: string) {
  const s = state.sessions.find((x) => x.id === sid);
  const out = [`# ${s ? titleOf(s) : 'Chat'}`];
  for (const m of state.msgs[sid] || []) {
    if (m.type === 'user') out.push(`**You:**\n\n${String(m.metadata?.displayText ?? m.text ?? '')}`);
    else if (m.type === 'assistant') { const t = textOf(m).trim(); if (t) out.push(`**WestCode:**\n\n${t}`); }
  }
  return out.join('\n\n---\n\n');
}
import { runActions } from './appAgent';
import { onTurnDone } from './store';
import { startFx, confetti } from './fx';
import { startSecrets } from './secrets';
import { startAppIcon } from './appicon';
import { GitBranch } from './AgentBits';
import { mountWidgets } from './widgets';
import './style.css';
import './looks-page.css';
import './refine.css';
import './looks.css';
import './swarm.css';
import './codex.css';
import './polish.css';
import './v2.css';
import { VoiceCall, toggleCall } from './VoiceCall';
import './skillsBoot';

const win = getCurrentWindow();

function TitleBar(props: { side: boolean; onSide: () => void }) {
  const title = () => { const s = state.sessions.find((x) => x.id === state.active); return s ? titleOf(s) : ''; };
  return (
    <header class="titlebar" data-tauri-drag-region>
      <Show when={!props.side}>
        <button class="tb-btn" aria-label="Show sidebar" title="Show sidebar (Ctrl+B)" onClick={props.onSide}><Icon.side /></button>
      </Show>
      <span class="tb-title" data-tauri-drag-region>{title() || 'New chat'}</span>
      <div class="tb-tools">
        <WorkBadge />
        <button class="tb-btn" classList={{ on: panel() === 'summary' }} aria-label="Summary" title="Summary" onClick={() => togglePanel('summary')}><ListChecks size={15} /></button>
        <button class="tb-btn" classList={{ on: panel() === 'agents' }} aria-label="Subagents" title="Subagents" onClick={() => togglePanel('agents')}><BotIc size={15} /></button>
        <button class="tb-btn" classList={{ on: termOpen() }} aria-label="Terminal" title="Terminal (Ctrl+`)" onClick={toggleTerm}><TermIc size={15} /></button>
        <button class="tb-btn" classList={{ on: panel() === 'files' }} aria-label="Files" title="Files (Ctrl+Shift+E)" onClick={() => togglePanel('files')}><FolderTree size={15} /></button>
        <button class="tb-btn" classList={{ on: panel() === 'browser' }} aria-label="Browser" title="Browser (Ctrl+Shift+O)" onClick={() => togglePanel('browser')}><GlobeIc size={15} /></button>
        <button class="tb-btn" classList={{ on: panel() === 'launch' }} aria-label="Side pane" title="Side pane (Ctrl+Alt+B)" onClick={() => { const p = panel(); setPanel(p ? null : 'launch'); localStorage.setItem('oc:panel', ''); }}><PanelRight size={15} /></button>
      </div>
      <div class="wincontrols">
        <button aria-label="Minimize" onClick={() => win.minimize()}><Icon.min /></button>
        <button aria-label="Maximize" onClick={() => win.toggleMaximize()}><Icon.max /></button>
        <button aria-label="Close" class="x" onClick={() => win.close()}><Icon.close /></button>
      </div>
    </header>
  );
}

const PERM_NAME: Record<string, string> = { manual: 'Ask first', edits: 'Accept edits', auto: 'Auto', bypass: 'Bypass' };
function StatusBar() {
  const model = () => { const m = currentModel(); return m ? state.models.find((x) => x.id === m.id && x.providerID === m.providerID)?.name || m.id : 'No model'; };
  const folder = () => (state.project ? state.project.split(/[\\/]/).pop() : 'All folders');
  return (
    <footer class="statusbar">
      <span><i classList={{ up: state.online }} />{state.online ? 'Connected' : 'Offline'}</span>
      <span>{folder()}</span>
      <GitBranch />
      <span class="sb-r">{PERM_NAME[prefs.permMode] || prefs.permMode}</span>
      <span>{model()}</span>
    </footer>
  );
}

function App() {
  const [side, setSide] = createSignal(localStorage.getItem('oc:side') !== '0');
  const toggle = () => { setSide(!side()); localStorage.setItem('oc:side', side() ? '1' : '0'); };
  const [settings, setSettings] = createSignal<Tab | null>(null);
  const [search, setSearch] = createSignal<string | null>(null);
  const [looks, setLooks] = createSignal<LooksTab | null>(null);
  const [lib, setLib] = createSignal(false);
  const page = () => !!looks() || lib() || teamOn();
  // one page at a time, whichever was asked for last
  createEffect(on(teamOn, (t) => { if (t) { setSettings(null); setLooks(null); setLib(false); } }, { defer: true }));
  createEffect(on([looks, lib], ([a, b]) => { if (a || b) setTeamOn(false); }, { defer: true }));
  createEffect(on(() => state.active, () => setTeamOn(false), { defer: true }));
  const [reviewAt, setReviewAt] = createSignal<{ sid: string; file: string } | null>(null);
  const [toastMsg, setToastMsg] = createSignal('');
  const [keys, setKeys] = createSignal(false);
  const [lb, setLb] = createSignal<{ items: LbItem[]; index: number } | null>(null);
  setActions(() => [
    { title: 'New chat', hint: 'Ctrl N', run: () => { setTeamOn(false); setSettings(null); setLooks(null); setDesigning(false); open(null); } },
    { title: 'Team', run: () => setTeamOn(true) },
    { title: 'West Design', run: () => { setTeamOn(false); setSettings(null); setLooks(null); setLib(false); open(null); setDesigning(true); } },
    { title: 'Background work', run: () => setPanel('tasks') },
    { title: 'Toggle sidebar', hint: 'Ctrl B', run: toggle },
    { title: 'Files panel', hint: 'Ctrl ⇧ E', run: () => togglePanel('files') },
    { title: 'Browser panel', hint: 'Ctrl ⇧ O', run: () => togglePanel('browser') },
    { title: 'Terminal', hint: 'Ctrl `', run: toggleTerm },
    { title: 'Copy conversation as Markdown', run: () => { if (state.active) { navigator.clipboard.writeText(chatMarkdown(state.active)); toast('Conversation copied'); } } },
    { title: 'Keyboard shortcuts', hint: 'Ctrl /', run: () => setKeys(true) },
    { title: 'Looks: themes', hint: 'Ctrl ⇧ K', run: () => setLooks('themes') },
    { title: 'Looks: wallpapers', run: () => setLooks('wallpapers') },
    { title: 'Looks: fonts', run: () => setLooks('fonts') },
    ...(['general', 'appearance', 'models', 'agent', 'instructions', 'memory', 'accounts', 'pets', 'keyboard', 'usage', 'mcp', 'about'] as Tab[]).map((t) => ({ title: 'Settings: ' + t[0].toUpperCase() + t.slice(1), run: () => setSettings(t) })),
    { title: 'Show or hide pet', hint: 'Ctrl ⇧ Y', run: () => window.OllieCodePet?.toggle() },
  ]);
  const [turnToast, setTurnToast] = createSignal<{ sid: string; text: string } | null>(null);
  applyPrefs(); startGlass(); startFx(); startSecrets(); startAppIcon();
  let main!: HTMLElement;
  onMount(() => {
    loadThemes();
    start();
    loadPets();
    loadAccount(); initTeam();
    onTurnDone((sid) => { if (sid === state.active) confetti(); const last = [...(state.msgs[sid] || [])].reverse().find((m) => m.type === 'assistant'); if (last) { runActions(sid, last); if (designOf(sid)) collect(sid, last); else if (sid === state.active) autoOpen((last.content || []).filter((p: any) => p.type === 'text').map((p: any) => p.text).join('\n')); } });
    loadMedia();
    initMake();
    initUpdates();
    startWallpaper(main);
    mountWidgets();
    addEventListener('oc:settings', (e) => setSettings(((e as CustomEvent).detail as Tab) || 'general'));
    addEventListener('oc:review', (e) => setReviewAt((e as CustomEvent).detail));
    // info toasts clear themselves quickly; errors stay a little longer so they can be read
    let toastTimer = 0, errTimer = 0;
    createEffect(() => { const e = error(); clearTimeout(errTimer); if (e) errTimer = window.setTimeout(() => { if (error() === e) clearError(); }, 10000); });
    addEventListener('oc:toast', (e) => {
      const text = String((e as CustomEvent).detail);
      setToastMsg(text); clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => setToastMsg((x) => (x === text ? '' : x)), isErrorText(text) ? 9000 : 4000);
    });
    addEventListener('oc:turn-failed', (e) => { const d = (e as CustomEvent).detail; setTurnToast(d); setTimeout(() => setTurnToast((x) => (x === d ? null : x)), 12000); });
    addEventListener('oc:library', () => { setSettings(null); setLooks(null); setLib(true); });
    addEventListener('oc:looks', (e) => { setSettings(null); setLib(false); setLooks(((e as CustomEvent).detail as LooksTab) || 'themes'); });
    addEventListener('oc:search', (e) => setSearch(String((e as CustomEvent).detail || '')));
    addEventListener('oc:lightbox', (e) => setLb((e as CustomEvent).detail));
    addEventListener('oc:browse', (e) => { const u = String((e as CustomEvent).detail); setPanel('browser'); import('./Browser').then((m) => m.browse(u)); });
    onTurnDone(() => dispatchEvent(new Event('oc:files-changed')));
    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey && e.shiftKey && e.code === 'Space') { e.preventDefault(); toggleCall(); return; }
      if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); e.key === 'ArrowLeft' ? back() : forward(); return; }
      if (!e.ctrlKey) return;
      if (e.key === '`' || e.code === 'Backquote') { e.preventDefault(); toggleTerm(); return; }
      const k = e.key.toLowerCase();
      if (e.shiftKey && k === 'e') { e.preventDefault(); togglePanel('files'); return; }
      if (e.shiftKey && k === 'f') { e.preventDefault(); togglePanel('files'); return; }
      if (e.shiftKey && k === 'b') { e.preventDefault(); togglePanel('browser'); return; }
      if (e.shiftKey && k === 'd') { e.preventDefault(); if (state.active) setReviewAt({ sid: state.active } as any); return; }
      if (e.altKey && k === 'b') { e.preventDefault(); setPanel(panel() ? null : 'launch'); return; }
      if (k === ';') { e.preventDefault(); togglePanel('side'); return; }
      if (e.shiftKey && k === 'o') { e.preventDefault(); togglePanel('browser'); return; }
      if (k === '/') { e.preventDefault(); setKeys(!keys()); return; }
      if (e.shiftKey && k === 'k') { e.preventDefault(); setSettings(null); setLooks(looks() ? null : 'wallpapers'); return; }
      if (k === 'n') { e.preventDefault(); setTeamOn(false); setSettings(null); setLooks(null); open(null); }
      else if (k === 'b') { e.preventDefault(); toggle(); }
      else if (k === 'k') { e.preventDefault(); setSearch(search() === null ? '' : null); }
      else if (k === ',') { e.preventDefault(); setSettings(settings() ? null : 'general'); }
    });
  });

  // links in replies open in the browser, code blocks copy
  const onClick = (e: MouseEvent) => {
    const t = e.target as HTMLElement;
    const a = t.closest('a[data-ext]') as HTMLAnchorElement | null;
    // agent links open in the built-in browser; Ctrl+click uses the system browser
    if (a) { e.preventDefault(); if (e.ctrlKey || !/^https?:/i.test(a.href)) invoke('open_external', { url: a.href }); else dispatchEvent(new CustomEvent('oc:browse', { detail: a.href })); return; }
    const ar = t.closest('[data-art]');
    if (ar) {
      const code = ar.closest('.code')?.querySelector('code');
      const html = code?.textContent || '';
      const title = /<title>([^<]*)<\/title>/i.exec(html)?.[1] || 'Artifact';
      dispatchEvent(new CustomEvent('oc:artifact', { detail: { title, html: code?.dataset.lang?.startsWith('svg') ? `<!doctype html><body style="margin:0;display:grid;place-items:center;min-height:100vh">${html}</body>` : html } }));
      return;
    }
    const c = t.closest('[data-copy]') as HTMLButtonElement | null;
    if (c) {
      navigator.clipboard.writeText(c.closest('.code')?.querySelector('code')?.textContent || '');
      const lbl = c.querySelector('.lbl');
      c.classList.add('done'); if (lbl) lbl.textContent = 'Copied';
      setTimeout(() => { c.classList.remove('done'); if (lbl) lbl.textContent = 'Copy'; }, 1200);
    }
  };

  return (
    <div class="app" classList={{ "no-side": !side() || page(), working: Object.values(state.live).some(Boolean) }} onClick={onClick}>
      <VoiceCall />
      <Show when={side() && !page()}>
        <Sidebar onSettings={(t) => setSettings((t as Tab) || 'general')} onSearch={() => setSearch('')} onHide={toggle} />
      </Show>
      <div class="column-main">
        <TitleBar side={side() && !page()} onSide={() => { if (page()) { setTeamOn(false); setSettings(null); setLooks(null); setLib(false); } else toggle(); }} />
        <div class="body" classList={{ 'has-design': !page() && !!designOf(state.active) }}>
          <Show when={settings()}>{(t) => <Safe name="Settings"><Covered /><Settings tab={t()} onClose={() => setSettings(null)} /></Safe>}</Show>
          <Show when={teamOn()}><Safe name="Team"><Covered /><Team onClose={() => setTeamOn(false)} /></Safe></Show>
          <Show when={lib()}><Safe name="Library"><Covered /><Library onClose={() => setLib(false)} /></Safe></Show>
          <Show when={looks()}>{(t) => <Safe name="Looks"><Covered /><Looks tab={t()} onClose={() => setLooks(null)} /></Safe>}</Show>
          <main class="main" ref={main} classList={{ behind: page() }} aria-hidden={page() ? 'true' : undefined}>
            <Safe name="the chat"><Show when={state.active} keyed fallback={
              <Show when={designing()} fallback={<div class="home"><HomeTitle /><Composer /><HomeContext /></div>}><DesignHome /></Show>
            }>
              {(sid) => (<><Chat sid={sid} /><div class="dock"><Composer /></div></>)}
            </Show></Safe>
            <Show when={error()}><div class="toast" role="alert" title="Click to dismiss" onClick={clearError}>{error()}</div></Show>
            <Show when={termOpen() && !page()}><Safe name="Terminal"><TerminalPanel onClose={toggleTerm} /></Safe></Show>
          </main>
          <Show when={!page() && designOf(state.active) ? state.active : null} keyed fallback={<Show when={!page()}><ArtifactPanel /></Show>}>{(sid) => <Safe name="West Design"><DesignCanvas sid={sid} /></Safe>}</Show>
          <Show when={!page() && panel() === 'files'}><Safe name="Files"><FilesPanel /></Safe></Show>
          <Show when={!page() && panel() === 'browser'}><Safe name="Browser"><BrowserPanel /></Safe></Show>
          <Show when={!page() && panel() === 'launch'}><Safe name="Side pane"><Launcher /></Safe></Show>
          <Show when={!page() && panel() === 'side'}><Safe name="Side chat"><SideChat /></Safe></Show>
          <Show when={!page() && panel() === 'summary'}><Safe name="Summary"><SummaryPanel /></Safe></Show>
          <Show when={!page() && panel() === 'agents'}><Safe name="Subagents"><AgentsPanel /></Safe></Show>
          <Show when={!page() && panel() === 'tasks'}><Safe name="Background tasks"><Tasks /></Safe></Show>
          <Show when={reviewAt()} keyed>{(r) => <Safe name="Review"><Covered /><Review sid={r.sid} file={r.file} onClose={() => setReviewAt(null)} /></Safe>}</Show>
          <Show when={toastMsg()}><Portal><div class="toast over" classList={{ info: !isErrorText(toastMsg()) }} role={isErrorText(toastMsg()) ? 'alert' : 'status'} title="Click to dismiss" onClick={() => setToastMsg('')}>{toastMsg()}</div></Portal></Show>
          <Show when={turnToast()} keyed>{(t) => (
            <div class="toast turn-toast" role="status">
              <Icon.warn /><span>{t.text}</span>
              <button class="btn" onClick={() => { setTurnToast(null); dispatchEvent(new CustomEvent('oc:retry', { detail: t.sid })); }}><Icon.retry /> Retry</button>
              <button class="tb-btn" aria-label="Dismiss" onClick={() => setTurnToast(null)}><Icon.close /></button>
            </div>
          )}</Show>
        </div>
        <StatusBar />
      </div>
      <Show when={search() !== null}><Covered /><Search initial={search() || ''} onClose={() => setSearch(null)} /></Show>
      <Show when={keys()}><Shortcuts onClose={() => setKeys(false)} /></Show>
      <Safe name="Call"><CallView /></Safe>
      <Show when={lb()} keyed>{(l) => <Safe name="the image viewer"><Lightbox items={l.items} index={l.index} onClose={() => setLb(null)} /></Safe>}</Show>
    </div>
  );
}

/** mounted while something covers the page: native browser tabs step aside */
function Covered() { onCleanup(cover()); return null; }

render(() => <Safe name="WestCode"><App /></Safe>, document.getElementById('root')!);

// the hat splash: shown while the app wakes, then fades; replayable from Looks
const splash = document.getElementById('splash');
export function hideSplash(after = 0) { setTimeout(() => { splash?.classList.add('out'); setTimeout(() => { if (splash?.classList.contains('out')) splash.style.display = 'none'; }, 700); }, after); }
export function replaySplash() { if (!splash) return; splash.style.display = ''; splash.classList.remove('out'); splash.querySelectorAll('.wc-logo,b').forEach((e) => { const el = e as HTMLElement; el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; }); hideSplash(1600); }
if (!prefs.splash) splash?.remove(); else hideSplash(900);
addEventListener('oc:splash', replaySplash);
