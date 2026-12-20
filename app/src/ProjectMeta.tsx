// Per-project name, icon, colour, pin and extra folders, plus the Edit project dialog and icon picker.
import { createMemo, createSignal, For, Show } from 'solid-js';
import { createStore } from 'solid-js/store';
import { Dynamic, Portal } from 'solid-js/web';
import * as L from 'lucide-solid';
import { invoke } from '@tauri-apps/api/core';

export type Meta = { image?: string; name?: string; icon?: string; emoji?: string; color?: string; pinned?: boolean; folders?: string[] };
const load = (): Record<string, Meta> => { try { return JSON.parse(localStorage.getItem('oc:projmeta') || '{}'); } catch { return {}; } };
const [meta, setMeta] = createStore<Record<string, Meta>>(load());
export { meta };
export const saveMeta = (dir: string, m: Meta) => { setMeta(dir, m); localStorage.setItem('oc:projmeta', JSON.stringify(meta)); };
export const metaOf = (dir: string): Meta => meta[dir] || {};

export const COLORS = ['#e8e8e8', '#9ca3af', '#ff6b6b', '#f43f5e', '#ff9248', '#f59e0b', '#ffd23f', '#a3e635', '#3ecf7a', '#10b981', '#2dd4bf', '#22d3ee', '#3d9bff', '#6366f1', '#a77bff', '#d946ef', '#ff8ac6', '#b45309'];
export const ICONS: [string, any][] = Object.entries({
  Folder: L.Folder, DollarSign: L.CircleDollarSign, Book: L.BookOpen, GraduationCap: L.GraduationCap, Pencil: L.Pencil, PenTool: L.PenTool, Braces: L.Braces, Terminal: L.SquareTerminal,
  Music: L.Music, Popcorn: L.Popcorn, Scissors: L.Scissors, Palette: L.Palette, Stethoscope: L.Stethoscope, Puzzle: L.Puzzle, Flower: L.Flower2, Briefcase: L.BriefcaseBusiness,
  Chart: L.ChartColumn, Weight: L.Weight, Dumbbell: L.Dumbbell, Notebook: L.NotebookText, Scale: L.Scale, Globe: L.Earth, Plane: L.Plane, Web: L.Globe,
  Wrench: L.Wrench, Paw: L.PawPrint, Brain: L.Brain, Flask: L.FlaskConical, Heart: L.Heart, Plant: L.Sprout, Gamepad: L.Gamepad2, Rocket: L.Rocket,
  Box: L.Box, Camera: L.Camera, Code: L.Code, Cpu: L.Cpu, Database: L.Database, Film: L.Clapperboard, Gift: L.Gift, Home: L.House,
  Lightbulb: L.Lightbulb, Map: L.Map, Shield: L.Shield, ShoppingCart: L.ShoppingCart, Star: L.Star, Sword: L.Swords, Trophy: L.Trophy, Zap: L.Zap,
});
/** read a picked image and shrink it to a 64px square data URL */
const shrink = (f: File) => new Promise<string>((ok, bad) => {
  const img = new Image(); const url = URL.createObjectURL(f);
  img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!; const s = Math.min(img.width, img.height);
    x.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 64, 64); URL.revokeObjectURL(url); ok(c.toDataURL('image/png')); };
  img.onerror = bad; img.src = url;
});
const EMOJI = '🚀 🎮 🎨 🧠 📚 💡 🔥 ⚡ 🌟 🎯 🛠️ 🧪 🌍 🎵 🎬 📷 🏆 ⚽ 🤖 👾 🐱 🐶 🌱 🍕 ☕ 💰 📈 🔒 🧩 🗺️ 🏠 ✈️ 🎁 ❤️ 🦄 🌈 🍀 🎄 ❄️ 🌙'.split(' ');

/** the project's icon: emoji, chosen icon, or a folder in the project colour */
export function ProjIcon(props: { dir: string; open?: boolean; size?: number }) {
  const m = () => metaOf(props.dir);
  const ic = () => ICONS.find(([k]) => k === m().icon)?.[1] || (props.open ? L.FolderOpen : L.Folder);
  return (
    <span class="pj-ic" style={{ color: m().color || undefined }}>
      <Show when={m().image} fallback={<Show when={m().emoji} fallback={<Dynamic component={ic()} size={props.size || 15} />}><span class="pj-emoji">{m().emoji}</span></Show>}><img class="pj-img" src={m().image} alt="" /></Show>
    </span>
  );
}

