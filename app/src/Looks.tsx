// Looks: everything about how WestCode looks, in one page with a section rail.
import { createEffect, createMemo, createSignal, For, JSX, on, onCleanup, onMount, Show } from 'solid-js';
import { prefs, setPref, themeList, lookOf, LOOKS, WALLPAPERS, UI_FONTS, READ_FONTS, MONO_FONTS, resetLooks, pickTheme, setMode, type Prefs, type Theme, type Wallpaper } from './prefs';
import { destroyThumb, drawThumb, mediaUrl, saveMedia } from './wallpaper';
import { Icon, ICON_PACKS } from './icons';
import { SECRETS } from './secrets';
import { PACKS } from './iconpacks';
import { APP_ICONS, drawIcon } from './appicon';
import './looks-page.css';
import './looks2.css';
import './looks3.css';

export type LooksTab = 'interface' | 'themes' | 'wallpapers' | 'performance' | 'glass' | 'icons' | 'fonts' | 'motion' | 'secrets';

/* ---------- shared rows ---------- */
function Row(props: { label: string; note?: string; children: JSX.Element }) {
  return <div class="lk-row row"><div class="l"><b>{props.label}</b><Show when={props.note}><small>{props.note}</small></Show></div><div class="r">{props.children}</div></div>;
}
function Seg<T extends string | number>(props: { value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return <div class="seg"><For each={props.options}>{([id, n]) => <button classList={{ on: props.value === id }} onClick={() => props.onChange(id)}>{n}</button>}</For></div>;
}
function Slide(props: { k: keyof Prefs; min: number; max: number; step: number; fmt?: (v: number) => string }) {
  const v = () => prefs[props.k] as number;
  const pct = () => ((v() - props.min) / (props.max - props.min)) * 100;
  return (
    <span class="lk-sl">
      <input type="range" min={props.min} max={props.max} step={props.step} value={v()} style={{ '--p': pct() + '%' }} onInput={(e) => setPref(props.k, +e.currentTarget.value as any)} />
      <em>{props.fmt ? props.fmt(v()) : v()}</em>
    </span>
  );
}
function Tog(props: { k: keyof Prefs }) {
  const on = () => !!prefs[props.k];
  return <button class="switch" role="switch" aria-checked={on()} onClick={() => setPref(props.k, !on() as any)}><i /></button>;
}
const pct = (v: number) => Math.round(v * 100) + '%';

/* ---------- Theme ---------- */
const RECOMMENDED = ['claude', 'codex', 'vscode', 'vercel', 'github', 'westcode'];
/* a real little app in the theme's colours: sidebar, chat lines, bubble, button, code */
function ThemeMock(props: { t: Theme }) {
  const c = () => props.t.c;
  const lk = () => lookOf(props.t.look);
  const r = (i: number) => Math.max(2, lk().r[i] / 2) + 'px';
  return (
    <div class="tm" style={{ background: c().bg, color: c().text, 'border-color': c().line, 'font-family': lk().mono ? 'var(--mono)' : 'var(--ui)' }}>
      <div class="tm-side" style={{ background: c().panel, 'border-color': c().line }}>
        <i style={{ background: c().accent, width: '40%' }} /><i style={{ background: c().hover }} class="on" /><i style={{ background: c().faint, opacity: 0.5 }} /><i style={{ background: c().faint, opacity: 0.5, width: '55%' }} />
      </div>
      <div class="tm-main">
        <span class="tm-bub" style={{ background: c().raised, color: c().text, 'border-radius': r(2) }}>Fix the login bug</span>
        <span class="tm-line" style={{ color: c().dim }}>Found it in auth.ts —</span>
        <code class="tm-code" style={{ background: c().code, 'border-radius': r(1), 'border-color': c().line }}>
          <b style={{ color: c().accent }}>const</b> <span style={{ color: c().text }}>ok</span> <span style={{ color: c().dim }}>=</span> <em style={{ color: c().ok }}>true</em>
        </code>
        <span class="tm-btn" style={{ background: c().accent, color: c().onAccent, 'border-radius': lk().id === 'soft' ? '99px' : r(1) }}>Apply</span>
      </div>
    </div>
  );
}

const PEEK_KEYS = ['bg', 'panel', 'raised', 'hover', 'line', 'text', 'dim', 'faint', 'accent', 'on-accent', 'code', 'ok', 'bad'];
let saved: Record<string, string> | null = null, peekT = 0;
/** hover a card: the whole app shows that theme until the pointer leaves */
function peekTheme(t: Theme | null) {
  clearTimeout(peekT);
  const r = document.documentElement.style;
  if (!t) { if (saved) { for (const [k, v] of Object.entries(saved)) r.setProperty('--' + k, v); saved = null; } return; }
  peekT = window.setTimeout(() => {
    if (!saved) saved = Object.fromEntries(PEEK_KEYS.map((k) => [k, r.getPropertyValue('--' + k)]));
    for (const [k, v] of Object.entries(t.c)) r.setProperty('--' + k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase()), v);
  }, 140);
}

