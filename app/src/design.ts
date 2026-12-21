// West Design: the boards of a design chat, read from the agent's replies and from your own edits.
import { createSignal } from 'solid-js';
import { createStore } from 'solid-js/store';
import { state } from './store';

export type Kind = 'page' | 'app' | 'slides' | 'poster' | 'part';
export const KINDS: { id: Kind; label: string; w: number; h: number; ask: string }[] = [
  { id: 'page', label: 'Web page', w: 1280, h: 800, ask: 'a complete, responsive web page' },
  { id: 'app', label: 'App screen', w: 390, h: 844, ask: 'a mobile app screen for a 390 by 844 viewport, with real states and touch-sized targets' },
  { id: 'slides', label: 'Slides', w: 1280, h: 720, ask: 'a slide deck. Each slide is its own board of exactly 1280 by 720, no scrolling' },
  { id: 'poster', label: 'Poster', w: 900, h: 1200, ask: 'a poster of exactly 900 by 1200, no scrolling' },
  { id: 'part', label: 'Component', w: 720, h: 520, ask: 'one interface component, shown with its main states' },
];
export const SIZES = [{ id: 'desktop', label: 'Desktop', w: 1280, h: 800 }, { id: 'tablet', label: 'Tablet', w: 834, h: 1112 }, { id: 'phone', label: 'Phone', w: 390, h: 844 }];

export type Board = { name: string; versions: string[]; v: number };
export type Design = { kind: Kind; boards: Board[]; read: string[] };
const KEY = 'oc:designs';
const [designs, setDesigns] = createStore<Record<string, Design>>((() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } })());
export { designs };
let full = false;
const save = () => {
  try { localStorage.setItem(KEY, JSON.stringify(designs)); full = false; }
  catch {
    // storage is full: keep every board, but only its newest version
    try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(designs).map(([k, d]) => [k, { ...d, boards: d.boards.map((b) => ({ ...b, versions: b.versions.slice(-1), v: 0 })) }])))); }
    catch { if (!full) { full = true; dispatchEvent(new CustomEvent('oc:toast', { detail: 'Could not save the newest boards: storage is full. Export the ones you need.' })); } }
  }
};
export const designOf = (sid?: string | null) => (sid ? designs[sid] : undefined);

/** the start screen is showing design instead of a normal new chat */
export const [designing, setDesigning] = createSignal(false);

let pending: Kind | null = null;
export const begin = (kind: Kind | null) => { pending = kind; };
/** the standing note for a design chat; the first call for a new chat claims it */
export function designNote(sid: string): string {
  if (pending && !designs[sid]) { setDesigns(sid, { kind: pending, boards: [], read: [] }); pending = null; save(); }
  const d = designs[sid]; return d ? rules(d.kind) : '';
}
export const rules = (kind: Kind) => `This is a West Design chat. You are designing ${KINDS.find((k) => k.id === kind)!.ask}.
Answer with finished boards, not descriptions. Each board is one fenced html block holding a complete self-contained document, and its first line names it:
\`\`\`html
<!-- board: Short name -->
<!doctype html>
...
\`\`\`
- To change a board, return the whole board again under exactly the same name. Leave out boards that did not change.
- Put all CSS in a <style> tag and any script inline. Load nothing from the network; for pictures use CSS, inline SVG or plain shapes. No placeholder text: write real copy for the subject.
- Do not write files or run commands unless asked to build the design in the project.
- Design with intent: one clear idea per board, a considered type scale, a restrained palette with readable contrast, consistent spacing, and hover, focus and reduced-motion handling. Avoid stock patterns such as purple gradients, rows of identical cards and decorative badges.
- Around the boards write at most two short sentences.`;

export type Found = { name: string; html: string; open: boolean };
/** boards in a reply; the last one may still be being written */
export function boardsIn(text: string): Found[] {
  const out: Found[] = [];
  for (const m of text.matchAll(/```html[^\n]*\n([\s\S]*?)(```|$)/g)) {
    const body = m[1]; const name = /<!--\s*board:\s*([^\n]*?)\s*-->/i.exec(body.slice(0, 300))?.[1] || /<title>([^<]*)<\/title>/i.exec(body)?.[1] || 'Board';
    const html = body.replace(/^\s*<!--\s*board:[^\n]*-->\s*/i, '').trim();
    if (html.length > 40) out.push({ name: name.slice(0, 60), html, open: !m[2] });
  }
  return out;
}
export const textOf = (m: any) => (m?.content || []).filter((p: any) => p.type === 'text').map((p: any) => p.text).join('\n');

