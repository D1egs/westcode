// Bottom terminal panel: real shells (Rust pseudo-terminal) shown with xterm.js.
// The panel is its own lazy chunk; shells keep running while it is hidden.
import { createEffect, createSignal, For, onCleanup, onMount } from 'solid-js';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import './terminal.css';
import { Icon } from './icons';
import { state } from './store';

type T = { id: string; n: number; term: XTerm; fit: FitAddon; el: HTMLDivElement; alive: boolean };
const [tabs, setTabs] = createSignal<T[]>([]);
const [cur, setCur] = createSignal('');
let seq = 0;
let unlisten: (() => void)[] = [];

const css = (v: string, d: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || d;
const theme = () => ({ background: '#00000000', foreground: css('--text', '#e5e5e5'), cursor: css('--text', '#e5e5e5'), selectionBackground: css('--hover', '#333') });
const dir = () => state.project || state.sessions.find((x) => x.id === state.active)?.location?.directory || undefined;

async function wire() {
  if (unlisten.length) return;
  unlisten.push(await listen<{ id: string; data: string }>('term:data', (e) => tabs().find((t) => t.id === e.payload.id)?.term.write(e.payload.data)));
  unlisten.push(await listen<{ id: string }>('term:exit', (e) => { const t = tabs().find((x) => x.id === e.payload.id); if (t) { t.alive = false; t.term.write('\r\n\x1b[90m[process exited]\x1b[0m\r\n'); } }));
}

export async function newTerm(host?: HTMLElement) {
  await wire();
  const id = 't' + Date.now().toString(36) + (seq++);
  const el = document.createElement('div'); el.className = 'term-view';
  const term = new XTerm({ fontFamily: "'JetBrains Mono Variable', 'Cascadia Mono', Consolas, monospace", fontSize: 12.5, lineHeight: 1.2, cursorBlink: true, allowTransparency: true, theme: theme(), scrollback: 5000 });
  const fit = new FitAddon(); term.loadAddon(fit);
  const t: T = { id, n: tabs().length + 1, term, fit, el, alive: true };
  setTabs([...tabs(), t]); setCur(id);
  (host || document.querySelector('.term-body'))?.appendChild(el);
  term.open(el);
  requestAnimationFrame(() => {
    try { fit.fit(); } catch {}
    invoke('term_open', { id, cwd: dir() ?? null, cols: term.cols, rows: term.rows }).catch((e) => term.write(`\x1b[31m${e}\x1b[0m\r\n`));
  });
  term.onData((d) => invoke('term_write', { id, data: d }).catch(() => {}));
  term.onResize(({ cols, rows }) => invoke('term_resize', { id, cols, rows }).catch(() => {}));
  term.focus();
}

function close(id: string) {
  const t = tabs().find((x) => x.id === id); if (!t) return;
  invoke('term_close', { id }).catch(() => {});
  t.term.dispose(); t.el.remove();
  const rest = tabs().filter((x) => x.id !== id); setTabs(rest);
  if (cur() === id) setCur(rest[rest.length - 1]?.id || '');
}

export default function TerminalPanel(props: { onClose: () => void }) {
  let body!: HTMLDivElement;
  const [h, setH] = createSignal(+(localStorage.getItem('oc:term-h') || 260));
  const refit = () => { const t = tabs().find((x) => x.id === cur()); if (t) { try { t.fit.fit(); } catch {} } };
  const ro = new ResizeObserver(() => refit());
  onMount(() => {
    // shells survive the panel closing: put their views back
    for (const t of tabs()) body.appendChild(t.el);
    if (!tabs().length) newTerm(body); else requestAnimationFrame(() => { refit(); tabs().find((x) => x.id === cur())?.term.focus(); });
    ro.observe(body);
  });
  onCleanup(() => ro.disconnect());
  createEffect(() => { const c = cur(); for (const t of tabs()) t.el.style.display = t.id === c ? 'block' : 'none'; });
  const drag = (e: PointerEvent) => {
    const y0 = e.clientY, h0 = h();
    const mv = (ev: PointerEvent) => setH(Math.max(120, Math.min(innerHeight - 200, h0 + y0 - ev.clientY)));
    const up = () => { removeEventListener('pointermove', mv); localStorage.setItem('oc:term-h', String(h())); refit(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up, { once: true });
  };
  return (
    <section class="term" style={{ height: h() + 'px' }}>
      <div class="term-grip" onPointerDown={drag} />
      <div class="term-bar">
        <For each={tabs()}>{(t) => (
          <button class="term-tab" classList={{ on: cur() === t.id }} onClick={() => { setCur(t.id); requestAnimationFrame(() => { refit(); t.term.focus(); }); }}>
            <Icon.code /><span>Terminal {t.n}</span>
            <i class="term-x" title="Kill" onClick={(e) => { e.stopPropagation(); close(t.id); if (!tabs().length) props.onClose(); }}><Icon.close /></i>
          </button>
        )}</For>
        <button class="tb-btn" title="New terminal" onClick={() => newTerm(body)}><Icon.plus /></button>
        <span style={{ flex: 1 }} />
        <button class="tb-btn" title="Hide (Ctrl+`)" onClick={props.onClose}><Icon.down /></button>
      </div>
      <div class="term-body" ref={body} />
    </section>
  );
}