function ThemeCard(props: { t: Theme }) {
  const on = () => prefs.theme === props.t.id;
  return (
    <button class="tcard" classList={{ on: on() }} aria-pressed={on()} onMouseEnter={() => peekTheme(props.t)} onFocus={() => peekTheme(props.t)} onMouseLeave={() => peekTheme(null)} onBlur={() => peekTheme(null)}
      onClick={() => { peekTheme(null); saved = null; pickTheme(props.t.id); }}>
      <ThemeMock t={props.t} />
      <span class="tcard-l"><b>{props.t.name}</b><small class="tag">{props.t.light ? 'Light' : 'Dark'}</small></span>
      <Show when={on()}><span class="tcard-ok"><Icon.check /></span></Show>
    </button>
  );
}

function Themes() {
  const [q, setQ] = createSignal('');
  const [kind, setKind] = createSignal<'all' | 'dark' | 'light'>('all');
  const [look, setLook] = createSignal('');
  onCleanup(() => peekTheme(null));
  const list = createMemo(() => themeList().filter((t) =>
    (kind() === 'all' || (kind() === 'light') === !!t.light) &&
    (!look() || lookOf(t.look).id === look()) &&
    (!q() || (t.name + ' ' + t.note).toLowerCase().includes(q().toLowerCase()))));
  const special = () => list().filter((t) => t.special);
  const rec = () => (q() || look() || kind() !== 'all' ? [] : RECOMMENDED.map((id) => list().find((t) => t.id === id)).filter(Boolean) as Theme[]);
  const rest = (light: boolean) => list().filter((t) => !!t.light === light && !t.special && !rec().includes(t));
  return (
    <>
      <div class="lk-bar sticky">
        <label class="lk-search"><Icon.search /><input placeholder="Search themes" value={q()} onInput={(e) => setQ(e.currentTarget.value)} /></label>
        <Seg value={kind()} onChange={setKind} options={[['all', 'All'], ['dark', 'Dark'], ['light', 'Light']]} />
        <div class="lk-chips" role="group" aria-label="Style">
          <button classList={{ on: !look() }} onClick={() => setLook('')}>Every style</button>
          <For each={LOOKS}>{(l) => <button classList={{ on: look() === l.id }} onClick={() => setLook(look() === l.id ? '' : l.id)}>{l.name}</button>}</For>
        </div>
      </div>
      <Show when={list().length} fallback={<div class="empty-state"><b>No theme matches</b><span>Try another word or style.</span></div>}>
        <Show when={special().length}><h2 class="lk-sec">Special</h2><div class="tgrid"><For each={special()}>{(t) => <ThemeCard t={t} />}</For></div></Show>
        <Show when={rec().length}><h2 class="lk-sec">Recommended</h2><div class="tgrid"><For each={rec()}>{(t) => <ThemeCard t={t} />}</For></div></Show>
        <Show when={rest(false).length}><h2 class="lk-sec">Dark</h2><div class="tgrid"><For each={rest(false)}>{(t) => <ThemeCard t={t} />}</For></div></Show>
        <Show when={rest(true).length}><h2 class="lk-sec">Light</h2><div class="tgrid"><For each={rest(true)}>{(t) => <ThemeCard t={t} />}</For></div></Show>
      </Show>
    </>
  );
}

