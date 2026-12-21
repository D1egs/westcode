import { Show, createEffect, createSignal, on, onCleanup, onMount } from 'solid-js'
import './orb.css'

export type OrbState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'working'

/* ---------- critically damped spring ---------- */
class Spring {
  x: number
  v = 0
  constructor(init = 0, public k = 120) {
    this.x = init
  }
  step(target: number, dt: number) {
    const c = 2 * Math.sqrt(this.k)
    const a = this.k * (target - this.x) - c * this.v
    this.v += a * dt
    this.x += this.v * dt
    return this.x
  }
  snap(t: number) {
    this.x = t
    this.v = 0
  }
}

/* ---------- colour helpers ---------- */
type RGB = [number, number, number]
let probe: CanvasRenderingContext2D | null = null
function parseColor(css: string, fallback: RGB): RGB {
  if (!css) return fallback
  try {
    if (!probe) {
      const c = document.createElement('canvas')
      c.width = c.height = 1
      probe = c.getContext('2d', { willReadFrequently: true })
    }
    if (!probe) return fallback
    probe.clearRect(0, 0, 1, 1)
    probe.fillStyle = '#000'
    probe.fillStyle = css
    probe.fillRect(0, 0, 1, 1)
    const d = probe.getImageData(0, 0, 1, 1).data
    return [d[0] / 255, d[1] / 255, d[2] / 255]
  } catch {
    return fallback
  }
}
function rgb2hsl([r, g, b]: RGB): RGB {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b)
  const l = (mx + mn) / 2
  const d = mx - mn
  if (d === 0) return [0, 0, l]
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn)
  let h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  h /= 6
  return [h, s, l]
}
function hsl2rgb([h, s, l]: RGB): RGB {
  const f = (n: number) => {
    const k = (n + h * 12) % 12
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))
  }
  return [f(0), f(8), f(4)]
}
const css255 = (c: RGB) => `rgb(${Math.round(c[0] * 255)} ${Math.round(c[1] * 255)} ${Math.round(c[2] * 255)})`

/* ---------- shaders ---------- */
const VERT = `attribute vec2 a;void main(){gl_Position=vec4(a,0.0,1.0);}`

const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uRes;
uniform float uPhase, uPhase2, uScale, uRim, uThink, uWork, uSpeak, uLevel, uLight;
uniform vec3 uAccent, uText;

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p){
  float a = 0.5, s = 0.0;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 4; i++){ s += a * noise(p); p = m * p; a *= 0.5; }
  return s;
}
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

