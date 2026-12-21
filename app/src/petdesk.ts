// The desktop pet window: transparent, on top of everything, click-through
// except over the pet. The shell sends the cursor position and the agent news.
import { listen } from '@tauri-apps/api/event';
import { bridge } from './bridge';
import { loadOldPet } from './oldpet';

(window as any).__ocmPetDesktop = true;
bridge();

listen<{ x: number; y: number }>('pet:mouse', (e) => {
  dispatchEvent(new MouseEvent('mousemove', { clientX: e.payload.x, clientY: e.payload.y }));
});
for (const type of ['ocm:agent', 'ocm:say']) {
  listen(type, (e) => dispatchEvent(new CustomEvent(type, { detail: e.payload })));
}

loadOldPet();

// tell the shell where the window should take clicks: the pet, its menu, bubble and dialogs
let lastRects = '';
const SEL = '.ocm-pet, .ocm-pet-imgw, .ocm-pet-menu, .ocm-pet-say, .ocm-petmk, .ocm-pet-swing, .ps-dlg, dialog[open]';
const sendRects = () => {
  const r = [...document.querySelectorAll<HTMLElement>(SEL)]
    .filter((e) => !e.hidden && e.offsetParent !== null || getComputedStyle(e).position === 'fixed' && !e.hidden)
    .map((e) => e.getBoundingClientRect()).filter((b) => b.width > 0 && b.height > 0)
    .map((b) => [Math.round(b.left) - 4, Math.round(b.top) - 4, Math.round(b.width) + 8, Math.round(b.height) + 8]);
  const k = JSON.stringify(r);
  if (k !== lastRects) { lastRects = k; (window as any).ocmDesk.send('rects', r); }
};
let rafId = 0;
const queue = () => { if (!rafId) rafId = requestAnimationFrame(() => { rafId = 0; sendRects(); }); };
const ro = new ResizeObserver(queue);
const watch = () => { document.querySelectorAll(SEL).forEach((e) => ro.observe(e)); };
new MutationObserver(() => { watch(); queue(); }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['style', 'class', 'hidden', 'open'] });
addEventListener('resize', queue);
watch(); queue();
setInterval(sendRects, 500);
