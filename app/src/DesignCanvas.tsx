// West Design: describe it, get live boards on a canvas, click anything to change it, then build it.
import { createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show } from 'solid-js';
import { invoke } from '@tauri-apps/api/core';
import { ArrowUp, ChevronLeft, ChevronRight, Hammer, Maximize, MousePointerClick, Hand, Play, Minus, Plus, Ellipsis, X, Loader, ExternalLink, Download, Trash2, Copy, CopyPlus } from 'lucide-solid';
import { state, open, send, titleOf } from './store';
import { ModelPicker } from './ModelPicker';
import { Pop } from './Sidebar';
import { ask } from './dialog';
import { toast } from './harness';
import { addVersion, begin, boardsIn, designOf, dropBoard, editSource, KINDS, recent, rules, setDesigning, showVersion, SIZES, textOf, withProbe, type Kind, type Pick } from './design';
import './design.css';

// ---------- start ----------
export function DesignHome() {
  const [kind, setKind] = createSignal<Kind>('page');
  const [n, setN] = createSignal(2);
  const [text, setText] = createSignal('');
  const [busy, setBusy] = createSignal(false);
  let ta!: HTMLTextAreaElement;
  const fit = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 240) + 'px'; };
  const go = async () => {
    const t = text().trim(); if (!t || busy()) return;
    setBusy(true); begin(kind());
    const many = kind() === 'slides' ? '' : n() > 1 ? `\n\nMake ${n()} boards, each a clearly different direction, not a recolour.` : '\n\nMake one board.';
    let failed = false;
    await send(`<westcode-design>\n${rules(kind())}\n</westcode-design>\n\n${t}${many}`, [], { display: t, onFailure: () => { failed = true; begin(null); } });
    setBusy(false); if (!failed) setDesigning(false);
  };
  onMount(() => ta.focus());
  return (
    <div class="home ds-home">
      <h1>What should we design?</h1>
      <form class="composer ds-new" onSubmit={(e) => { e.preventDefault(); go(); }}>
        <textarea ref={ta} rows={2} value={text()} placeholder="Describe the subject, who it is for and how it should feel" onInput={(e) => { setText(e.currentTarget.value); fit(); }} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go(); } }} />
        <div class="composer-bar">
          <Show when={kind() !== 'slides'}><div class="ds-n" role="radiogroup" aria-label="How many directions"><For each={[1, 2, 3]}>{(x) => <button type="button" role="radio" aria-checked={n() === x} classList={{ on: n() === x }} onClick={() => setN(x)}>{x}</button>}</For><span>{n() === 1 ? 'direction' : 'directions'}</span></div></Show>
          <div class="spacer" /><ModelPicker />
          <button class="send" aria-label="Design it" disabled={!text().trim() || busy()}>{busy() ? <Loader size={15} class="spin" /> : <ArrowUp size={16} />}</button>
        </div>
      </form>
      <div class="ds-kinds" role="radiogroup" aria-label="What to design"><For each={KINDS}>{(k) => (
        <button role="radio" aria-checked={kind() === k.id} classList={{ on: kind() === k.id }} onClick={() => setKind(k.id)}><i style={{ 'aspect-ratio': `${k.w} / ${k.h}` }} />{k.label}</button>)}</For></div>
      <Show when={recent().length}><div class="ds-recent"><h5>Your designs</h5><For each={recent().slice(0, 6)}>{(s) => <button onClick={() => { setDesigning(false); open(s.id); }}><span>{titleOf(s)}</span><small>{designOf(s.id)!.boards.length} board{designOf(s.id)!.boards.length === 1 ? '' : 's'}</small></button>}</For></div></Show>
    </div>
  );
}

