import { Dynamic } from 'solid-js/web';
﻿import { createEffect, untrack, createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { ArtifactsButton } from './Artifact';
import { ask } from './dialog';
import { Queue, ContextMeter, PinnedTodos } from './AgentBits';
import { Picker, type Item } from './Picker';
import { Zap, ChevronRight, RotateCcw, Mic, ImagePlus } from 'lucide-solid';
import { state, send, stop, currentModel, pickModel, loadModels, agentNow, pickAgent, teamNote } from './store';
import { COMMANDS, parse, type Cmd } from './commands';
import { cmdIcon } from './cmdIcons';
import { setPref } from './prefs';
import { Activity } from './Activity';
import { Icon } from './icons';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { baseName } from './api';
import { prefs } from './prefs';
import { isImage, openLightbox, preview } from './ui';

const hue = (t: string) => [...t].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

const EFFORT_NAME: Record<string, string> = { none: 'Off', minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' };
const EFFORT_ORDER = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
function EffortSlider() {
  const [open, setOpen] = createSignal(false);
  const cur = () => currentModel();
  const steps = createMemo(() => {
    const c = cur(); const m = c && state.models.find((x) => x.id === c.id && x.providerID === c.providerID);
    const v = (m?.variants || []).map((x) => x.id);
    return v.sort((a, b) => (EFFORT_ORDER.indexOf(a) + 99) % 99 - (EFFORT_ORDER.indexOf(b) + 99) % 99);
  });
  const all = () => ['', ...steps()];
  const idx = () => Math.max(0, all().indexOf(cur()?.variant || ''));
  const name = (v: string) => (v ? EFFORT_NAME[v] || v[0].toUpperCase() + v.slice(1) : 'Default');
  const set = (i: number) => { const c = cur(); if (!c) return; const v = all()[Math.max(0, Math.min(all().length - 1, i))]; pickModel({ id: c.id, providerID: c.providerID, ...(v ? { variant: v } : {}) }); };
  let track!: HTMLDivElement;
  const drag = (e: PointerEvent) => {
    const r = track.getBoundingClientRect();
    const go = (x: number) => set(Math.round(((x - r.left) / r.width) * (all().length - 1)));
    go(e.clientX);
    const mv = (ev: PointerEvent) => go(ev.clientX);
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  };
  const modelName = () => { const c = cur(); return c ? cleanName(state.models.find((x) => x.id === c.id && x.providerID === c.providerID)?.name || c.id) : ''; };
  const pct = () => (all().length > 1 ? (idx() / (all().length - 1)) * 100 : 0);
  return (
    <Show when={steps().length}>
      <div class="picker effort">
        <button class="chip effort-chip" onClick={() => setOpen(!open())} title="Thinking effort">
          <span class="eff-bars">{[0, 1, 2, 3].map((i) => <i classList={{ on: pct() >= i * 33 - 1 && idx() > 0 }} />)}</span>{name(all()[idx()])}
        </button>
        <Show when={open()}>
          <div class="eff-pop" data-lv={Math.round(pct() / 100 * 4)} style={{ '--t': String(pct() / 100) }} onKeyDown={(e) => { if (e.key === 'ArrowRight') set(idx() + 1); if (e.key === 'ArrowLeft') set(idx() - 1); if (e.key === 'Escape') setOpen(false); }} tabindex="0" ref={(el) => setTimeout(() => el.focus())} onFocusOut={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false); }}>
            <div class="eff-top">
              <span class="eff-side"><Zap size={15} /></span>
              <div class="eff-mid">
                <b class="eff-name">{name(all()[idx()])}</b>
                <button class="eff-model" onClick={() => { setOpen(false); dispatchEvent(new CustomEvent('oc:model')); }}>{modelName()}<ChevronRight size={13} /></button>
              </div>
              <button class="eff-side eff-reset" title="Reset to default" onClick={() => set(0)}><RotateCcw size={15} /></button>
            </div>
            <div class="eff-track" ref={track} onPointerDown={drag}>
              <div class="eff-fill" style={{ width: `calc(${pct()}% * (100% - 34px) / 100% + 34px)` }} />
              <For each={all()}>{(_, i) => <span class="eff-tick" classList={{ on: i() <= idx() }} style={{ left: `calc(17px + ${(i() / Math.max(1, all().length - 1))} * (100% - 34px))` }} />}</For>
              <div class="eff-thumb" style={{ left: `calc(17px + ${pct() / 100} * (100% - 34px))` }} />
            </div>
          </div>
        </Show>
      </div>
    </Show>
  );
}

