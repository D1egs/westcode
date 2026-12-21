// Pets: pick a pet and set how it behaves. The pet itself is public/pet/pet.js.
import { createSignal, For, onMount, onCleanup } from 'solid-js';
import './pets-page.css';

type P = { id: string; name: string; custom?: boolean };
const api = () => (window as any).OllieCodePet;
const get = (k: string) => localStorage.getItem('ocm:pet:' + k);
const put = (k: string, v: string) => {
  const old = localStorage.getItem('ocm:pet:' + k); localStorage.setItem('ocm:pet:' + k, v);
  dispatchEvent(new StorageEvent('storage', { key: 'ocm:pet:' + k, oldValue: old, newValue: v }));
};

export default function PetsPage() {
  const [list, setList] = createSignal<P[]>([]);
  const [kind, setKind] = createSignal(get('kind') || 'ollie');
  const [on, setOn] = createSignal(get('on') !== '0');
  const [px, setPx] = createSignal(get('pixel') === '1');
  const [say, setSay] = createSignal(get('say') !== '0');
  const [desk, setDesk] = createSignal(get('desk') === '1');
  onMount(() => {
    if (api()) { setList(api().list()); return; }
    const timer = setInterval(() => {
      if (api()) { setList(api().list()); clearInterval(timer); }
    }, 200);
    onCleanup(() => clearInterval(timer));
  });
  const Tg = (p: { label: string; v: () => boolean; set: (b: boolean) => void }) => (
    <label class="pp-row"><span>{p.label}</span><input type="checkbox" checked={p.v()} onChange={(e) => p.set(e.currentTarget.checked)} /></label>
  );
  return (
    <div class="pp">
      <div class="pp-list">
        <For each={list()}>{(p) => (
          <button class="pp-pet" classList={{ on: kind() === p.id }} onClick={() => { api()?.choose(p.id); setKind(p.id); }}>{p.name}</button>
        )}</For>
      </div>
      <Tg label="Show pet" v={on} set={(b) => { setOn(b); api()?.toggle(b); }} />
      <Tg label="Pixelated" v={px} set={(b) => { setPx(b); put('pixel', b ? '1' : '0'); }} />
      <Tg label="Speech bubble" v={say} set={(b) => { setSay(b); put('say', b ? '1' : '0'); }} />
      <Tg label="On desktop" v={desk} set={(b) => { setDesk(b); put('desk', b ? '1' : '0'); (window as any).ocmDesk?.send('desktop', b); }} />
      <button class="pp-make" onClick={() => api()?.create?.()}>Make your own pet</button>
    </div>
  );
}