void main(){
  vec2 uv = (gl_FragCoord.xy * 2.0 - uRes) / min(uRes.x, uRes.y);
  float R = 0.84 * uScale;
  vec2 p = uv / R;
  float r = length(p);
  float aa = 2.0 / (min(uRes.x, uRes.y) * R);
  float mask = 1.0 - smoothstep(1.0 - aa * 1.5, 1.0 + aa * 0.5, r);
  if (mask <= 0.0) { gl_FragColor = vec4(0.0); return; }

  float z = sqrt(max(0.0, 1.0 - r * r));
  vec3 n = vec3(p, z);

  float t = uPhase;
  float ang = t * 0.35 + (1.0 - r) * (1.2 + uThink * 1.6);
  vec2 sp = rot(ang) * (p + n.xy * 0.18 * (1.0 - z));

  vec2 q = vec2(fbm(sp * 1.4 + vec2(0.0, t * 0.30)),
                fbm(sp * 1.4 + vec2(5.2, 1.3) - t * 0.25));
  vec2 base = sp * 1.6 + 2.2 * q + vec2(t * 0.15, -t * 0.10);
  vec2 off = vec2(0.035, 0.0) * (0.4 + r);
  float fg = fbm(base);
  float fr = fbm(base + off);
  float fb = fbm(base - off);

  float f = fg;
  // speaking: radial pulses
  float rings = sin(r * 13.0 - uPhase2 * 4.0) * 0.5 + 0.5;
  f += uSpeak * (0.1 + uLevel * 0.45) * rings * (1.0 - r * 0.5);
  // working: rotating bands
  float a = atan(p.y, p.x);
  float bands = smoothstep(0.25, 0.95, sin(a * 3.0 + uPhase2 * 1.4 + r * 4.0));
  f += uWork * 0.28 * bands * (0.4 + 0.6 * r);
  // audio level brightens
  f += uLevel * 0.12;
  f = clamp(f, 0.0, 1.2);

  // on a light page the depths are pale instead of black, or the orb reads as a dark hole
  vec3 deep = mix(uAccent * 0.16, mix(uAccent, vec3(1.0), 0.78), uLight);
  vec3 hi = mix(uAccent, uText, 0.55);
  vec3 col = mix(deep, uAccent, smoothstep(0.2, 0.7, f));
  col = mix(col, hi, smoothstep(0.62, 1.0, f) * 0.85);
  float chroma = fr - fb;
  col += vec3(chroma, 0.0, -chroma) * 0.45;

  // thinking: orbiting highlight
  vec2 hp = vec2(cos(uPhase2 * 1.3), sin(uPhase2 * 1.3)) * 0.55;
  float hd = length(p - hp);
  col += hi * exp(-hd * hd * 9.0) * uThink * 0.9;

  // lighting
  vec3 L = normalize(vec3(-0.5, 0.6, 0.65));
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  float dif = 0.62 + 0.38 * dot(n, L);
  float spec = pow(max(dot(n, H), 0.0), 56.0);
  float fres = pow(1.0 - z, 2.6);
  col *= mix(dif, 0.86 + 0.14 * dif, uLight);
  col += uText * spec * 0.55;
  col += mix(uAccent, uText, 0.5) * fres * (0.35 + uRim) * mix(1.1, 0.3, uLight);

  float alpha = mask * clamp(0.74 + 0.22 * f + fres * 0.5, 0.0, 1.0);
  col += (hash(gl_FragCoord.xy + uPhase) - 0.5) / 255.0;
  gl_FragColor = vec4(max(col, 0.0) * alpha, alpha);
}
`

const UNIFORMS = [
  'uRes', 'uPhase', 'uPhase2', 'uScale', 'uRim', 'uThink', 'uWork', 'uSpeak', 'uLevel', 'uLight', 'uAccent', 'uText',
] as const
type UName = (typeof UNIFORMS)[number]

interface GLCtx {
  gl: WebGLRenderingContext
  prog: WebGLProgram
  buf: WebGLBuffer
  loc: Record<UName, WebGLUniformLocation | null>
}

function compile(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type)
  if (!sh) return null
  gl.shaderSource(sh, src)
  gl.compileShader(sh)
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.warn('[Orb] shader compile failed:', gl.getShaderInfoLog(sh))
    gl.deleteShader(sh)
    return null
  }
  return sh
}

function initGL(canvas: HTMLCanvasElement): GLCtx | null {
  const gl = canvas.getContext('webgl', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'low-power',
  })
  if (!gl) return null
  const vs = compile(gl, gl.VERTEX_SHADER, VERT)
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG)
  if (!vs || !fs) return null
  const prog = gl.createProgram()
  if (!prog) return null
  gl.attachShader(prog, vs)
  gl.attachShader(prog, fs)
  gl.linkProgram(prog)
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.warn('[Orb] program link failed:', gl.getProgramInfoLog(prog))
    gl.deleteProgram(prog)
    return null
  }
  const buf = gl.createBuffer()
  if (!buf) return null
  gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.useProgram(prog)
  const aLoc = gl.getAttribLocation(prog, 'a')
  gl.enableVertexAttribArray(aLoc)
  gl.vertexAttribPointer(aLoc, 2, gl.FLOAT, false, 0, 0)
  gl.disable(gl.DEPTH_TEST)
  gl.disable(gl.BLEND)
  gl.clearColor(0, 0, 0, 0)
  const loc = {} as Record<UName, WebGLUniformLocation | null>
  for (const n of UNIFORMS) loc[n] = gl.getUniformLocation(prog, n)
  return { gl, prog, buf, loc }
}

/* ---------- component ---------- */
const DEF_ACCENT: RGB = [0.49, 0.61, 1]
const DEF_TEXT: RGB = [0.91, 0.92, 0.94]

export function Orb(props: {
  state: OrbState
  level?: () => number
  size?: number
  hue?: number
}) {
  const [fallback, setFallback] = createSignal(false)
  let wrap!: HTMLDivElement
  let canvas: HTMLCanvasElement | undefined
  let redraw: () => void = () => {}
  let recolor: () => void = () => {}
  let resize: () => void = () => {}

  const size = () => props.size ?? 180

  // sizing + hue changes
  createEffect(on([size, () => props.hue], () => {
    resize()
    recolor()
  }, { defer: true }))
  // state change: wake static render (reduced motion)
  createEffect(on(() => props.state, () => redraw(), { defer: true }))
  // CSS fallback: follow level reactively
  createEffect(() => {
    if (!fallback() || !wrap) return
    wrap.style.setProperty('--orb-level', String(Math.max(0, Math.min(1, props.level?.() ?? 0))))
  })

  onMount(() => {
    const root = document.documentElement
    let accent = DEF_ACCENT
    let text = DEF_TEXT
    let light = 0

    recolor = () => {
      const cs = getComputedStyle(root)
      accent = parseColor(cs.getPropertyValue('--accent').trim(), DEF_ACCENT)
      text = parseColor(cs.getPropertyValue('--text').trim(), DEF_TEXT)
      light = root.dataset.scheme === 'light' ? 1 : 0
      if (light) text = [1, 1, 1]
      if (props.hue !== undefined) {
        const [, s, l] = rgb2hsl(accent)
        accent = hsl2rgb([(((props.hue % 360) + 360) % 360) / 360, Math.max(s, 0.55), Math.min(Math.max(l, 0.5), 0.68)])
      }
      wrap.style.setProperty('--orb-color', css255(accent))
      redraw()
    }
    recolor()

    const mo = new MutationObserver(() => recolor())
    mo.observe(root, { attributes: true, attributeFilter: ['data-theme'] })

    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    let reduced = mq.matches

    const ctx = canvas ? initGL(canvas) : null
    if (!ctx || !canvas) {
      setFallback(true)
      onCleanup(() => mo.disconnect())
      return
    }
    const { gl, loc } = ctx
    const cv = canvas

    /* springs */
    const sScale = new Spring(1, 120)
    const sLevel = new Spring(0, 220)
    const sSwirl = new Spring(0.25, 120)
    const sRim = new Spring(0.5, 120)
    const sThink = new Spring(0, 120)
    const sWork = new Spring(0, 120)
    const sSpeak = new Spring(0, 120)
    let phase = 0
    let phase2 = 0
    let clock = 0

    const targets = () => {
      const st = props.state
      const lv = Math.max(0, Math.min(1, props.level?.() ?? 0))
      const breath = reduced ? 0 : 0.02 * Math.sin(clock * 1.3)
      let scale = 1 + breath
      let swirl = 0.25, rim = 0.5, think = 0, work = 0, speak = 0, level = 0
      switch (st) {
        case 'listening': scale = 1 + 0.15 * lv + breath * 0.5; swirl = 0.6 + lv * 0.9; rim = 0.8 + 0.5 * lv; level = lv; break
        case 'thinking': swirl = 1.6; rim = 0.7; think = 1; break
        case 'working': swirl = 0.85; rim = 0.65; work = 1; break
        case 'speaking': scale = 1 + 0.05 * lv + breath * 0.5; swirl = 0.7; rim = 0.8; speak = 1; level = lv; break
      }
      return { scale, swirl, rim, think, work, speak, level }
    }

    let glow = -1
    let glowScale = -1
    const stepAll = (dt: number) => {
      const t = targets()
      sScale.step(t.scale, dt)
      sLevel.step(t.level, dt)
      sSwirl.step(t.swirl, dt)
      sRim.step(t.rim, dt)
      sThink.step(t.think, dt)
      sWork.step(t.work, dt)
      sSpeak.step(t.speak, dt)
    }
    const snapAll = () => {
      const t = targets()
      sScale.snap(t.scale); sLevel.snap(0); sSwirl.snap(t.swirl); sRim.snap(t.rim)
      sThink.snap(t.think); sWork.snap(t.work); sSpeak.snap(t.speak)
    }

    const draw = () => {
      gl.viewport(0, 0, cv.width, cv.height)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform2f(loc.uRes, cv.width, cv.height)
      gl.uniform1f(loc.uPhase, phase)
      gl.uniform1f(loc.uPhase2, phase2)
      gl.uniform1f(loc.uScale, sScale.x)
      gl.uniform1f(loc.uRim, Math.max(0, sRim.x))
      gl.uniform1f(loc.uThink, Math.max(0, sThink.x))
      gl.uniform1f(loc.uWork, Math.max(0, sWork.x))
      gl.uniform1f(loc.uSpeak, Math.max(0, sSpeak.x))
      gl.uniform1f(loc.uLevel, Math.max(0, sLevel.x))
      gl.uniform1f(loc.uLight, light)
      gl.uniform3f(loc.uAccent, accent[0], accent[1], accent[2])
      gl.uniform3f(loc.uText, text[0], text[1], text[2])
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      // outer glow (cheap style props, only when changed)
      const g = Math.min(1, 0.28 + 0.32 * Math.max(0, sRim.x) + 0.3 * Math.max(0, sLevel.x))
      if (Math.abs(g - glow) > 0.004) { glow = g; wrap.style.setProperty('--orb-glow', g.toFixed(3)) }
      if (Math.abs(sScale.x - glowScale) > 0.004) { glowScale = sScale.x; wrap.style.setProperty('--orb-glow-scale', sScale.x.toFixed(3)) }
    }

    resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const px = Math.max(1, Math.round(size() * dpr))
      if (cv.width !== px || cv.height !== px) {
        cv.width = px
        cv.height = px
      }
      draw()
    }

    /* loop control */
    let raf = 0
    let last = 0
    let visible = document.visibilityState !== 'hidden'
    let onScreen = true
    let contextLost = false

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      if (last && now - last < 1000 / 60 - 1.5) return
      const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 1 / 60
      last = now
      clock += dt
      stepAll(dt)
      phase += dt * sSwirl.x
      phase2 += dt * (0.5 + sSwirl.x * 1.2)
      draw()
    }
    const stop = () => {
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      last = 0
    }
    const sync = () => {
      if (contextLost) return
      if (reduced) {
        stop()
        snapAll()
        draw()
        return
      }
      if (visible && onScreen) {
        if (!raf) { last = 0; raf = requestAnimationFrame(tick) }
      } else stop()
    }
    redraw = () => { if (reduced && !contextLost) { snapAll(); draw() } }

    const onVis = () => { visible = document.visibilityState !== 'hidden'; sync() }
    document.addEventListener('visibilitychange', onVis)

    const onMq = () => { reduced = mq.matches; if (!reduced) clock = 0; sync() }
    mq.addEventListener('change', onMq)

    const io = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((es) => {
          const e = es[es.length - 1]
          if (e) { onScreen = e.isIntersecting; sync() }
        })
      : null
    io?.observe(wrap)

    const onLost = (e: Event) => {
      e.preventDefault()
      contextLost = true
      stop()
      setFallback(true)
    }
    cv.addEventListener('webglcontextlost', onLost)

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null
    ro?.observe(wrap)

    snapAll()
    resize()
    sync()

    onCleanup(() => {
      stop()
      mo.disconnect()
      io?.disconnect()
      ro?.disconnect()
      document.removeEventListener('visibilitychange', onVis)
      mq.removeEventListener('change', onMq)
      cv.removeEventListener('webglcontextlost', onLost)
      redraw = () => {}
      recolor = () => {}
      resize = () => {}
      try {
        gl.deleteBuffer(ctx.buf)
        gl.deleteProgram(ctx.prog)
        gl.getExtension('WEBGL_lose_context')?.loseContext()
      } catch { /* context already gone */ }
    })
  })

  return (
    <div
      ref={wrap}
      class="orb"
      data-state={props.state}
      data-fallback={fallback() ? '' : undefined}
      style={{ width: `${size()}px`, height: `${size()}px` }}
    >
      <Show when={!fallback()} fallback={<div class="orb-fallback" />}>
        <canvas
          ref={(el) => (canvas = el)}
          class="orb-canvas"
          style={{ width: `${size()}px`, height: `${size()}px` }}
          aria-hidden="true"
        />
      </Show>
    </div>
  )
}

export default Orb