function ModelPicker() {
  const [open, setOpen] = createSignal(false);
  const cur = () => currentModel();
  const label = () => { const c = cur(); return c ? cleanName(state.models.find((m) => m.id === c.id && m.providerID === c.providerID)?.name || c.id) : 'Model'; };
  const items = createMemo((): Item[] => state.models.map((m) => ({
    id: `${m.providerID}/${m.id}`, label: cleanName(m.name), group: provName(m.providerID), hint: m.limit?.context ? m.limit.context >= 1e6 ? +(m.limit.context / 1e6).toFixed(2) + 'M' : Math.round(m.limit.context / 1000) + 'k' : undefined, lead: () => <ProvIcon p={m.providerID} m={m.id} />,
  })));
  let chipEl!: HTMLButtonElement;
  const [down, setDown] = createSignal(false);
  const position = () => {
    const rect = chipEl.getBoundingClientRect();
    const below = innerHeight - rect.bottom;
    setDown(below >= rect.top);
    chipEl.parentElement?.style.setProperty('--picker-room', Math.max(70, Math.max(rect.top, below) - 70) + 'px');
  };
  const openIt = () => { if (!state.models.length) loadModels(1); position(); setOpen(true); };
  createEffect(() => {
    if (!open()) return;
    window.addEventListener('resize', position);
    onCleanup(() => window.removeEventListener('resize', position));
  });
  onMount(() => addEventListener('oc:model', openIt));
  onCleanup(() => removeEventListener('oc:model', openIt));
  return (
    <div class="picker">
      <button class="chip model-chip" ref={chipEl} aria-expanded={open()} aria-haspopup="listbox" title={cur() ? provName(cur()!.providerID) + " / " + cur()!.id : "Select model"} onClick={() => (open() ? setOpen(false) : openIt())}><Show when={cur()}>{(c) => <ProvIcon p={c().providerID} m={c().id} />}</Show>{label()}<Icon.down /></button>
      <Show when={open()}>
        <Picker class={(down() ? 'pk-down' : 'pk-up') + ' model-pk'} items={items()} value={cur() ? `${cur()!.providerID}/${cur()!.id}` : ''} recent="model" placeholder={`Search ${state.models.length} models`}
          empty={state.models.length ? 'No model matches' : 'Loading models…'}
          onPick={(id) => { const [p, ...r] = id.split('/'); pickModel({ providerID: p, id: r.join('/') }); setOpen(false); }} onClose={() => setOpen(false)} />
      </Show>
    </div>
  );
}

const PROV_IC: Record<string, string> = { freebuff: 'freebuff', opencode: 'opencode', qoder: 'qoder', openrouter: 'openrouter', anthropic: 'anthropic', openai: 'openai', google: 'google', gemini: 'google', deepseek: 'deepseek', unorouter: 'unorouter' };
/** the provider's own site icon, or its initial on a tile */
export function ProvIcon(props: { p: string; m?: string }) {
  const key = () => PROV_IC[props.p.replace(/[-_]live$/, '').toLowerCase()];
  return <Show when={key()} fallback={<span class="prov-ic fb">{provName(props.p)[0]}</span>}><img class="prov-ic" src={`/prov/${key()}.png`} alt="" /></Show>;
}
const PROV: Record<string, string> = { opencode: 'OpenCode', freebuff: 'Freebuff', qoder: 'Qoder', 'unorouter-live': 'UnoRouter', openrouter: 'OpenRouter', anthropic: 'Anthropic', openai: 'OpenAI', google: 'Google' };
const provName = (p: string) => PROV[p] || p.replace(/[-_]live$/, '').replace(/(^|[-_])(\w)/g, (_, a, b) => (a ? ' ' : '') + b.toUpperCase());
// the provider is already the group: drop "(Freebuff)" and a trailing "Free" from names
export const cleanName = (n: string) => n.replace(/\s*\((?:freebuff|free)\)\s*$/i, '').replace(/\s+free$/i, '').trim() || n;

