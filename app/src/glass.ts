// "Lens" glass: real refraction at the edges of small floating surfaces. An SVG
// filter with a generated displacement map (strong near the edges, flat in the
// middle) is used as a backdrop filter; where url() backdrops are not supported
// the CSS falls back to plain blur. Built once, only when the mode is on.
import { createEffect } from 'solid-js';
import { prefs } from './prefs';

let made = false;
function lensMap(size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d')!, img = x.createImageData(size, size), d = img.data;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / (size - 1), v = j / (size - 1);
    const ex = Math.max(0, 1 - Math.min(u, 1 - u) / 0.16), ey = Math.max(0, 1 - Math.min(v, 1 - v) / 0.16);
    const k = (i + j * size) * 4;
    d[k] = 128 + Math.sign(0.5 - u) * ex * ex * 127; // pull inward horizontally near left/right edges
    d[k + 1] = 128 + Math.sign(0.5 - v) * ey * ey * 127;
    d[k + 2] = 128; d[k + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  return c.toDataURL();
}
function build() {
  if (made) return; made = true;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.setAttribute('aria-hidden', 'true');
  svg.style.position = 'absolute';
  svg.innerHTML = `<filter id="wc-lens" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
    <feImage href="${lensMap()}" x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="map"/>
    <feDisplacementMap in="SourceGraphic" in2="map" scale="${prefs.lgRefract}" xChannelSelector="R" yChannelSelector="G" result="bent"/>
    <feColorMatrix in="bent" type="matrix" values="1.02 0 0 0 0  0 1 0 0 0  0 0 1.04 0 0  0 0 0 1 0"/>
  </filter>`;
  document.body.append(svg);
}
export function startGlass() {
  createEffect(() => {
    if (prefs.glassMode !== 'lens' || prefs.lightweight) return;
    build();
    document.querySelector('#wc-lens feDisplacementMap')?.setAttribute('scale', String(prefs.lgRefract));
  });
}