/** take in every finished board of a finished reply, once */
export function collect(sid: string, m: { id: string; content?: unknown }) {
  const d = designs[sid]; if (!d || d.read.includes(m.id)) return;
  const found = boardsIn(textOf(m)).filter((b) => !b.open); if (!found.length) return;
  setDesigns(sid, 'read', (l) => [...l, m.id].slice(-200));
  for (const b of found) addVersion(sid, b.name, b.html);
}
export function addVersion(sid: string, name: string, html: string) {
  const i = designs[sid].boards.findIndex((b) => b.name.toLowerCase() === name.toLowerCase());
  if (i < 0) setDesigns(sid, 'boards', (l) => [...l, { name, versions: [html], v: 0 }]);
  else if (designs[sid].boards[i].versions.at(-1) !== html) { const vs = [...designs[sid].boards[i].versions, html].slice(-12); setDesigns(sid, 'boards', i, { versions: vs, v: vs.length - 1 }); }
  save();
}
export const showVersion = (sid: string, i: number, v: number) => { setDesigns(sid, 'boards', i, 'v', v); save(); };
export const dropBoard = (sid: string, i: number) => { setDesigns(sid, 'boards', (l) => l.filter((_, k) => k !== i)); save(); };
/** design chats that still exist, newest first */
export const recent = () => state.sessions.filter((s) => designs[s.id]?.boards.length);

// ---------- picking and editing an element ----------
export type Pick = { path: number[]; tag: string; text: string; leaf: boolean; css: Record<string, string>; where: string };
/** runs inside the board's own sandboxed frame; it only answers its parent */
export const PROBE = `<script data-wd>(()=>{let on=false,box,cur;const E=e=>e&&e.nodeType===1&&document.body.contains(e)&&e!==document.body?e:null;
const mark=e=>{if(!box){box=document.createElement('div');box.style.cssText='position:fixed;pointer-events:none;z-index:2147483647;outline:2px solid #2f80ff;outline-offset:1px;border-radius:2px';document.documentElement.appendChild(box)}if(!e){box.style.display='none';return}const r=e.getBoundingClientRect();box.style.display='block';box.style.left=r.left+'px';box.style.top=r.top+'px';box.style.width=r.width+'px';box.style.height=r.height+'px'};
const path=e=>{const p=[];for(;e&&e!==document.body;e=e.parentElement)p.unshift([...e.parentElement.children].indexOf(e));return p};
const say=e=>{const c=getComputedStyle(e),k=typeof e.className==='string'&&e.className.trim()?'.'+e.className.trim().split(/\\s+/).slice(0,2).join('.'):'';parent.postMessage({wd:'picked',path:path(e),tag:e.tagName.toLowerCase(),leaf:!e.children.length,text:(e.textContent||'').replace(/\\s+/g,' ').trim().slice(0,400),where:e.tagName.toLowerCase()+(e.id?'#'+e.id:'')+k,css:{color:c.color,backgroundColor:c.backgroundColor,fontSize:c.fontSize,fontWeight:c.fontWeight,borderRadius:c.borderRadius,padding:c.padding}},'*')};
addEventListener('message',m=>{if(m.source!==parent||!m.data||!m.data.wd)return;if(m.data.wd==='mode'){on=m.data.on;document.documentElement.style.cursor=on?'crosshair':'';if(!on){cur=null;mark(null)}}if(m.data.wd==='set'&&cur){if(m.data.text!=null)cur.textContent=m.data.text;for(const k in m.data.css||{})cur.style[k]=m.data.css[k];mark(cur)}});
addEventListener('mousemove',e=>{if(on&&!cur)mark(E(e.target))},true);addEventListener('scroll',()=>mark(cur),true);
addEventListener('click',e=>{const a=e.target.closest&&e.target.closest('a');if(on){e.preventDefault();e.stopPropagation();const t=E(e.target);if(t){cur=t;mark(t);say(t)}}else if(a&&!(a.getAttribute('href')||'').startsWith('#'))e.preventDefault()},true);
parent.postMessage({wd:'ready'},'*')})()</script>`;
export const withProbe = (html: string) => (/<\/head>/i.test(html) ? html.replace(/<\/head>/i, () => PROBE + '</head>') : PROBE + html);

/** write an edit into the board's source. Null when that element is made by a script and is not in the source. */
export function editSource(html: string, p: Pick, change: { text?: string; css?: Record<string, string> }): string | null {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  let e: Element | undefined = doc.body;
  for (const i of p.path) e = e?.children[i];
  if (!e || e === doc.body || e.tagName.toLowerCase() !== p.tag || (e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 400) !== p.text) return null;
  if (change.text !== undefined) { if (e.children.length) return null; e.textContent = change.text; }
  for (const [k, v] of Object.entries(change.css || {})) (e as HTMLElement).style[k as any] = v;
  return '<!doctype html>\n' + doc.documentElement.outerHTML;
}