/* ---------- Wallpaper ---------- */
function Tile(props: { w: Wallpaper; on: boolean; onPick: () => void }) {
  let cv!: HTMLCanvasElement; let raf = 0;
  const draw = (dt = 0) => drawThumb(props.w.id, cv, dt);
  const anim = () => { let last = performance.now(); const f = (n: number) => { draw((n - last) / 1000); last = n; raf = requestAnimationFrame(f); }; raf = requestAnimationFrame(f); };
  onMount(() => { if (props.w.kind === 'gl') requestAnimationFrame(() => draw(3)); });
  onCleanup(() => cancelAnimationFrame(raf));
  return (
    <button class="wp" classList={{ on: props.on }} onClick={props.onPick}
      onMouseEnter={() => props.w.kind === 'gl' && prefs.motion && anim()} onMouseLeave={() => { cancelAnimationFrame(raf); raf = 0; }}>
      <div class="wp-view">
        <Show when={props.w.kind === 'gl'}><canvas ref={cv} width="200" height="120" /></Show>
        <Show when={props.w.kind === 'css'}><div class="ocm-thumb-css"><div class="ocm-css" data-k={props.w.id} /></div></Show>
        <Show when={props.w.id === 'glow'}><div class="wp-glow" /></Show>
        <Show when={props.w.kind === 'none'}><div class="wp-solid" /></Show>
        <Show when={props.w.kind === 'media'}>
          <Show when={mediaUrl()} fallback={<div class="wp-add"><Icon.plus /></div>}>
            {(m) => (m().video ? <video src={m().url} muted autoplay loop /> : <img src={m().url} alt="" />)}
          </Show>
        </Show>
      </div>
      <span class="wp-n">{props.w.name}</span>
    </button>
  );
}

function Wallpapers() {
  const CATS = ['All', 'Calm', 'Bold', 'Space', 'Western', 'Light', 'Yours'] as const;
  const [cat, setCat] = createSignal<(typeof CATS)[number]>('All');
  let file!: HTMLInputElement;
  onCleanup(destroyThumb);
  const pick = (w: Wallpaper) => { if (w.kind === 'media' && !mediaUrl()) { file.click(); return; } setPref('wallpaper', w.id); };
  const onFile = async (f?: File | null) => { if (!f) return; await saveMedia(f); setPref('wallpaper', 'custom'); };
  const cur = () => WALLPAPERS.find((x) => x.id === prefs.wallpaper);
  return (
    <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); onFile(e.dataTransfer?.files?.[0]); }}>
      <div class="lk-bar">
        <Seg value={cat()} onChange={setCat} options={CATS.map((c) => [c, c] as const)} />
      </div>
      <div class="wp-grid">
        <For each={WALLPAPERS.filter((w) => cat() === 'All' || w.cat === cat())}>{(w) => <Tile w={w} on={prefs.wallpaper === w.id} onPick={() => pick(w)} />}</For>
      </div>
      <h2>Tune</h2>
      <Show when={cur()?.kind === 'gl'}>
        <Row label="Speed"><Slide k="wallSpeed" min={0} max={2} step={0.1} fmt={(v) => (v === 0 ? 'Still' : v.toFixed(1) + '×')} /></Row>
        <Row label="Strength"><Slide k="wallStrength" min={0.2} max={1} step={0.05} fmt={pct} /></Row>
      </Show>
      <Row label="Dim"><Slide k="wallDim" min={0} max={0.8} step={0.05} fmt={pct} /></Row>
      <Row label="Film grain"><Slide k="grainAmt" min={0} max={0.12} step={0.01} fmt={(v) => (v ? Math.round(v * 100 / 0.12) + '%' : 'Off')} /></Row>
      <Show when={cur()?.kind === 'media'}>
        <Row label="Media blur"><Slide k="mediaBlur" min={0} max={30} step={1} fmt={(v) => v + 'px'} /></Row>
        <Row label="Your file"><button class="btn" onClick={() => file.click()}>Replace</button><button class="btn" onClick={() => { saveMedia(null); setPref('wallpaper', 'none'); }}>Remove</button></Row>
      </Show>
      <Row label="Follows your cursor"><Tog k="wallCursor" /></Row>
      <input ref={file} type="file" hidden accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm" onChange={(e) => { onFile(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
    </div>
  );
}

