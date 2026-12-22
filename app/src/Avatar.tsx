// Your picture (one you chose, else your account's), or the plain grey silhouette.
import { createSignal, Show } from 'solid-js';

const [pic, setPic] = createSignal<string | null>(localStorage.getItem('oc:pfp'));
export const myPic = pic;

/** Shrinks the chosen image to a 160px square and keeps it on this computer. */
export async function choosePic(f: File) {
  const url = URL.createObjectURL(f);
  const img = new Image(); img.src = url; await img.decode();
  const n = 160, c = document.createElement('canvas'); c.width = c.height = n;
  const s = Math.min(img.width, img.height);
  c.getContext('2d')!.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, n, n);
  URL.revokeObjectURL(url);
  const data = c.toDataURL('image/webp', 0.9);
  localStorage.setItem('oc:pfp', data); setPic(data);
}
export function clearPic() { localStorage.removeItem('oc:pfp'); setPic(null); }

export function Avatar(props: { src?: string | null; size?: number; class?: string; other?: boolean }) {
  const s = () => props.size || 24;
  const src = () => (props.other ? props.src : pic() || props.src);
  return (
    <Show when={src()} fallback={
      <svg class={'avatar-svg ' + (props.class || '')} viewBox="0 0 24 24" style={{ width: s() + 'px', height: s() + 'px' }} aria-hidden="true">
        <circle cx="12" cy="12" r="12" fill="#c4c7cc" />
        <circle cx="12" cy="9.6" r="4.1" fill="#fff" />
        <path d="M4.4 20.6c1.7-3.5 4.4-5.2 7.6-5.2s5.9 1.7 7.6 5.2a11.9 11.9 0 0 1-15.2 0z" fill="#fff" />
      </svg>}>
      <img class={'avatar ' + (props.class || '')} src={src()!} alt="" style={{ width: s() + 'px', height: s() + 'px', 'border-radius': '50%', 'object-fit': 'cover' }} />
    </Show>
  );
}
