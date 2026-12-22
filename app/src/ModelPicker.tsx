// Which model you are talking to, who runs it and how hard it thinks: always on screen, changed in one place.
import { createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show } from 'solid-js';
import { Search, Star, Check, ChevronDown, Image, Users } from 'lucide-solid';
import { state, currentModel, pickModel, loadModels, teamPick } from './store';
import type { Model } from './api';
import { prefs, setPref } from './prefs';
import { effortName, effortsOf, kilo, modelOf } from './harness';

const PROV_IC: Record<string, string> = { freebuff: 'freebuff', opencode: 'opencode', qoder: 'qoder', openrouter: 'openrouter', anthropic: 'anthropic', openai: 'openai', google: 'google', gemini: 'google', deepseek: 'deepseek', unorouter: 'unorouter',
  mistral: 'mistral.ai', groq: 'groq.com', xai: 'x.ai', cerebras: 'cerebras.ai', cohere: 'cohere.com', togetherai: 'together.ai', together: 'together.ai', fireworks: 'fireworks.ai', 'fireworks-ai': 'fireworks.ai', deepinfra: 'deepinfra.com', perplexity: 'perplexity.ai', huggingface: 'huggingface.co', nvidia: 'build.nvidia.com', ollama: 'ollama.com', 'github-copilot': 'github.com', 'github-models': 'github.com', vercel: 'vercel.com', zai: 'z.ai', zhipuai: 'z.ai', moonshotai: 'moonshot.ai', moonshot: 'moonshot.ai', minimax: 'minimax.io', alibaba: 'alibabacloud.com', chutes: 'chutes.ai', novita: 'novita.ai', 'novita-ai': 'novita.ai', nebius: 'nebius.com', sambanova: 'sambanova.ai', siliconflow: 'siliconflow.com', baseten: 'baseten.co', venice: 'venice.ai', poe: 'poe.com', requesty: 'requesty.ai', 'nano-gpt': 'nano-gpt.com', inception: 'inceptionlabs.ai', 'cloudflare-workers-ai': 'workers.cloudflare.com', cursor: 'cursor', workbuddy: 'workbuddy' };
const PROV: Record<string, string> = { opencode: 'OpenCode', freebuff: 'Freebuff', qoder: 'Qoder', 'unorouter-live': 'UnoRouter', openrouter: 'OpenRouter', anthropic: 'Anthropic', openai: 'OpenAI', google: 'Google' };
export const provName = (p: string) => PROV[p] || p.replace(/[-_]live$/, '').replace(/(^|[-_])(\w)/g, (_, a, b) => (a ? ' ' : '') + b.toUpperCase());
/** the provider's own logo, or nothing: never a stand-in */
export function ProvIcon(props: { p: string; m?: string }) {
  const key = () => PROV_IC[props.p.replace(/[-_]live$/, '').toLowerCase()];
  return <Show when={key()}><img class="prov-ic" src={`/prov/${key()}.png`} alt="" /></Show>;
}
// the provider is always shown next to the name, so "(Freebuff)" and "Free" are not repeated in it
export const cleanName = (n: string) => n.replace(/\s*\((?:freebuff|free)\)\s*$/i, '').replace(/\s+free$/i, '').trim() || n;

const keyOf = (m: { providerID: string; id: string }) => `${m.providerID}/${m.id}`;
const saved = (k: string): string[] => { try { return JSON.parse(localStorage.getItem(k) || '[]'); } catch { return []; } };
const [stars, setStars] = createSignal(saved('oc:model-stars'));
const star = (k: string) => { setStars((l) => (l.includes(k) ? l.filter((x) => x !== k) : [k, ...l])); localStorage.setItem('oc:model-stars', JSON.stringify(stars())); };

const facts = (m: Model) => {
  const c = m.cost?.[0];
  const price = c && (c.input || c.output) ? `$${+c.input.toFixed(2)} in, $${+c.output.toFixed(2)} out per 1M` : /\bfree\b/i.test(m.name) || /[:-]free$/i.test(m.id) ? 'Free' : '';
  return [m.limit?.context ? kilo(m.limit.context) + ' context' : '', price].filter(Boolean).join(' · ');
};

