// One picker for everything: search, groups, recent picks, keyboard, previews.
import { createMemo, createSignal, For, JSX, onCleanup, onMount, Show } from 'solid-js';
import { Icon } from './icons';

export type Item = { id: string; label: string; sub?: string; group?: string; hint?: string; style?: JSX.CSSProperties; lead?: () => JSX.Element };

const recentOf = (k?: string): string[] => { if (!k) return []; try { return JSON.parse(localStorage.getItem('oc:recent:' + k) || '[]'); } catch { return []; } };
const remember = (k: string | undefined, id: string) => { if (k) localStorage.setItem('oc:recent:' + k, JSON.stringify([id, ...recentOf(k).filter((x) => x !== id)].slice(0, 4))); };

export function Picker(props: {
  items: Item[]; value?: string; onPick: (id: string) => void; onClose: () => void;
  placeholder?: string; search?: boolean; class?: string; recent?: string; empty?: string; query?: string;
}) {
  const [q, setQ] = createSignal('');
  const [at, setAt] = createSignal(0);
  let box!: HTMLDivElement, list!: HTMLDivElement;
  const term = () => (props.query ?? q()).toLowerCase().trim();
  // matches, with "Recent" on top when not searching
  const rows = createMemo(() => {
    const t = term();
    const hit = (i: Item) => !t || `${i.label} ${i.sub || ''} ${i.group || ''}`.toLowerCase().includes(t);
    const items = props.items.filter(hit);
    if (t || !props.recent) return items;
    const rec = recentOf(props.recent).map((id) => props.items.find((i) => i.id === id)).filter(Boolean) as Item[];
    return rec.length > 1 ? [...rec.map((i) => ({ ...i, group: 'Recent' })), ...items] : items;
  });
  const choose = (i?: Item) => { if (!i) return; remember(props.recent, i.id); props.onPick(i.id); };
  const move = (d: number) => {
    const n = rows().length; if (!n) return;
    setAt((at() + d + n) % n);
    list?.querySelector<HTMLElement>(`[data-i="${at()}"]`)?.scrollIntoView({ block: 'nearest' });
  };
  const key = (e: KeyboardEvent) => {
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (e.key === 'ArrowDown') { stop(); move(1); }
    else if (e.key === 'ArrowUp') { stop(); move(-1); }
    else if ((e.key === 'Enter' || e.key === 'Tab') && rows().length) { stop(); choose(rows()[at()]); }
    else if (e.key === 'Escape') { stop(); props.onClose(); }
  };
  const down = (e: MouseEvent) => { const t = e.target as Element; if (!box.contains(t) && !(box.parentElement?.contains(t) && t.closest?.('[data-pop-toggle]'))) props.onClose(); };
  onMount(() => {
    document.addEventListener('mousedown', down);
    if (props.search === false) document.addEventListener('keydown', key, true);
    const i = rows().findIndex((r) => r.id === props.value && r.group !== 'Recent'); if (i > 0) setAt(i);
  });
  onCleanup(() => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key, true); });
  return (
    <div class={'pk ' + (props.class || '')} ref={box} role="listbox">
      <Show when={props.search !== false}>
        <label class="pk-q"><Icon.search /><input placeholder={props.placeholder || 'Search'} value={q()} onInput={(e) => { setQ(e.currentTarget.value); setAt(0); }} onKeyDown={key} ref={(el) => queueMicrotask(() => el.focus())} /></label>
      </Show>
      <div class="pk-l" ref={list}>
        <For each={rows()} fallback={<div class="pk-empty">{props.empty || 'Nothing matches'}</div>}>{(i, n) => (
          <>
            <Show when={i.group && i.group !== rows()[n() - 1]?.group}><div class="pk-g">{i.group}</div></Show>
            <button class="pk-i" data-i={n()} role="option" aria-selected={n() === at()} classList={{ at: n() === at(), on: i.id === props.value && i.group !== 'Recent' }}
              onMouseMove={() => setAt(n())} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(i)}>
              <Show when={i.lead}>{i.lead!()}</Show>
              <span class="pk-t"><b style={i.style}>{i.label}</b><Show when={i.sub}><small>{i.sub}</small></Show></span>
              <Show when={i.hint}><kbd>{i.hint}</kbd></Show>
              <Show when={i.id === props.value && i.group !== 'Recent'}><Icon.check /></Show>
            </button>
          </>
        )}</For>
      </div>
      <Show when={props.search !== false}><div class="pk-foot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>Enter</kbd> pick</span><span><kbd>Esc</kbd> close</span></div></Show>
    </div>
  );
}

/** a value shown as a button that opens a Picker */
export function PickerSelect(props: { value: string; items: Item[]; onChange: (id: string) => void; placeholder?: string; recent?: string; up?: boolean }) {
  const [open, setOpen] = createSignal(false);
  const cur = () => props.items.find((i) => i.id === props.value);
  return (
    <div class="pk-sel">
      <button class="pk-btn" onClick={() => setOpen(!open())}><span style={cur()?.style}>{cur()?.label || 'Choose'}</span><Icon.down /></button>
      <Show when={open()}>
        <Picker class={props.up ? 'pk-up' : 'pk-down'} items={props.items} value={props.value} recent={props.recent} placeholder={props.placeholder}
          search={props.items.length > 6} onPick={(id) => { props.onChange(id); setOpen(false); }} onClose={() => setOpen(false)} />
      </Show>
    </div>
  );
}