/* ---------- Glass ---------- */
function Glass() {
  const PRESET: Record<string, Partial<Prefs>> = {
    frost: { lgBlur: 18, lgSat: 1.3, lgSpec: 0.3, lgTint: 0.55 },
    liquid: { lgBlur: 22, lgSat: 1.7, lgSpec: 0.8, lgTint: 0.3, lgRefract: 14 },
    lens: { lgBlur: 6, lgSat: 1.5, lgSpec: 0.8, lgTint: 0.55, lgRefract: 28 },
    harsh: { lgBlur: 40, lgSat: 2, lgSpec: 1, lgTint: 0.28, lgRefract: 30 },
  };
  const mode = (m: Prefs['glassMode']) => { setPref('glassMode', m); for (const [k, v] of Object.entries(PRESET[m] || {})) setPref(k as keyof Prefs, v as any); };
  return (
    <>
      <div class="lk-glass-demo"><div class="lg-card"><b>Liquid glass</b><span>Panels bend and blur what's behind them.</span></div></div>
      <Row label="Style"><Seg value={prefs.glassMode} onChange={mode} options={[['off', 'Off'], ['frost', 'Frost'], ['liquid', 'Liquid'], ['lens', 'Lens'], ['harsh', 'Harsh']]} /></Row>
      <Show when={prefs.glassMode !== 'off'}>
        <Row label="Blur"><Slide k="lgBlur" min={0} max={60} step={1} fmt={(v) => v + 'px'} /></Row>
        <Row label="Saturation"><Slide k="lgSat" min={1} max={2.5} step={0.05} fmt={(v) => v.toFixed(2) + '×'} /></Row>
        <Row label="Tint"><Slide k="lgTint" min={0} max={0.9} step={0.05} fmt={pct} /></Row>
        <Row label="Shine"><Slide k="lgSpec" min={0} max={1} step={0.05} fmt={pct} /></Row>
        <Show when={prefs.glassMode === 'lens'}><Row label="Refraction" note="How strongly the edges bend what's behind"><Slide k="lgRefract" min={0} max={60} step={1} fmt={(v) => v + 'px'} /></Row></Show>
      </Show>
      <h2>Over wallpapers</h2>
      <Row label="Frost"><Slide k="glass" min={0} max={40} step={1} fmt={(v) => v + 'px'} /></Row>
      <Row label="Panel tint"><Slide k="tint" min={0.1} max={0.92} step={0.02} fmt={pct} /></Row>
      <Row label="Corner roundness"><Slide k="corners" min={0} max={2} step={0.1} fmt={(v) => (v === 0 ? 'Square' : v.toFixed(1) + '×')} /></Row>
    </>
  );
}

/* ---------- Icons ---------- */
function Icons() {
  const SAMPLE = [Icon.chat, Icon.folder, Icon.search, Icon.gear, Icon.term, Icon.code, Icon.image, Icon.bolt, Icon.user, Icon.trash, Icon.copy, Icon.globe];
  return (
    <>
      <h2>App icon</h2>
      <div class="ai-grid">
        <For each={APP_ICONS}>{([id, n]) => (
          <button class="ai-card" classList={{ on: prefs.appIcon === id }} onClick={() => setPref('appIcon', id)}>
            <IconThumb kind={id} /><b>{n}</b>
          </button>
        )}</For>
      </div>
      <h2>Icon pack</h2>
      <div class="ip-grid">
        <For each={ICON_PACKS}>{([id, n]) => (
          <button class="ip-card" classList={{ on: prefs.iconPack === id }} onClick={() => setPref('iconPack', id)}>
            <span class="ip-prev" data-pack={id}><PackPreview id={id} /></span><b>{n}</b>
          </button>
        )}</For>
      </div>
      <div class="ip-sample"><For each={SAMPLE}>{(I) => <I />}</For></div>
      <Row label="Size"><Slide k="iconSize" min={13} max={20} step={1} fmt={(v) => v + 'px'} /></Row>
      <Show when={prefs.iconPack === 'lucide'}><Row label="Stroke"><Seg value={prefs.iconStroke} onChange={(v) => setPref('iconStroke', v)} options={[[1.25, 'Fine'], [1.75, 'Regular'], [2.25, 'Bold']]} /></Row></Show>
    </>
  );
}
function IconThumb(props: { kind: string }) {
  let box!: HTMLSpanElement;
  createEffect(() => { prefs.theme; prefs.accent; drawIcon(props.kind, 128).then((c) => { c.style.width = c.style.height = '56px'; box.replaceChildren(c); }); });
  return <span ref={box} class="ai-thumb" />;
}
function PackPreview(props: { id: string }) {
  return <span class="ipp"><For each={['chat', 'folder', 'search', 'gear', 'term', 'code', 'bolt', 'trash']}>{(k) => <PackIcon pack={props.id} k={k} />}</For></span>;
}
function PackIcon(props: { pack: string; k: string }) {
  const P = PACKS[props.pack]?.[props.k];
  const L = (Icon as any)[props.k];
  return P ? <P size={18} /> : <L />;
}

