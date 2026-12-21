// Inline image thumbnails for chat: attachments and images the agent wrote.
import { createResource, For, Show } from 'solid-js';
import { quiet } from './quiet';
import { openLightbox, preview } from './ui';

export function Thumbs(props: { paths: string[] }) {
  return (
    <Show when={props.paths.length}>
      <div class="thumbs">
        <For each={props.paths}>{(p, i) => <Thumb path={p} onOpen={() => openLightbox(props.paths.map((path) => ({ path })), i())} />}</For>
      </div>
    </Show>
  );
}

export function Thumb(props: { path: string; onOpen?: () => void }) {
  const [img] = createResource(() => props.path, (p) => preview(p).then((r) => r.data || '').catch(() => ''));
  return (
    <Show when={quiet(img)}>
      <button class="thumb" title={props.path.split(/[\\/]/).pop()} onClick={() => (props.onOpen ? props.onOpen() : openLightbox([{ path: props.path }]))}>
        <img src={quiet(img)} alt="" loading="lazy" decoding="async" />
      </button>
    </Show>
  );
}
