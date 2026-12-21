// The live Topography wallpaper from the WestCode app (its "contour" scene), OLED black.
(() => {
  const cv = document.getElementById('topo'); if (!cv) return;
  const gl = cv.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' }); if (!gl) return;
  const FRAG = `precision mediump float;
uniform vec2 uRes; uniform float uT; uniform vec2 uM; uniform float uMA;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),u.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),u.x),u.y);}
float fbm(vec2 p){float v=0.,a=.5;mat2 r=mat2(.8,.6,-.6,.8);for(int i=0;i<4;i++){v+=a*noise(p);p=r*p*2.02;a*=.5;}return v;}
void main(){
  vec2 uv=gl_FragCoord.xy/uRes; vec2 p=(gl_FragCoord.xy-.5*uRes)/uRes.y;
  vec2 m=uM*vec2(uRes.x/uRes.y,1.)*.5;
  float h=fbm(p*1.8+uT*.02)+.45*exp(-dot(p-m,p-m)*7.)*uMA;
  float k=h*16.; float l=abs(fract(k)-.5)*9.;
  float line=(1.-clamp(l,0.,1.))*(.35+.65*step(.8,fract(k/5.)));
  vec3 c=mix(vec3(.42),vec3(.24),h)*line*.7;
  c*=1.-.35*pow(length(uv-.5)*1.25,2.2);
  c+=(h21(gl_FragCoord.xy+uT)-.5)/255.;
  gl_FragColor=vec4(c,1.);
}`;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0,1);}'));
  gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(pr); gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  const U = (n) => gl.getUniformLocation(pr, n);
  const uRes = U('uRes'), uT = U('uT'), uM = U('uM'), uMA = U('uMA');
  const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const Q = Math.min(devicePixelRatio || 1, 1.5) * 0.75; // soft lines, cheap on laptops
  const size = () => { cv.width = Math.round(innerWidth * Q); cv.height = Math.round(innerHeight * Q); gl.viewport(0, 0, cv.width, cv.height); };
  size(); addEventListener('resize', size);
  let mx = 0, my = 0, tx = 0, ty = 0, ma = 0, tma = 0;
  addEventListener('pointermove', (e) => { tx = e.clientX / innerWidth * 2 - 1; ty = 1 - e.clientY / innerHeight * 2; tma = 1; }, { passive: true });
  document.addEventListener('pointerleave', () => (tma = 0));
  let t = 64, last = performance.now(), rush = 0; let raf = 0;
  addEventListener('era', () => (rush = 1));
  const frame = (now) => {
    mx += (tx - mx) * .06; my += (ty - my) * .06; ma += (tma - ma) * .04;
    gl.uniform2f(uRes, cv.width, cv.height); const dt = Math.min(.05, Math.max(0, (now - last) / 1000)); last = now; rush *= Math.exp(-dt * 1.7); t += dt * (1.6 + rush * 70); gl.uniform1f(uT, t);
    gl.uniform2f(uM, mx, my); gl.uniform1f(uMA, ma);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!CALM) raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  document.addEventListener('visibilitychange', () => { cancelAnimationFrame(raf); if (!document.hidden && !CALM) raf = requestAnimationFrame(frame); });
})();
// reveal sections as they scroll in
(() => {
  const els = document.querySelectorAll('.spread, .grid .tile, .facts>div, .steps li, .hero-shot, .final, details');
  if (!('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
  els.forEach((el, i) => { el.classList.add('rv'); el.style.transitionDelay = (i % 4) * 70 + 'ms'; io.observe(el); });
})();
