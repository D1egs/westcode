// Image lightbox: wheel zoom around the cursor, drag to pan, fit / 100%,
// next / previous, copy, open the file, show it in Explorer.
import { createEffect, createSignal, on, onCleanup, onMount, Show } from 'solid-js';
import { invoke } from '@tauri-apps/api/core';
import { ChevronLeft, ChevronRight, Copy, ExternalLink, FolderSearch, Maximize, Scan, X, Check } from 'lucide-solid';
import { cover, preview, toast, type LbItem } from './ui';

export default function Lightbox(props: { items: LbItem[]; index: number; onClose: () => void }) {
  const [i, setI] = createSignal(props.index);
  const [src, setSrc] = createSignal('');
  const [err, setErr] = createSignal('');
  const [z, setZ] = createSignal(1), [px, setPx] = createSignal(0), [py, setPy] = createSignal(0);
  const [nat, setNat] = createSignal({ w: 0, h: 0 });
  const [fit, setFit] = createSignal(true);
  const [copied, setCopied] = createSignal(false);
  let stage!: HTMLDivElement;
  const item = () => props.items[i()];
  const name = () => item()?.name || item()?.path?.split(/[\\/]/).pop() || 'Image';
  const uncover = cover();
  onCleanup(uncover);

  createEffect(on(i, async () => {
    const it = item(); setErr(''); setSrc('');
    if (it?.src) setSrc(it.src);
    else if (it?.path) { try { const p = await preview(it.path); if (p.kind === 'image' && p.data) setSrc(p.data); else setErr('Not an image'); } catch (e) { setErr(String(e)); } }
  }));
  const fitScale = () => { const n = nat(); if (!n.w || !stage) return 1; return Math.min(1, (stage.clientWidth - 48) / n.w, (stage.clientHeight - 48) / n.h); };
  const reset = (to100 = false) => { setFit(!to100); setZ(to100 ? 1 : fitScale()); setPx(0); setPy(0); };
  const zoomAt = (f: number, cx: number, cy: number) => {
    const r = stage.getBoundingClientRect(), ox = cx - r.left - r.width / 2, oy = cy - r.top - r.height / 2;
    const nz = Math.max(0.05, Math.min(16, z() * f)), k = nz / z();
    setPx(ox - (ox - px()) * k); setPy(oy - (oy - py()) * k); setZ(nz); setFit(false);
  };
  const go = (d: number) => { const n = props.items.length; if (n > 1) setI((i() + d + n) % n); };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); props.onClose(); }
    else if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === '0') reset(false); else if (e.key === '1') reset(true);
    else if (e.key === '+' || e.key === '=') zoomAt(1.25, innerWidth / 2, innerHeight / 2);
    else if (e.key === '-') zoomAt(0.8, innerWidth / 2, innerHeight / 2);
  };
  onMount(() => addEventListener('keydown', key, true));
  onCleanup(() => removeEventListener('keydown', key, true));
  const onWheel = (e: WheelEvent) => { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY); };
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const x0 = e.clientX - px(), y0 = e.clientY - py();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const mv = (m: PointerEvent) => { setPx(m.clientX - x0); setPy(m.clientY - y0); };
    const el = e.currentTarget as HTMLElement;
    el.addEventListener('pointermove', mv);
    el.addEventListener('pointerup', () => el.removeEventListener('pointermove', mv), { once: true });
  };
  const copy = async () => {
    try {
      const img = new Image(); img.src = src(); await img.decode();
      const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d')!.drawImage(img, 0, 0);
      const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('copy failed'))), 'image/png'));
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setCopied(true); setTimeout(() => setCopied(false), 1200);
    } catch (e) { toast('Could not copy the image'); }
  };
  const btn = (title: string, on: () => void, icon: any, show = true) => show && <button class="lb-btn" title={title} aria-label={title} onClick={on}>{icon}</button>;
  return (
    <div class="lb" role="dialog" aria-label={name()} onMouseDown={(e) => { if (e.target === e.currentTarget || e.target === stage) props.onClose(); }}>
      <header class="lb-bar">
        <span class="lb-name">{name()}<Show when={nat().w}><small>{nat().w} × {nat().h} · {Math.round(z() * 100)}%</small></Show></span>
        <span class="lb-sp" />
        {btn(fit() ? 'Actual size (1)' : 'Fit (0)', () => reset(fit()), fit() ? <Scan size={16} /> : <Maximize size={16} />)}
        {btn('Copy image', copy, copied() ? <Check size={16} /> : <Copy size={16} />)}
        {btn('Open file', () => invoke('open_path', { path: item()!.path }).catch((e) => toast(String(e))), <ExternalLink size={16} />, !!item()?.path)}
        {btn('Show in folder', () => invoke('reveal_file', { path: item()!.path }).catch((e) => toast(String(e))), <FolderSearch size={16} />, !!item()?.path)}
        {btn('Close (Esc)', props.onClose, <X size={16} />)}
      </header>
      <div class="lb-stage" ref={stage} onWheel={onWheel}>
        <Show when={src()} fallback={<div class="lb-msg">{err() || <span class="spin" />}</div>}>
          <img class="lb-img" src={src()} alt={name()} draggable={false} onPointerDown={onDown}
            onLoad={(e) => { setNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight }); reset(false); }}
            style={{ transform: `translate(${px()}px, ${py()}px) scale(${z()})` }} />
        </Show>
      </div>
      <Show when={props.items.length > 1}>
        <button class="lb-nav prev" aria-label="Previous" onClick={() => go(-1)}><ChevronLeft size={22} /></button>
        <button class="lb-nav next" aria-label="Next" onClick={() => go(1)}><ChevronRight size={22} /></button>
        <div class="lb-count">{i() + 1} / {props.items.length}</div>
      </Show>
    </div>
  );
}
