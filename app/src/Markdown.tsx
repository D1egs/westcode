import { Marked } from 'marked';
import DOMPurify from 'dompurify';
import { createEffect, createSignal, onCleanup } from 'solid-js';
import { render as mount } from 'solid-js/web';
import { Copy, Check, ExternalLink } from 'lucide-solid';
import { hydrate } from './widgets';
import { describe } from './appAgent';
import { highlight, langOf, hlReady } from './highlight';
import { openLightbox, preview } from './ui';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const COPY = '<button type="button" class="copy" data-copy title="Copy"><span class="ic" data-i="copy"></span><span class="ic ok" data-i="check"></span><span class="lbl">Copy</span></button>';

const md = new Marked({
  gfm: true,
  breaks: false,
  renderer: {
    code({ text, lang }) {
      const l = (lang || '').split(/\s/)[0];
      if (l === 'westcode') {
        let line = 'App action';
        try { line = describe(JSON.parse(text)); } catch { /* still streaming */ }
        return `<div class="app-act">${esc(line)}</div>`;
      }
      const page = (l === 'html' || l === 'svg') && text.length > 200;
      if (page) return `<div class="code"><div class="code-h"><span>${esc(l)}</span><span><button type="button" class="copy" data-art title="Open"><span class="ic" data-i="open"></span><span class="lbl">Open</span></button>${COPY}</span></div><pre><code data-lang="${esc(l.toLowerCase())}-src">${esc(text)}</code></pre></div>`;
      return `<div class="code"><div class="code-h"><span>${esc(l || 'code')}</span>${COPY}</div><pre><code data-lang="${esc(l.toLowerCase())}">${esc(text)}</code></pre></div>`;
    },
    link({ href, text }) {
      return `<a href="${esc(href || '')}" data-ext>${text}</a>`;
    },
  },
});

export function render(text: string): string {
  return DOMPurify.sanitize(md.parse(text, { async: false }) as string, { ADD_ATTR: ['data-copy', 'data-ext', 'data-lang', 'data-art', 'data-i'] });
}

const ICONS = { copy: Copy, check: Check, open: ExternalLink } as const;

// code blocks are highlighted only once they scroll into view; results are memoized
const seen = new IntersectionObserver((es) => {
  for (const e of es) if (e.isIntersecting) { seen.unobserve(e.target); paint(e.target as HTMLElement); }
}, { rootMargin: '200px' });
function paint(code: HTMLElement) {
  if (code.dataset.hl || !code.isConnected) return;
  const lang = langOf((code.dataset.lang || '').replace(/-src$/, ''));
  if (!lang) return;
  if (!hlReady()) { void import('./highlight').then((m) => m.loadHL()).then(() => paint(code)); return; }
  code.innerHTML = highlight(code.textContent || '', lang);
  code.dataset.hl = '1';
  code.classList.add('hljs');
}

/** Markdown that re-renders at most once a frame while it streams. */
export function Markdown(props: { text: string; class?: string }) {
  const [html, setHtml] = createSignal('');
  let raf = 0, tmo = 0, lastAt = 0, lastText: string | null = null;
  const flush = (t: string) => { raf = 0; lastAt = performance.now(); if (t !== lastText) { lastText = t; setHtml(render(t)); } };
  createEffect(() => {
    const t = props.text;
    cancelAnimationFrame(raf); clearTimeout(tmo); raf = tmo = 0;
    const wait = 80 - (performance.now() - lastAt);
    // at most one render per 80 ms while streaming; the last text always lands
    if (wait <= 0) raf = requestAnimationFrame(() => flush(t));
    else tmo = window.setTimeout(() => { tmo = 0; raf = requestAnimationFrame(() => flush(t)); }, wait);
  });
  let el!: HTMLDivElement;
  let disposers: (() => void)[] = [];
  const clear = () => { disposers.forEach((d) => d()); disposers = []; };
  onCleanup(() => { cancelAnimationFrame(raf); clearTimeout(tmo); clear(); el?.querySelectorAll('code[data-lang]').forEach((c) => seen.unobserve(c)); });
  // widgets are rebuilt after each render; their values survive in the widget module
  createEffect(() => {
    html();
    if (!el) return;
    hydrate(el);
    clear();
    el.querySelectorAll<HTMLElement>('.code-h .ic[data-i]').forEach((s) => {
      const C = ICONS[s.dataset.i as keyof typeof ICONS];
      if (C) disposers.push(mount(() => <C size={14} />, s));
    });
    el.querySelectorAll<HTMLElement>('code[data-lang]').forEach((c) => seen.observe(c));
    // images: local paths load through the shell; any image opens the lightbox
    el.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
      const raw = img.getAttribute('src') || '';
      img.classList.add('md-img');
      if (/^[a-z]:[\\/]|^file:/i.test(raw)) { const path = decodeURIComponent(raw.replace(/^file:\/\/\/?/i, '')); img.dataset.path = path; img.removeAttribute('src'); preview(path).then((r) => { if (r.data) img.src = r.data; }).catch(() => {}); }
    });
  });
  const onImg = (e: MouseEvent) => {
    const t = e.target as HTMLElement;
    if (t.tagName !== 'IMG') return;
    const all = [...el.querySelectorAll<HTMLImageElement>('img.md-img')];
    openLightbox(all.map((i) => (i.dataset.path ? { path: i.dataset.path } : { src: i.src })), Math.max(0, all.indexOf(t as HTMLImageElement)));
  };
  return <div ref={el} class={'md ' + (props.class || '')} innerHTML={html()} onClick={onImg} />;
}
