// Live widgets inside replies (from the original app). A reply can hold a
// ```ui block of JSON: buttons, copy rows, selects, sliders, toggles, notes and
// HTML previews. Buttons and "submit" put text into the message box.
// @ts-nocheck
import './widgets.css';
const insert = (text) => dispatchEvent(new CustomEvent('oc:insert', { detail: text }));
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const state = new Map();   // widget text -> values, so a re-render keeps what you chose
  const COPY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>';
  const PLAY = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l10.5-6.5z"/></svg>';

  function insertOld(text) {
    const ed = document.querySelector('[data-component="composer"] [data-component="composer-editor"]');
    if (!ed) return;
    ed.focus(); document.getSelection().selectAllChildren(ed); document.getSelection().collapseToEnd();
    document.execCommand('insertText', false, (ed.innerText.trim() ? ' ' : '') + text);
  }
  async function copy(text, btn) {
    try { await navigator.clipboard.writeText(text); } catch { const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); }
    const was = btn.innerHTML; btn.textContent = 'Copied'; btn.classList.add('ok'); setTimeout(() => { btn.innerHTML = was; btn.classList.remove('ok'); }, 1400);
  }
  function frame(html) {
    const f = document.createElement('iframe');
    f.className = 'ocw-frame';
    f.setAttribute('sandbox', 'allow-scripts allow-forms allow-modals');
    f.setAttribute('referrerpolicy', 'no-referrer');
    f.srcdoc = '<!doctype html><meta charset="utf-8"><style>body{font:14px system-ui;margin:12px;color:#e8e8ea;background:#111214}</style>' + html;
    return f;
  }

  function build(spec, key) {
    const v = state.get(key) || {}; state.set(key, v);
    const box = document.createElement('div'); box.className = 'ocw';
    let h = spec.title ? `<div class="ocw-h"><b>${esc(spec.title)}</b><span class="ocw-status">${esc(v.__status || 'Waiting')}</span></div>` : '';
    (spec.items || []).forEach((it, i) => {
      const id = it.id || 'f' + i, L = it.label ? `<label>${esc(it.label)}</label>` : '';
      if (it.type === 'button') h += `<button type="button" class="ocw-btn${it.style === 'secondary' ? ' sec' : ''}" data-i="${i}">${esc(it.label || 'Click')}</button>`;
      else if (it.type === 'copy') h += `<div class="ocw-row">${L || ''}<code>${esc(it.text)}</code><button type="button" class="ocw-copy" data-i="${i}">${COPY} Copy</button></div>`;
      else if (it.type === 'select') { v[id] ??= (it.options || [])[0]; h += `<div class="ocw-f">${L}<select data-id="${esc(id)}">${(it.options || []).map((o) => `<option${o === v[id] ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></div>`; }
      else if (it.type === 'slider') { v[id] ??= it.value ?? it.min ?? 0; h += `<div class="ocw-f">${L}<div class="ocw-sl"><input type="range" data-id="${esc(id)}" min="${+it.min || 0}" max="${+it.max || 100}" step="${+it.step || 1}" value="${+v[id]}"><output>${esc(v[id])}${esc(it.unit || '')}</output></div></div>`; }
      else if (it.type === 'toggle') { v[id] ??= !!it.value; h += `<button type="button" class="ocw-tg" role="switch" data-id="${esc(id)}" aria-checked="${!!v[id]}"><span>${esc(it.label || id)}</span><i></i></button>`; }
      else if (it.type === 'text') h += `<p class="ocw-p">${esc(it.text)}</p>`;
      else if (it.type === 'preview') h += `<div class="ocw-pv" data-i="${i}"><div class="ocw-pvh"><span>${esc(it.label || 'Preview')}</span><button type="button" class="ocw-copy" data-i="${i}" data-copy="html">${COPY} Copy</button></div></div>`;
    });
    if (spec.submit) h += `<button type="button" class="ocw-btn ocw-submit">${esc(spec.submit)}</button>`;
    box.innerHTML = h;
    box.querySelectorAll('.ocw-pv').forEach((p) => p.append(frame(spec.items[+p.dataset.i].html || '')));

    const status = (t) => { v.__status = t; const s = box.querySelector('.ocw-status'); if (s) s.textContent = t; };
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const it = spec.items?.[+b.dataset.i];
      if (b.classList.contains('ocw-copy')) return copy(b.dataset.copy ? it.html : it.text, b);
      if (b.classList.contains('ocw-tg')) { const id = b.dataset.id; v[id] = !v[id]; b.setAttribute('aria-checked', v[id]); status('Changed'); return; }
      if (b.classList.contains('ocw-submit')) {
        const parts = (spec.items || []).map((x, i) => [x, x.id || 'f' + i]).filter(([x]) => ['select', 'slider', 'toggle'].includes(x.type)).map(([x, id]) => `${x.label || id}: ${x.type === 'toggle' ? (v[id] ? 'yes' : 'no') : v[id] + (x.unit || '')}`);
        insert(parts.join(', ')); status('Sent to composer'); return;
      }
      if (b.classList.contains('ocw-btn') && it) { status('Clicked: ' + (it.label || '')); b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 300); if (it.say) insert(it.say); }
    });
    box.addEventListener('input', (e) => {
      const el = e.target, id = el.dataset.id; if (!id) return;
      v[id] = el.type === 'range' ? +el.value : el.value;
      if (el.type === 'range') { const it = spec.items.find((x, i) => (x.id || 'f' + i) === id); el.nextElementSibling.textContent = v[id] + (it?.unit || ''); el.style.setProperty('--p', ((v[id] - el.min) / (el.max - el.min || 1)) * 100 + '%'); }
      status('Changed');
    });
    box.querySelectorAll('input[type=range]').forEach((el) => el.style.setProperty('--p', ((el.value - el.min) / (el.max - el.min || 1)) * 100 + '%'));
    return box;
  }


/** turn the ```ui and ```html blocks inside a rendered reply into widgets */
export function hydrate(root) {
  root.querySelectorAll('.code code[data-lang="ui"]:not([data-ocw]), .code code[data-lang="html"]:not([data-ocw])').forEach((code) => {
    const box = code.closest('.code'), text = code.textContent;
    if (code.dataset.lang === 'ui') {
      let spec; try { spec = JSON.parse(text); } catch { return; }   // still streaming
      code.dataset.ocw = '1';
      box.classList.add('ocw-src');
      box.after(build(spec, text));
    } else {
      code.dataset.ocw = '1';
      const bar = document.createElement('div'); bar.className = 'ocw-htmlbar';
      bar.innerHTML = `<button type="button" class="ocw-copy">${PLAY} Preview</button>`;
      bar.firstChild.addEventListener('click', () => {
        const old = bar.nextElementSibling;
        if (old && old.classList.contains('ocw-frame')) { old.remove(); bar.firstChild.innerHTML = PLAY + ' Preview'; return; }
        bar.after(frame(code.textContent)); bar.firstChild.textContent = 'Close preview';
      });
      box.after(bar);
    }
  });
}
export function mountWidgets() {}