// ---------- one board ----------
type Mode = 'move' | 'pick' | 'try';
function Frame(props: { html: string; w: number; h: number; mode: Mode; onPick?: (p: Pick, say: (m: object) => void) => void; reset?: number }) {
  const [src, setSrc] = createSignal('');
  let el!: HTMLIFrameElement;
  const say = (m: object) => el.contentWindow?.postMessage(m, '*');
  createEffect(on(() => props.html, async (h) => { if (!h) return; const id = crypto.randomUUID(); await invoke('set_artifact', { id, html: withProbe(h) }); setSrc(`http://artifact.localhost/${id}`); }));
  createEffect(on(() => [props.mode, props.reset], () => { say({ wd: 'mode', on: false }); if (props.mode === 'pick') say({ wd: 'mode', on: true }); }));
  const hear = (e: MessageEvent) => {
    if (e.source !== el.contentWindow || !e.data?.wd) return;
    if (e.data.wd === 'ready') say({ wd: 'mode', on: props.mode === 'pick' });
    if (e.data.wd === 'picked' && Array.isArray(e.data.path)) props.onPick?.(e.data, say);
  };
  addEventListener('message', hear); onCleanup(() => removeEventListener('message', hear));
  return <iframe ref={el} src={src() || 'about:blank'} width={props.w} height={props.h} sandbox="allow-scripts allow-forms" title="Board" style={{ 'pointer-events': props.mode === 'move' ? 'none' : 'auto' }} />;
}