export const PERM_MODES = [
  { id: 'manual', name: 'Manual', note: 'Review every request sent by the backend. The backend decides which actions require approval.', color: '#a1a1aa' },
  { id: 'edits', name: 'Accept edits', note: 'Approve edit requests and review command requests', color: '#5fb7ff' },
  { id: 'auto', name: 'Auto', note: 'Review requests that WestCode flags as risky', color: '#4fe0a8' },
  { id: 'bypass', name: 'Bypass', note: 'Approve all incoming requests. Use with care', color: '#ff5d6c' },
] as const;
type PermId = (typeof PERM_MODES)[number]['id'];

/** Bypass needs one clear yes the first time */
export async function setPerm(id: PermId) {
  if (id === 'bypass' && prefs.permMode !== 'bypass' && !localStorage.getItem('oc:bypass-ok')) {
    if (!await ask('Turn on Bypass?\n\nThe agent will run every command and edit every file without asking, including deleting files and pushing code. Only use this in a project you have backed up.')) return;
    localStorage.setItem('oc:bypass-ok', '1');
  }
  setPref('permMode', id);
}

function PermChip() {
  const [menu, setMenu] = createSignal(false);
  const cur = () => PERM_MODES.find((m) => m.id === prefs.permMode) || PERM_MODES[0];
  const items: Item[] = PERM_MODES.map((m, i) => ({ id: m.id, label: m.name, hint: String(i + 1), lead: () => <i class="pk-dot" style={{ '--c': m.color }} /> }));
  return (
    <div class="picker">
      <button class="chip perm" style={{ '--c': cur().color }} title={`${cur().note} (Shift+Tab to change)`} onClick={() => setMenu(!menu())}>
        <i class="perm-dot" />{cur().name}
      </button>
      <Show when={menu()}>
        <Picker class="pk-up" items={items} value={prefs.permMode} search={false} onPick={(id) => { setMenu(false); setPerm(id as PermId); }} onClose={() => setMenu(false)} />
      </Show>
    </div>
  );
}