/* ---------- Fonts ---------- */
function FontList(props: { list: { id: string; name: string; css: string }[]; k: 'uiFont' | 'readFont' | 'monoFont' }) {
  return (
    <div class="fnt-grid">
      <For each={props.list}>{(f) => (
        <button class="fnt" classList={{ on: prefs[props.k] === f.id }} onClick={() => setPref(props.k, f.id)} style={{ 'font-family': f.css || 'var(--ui)' }}>
          <span class="fnt-aa">Aa</span><span class="fnt-body"><b>{f.name}</b><small>The quick fox ships clean code.</small></span><Show when={prefs[props.k] === f.id}><span class="fnt-ok"><Icon.check /></span></Show>
        </button>
      )}</For>
    </div>
  );
}
function Fonts() {
  return (
    <>
      <h2>Interface</h2><FontList list={UI_FONTS} k="uiFont" />
      <h2>Replies</h2><FontList list={READ_FONTS} k="readFont" />
      <h2>Code</h2><FontList list={MONO_FONTS} k="monoFont" />
      <h2>Fine tuning</h2>
      <Row label="Reply size"><Slide k="textSize" min={13} max={22} step={1} fmt={(v) => v + 'px'} /></Row>
      <Row label="Line height"><Slide k="lineHeight" min={1.3} max={2} step={0.05} fmt={(v) => v.toFixed(2)} /></Row>
      <Row label="Letter spacing"><Slide k="letterSpacing" min={-0.03} max={0.06} step={0.005} fmt={(v) => (v * 100).toFixed(1)} /></Row>
      <Row label="Code ligatures"><Tog k="ligatures" /></Row>
    </>
  );
}

/* ---------- Interface (what used to be Settings > Appearance) ---------- */
function Interface() {
  return (
    <>
      <Row label="Color mode"><Seg value={prefs.mode} onChange={(v) => setMode(v)} options={[['light', 'Light'], ['auto', 'System'], ['dark', 'Dark']]} /></Row>
      <Row label="Accent" note="Leave on Theme to use the theme's own colour">
        <span class="accents">
          <button class="sw auto" classList={{ on: !prefs.accent }} title="Theme" onClick={() => setPref('accent', '')} />
          <For each={['#d97757', '#e5484d', '#f5a524', '#30a46c', '#12a594', '#0090ff', '#6e56cf', '#d6409f']}>{(c) => <button class="sw" classList={{ on: prefs.accent === c }} style={{ background: c }} onClick={() => setPref('accent', c)} />}</For>
          <label class="sw pick" title="Custom"><input type="color" value={prefs.accent || '#888888'} onInput={(e) => setPref('accent', e.currentTarget.value)} /></label>
        </span>
      </Row>
      <h2>Layout</h2>
      <Row label="Interface size"><Seg value={prefs.uiSize} onChange={(v) => setPref('uiSize', v)} options={[[13, 'S'], [14, 'M'], [15, 'L']]} /></Row>
      <Row label="Density"><Seg value={prefs.density} onChange={(v) => setPref('density', v)} options={[['compact', 'Compact'], ['cozy', 'Cozy'], ['roomy', 'Roomy']]} /></Row>
      <Row label="Chat width"><Seg value={prefs.width} onChange={(v) => setPref('width', v)} options={[['narrow', 'Narrow'], ['normal', 'Normal'], ['wide', 'Wide']]} /></Row>
      <Row label="Sidebar width"><Slide k="sidebarWidth" min={220} max={360} step={2} fmt={(v) => v + 'px'} /></Row>
      <Row label="Your messages"><Seg value={prefs.bubbleStyle} onChange={(v) => setPref('bubbleStyle', v)} options={[['auto', 'Theme'], ['filled', 'Filled'], ['outline', 'Outline'], ['none', 'Plain']]} /></Row>
    </>
  );
}

/* ---------- Motion & effects ---------- */
function Motion() {
  return (
    <>
      <Row label="Animations"><Tog k="motion" /></Row>
      <Show when={prefs.motion}>
        <Row label="Intensity"><Slide k="fxIntensity" min={0.5} max={2} step={0.1} fmt={(v) => v.toFixed(1) + '×'} /></Row>
        <h2>Effects</h2>
        <Row label="Messages slide in"><Tog k="fxMsg" /></Row>
        <Row label="Shimmer while thinking"><Tog k="fxShimmer" /></Row>
        <Row label="Sidebar hover slide"><Tog k="fxSlide" /></Row>
        <Row label="Click ripple"><Tog k="fxRipple" /></Row>
        <Row label="Cursor glow"><Tog k="fxGlow" /></Row>
        <Row label="Card tilt"><Tog k="fxTilt" /></Row>
        <Row label="Wallpaper parallax"><Tog k="fxParallax" /></Row>
        <Row label="Confetti when a task finishes"><Tog k="fxConfetti" /></Row>
        <Row label="Cursor trail"><Seg value={prefs.cursorTrail} onChange={(v) => setPref('cursorTrail', v)} options={[['off', 'Off'], ['sparkle', 'Sparkle'], ['dust', 'Dust'], ['neon', 'Neon']]} /></Row>
      </Show>
    </>
  );
}