// ---------- the canvas ----------
const hex = (c: string) => { const m = c.match(/[\d.]+/g); return m && +(m[3] ?? 1) > 0 ? '#' + m.slice(0, 3).map((x) => Math.round(+x).toString(16).padStart(2, '0')).join('') : ''; };
export function DesignCanvas(props: { sid: string }) {
  const d = () => designOf(props.sid)!;
  const kind = () => KINDS.find((k) => k.id === d().kind)!;
  const [size, setSize] = createSignal<{ w: number; h: number }>({ w: kind().w, h: kind().h });
  const [mode, setMode] = createSignal<Mode>('move');
  const [view, setView] = createSignal({ x: 40, y: 60, z: 0.4 });
  const [sel, setSel] = createSignal<{ i: number; p: Pick; say: (m: object) => void } | null>(null);
  const [more, setMore] = createSignal(-1);
  const [full, setFull] = createSignal(-1);
  const [resets, setResets] = createSignal(0);
  let stage!: HTMLDivElement;
  const live = () => !!state.live[props.sid];
  const html = (i: number) => { const b = d().boards[i]; return b ? b.versions[Math.min(b.v, b.versions.length - 1)] : ''; };
  // the board being written right now appears early and fills in every couple of seconds
  const [draft, setDraft] = createSignal<{ name: string; html: string }[]>([]);
  const t = setInterval(() => {
    if (!live()) { if (draft().length) setDraft([]); return; }
    const m = [...(state.msgs[props.sid] || [])].reverse().find((x) => x.type === 'assistant'); if (!m || d().read.includes(m.id)) return;
    const f = boardsIn(textOf(m)); if (f.length) setDraft(f.map((b) => ({ name: b.name, html: b.html })));
  }, 2200);
  onCleanup(() => clearInterval(t));
  type Shown = { name: string; i: number; html: string; writing: boolean };
  const shown = createMemo((): Shown[] => {
    const l: Shown[] = d().boards.map((b, i) => ({ name: b.name, i, html: html(i), writing: false }));
    for (const x of draft()) { const at = l.findIndex((b) => b.name.toLowerCase() === x.name.toLowerCase()); if (at >= 0) l[at] = { ...l[at], html: x.html, writing: true }; else l.push({ name: x.name, i: -1, html: x.html, writing: true }); }
    return l;
  });
  const names = createMemo(() => shown().map((b) => b.name), [], { equals: (a, b) => a.join('\n') === b.join('\n') });
  const byName = (n: string) => shown().find((b) => b.name === n);
  const GAP = 80;
  const cols = () => (names().length > 4 ? Math.ceil(Math.sqrt(names().length * 1.4)) : Math.max(1, names().length));
  const fit = () => {
    if (!stage || !names().length) return;
    const r = stage.getBoundingClientRect(), rows = Math.ceil(names().length / cols());
    const W = cols() * (size().w + GAP) - GAP, H = rows * (size().h + GAP + 40) - GAP;
    const z = Math.min(1, Math.max(.08, Math.min((r.width - 64) / W, (r.height - 150) / H)));
    setView({ z, x: (r.width - W * z) / 2, y: Math.max(64, (r.height - H * z) / 2 + 6) });
  };
  createEffect(on([names, size], () => queueMicrotask(fit)));
  onMount(() => { const ro = new ResizeObserver(fit); ro.observe(stage); onCleanup(() => ro.disconnect()); });
  const zoom = (k: number, cx?: number, cy?: number) => { const r = stage.getBoundingClientRect(); const x = cx ?? r.width / 2, y = cy ?? r.height / 2; setView((v) => { const z = Math.min(2, Math.max(.08, v.z * k)); return { z, x: x - ((x - v.x) * z) / v.z, y: y - ((y - v.y) * z) / v.z }; }); };
  const wheel = (e: WheelEvent) => { e.preventDefault(); const r = stage.getBoundingClientRect(); if (e.ctrlKey) zoom(Math.exp(-e.deltaY / 300), e.clientX - r.left, e.clientY - r.top); else setView((v) => ({ ...v, x: v.x - (e.shiftKey ? e.deltaY : e.deltaX), y: v.y - (e.shiftKey ? 0 : e.deltaY) })); };
  onMount(() => { stage.addEventListener('wheel', wheel, { passive: false }); onCleanup(() => stage.removeEventListener('wheel', wheel)); });
  const drag = (e: PointerEvent) => {
    if ((e.target as Element).closest('button, .ds-side, .ds-bar')) return;
    const v = view(), x = e.clientX, y = e.clientY; stage.setPointerCapture(e.pointerId);
    const mv = (m: PointerEvent) => setView({ ...v, x: v.x + m.clientX - x, y: v.y + m.clientY - y });
    stage.addEventListener('pointermove', mv); stage.addEventListener('pointerup', () => stage.removeEventListener('pointermove', mv), { once: true });
  };
  const change = (m: Mode) => { setMode(m); setSel(null); };
  const key = (e: KeyboardEvent) => {
    if (/INPUT|TEXTAREA|SELECT/.test((e.target as Element).tagName) && e.key !== 'Escape') return;
    if (e.key === 'Escape') { if (full() >= 0) { setFull(-1); e.stopPropagation(); } else if (sel()) { unpick(); e.stopPropagation(); } }
  };
  onMount(() => { document.addEventListener('keydown', key, true); onCleanup(() => document.removeEventListener('keydown', key, true)); });
  const unpick = () => { setSel(null); setResets((n) => n + 1); };

  // ---------- changes ----------
  const [edit, setEdit] = createSignal<{ text?: string; css: Record<string, string> }>({ css: {} });
  const [wish, setWish] = createSignal('');
  const picked = (i: number) => (p: Pick, say: (m: object) => void) => { if (i < 0) return; setEdit({ css: {} }); setWish(''); setSel({ i, p, say }); };
  const css = (k: string, v: string) => { setEdit((e) => ({ ...e, css: { ...e.css, [k]: v } })); sel()?.say({ wd: 'set', css: { [k]: v } }); };
  const val = (k: string) => edit().css[k] ?? sel()?.p.css[k] ?? '';
  const dirty = () => edit().text !== undefined || Object.keys(edit().css).length > 0;
  const keep = () => {
    const s = sel(); if (!s) return;
    const out = editSource(html(s.i), s.p, edit());
    if (!out) { toast('A script draws this part, so it can’t be edited by hand. Describe the change below instead.'); return; }
    addVersion(props.sid, d().boards[s.i].name, out); setSel(null);
  };
  const askFor = () => {
    const s = sel(), w = wish().trim(); if (!s || !w) return;
    const b = d().boards[s.i].name, p = s.p;
    // edits you made by hand live only here, so the agent gets the board as it is now
    send(`In the board "${b}", change only this element: ${p.where}${p.text ? `, with the text "${p.text.slice(0, 120)}"` : ''}.\nChange: ${w}\nKeep everything else as it is and return the whole board under the same name.\n\nThe board right now:\n<westcode-design>\n${html(s.i)}\n</westcode-design>`, [], { display: `${b}, ${p.where}: ${w}` });
    unpick(); change('move');
  };
  const vary = (i: number) => { const b = d().boards[i]; setMore(-1); send(`Make two new boards that take "${b.name}" further in different ways. Give them new names.\n<westcode-design>\n${html(i)}\n</westcode-design>`, [], { display: `Two variations of ${b.name}` }); };
  const build = async (i: number) => {
    const b = d().boards[i]; setMore(-1);
    if (!await ask(`Build “${b.name}” in the project?\n\nThe agent will write files in this chat’s folder, following your permission settings.`, { ok: 'Build it' })) return;
    send(`Build the board "${b.name}" in this project now. Look at how the project is set up first, use its framework, components and conventions, split it sensibly, and check that it runs and matches the board. This time, do write files.\n<westcode-design>\n${html(i)}\n</westcode-design>`, [], { display: `Build ${b.name} in the project` });
  };
  const file = (n: string) => n.replace(/[\\/:*?"<>|]+/g, ' ').trim() + '.html';

  return (
    <section class="ds" aria-label="Design canvas">
      <div class="ds-stage" data-mode={mode()} ref={stage} onPointerDown={drag}>
        <div class="ds-world" style={{ transform: `translate(${view().x}px, ${view().y}px) scale(${view().z})`, '--z': String(view().z), 'grid-template-columns': `repeat(${cols()}, ${size().w}px)`, gap: `${GAP + 40}px ${GAP}px` }}>
          <For each={names()}>{(n) => { const b = () => byName(n); const i = () => b()?.i ?? -1; const src = () => d().boards[i()]; return (
            <article style={{ width: size().w + 'px', height: size().h + 'px' }} classList={{ writing: b()?.writing }}>
              <header>
                <b>{n}</b>
                <Show when={b()?.writing} fallback={<>
                  <Show when={src()?.versions.length > 1}><span class="ds-v"><button aria-label="Older version" disabled={src().v < 1} onClick={() => showVersion(props.sid, i(), src().v - 1)}><ChevronLeft size={14} /></button>{src().v + 1}/{src().versions.length}<button aria-label="Newer version" disabled={src().v >= src().versions.length - 1} onClick={() => showVersion(props.sid, i(), src().v + 1)}><ChevronRight size={14} /></button></span></Show>
                  <button title="Full screen" aria-label="Full screen" onClick={() => setFull(i())}><Maximize size={14} /></button>
                  <div class="ds-more"><button data-pop-toggle title="More" aria-label="More" onClick={() => setMore(more() === i() ? -1 : i())}><Ellipsis size={15} /></button>
                    <Show when={more() === i() && i() >= 0}><Pop class="ds-menu" onClose={() => setMore(-1)}>
                      <button class="menu-i" disabled={live()} onClick={() => vary(i())}><CopyPlus size={15} /><span>Two variations</span></button>
                      <button class="menu-i" disabled={live()} onClick={() => build(i())}><Hammer size={15} /><span>Build in the project</span></button>
                      <button class="menu-i" onClick={() => { setMore(-1); navigator.clipboard.writeText(html(i())); toast('HTML copied'); }}><Copy size={15} /><span>Copy HTML</span></button>
                      <button class="menu-i" onClick={() => { setMore(-1); invoke('save_text', { name: file(n), text: html(i()) }); }}><Download size={15} /><span>Save HTML</span></button>
                      <button class="menu-i" onClick={() => { setMore(-1); invoke('open_artifact', { title: n, html: html(i()) }); }}><ExternalLink size={15} /><span>Open in browser</span></button>
                      <button class="menu-i" onClick={async () => { const k = i(); setMore(-1); if (await ask(`Delete the board “${n}”?\n\nAll its versions go too.`, { ok: 'Delete', danger: true })) dropBoard(props.sid, k); }}><Trash2 size={15} /><span>Delete</span></button>
                    </Pop></Show></div>
                </>}><Loader size={13} class="spin" /></Show>
              </header>
              <Frame html={b()?.html || ''} w={size().w} h={size().h} mode={b()?.writing ? 'move' : mode()} onPick={(p, say) => picked(i())(p, say)} reset={resets()} />
            </article>); }}</For>
        </div>
        <Show when={!names().length}><div class="ds-empty">{live() ? <><Loader size={18} class="spin" /><span>Designing. Boards appear here as they are written.</span></> : <span>No boards yet. Ask for one in the chat.</span>}</div></Show>

        <Show when={sel()}>{(s) => (
          <aside class="ds-side" onPointerDown={(e) => e.stopPropagation()}>
            <div class="ds-side-h"><b>{s().p.where}</b><button class="tb-btn" aria-label="Close" onClick={unpick}><X size={14} /></button></div>
            <Show when={s().p.leaf && s().p.text}><label>Text<textarea rows={2} value={edit().text ?? s().p.text} onInput={(e) => { setEdit({ ...edit(), text: e.currentTarget.value }); s().say({ wd: 'set', text: e.currentTarget.value }); }} /></label></Show>
            <div class="ds-two">
              <label>Text colour<input type="color" value={hex(val('color')) || '#000000'} onInput={(e) => css('color', e.currentTarget.value)} /></label>
              <label>Background<input type="color" value={hex(val('backgroundColor')) || '#ffffff'} onInput={(e) => css('backgroundColor', e.currentTarget.value)} /></label>
              <label>Size<input type="number" min="6" max="300" value={parseFloat(val('fontSize')) || 16} onInput={(e) => +e.currentTarget.value > 0 && css('fontSize', e.currentTarget.value + 'px')} /></label>
              <label>Corners<input type="number" min="0" max="300" value={parseFloat(val('borderRadius')) || 0} onInput={(e) => css('borderRadius', (+e.currentTarget.value || 0) + 'px')} /></label>
            </div>
            <Show when={dirty()}><button class="btn primary" onClick={keep}>Keep changes</button></Show>
            <form onSubmit={(e) => { e.preventDefault(); askFor(); }}><input placeholder="Or describe a change" value={wish()} disabled={live()} onInput={(e) => setWish(e.currentTarget.value)} /><button aria-label="Ask for this change" disabled={!wish().trim() || live()}><ArrowUp size={14} /></button></form>
          </aside>
        )}</Show>

        <div class="ds-bar" onPointerDown={(e) => e.stopPropagation()}>
          <For each={[['move', Hand, 'Move around'], ['pick', MousePointerClick, 'Click something to change it'], ['try', Play, 'Use the board']] as const}>{([m, Ic, label]) => <button classList={{ on: mode() === m }} aria-pressed={mode() === m} title={label} aria-label={label} onClick={() => change(m)}><Ic size={16} /></button>}</For>
          <Show when={d().kind === 'page'}><i /><For each={SIZES}>{(s) => <button class="t" classList={{ on: size().w === s.w }} onClick={() => setSize({ w: s.w, h: s.h })}>{s.label}</button>}</For></Show>
          <i /><button aria-label="Zoom out" onClick={() => zoom(1 / 1.25)}><Minus size={15} /></button><button class="t z" title="Fit all boards" onClick={fit}>{Math.round(view().z * 100)}%</button><button aria-label="Zoom in" onClick={() => zoom(1.25)}><Plus size={15} /></button>
        </div>
      </div>
      <Show when={full() >= 0}><div class="ds-full"><button class="tb-btn" aria-label="Close full screen" onClick={() => setFull(-1)}><X size={16} /></button><Frame html={html(full())} w={0} h={0} mode="try" /></div></Show>
    </section>
  );
}