// Drafts stay in memory and never cross project boundaries.
type Draft = { text: string; files: string[] };
const drafts = new Map<string, Draft>();
function saveDraft(key: string, value: Draft) {
  drafts.delete(key);
  if (value.text || value.files.length) drafts.set(key, value);
  if (drafts.size > 64) drafts.delete(drafts.keys().next().value!);
}
export function Composer() {
  const [text, setText] = createSignal('');
  const [files, setFiles] = createSignal<string[]>([]);
  const [drop, setDrop] = createSignal(false);
  const [note, setNote] = createSignal<string | null>(null);
  const [pick, setPick] = createSignal(0);
  const [slashAll, setSlashAll] = createSignal(false);
  // @file mentions: the word being typed after "@", and the files that match it
  const [at, setAt] = createSignal<string | null>(null);
  const [found, setFound] = createSignal<string[]>([]);
  let seek = 0;
  const watchAt = () => {
    const before = ta.value.slice(0, ta.selectionStart);
    const m = /(?:^|\s)@([^\s@]*)$/.exec(before);
    ++seek;
    if (!m || !root()) { setAt(null); return; }
    setAt(m[1]);
    const n = seek;
    setTimeout(async () => { if (n !== seek) return; const r = await invoke<string[]>('list_files', { root: root(), q: m[1] }).catch(() => []); if (n === seek) setFound(r); }, 90);
  };
  const mention = (rel: string) => {
    const pos = ta.selectionStart, before = ta.value.slice(0, pos), after = ta.value.slice(pos);
    const start = before.lastIndexOf('@');
    put(before.slice(0, start) + '@' + rel + ' ' + after);
    add([root().replace(/[\\/]$/, '') + '/' + rel]);
    setAt(null);
  };
  const [thumbMap, setThumbMap] = createSignal<Record<string, string>>({});
  const thumbs = { get: (p: string) => thumbMap()[p], set: (p: string, v: string) => setThumbMap((m) => ({ ...m, [p]: v })) };
  let ta!: HTMLTextAreaElement;
  const live = () => (state.active ? state.live[state.active] : undefined);
  const fit = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 280) + 'px'; };
  const root = () => state.sessions.find(x => x.id === state.active)?.location?.directory || state.project || state.sessions[0]?.location?.directory || '';
  const draftKey = () => state.active || 'new:' + state.project;
  let current = '';
  const stash = () => { if (current) saveDraft(current, { text: text(), files: files() }); };
  createEffect(() => {
    const key = draftKey();
    untrack(() => {
      if (key === current) return;
      stash();
      current = key;
      const d = drafts.get(key);
      setText(d?.text || ''); setFiles(d?.files || []); setThumbMap({});
      ++seek; setAt(null); setFound([]);
      queueMicrotask(fit);
    });
  });
  const add = (paths: string[]) => {
    setFiles((l) => [...l, ...paths.filter((p) => !l.includes(p))].slice(0, 10));
    for (const p of paths) if (isImage(p) && !thumbs.get(p)) preview(p).then((r) => r.data && thumbs.set(p, r.data)).catch(() => {});
  };
  const [listening, setListening] = createSignal(false);
  // browser speech recognition when the WebView has it, otherwise Windows voice typing into the box
  const voice = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    ta.focus();
    if (SR && !listening()) {
      try {
        const r = new SR(); r.interimResults = false; r.continuous = false; r.lang = navigator.language;
        r.onresult = (e: any) => { const t = Array.from(e.results).map((x: any) => x[0].transcript).join(' '); put((text() ? text() + ' ' : '') + t); };
        r.onerror = () => { setListening(false); invoke('voice_typing'); };
        r.onend = () => setListening(false);
        setListening(true); r.start(); return;
      } catch { setListening(false); }
    }
    invoke('voice_typing');
  };
  const MEDIA = /\.(png|jpe?g|jfif|gif|webp|avif|bmp|tiff?|svg|ico|heic|heif|apng|mp4|mov|webm|mkv|avi|m4v|wmv|flv|mpe?g|3gp|ogv)$/i;
  const attachImages = async () => {
    const all = await invoke<string[]>('pick_files', { start: state.project || null, media: true });
    const ok = all.filter((p) => MEDIA.test(p));
    if (all.length > ok.length) say('Only images, GIFs and videos can be attached here.');
    add(ok); ta.focus();
  };
  const attach = async () => { add(await invoke<string[]>('pick_files', { start: state.project || null })); ta.focus(); };
  const say = (t: string) => { setNote(t); setTimeout(() => setNote((n) => (n === t ? null : n)), 2600); };
  const put = (t: string) => { setText(t); ta.value = t; ta.focus(); ta.setSelectionRange(t.length, t.length); queueMicrotask(fit); };

  // the slash menu: shown while the text is "/word" with no space yet
  const matches = createMemo((): Cmd[] => {
    const t = text();
    if (slashAll() && t === '') return COMMANDS;
    const m = /^\/([a-z]*)$/i.exec(t);
    return m ? COMMANDS.filter((c) => c.n.startsWith(m[1].toLowerCase())) : [];
  });
  const fill = (c: Cmd) => { setSlashAll(false); put('/' + c.n + (c.a ? ' ' : '')); if (!c.a) go(); };

  // a pasted image is saved to a temp file by the shell, then attached like any file
  const onPaste = async (e: ClipboardEvent) => {
    const imgs = [...(e.clipboardData?.items || [])].filter((i) => i.kind === 'file' && i.type.startsWith('image/'));
    if (!imgs.length) return;
    e.preventDefault();
    for (const it of imgs) {
      const blob = it.getAsFile();
      if (!blob) continue;
      const b64 = await new Promise<string>((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.readAsDataURL(blob); });
      try { const p = await invoke<string>('save_paste', { data: b64, ext: it.type.split('/')[1] || 'png' }); thumbs.set(p, `data:${it.type};base64,${b64}`); add([p]); } catch (err) { say(String(err)); }
    }
  };
  const go = () => {
    const t = text();
    const c = parse(t);
    if (c?.cmd.local) {
      const r = c.cmd.local(c.rest);
      put('');
      if (typeof r === 'string') say(r);
      return;
    }
    if (!t.trim() && !files().length) return;
    // while the agent works, the message waits in its queue and goes in next
    if (live()) say('Queued: it goes in when the current step is done');
    const f = files();
    let opts = {};
    let body = t;
    if (c?.cmd.wrap) {
      if (!c.rest && !c.cmd.bare) { say(`/${c.cmd.n} needs ${c.cmd.a || 'some text'}`); return; }
      body = c.cmd.wrap(c.rest);
      opts = { display: t.trim(), seat: c.cmd.seat };
    }
    setText('');
    setFiles([]);
    queueMicrotask(fit);
    const origin = current;
    drafts.delete(origin);
    send(body, f, { ...opts, onFailure: sid => {
      const key = sid || origin;
      const event = new CustomEvent('oc:draft-restored', { cancelable: true, detail: { key, text: t, files: f } });
      if (dispatchEvent(event)) {
        const d = drafts.get(key);
        saveDraft(key, { text: [t, d?.text].filter(Boolean).join('\n'), files: [...new Set([...f, ...(d?.files || [])])] });
      }
    }});
  };
  const onKey = (e: KeyboardEvent) => {
    const list = matches();
    if (list.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setPick((pick() + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length); return; }
      if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) { e.preventDefault(); fill(list[Math.min(pick(), list.length - 1)]); return; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setSlashAll(false); put(''); return; }
    }
    if (e.key === 'Tab' && e.shiftKey) {
      e.preventDefault();
      const i = PERM_MODES.findIndex((m) => m.id === prefs.permMode);
      const next = PERM_MODES[(i + 1) % PERM_MODES.length];
      setPerm(next.id); say(`Permissions: ${(PERM_MODES.find((m) => m.id === prefs.permMode) || next).name}`);
      return;
    }
    if (e.key !== 'Enter' || e.isComposing || e.shiftKey) return;
    if ((prefs.sendKey === 'enter') !== e.ctrlKey) { e.preventDefault(); go(); }
  };
  const onEsc = (e: KeyboardEvent) => { if (e.key === 'Escape' && live()) { e.preventDefault(); stop(); } };
  const onSwarm = (e: Event) => say(String((e as CustomEvent).detail || ''));
  const onSlash = () => { setSlashAll(true); put(''); setPick(0); };
  const onPerm = (e: Event) => setPerm((e as CustomEvent).detail);
  const onAttach = (e: Event) => { const d = (e as CustomEvent).detail || {}; add(d.paths || []); if (d.text) put((text().trim() ? text().trimEnd() + ' ' : '') + d.text); };
  // reply widgets drop text into the composer
  const onInsert = (e: Event) => { const d = (e as CustomEvent).detail; if (d && typeof d === 'object') { put(String(d.text || '')); return; } const t = String(d || ''); put((text().trim() ? text().trimEnd() + ' ' : '') + t); };
  // files dragged in from Explorer arrive as paths through the webview
  let disposed = false;
  const restore = (e: Event) => {
    const d = (e as CustomEvent<Draft & { key: string }>).detail;
    if (current !== d.key) return;
    e.preventDefault();
    setText([d.text, text()].filter(Boolean).join('\n'));
    add(d.files);
    queueMicrotask(fit);
  };
  let unDrop: (() => void) | undefined;
  onMount(() => {
    addEventListener('oc:draft-restored', restore);
    document.addEventListener('keydown', onEsc); ta.focus();
    addEventListener('oc:slash', onSlash); addEventListener('oc:perm', onPerm); addEventListener('oc:insert', onInsert); addEventListener('oc:note', onSwarm); addEventListener('oc:attach', onAttach);
    getCurrentWebview().onDragDropEvent((e) => {
      const t = e.payload.type;
      if (t === 'enter' || t === 'over') setDrop(true);
      else if (t === 'leave') setDrop(false);
      else if (t === 'drop') { setDrop(false); add(e.payload.paths); ta.focus(); }
    }).then((u) => { if (disposed) u(); else unDrop = u; });
  });
  onCleanup(() => {
    disposed = true; ++seek; stash(); removeEventListener('oc:draft-restored', restore);
    document.removeEventListener('keydown', onEsc); unDrop?.();
    removeEventListener('oc:slash', onSlash); removeEventListener('oc:perm', onPerm); removeEventListener('oc:insert', onInsert); removeEventListener('oc:note', onSwarm); removeEventListener('oc:attach', onAttach);
  });
  const mode = () => agentNow();

  return (
    <div class="composer-wrap">
      <Show when={state.active}><Activity sid={state.active!} /></Show>
      <Show when={note() || teamNote()}><div class="cnote">{note() || teamNote()}</div></Show>
      <Show when={at() !== null}>
        <Picker class="mention" search={false} items={found().map((f) => ({ id: f, label: f.split('/').pop()!, sub: f, lead: () => <span class="pk-file"><Icon.file /></span> }))}
          empty={at() ? 'No file matches' : 'Type to find a file'} onPick={mention} onClose={() => setAt(null)} />
      </Show>
      <Show when={matches().length}>
        <div class="slash" role="listbox">
          <For each={matches()}>{(c, i) => (
            <button role="option" aria-selected={i() === pick()} classList={{ on: i() === pick() }} onMouseEnter={() => setPick(i())} onMouseDown={(e) => { e.preventDefault(); fill(c); }}>
              <span class="sl-ic"><Dynamic component={cmdIcon(c.n)} size={15} /></span><b class="sl-n">{c.n[0].toUpperCase() + c.n.slice(1)}</b><span class="sl-d">{c.d}</span><Show when={c.a}><code class="sl-a">{c.a}</code></Show>
            </button>
          )}</For>
        </div>
      </Show>
      <PinnedTodos />
      <Queue />
      <div class="composer" classList={{ drop: drop() }}>
        <Show when={files().length}>
          <div class="files">
            <For each={files()}>{(f) => (
              <span class="file" classList={{ 'file-img': !!thumbs.get(f) }} title={f}>
                <Show when={thumbs.get(f)} fallback={<Icon.file />}>{(src) => <img src={src()} alt="" role="button" title="Preview" onClick={() => openLightbox([{ path: f, src: src() }])} />}</Show>
                {baseName(f)}
                <button aria-label={`Remove ${baseName(f)}`} onClick={() => setFiles((l) => l.filter((x) => x !== f))}><Icon.close /></button>
              </span>
            )}</For>
          </div>
        </Show>
        <textarea ref={ta} rows={1} placeholder={mode() === 'chat' ? 'Message WestCode…' : state.active ? 'Reply…' : 'Describe a task, @ a file or / for commands'} value={text()}
          onInput={(e) => { dispatchEvent(new Event('oc:typing')); setText(e.currentTarget.value); setPick(0); if (e.currentTarget.value) setSlashAll(false); fit(); watchAt(); }} onClick={watchAt} onKeyDown={onKey} onPaste={onPaste} />
        <div class="composer-bar">
          <ArtifactsButton /><button class="tb-btn clip" aria-label="Attach files" title="Attach files" onClick={attach}><Icon.clip /></button><button class="tb-btn clip" aria-label="Attach images or videos" title="Attach images, GIFs or videos" onClick={attachImages}><ImagePlus size={16} /></button><button class="tb-btn clip" classList={{ on: listening() }} aria-label="Voice input" title="Voice input (Windows voice typing, Win+H)" onClick={voice}><Mic size={16} /></button>
          <Show when={mode() !== 'chat'}><PermChip /></Show>
          <Show when={mode() === 'plan'}><button class="chip planchip" title="Plan mode: read-only. Click to go back to Code" onClick={() => pickAgent('build')}>Plan</button></Show>
          <div class="spacer" />
          <Show when={prefs.team}><span class="chip team" title="Agent Team picks the model for each message">Team</span></Show>
          <ContextMeter />
          <ModelPicker />
          <EffortSlider />
          <Show when={live()} fallback={
            <button class="send" disabled={!text().trim() && !files().length} aria-label="Send" onClick={go}><Icon.up /></button>
          }>
            <button class="send stop" aria-label="Stop" onClick={() => stop()}><Icon.stop /></button>
          </Show>
        </div>
      </div>
    </div>
  );
}