export function IconPicker(props: { value: Meta; onChange: (m: Meta) => void; onClose: () => void }) {
  const [tab, setTab] = createSignal<'emoji' | 'icons' | 'image'>(props.value.image ? 'image' : props.value.emoji ? 'emoji' : 'icons');
  const [q, setQ] = createSignal('');
  const list = createMemo(() => ICONS.filter(([k]) => k.toLowerCase().includes(q().toLowerCase())));
  const color = () => props.value.color || COLORS[1];
  return (
    <div class="wc-ipk" onClick={(e) => e.stopPropagation()}>
      <div class="wc-ipk-h">
        <div class="wc-ipk-tabs"><button classList={{ on: tab() === 'emoji' }} onClick={() => setTab('emoji')}>Emoji</button><button classList={{ on: tab() === 'icons' }} onClick={() => setTab('icons')}>Icons</button><button classList={{ on: tab() === 'image' }} onClick={() => setTab('image')}>Image</button></div>
        <button class="wc-ipk-clear" onClick={() => props.onChange({ ...props.value, icon: undefined, emoji: undefined, color: undefined, image: undefined })}>Clear</button>
      </div>
      <Show when={tab() === 'image'}>
        <label class="wc-ipk-drop">
          <Show when={props.value.image} fallback={<><L.ImagePlus size={22} /><span>Choose an image</span><small>PNG, JPG, GIF or WebP · cropped to a square</small></>}>
            <img src={props.value.image} alt="" /><span>Choose another image</span>
          </Show>
          <input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.currentTarget.files?.[0]; if (f) props.onChange({ ...props.value, image: await shrink(f), icon: undefined, emoji: undefined }); }} />
        </label>
      </Show>
      <Show when={tab() !== 'image'}>
      <input class="wc-ipk-q" placeholder={tab() === 'icons' ? 'Search icons' : 'Pick an emoji'} value={q()} onInput={(e) => setQ(e.currentTarget.value)} disabled={tab() === 'emoji'} />
      <Show when={tab() === 'icons'} fallback={
        <div class="wc-ipk-grid">{EMOJI.map((e) => <button classList={{ on: props.value.emoji === e }} onClick={() => props.onChange({ ...props.value, emoji: e, icon: undefined })}><span class="pj-emoji">{e}</span></button>)}</div>
      }>
        <div class="wc-ipk-colors">
          <label class="wc-ipk-custom" classList={{ 'wc-on': !COLORS.includes(color()) }} style={{ background: COLORS.includes(color()) ? undefined : color() }} title="Pick any colour">
            <input type="color" value={color()} onInput={(e) => props.onChange({ ...props.value, color: e.currentTarget.value })} />
          </label>
          {COLORS.map((c) => <button style={{ background: c }} classList={{ 'wc-on': color() === c }} onClick={() => props.onChange({ ...props.value, color: c })} aria-label="Colour" />)}
        </div>
        <div class="wc-ipk-grid" style={{ color: color() }}>
          <For each={list()}>{([k, C]) => <button title={k} classList={{ on: props.value.icon === k }} onClick={() => props.onChange({ ...props.value, icon: k, emoji: undefined, color: color() })}><Dynamic component={C} size={18} /></button>}</For>
        </div>
      </Show>
      </Show>
    </div>
  );
}

export function EditProject(props: { dir: string; fallbackName: string; onClose: () => void; onRemove: () => void }) {
  const [m, setM] = createSignal<Meta>({ ...metaOf(props.dir), folders: metaOf(props.dir).folders || [props.dir] });
  const [pick, setPick] = createSignal(false);
  const addFolder = async () => { const d = await invoke<string | null>('pick_folder', { start: props.dir }).catch(() => null); if (d && !m().folders!.includes(d)) setM({ ...m(), folders: [...m().folders!, d] }); };
  const save = () => { saveMeta(props.dir, m()); props.onClose(); };
  return (
    <Portal>
      <div class="ep-back" onClick={props.onClose}>
        <div class="wc-ep" onClick={(e) => { e.stopPropagation(); setPick(false); }} onKeyDown={(e) => { if (e.key === 'Escape') props.onClose(); if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') save(); }}>
          <div class="ep-h"><h3>Edit project</h3><button class="ep-x" onClick={props.onClose} aria-label="Close"><L.X size={16} /></button></div>
          <div class="ep-name">
            <button class="ep-icbtn" onClick={(e) => { e.stopPropagation(); setPick(!pick()); }}>
              <span class="pj-ic" style={{ color: m().color || undefined }}><Show when={!m().image} fallback={<img class="pj-img" src={m().image} alt="" />}><Show when={m().emoji} fallback={<Dynamic component={ICONS.find(([k]) => k === m().icon)?.[1] || L.Folder} size={17} />}><span class="pj-emoji">{m().emoji}</span></Show></Show></span>
            </button>
            <input value={m().name ?? props.fallbackName} onInput={(e) => setM({ ...m(), name: e.currentTarget.value })} ref={(el) => setTimeout(() => el.focus())} />
            <Show when={pick()}><IconPicker value={m()} onChange={(v) => setM(v)} onClose={() => setPick(false)} /></Show>
          </div>
          <div class="ep-lab">Source folders</div>
          <div class="ep-folders">
            <For each={m().folders}>{(f) => (
              <div class="ep-f"><L.Folder size={16} /><span title={f}>{f.split(/[\\/]/).filter(Boolean).pop()}</span>
                <Show when={f !== props.dir}><button onClick={() => setM({ ...m(), folders: m().folders!.filter((x) => x !== f) })} aria-label="Remove folder"><L.X size={14} /></button></Show>
              </div>
            )}</For>
            <button class="ep-f add" onClick={addFolder}><L.FolderPlus size={16} /><span>Add folder</span></button>
          </div>
          <div class="ep-foot">
            <button class="ep-danger" onClick={props.onRemove}>Remove project</button>
            <span style={{ flex: 1 }} />
            <button class="ep-cancel" onClick={props.onClose}>Cancel</button>
            <button class="ep-save" onClick={save}>Save</button>
          </div>
        </div>
      </div>
    </Portal>
  );
}
