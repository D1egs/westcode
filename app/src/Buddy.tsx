// The face of a voice. The default voice keeps the orb; everyone else is a soft shape with eyes.
import { createUniqueId, onCleanup, onMount, Show } from 'solid-js';
import { Orb, type OrbState } from './Orb';
import { outline, type Cast, type Look } from './voice/cast';
import './buddy.css';

const EYES: Record<Look['eye'], [number, number, number]> = { tall: [11, 26, 15], dot: [13, 13, 17], wide: [16, 20, 19], sleepy: [18, 8, 18] }; // width, height, half the gap

export function Buddy(props: { cast: Cast; state?: OrbState; level?: () => number; size: number; still?: boolean }) {
  return <Show when={props.cast.look} fallback={props.still ? <span class="orb-dot" style={{ width: `${props.size * .84}px`, height: `${props.size * .84}px`, margin: `${props.size * .08}px` }} /> : <Orb state={props.state || 'idle'} level={props.level} size={props.size} />}>{(k) => <Face {...props} look={k()} />}</Show>;
}

function Face(props: { look: Look; state?: OrbState; level?: () => number; size: number; still?: boolean }) {
  const id = createUniqueId();
  let svg!: SVGSVGElement, path!: SVGPathElement, eyes!: SVGGElement;
  const e = () => EYES[props.look.eye];
  onMount(() => {
    if (props.still || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0, last = 0, t = 0, lv = 0, x = 0, y = 0, blink = 2.4, on = true;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - last < 32) return; // 30 frames a second is plenty for a soft shape
      const dt = Math.min(.06, (now - last) / 1000 || .03); last = now; t += dt;
      const st = props.state || 'idle';
      lv += (Math.min(1, props.level?.() || 0) - lv) * .35;
      const busy = st === 'thinking' || st === 'working';
      path.setAttribute('d', outline(props.look, t * (busy ? 2.6 : 1.1), lv * (st === 'speaking' ? 1.6 : .9)));
      // eyes: up and around while thinking, on you while listening, wandering when idle
      const tx = st === 'thinking' ? Math.cos(t * 1.6) * 9 : st === 'working' ? Math.sin(t * 2.2) * 11 : st === 'idle' ? Math.sin(t * .5) * 7 : 0;
      const ty = st === 'thinking' ? -11 : st === 'working' ? 5 : st === 'listening' ? -3 - lv * 5 : 0;
      x += (tx - x) * .14; y += (ty - y) * .14;
      blink -= dt; if (blink < -.14) blink = 2 + Math.random() * 3.6;
      const lid = blink < 0 ? .1 : st === 'speaking' ? 1 - lv * .3 : st === 'listening' ? 1 + lv * .15 : 1;
      eyes.setAttribute('transform', `translate(${(88 + x).toFixed(1)} ${(92 + y).toFixed(1)}) scale(1 ${lid.toFixed(2)})`);
    };
    const sync = () => { cancelAnimationFrame(raf); if (on && !document.hidden) raf = requestAnimationFrame(tick); };
    const io = new IntersectionObserver((s) => { on = s[s.length - 1].isIntersecting; sync(); }); io.observe(svg);
    document.addEventListener('visibilitychange', sync);
    onCleanup(() => { cancelAnimationFrame(raf); io.disconnect(); document.removeEventListener('visibilitychange', sync); });
  });
  return (
    <svg ref={svg} class="buddy" viewBox="0 0 200 200" style={{ "--bs": `${props.size}px` }} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1=".35" y1="0" x2=".6" y2="1"><stop offset=".18" stop-color={props.look.top} /><stop offset="1" stop-color={props.look.low} /></linearGradient>
        <radialGradient id={id + 'r'} cx=".45" cy=".4" r=".62"><stop offset=".7" stop-color={props.look.low} stop-opacity="0" /><stop offset="1" stop-color={props.look.low} stop-opacity=".75" /></radialGradient>
      </defs>
      <path ref={path} d={outline(props.look)} fill={`url(#${id})`} />
      <Show when={props.size > 60}><path d={outline(props.look)} fill={`url(#${id}r)`} class="buddy-rim" /></Show>
      <g ref={eyes} transform="translate(88 92)" fill="#fff">
        <rect x={-e()[2] - e()[0] / 2} y={-e()[1] / 2} width={e()[0]} height={e()[1]} rx={Math.min(e()[0], e()[1]) / 2} />
        <rect x={e()[2] - e()[0] / 2} y={-e()[1] / 2} width={e()[0]} height={e()[1]} rx={Math.min(e()[0], e()[1]) / 2} />
      </g>
    </svg>
  );
}
