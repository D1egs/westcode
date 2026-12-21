// In-app confirm: the browser's own dialog shows "tauri.localhost says", this one doesn't.
import { render } from 'solid-js/web';
import { onMount } from 'solid-js';

export function ask(text: string, opts: { ok?: string; cancel?: string; danger?: boolean } = {}): Promise<boolean> {
  return new Promise((done) => {
    const previous = document.activeElement as HTMLElement | null;
    const host = document.createElement('div');
    document.body.appendChild(host);
    let dispose = () => {};
    const close = (v: boolean) => { dispose(); host.remove(); previous?.focus({preventScroll:true}); done(v); };
    const [title, ...rest] = text.split('\n\n');
    dispose = render(() => {
      let okBtn!: HTMLButtonElement, cancelBtn!: HTMLButtonElement;
      onMount(() => (opts.danger ? cancelBtn : okBtn).focus());
      return (
        <div class="dlg-scrim" onClick={(e) => e.target === e.currentTarget && close(false)} onKeyDown={(e) => { e.stopPropagation();
          if (e.key === 'Escape') { e.preventDefault(); close(false); }
          if (e.key === 'Tab') { e.preventDefault(); (document.activeElement === cancelBtn ? okBtn : cancelBtn).focus(); } }}>
          <div class="dlg" role="alertdialog" aria-modal="true" aria-label={title}>
            <b>{title}</b>
            {rest.length ? <p>{rest.join('\n\n')}</p> : null}
            <div class="dlg-acts">
              <button ref={cancelBtn} class="btn" onClick={() => close(false)}>{opts.cancel || 'Cancel'}</button>
              <button ref={okBtn} class="btn primary" classList={{ danger: !!opts.danger }} onClick={() => close(true)}>{opts.ok || 'OK'}</button>
            </div>
          </div>
        </div>
      );
    }, host);
  });
}