export function ModelPicker() {
  const [open, setOpen] = createSignal(false);
  const [q, setQ] = createSignal('');
  const [prov, setProv] = createSignal('');
  const [at, setAt] = createSignal(0);
  const [below, setBelow] = createSignal(false);
  let chip!: HTMLButtonElement, box: HTMLDivElement | undefined, list: HTMLDivElement | undefined;
  const cur = () => currentModel();
  const info = () => modelOf(cur());
  const name = () => { const c = cur(); return c ? cleanName(info()?.name || c.id) : 'Choose a model'; };
  const levels = () => effortsOf(info());
  const effort = () => (prefs.autoEffort && levels().includes('low') ? 'Auto' : effortName(cur()?.variant));
  const route = () => (prefs.team ? (state.active && teamPick[state.active]) || 'Team' : '');

  const providers = createMemo(() => [...new Set(state.models.map((m) => m.providerID))]);
  type Row = { m: Model; k: string; group: string };
  const rows = createMemo((): Row[] => {
    const words = q().toLowerCase().split(/\s+/).filter(Boolean);
    const all = state.models.filter((m) => (!prov() || m.providerID === prov()) && words.every((w) => `${m.name} ${m.id} ${provName(m.providerID)}`.toLowerCase().includes(w)))
      .map((m) => ({ m, k: keyOf(m), group: provName(m.providerID) }));
    if (words.length || prov()) return all;
    const top = (ks: string[], group: string) => ks.map((k) => all.find((r) => r.k === k)).filter(Boolean).map((r) => ({ ...r!, group }));
    const fav = top(stars(), 'Favourites');
    const rec = top(saved('oc:recent:model').filter((k) => !stars().includes(k)).slice(0, 4), 'Recent');
    // providers stay together even when the engine lists them mixed
    const by = providers().flatMap((p) => all.filter((r) => r.m.providerID === p));
    return [...fav, ...rec, ...by];
  });
  createEffect(on([q, prov], () => setAt(0), { defer: true }));

  // open towards the roomier side and never taller than it
  const [room, setRoom] = createSignal(520);
  const place = () => { const r = chip.getBoundingClientRect(); const up = r.top - 60, down = innerHeight - r.bottom - 20; setBelow(down >= 440 || down > up); setRoom(Math.min(520, Math.max(up, down))); };
  const show = () => {
    loadModels(1); // shows what it has, adds what came since
    setQ(''); setProv(''); place(); setOpen(true);
    const i = rows().findIndex((r) => cur() && r.k === keyOf(cur()!)); setAt(Math.max(0, i));
    queueMicrotask(() => { const e = list?.querySelector<HTMLElement>('[data-at="true"]'); if (e && list) list.scrollTop = e.offsetTop - list.offsetTop - list.clientHeight / 2; });
  };
  const hide = () => { setOpen(false); chip.focus(); };
  const choose = (r?: Row) => {
    if (!r) return;
    localStorage.setItem('oc:recent:model', JSON.stringify([r.k, ...saved('oc:recent:model').filter((x) => x !== r.k)].slice(0, 6)));
    const v = cur()?.variant; // the effort you set follows you when the next model has it too
    pickModel({ providerID: r.m.providerID, id: r.m.id, ...(v && effortsOf(r.m).includes(v) ? { variant: v } : {}) });
  };
  const setEffort = (v: string) => {
    const c = cur(); if (!c) return;
    setPref('autoEffort', v === 'auto');
    pickModel({ providerID: c.providerID, id: c.id, ...(v && v !== 'auto' ? { variant: v } : {}) });
  };
  const key = (e: KeyboardEvent) => {
    const n = rows().length;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hide(); }
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n) {
      e.preventDefault(); setAt((at() + (e.key === 'ArrowDown' ? 1 : n - 1)) % n);
      list?.querySelector('[data-at="true"]')?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && (e.target as Element).tagName === 'INPUT') { e.preventDefault(); choose(rows()[at()]); hide(); }
  };
  const outside = (e: MouseEvent) => { const t = e.target as Node; if (open() && !box?.contains(t) && !chip.contains(t)) setOpen(false); };
  onMount(() => { addEventListener('oc:model', show); document.addEventListener('mousedown', outside); });
  onCleanup(() => { removeEventListener('oc:model', show); document.removeEventListener('mousedown', outside); });

  return (
    <div class="mp-wrap">
      <button ref={chip} class="chip mp-chip model-chip" aria-haspopup="dialog" aria-expanded={open()} onClick={() => (open() ? setOpen(false) : show())}
        title={cur() ? `${info()?.name || cur()!.id}\nProvider: ${provName(cur()!.providerID)}\nThinking: ${levels().length ? effort() : 'set by the model'}${prefs.team ? '\nAgent Team picks the model for each message' : ''}` : 'Choose a model'}>
        <Show when={cur()}>{(c) => <ProvIcon p={c().providerID} m={c().id} />}</Show>
        <b>{name()}</b>
        <Show when={cur()}><span class="mp-p">{provName(cur()!.providerID)}</span></Show>
        <Show when={levels().length}><span class="mp-e">{effort()}</span></Show>
        <Show when={route()}><span class="mp-e"><Users size={12} />{route()}</span></Show>
        <ChevronDown size={13} />
      </button>
      <Show when={open()}>
        <div class="mp pop" classList={{ below: below() }} style={{ "max-height": `${room()}px` }} ref={box} role="dialog" aria-label="Choose a model" onKeyDown={key}>
          <label class="mp-q"><Search size={15} /><input ref={(el) => queueMicrotask(() => el.focus())} placeholder={`Search ${state.models.length} models`} value={q()} onInput={(e) => setQ(e.currentTarget.value)} /></label>
          <Show when={providers().length > 1}>
            <div class="mp-provs" role="tablist" aria-label="Provider">
              <button role="tab" aria-selected={!prov()} classList={{ on: !prov() }} onClick={() => setProv('')}>All</button>
              <For each={providers()}>{(p) => <button role="tab" aria-selected={prov() === p} classList={{ on: prov() === p }} onClick={() => setProv(prov() === p ? '' : p)}><ProvIcon p={p} />{provName(p)}</button>}</For>
            </div>
          </Show>
          <div class="mp-list" ref={list} role="listbox" aria-label="Models">
            <For each={rows()} fallback={<p class="mp-none">{state.models.length ? 'No model matches' : 'Loading models…'}</p>}>{(r, i) => (
              <>
                <Show when={r.group !== rows()[i() - 1]?.group}><h5>{r.group}</h5></Show>
                <div class="mp-row" role="option" aria-selected={!!cur() && r.k === keyOf(cur()!)} data-at={i() === at()} onMouseMove={() => setAt(i())} onClick={() => choose(r)}>
                  <ProvIcon p={r.m.providerID} m={r.m.id} />
                  <span class="mp-t"><b>{cleanName(r.m.name)}</b><small>{[r.group !== provName(r.m.providerID) ? provName(r.m.providerID) : '', facts(r.m)].filter(Boolean).join(' · ')}</small></span>
                  <Show when={r.m.capabilities?.input?.includes('image')}><Image size={13} class="mp-cap" aria-label="Reads images" /></Show>
                  <Show when={cur() && r.k === keyOf(cur()!)}><Check size={15} /></Show>
                  <button class="mp-star" classList={{ on: stars().includes(r.k) }} aria-label={stars().includes(r.k) ? 'Remove from favourites' : 'Add to favourites'} onClick={(e) => { e.stopPropagation(); star(r.k); }}><Star size={14} /></button>
                </div>
              </>
            )}</For>
          </div>
          <div class="mp-foot">
            <div class="mp-now"><span>Thinking</span><small>{!levels().length ? `${name()} has no levels to choose` : prefs.autoEffort ? 'Low for short questions, default for the rest' : cur()?.variant && cur()!.variant !== 'default' ? 'Used for every message' : 'The model’s own setting'}</small></div>
            <Show when={levels().length}>
              <div class="mp-lv" role="radiogroup" aria-label="Thinking effort">
                <For each={[...(levels().includes('low') ? ['auto'] : []), '', ...levels()]}>{(v) => {
                  const on = () => (v === 'auto' ? prefs.autoEffort : !prefs.autoEffort && ((cur()?.variant === 'default' ? '' : cur()?.variant) || '') === v);
                  return <button role="radio" aria-checked={on()} classList={{ on: on() }} onClick={() => setEffort(v)}>{v === 'auto' ? 'Auto' : effortName(v)}</button>;
                }}</For>
              </div>
            </Show>
            <Show when={prefs.team}><div class="mp-team"><Users size={14} /><span>Agent Team picks the model for each message.</span><button onClick={() => setPref('team', false)}>Turn off</button></div></Show>
          </div>
        </div>
      </Show>
    </div>
  );
}