/* ---------- Performance ---------- */
function Performance() {
  return (
    <>
      <Row label="Quality"><Seg value={prefs.quality} onChange={(v) => setPref('quality', v)} options={[['eco', 'Eco'], ['balanced', 'Balanced'], ['sharp', 'Sharp']]} /></Row>
      <Row label="Frame rate"><Seg value={prefs.fps} onChange={(v) => setPref('fps', v)} options={[[30, '30'], [60, '60'], [120, '120'], [0, 'Max']]} /></Row>
      <Row label="Pause when unfocused"><Tog k="pauseUnfocused" /></Row>
      <Row label="Always lightweight" note="No wallpaper motion, glass or effects"><Tog k="lightweight" /></Row>
      <Row label="Splash on start"><button class="btn" onClick={() => dispatchEvent(new Event('oc:splash'))}>Replay</button><Tog k="splash" /></Row>
      <div class="lk-foot"><button class="btn ghost" onClick={resetLooks}>Reset Looks to defaults</button></div>
    </>
  );
}

/* ---------- Secrets ---------- */
function Secrets() {
  const found = (id: string) => prefs.secretsFound.includes(id);
  return (
    <>
      <Row label="Secrets"><Tog k="secrets" /></Row>
      <div class="sec-count">{prefs.secretsFound.length} of {SECRETS.length} found</div>
      <For each={SECRETS}>{(s) => (
        <div class="sec" classList={{ got: found(s.id) }}>
          <span class="sec-i">{found(s.id) ? s.icon : '?'}</span>
          <div><b>{found(s.id) ? s.name : 'Locked'}</b><small>{s.hint}</small></div>
          <Show when={found(s.id)}><button class="btn" onClick={() => s.run()}>Play</button></Show>
        </div>
      )}</For>
    </>
  );
}

export function Looks(props: { tab: LooksTab; onClose: () => void }) {
  const [tab, setTab] = createSignal<LooksTab>(props.tab);
  createEffect(on(() => props.tab, (t) => { if (t) setTab(t as any); }, { defer: true }));
  const NAV: [LooksTab, string, () => JSX.Element][] = [
    ['interface', 'Interface', Icon.sliders], ['themes', 'Theme', Icon.palette], ['wallpapers', 'Wallpaper', Icon.image], ['glass', 'Glass', Icon.layers],
    ['icons', 'Icons', Icon.paw], ['fonts', 'Fonts', Icon.read], ['motion', 'Motion & effects', Icon.play],
    ['performance', 'Performance', Icon.bolt], ['secrets', 'Secrets', Icon.shield],
  ];
  const title = () => NAV.find((n) => n[0] === tab())?.[1];
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') props.onClose(); };
  onMount(() => addEventListener('keydown', onKey)); onCleanup(() => removeEventListener('keydown', onKey));
  return (
    <section class="looks">
      <nav class="lk-rail">
        <button class="s-back" onClick={props.onClose}><Icon.back /> Back</button>
        <h1>Looks</h1>
        <For each={NAV}>{([id, n, I]) => <button classList={{ on: tab() === id }} onClick={() => setTab(id)}><I /><span>{n}</span></button>}</For>
      </nav>
      <div class="lk-pane">
        <h3 class="lk-h">{title()}</h3>
        <Show when={tab() === 'interface'}><Interface /></Show>
        <Show when={tab() === 'themes'}><Themes /></Show>
        <Show when={tab() === 'wallpapers'}><Wallpapers /></Show>
        <Show when={tab() === 'glass'}><Glass /></Show>
        <Show when={tab() === 'icons'}><Icons /></Show>
        <Show when={tab() === 'fonts'}><Fonts /></Show>
        <Show when={tab() === 'motion'}><Motion /></Show>
        <Show when={tab() === 'performance'}><Performance /></Show>
        <Show when={tab() === 'secrets'}><Secrets /></Show>
      </div>
    </section>
  );
}
