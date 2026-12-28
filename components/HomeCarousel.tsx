'use client';
import { useEffect, useRef, useState } from 'react';
import { TransitionLink } from './TransitionLink';
import { usePageTransition } from './PageTransition';
import s from './HomeCarousel.module.css';

type Item = { slug: string; title: string; sources: string[] };
type Loaded = Item & { img: HTMLImageElement; gl: boolean };

// Ajustes do efeito (0 desliga)
const EDGE = 1.0;   // refração nas laterais
const LIQUID = 1.0; // deformação pela velocidade
const RGB = 1.0;    // aberração cromática
const SLOTS = 7;

const VERT = `attribute vec2 a; uniform vec4 r; uniform vec2 res; varying vec2 p;
void main(){ p = r.xy + a * r.zw; vec2 c = p / res * 2.0 - 1.0; gl_Position = vec4(c.x, -c.y, 0.0, 1.0); }`;

const FRAG = `precision highp float;
varying vec2 p; uniform vec2 res; uniform vec4 card; uniform sampler2D tex;
uniform float vel, time, ratio; uniform vec3 k;
void main(){
  float sx = p.x / res.x * 2.0 - 1.0;
  float e = smoothstep(0.42, 1.0, abs(sx)) * k.x;
  float v = clamp(abs(vel), 0.0, 1.0) * k.y;
  float h = card.w;
  vec2 q = p;
  float mid = card.y + h * 0.5;
  q.y = mid + (q.y - mid) / (1.0 + 0.2 * e * e);              // lente: a imagem cresce nas bordas
  float ridge = sin(p.x / res.x * 150.0 + sin(p.y / h * 5.0 + time) * 1.6); // vidro canelado
  q.x += ridge * e * h * 0.05 + sin(p.y / h * 9.0 + time * 1.7) * e * h * 0.025;
  q.y += sin(p.x / h * 7.0 - time * 1.3) * e * h * 0.03;
  q.x += sin(p.y / h * 6.0 + time * 4.0) * v * h * 0.07 + vel * k.y * h * 0.14 * sin(3.14159 * clamp((p.y - card.y) / h, 0.0, 1.0));
  q.y += sin((p.x - card.x) / card.z * 9.0 - time * 5.0) * v * h * 0.045;
  vec2 uv = (q - card.xy) / card.zw;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;
  float ca = card.z / card.w;
  vec2 fit = vec2(min(ca / ratio, 1.0), min(ratio / ca, 1.0));
  vec2 t = (uv - 0.5) * fit + 0.5;
  vec2 o = vec2((e * (0.009 + 0.006 * ridge) + v * 0.022) * k.z * sign(sx + vel), 0.0);
  vec3 c = vec3(texture2D(tex, t + o).r, texture2D(tex, t).g, texture2D(tex, t - o).b);
  c += max(ridge, 0.0) * e * 0.06;                             // brilho do vidro
  gl_FragColor = vec4(c, 1.0);
}`;

const load = (src: string, cors: boolean) => new Promise<HTMLImageElement>((ok, no) => {
  const i = new window.Image();
  if (cors) i.crossOrigin = 'anonymous';
  i.onload = () => ok(i); i.onerror = no; i.src = src;
});

// Tenta cada caminho: primeiro com CORS (WebGL), depois sem (só <img>). Sem capa, o projeto fica de fora.
async function resolve(item: Item): Promise<Loaded | null> {
  for (const src of item.sources) {
    try { return { ...item, img: await load(src, true), gl: true }; } catch {}
    try { return { ...item, img: await load(src, false), gl: false }; } catch {}
  }
  return null;
}

export function HomeCarousel({ items }: { items: Item[] }) {
  const [list, setList] = useState<Loaded[]>([]);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const api = useRef<(d: number) => void>(() => {});
  const { go } = usePageTransition();
  const goRef = useRef(go);
  goRef.current = go;

  useEffect(() => {
    let alive = true;
    Promise.all(items.map(resolve)).then((r) => { if (alive) setList(r.filter((x): x is Loaded => !!x)); });
    return () => { alive = false; };
  }, [items]);

  useEffect(() => {
    const el = stage.current!, cv = canvas.current!, n = list.length;
    if (!n) return;
    const slides = Array.from(el.querySelectorAll<HTMLAnchorElement>('a'));
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const mod = (i: number) => ((i % n) + n) % n;

    let gl = reduced ? null : cv.getContext('webgl', { alpha: true, antialias: true });
    let loc: Record<string, WebGLUniformLocation | null> = {};
    const textures = new Map<number, WebGLTexture>();
    let program: WebGLProgram | null = null, buffer: WebGLBuffer | null = null;
    if (gl) {
      const g = gl;
      program = g.createProgram()!;
      for (const [type, code] of [[g.VERTEX_SHADER, VERT], [g.FRAGMENT_SHADER, FRAG]] as const) {
        const sh = g.createShader(type)!;
        g.shaderSource(sh, code); g.compileShader(sh); g.attachShader(program, sh);
      }
      g.linkProgram(program);
      if (!g.getProgramParameter(program, g.LINK_STATUS)) gl = null;
      else {
        g.useProgram(program);
        buffer = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, buffer);
        g.bufferData(g.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), g.STATIC_DRAW);
        const a = g.getAttribLocation(program, 'a');
        g.enableVertexAttribArray(a); g.vertexAttribPointer(a, 2, g.FLOAT, false, 0, 0);
        for (const u of ['r', 'res', 'card', 'vel', 'time', 'ratio', 'k']) loc[u] = g.getUniformLocation(program, u);
        g.uniform3f(loc.k, EDGE, LIQUID, RGB);
        list.forEach((it, i) => {
          if (!it.gl) return;
          // Reduz capas grandes para no máximo 1600px (memória no celular)
          const c = document.createElement('canvas');
          const f = Math.min(1, 1600 / it.img.naturalWidth);
          c.width = Math.round(it.img.naturalWidth * f); c.height = Math.round(it.img.naturalHeight * f);
          c.getContext('2d')!.drawImage(it.img, 0, 0, c.width, c.height);
          const t = g.createTexture()!;
          g.bindTexture(g.TEXTURE_2D, t);
          for (const [p, val] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR]]) g.texParameteri(g.TEXTURE_2D, p, val);
          g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, c);
          textures.set(i, t);
        });
      }
    }
    const lost = () => { gl = null; cv.style.display = 'none'; slides.forEach((a) => ((a.firstElementChild as HTMLElement).style.opacity = '1')); };
    cv.addEventListener('webglcontextlost', lost);
    cv.style.display = gl ? '' : 'none';

    let W = 0, H = 0, w = 0, dpr = 1;
    const resize = () => {
      W = el.clientWidth; H = el.clientHeight; w = slides[0].offsetWidth;
      dpr = Math.min(devicePixelRatio || 1, 1.5);
      cv.width = W * dpr; cv.height = H * dpr;
    };
    const ro = new ResizeObserver(resize); ro.observe(el); resize();

    let pos = 0, target = 0, vel = 0, last = performance.now(), raf = 0;
    let drag: { x: number; y: number; start: number; moved: number; samples: [number, number][] } | null = null;
    let dragged = false;
    api.current = (d) => { target = Math.round(target) + d; };
    const step = () => w * 1.04;

    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05); last = now;
      const prev = pos;
      pos = reduced ? target : pos + (target - pos) * (1 - Math.exp(-dt * (drag ? 22 : 5.5)));
      const speed = dt ? (pos - prev) / dt : 0;
      vel += (Math.max(-1, Math.min(1, speed * 0.42)) - vel) * (1 - Math.exp(-dt * 8));
      const base = Math.round(pos), h = w * 0.5625;
      if (gl) { gl.viewport(0, 0, cv.width, cv.height); gl.clear(gl.COLOR_BUFFER_BIT); gl.uniform2f(loc.res, W, H); gl.uniform1f(loc.vel, vel); gl.uniform1f(loc.time, now / 1000); }
      slides.forEach((a, j) => {
        const v = base + j - (SLOTS >> 1), i = mod(v), it = list[i];
        const off = v - pos, x = off * step(), scale = 1 - Math.min(Math.abs(off), 1) * 0.1;
        a.style.transform = `translate3d(${x}px,0,0) scale(${scale})`;
        const img = a.firstElementChild as HTMLImageElement;
        if (a.dataset.i !== String(i)) {
          a.dataset.i = String(i); img.src = it.img.src; a.href = `/work/${it.slug}`; a.setAttribute('aria-label', it.title);
        }
        a.tabIndex = v === Math.round(target) ? 0 : -1;
        const tex = gl ? textures.get(i) : undefined;
        img.style.opacity = tex ? '0' : '1';
        const cw = w * scale, ch = h * scale, cx = W / 2 + x - cw / 2, cy = (H - ch) / 2;
        if (!gl || !tex || cx > W || cx + cw < 0) return;
        const padX = h * 0.2, padY = (H - ch) / 2;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform4f(loc.r, cx - padX, cy - padY, cw + padX * 2, ch + padY * 2);
        gl.uniform4f(loc.card, cx, cy, cw, ch);
        gl.uniform1f(loc.ratio, it.img.naturalWidth / it.img.naturalHeight);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      });
      raf = requestAnimationFrame(frame);
    };
    const io = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(raf);
      if (e.isIntersecting) { last = performance.now(); raf = requestAnimationFrame(frame); }
    }, { rootMargin: '100px' });
    io.observe(el);

    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      dragged = false; target = pos;
      drag = { x: e.clientX, y: e.clientY, start: pos, moved: 0, samples: [[e.timeStamp, e.clientX]] };
    };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      drag.moved = Math.max(drag.moved, Math.abs(dx));
      if (drag.moved > 6) { dragged = true; target = drag.start - dx / step(); }
      drag.samples.push([e.timeStamp, e.clientX]);
      while (drag.samples.length > 2 && e.timeStamp - drag.samples[0][0] > 100) drag.samples.shift();
    };
    const up = (e: PointerEvent) => {
      if (!drag) return;
      if (dragged) {
        const [t0, x0] = drag.samples[0];
        const fling = e.type === 'pointerup' && e.timeStamp > t0 ? (x0 - e.clientX) / (e.timeStamp - t0) : 0; // px/ms
        const momentum = Math.max(-2, Math.min(2, (fling * 280) / step()));
        target = Math.round(target + momentum);
      } else target = Math.round(target);
      drag = null;
    };
    const click = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest('a');
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      if (dragged) { dragged = false; return; }
      const offset = slides.indexOf(a) - (SLOTS >> 1) + Math.round(pos) - Math.round(target);
      if (offset) target = Math.round(target) + offset;
      else goRef.current(a.getAttribute('href')!, list[Number(a.dataset.i)].title);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') api.current(-1);
      if (e.key === 'ArrowRight') api.current(1);
    };
    const noDrag = (e: Event) => e.preventDefault();
    el.addEventListener('pointerdown', down); addEventListener('pointermove', move);
    addEventListener('pointerup', up); addEventListener('pointercancel', up);
    el.addEventListener('click', click); el.addEventListener('keydown', key); el.addEventListener('dragstart', noDrag);
    return () => {
      cancelAnimationFrame(raf); io.disconnect(); ro.disconnect();
      el.removeEventListener('pointerdown', down); removeEventListener('pointermove', move);
      removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      el.removeEventListener('click', click); el.removeEventListener('keydown', key); el.removeEventListener('dragstart', noDrag);
      cv.removeEventListener('webglcontextlost', lost);
      textures.forEach((t) => gl?.deleteTexture(t));
      if (gl) { gl.deleteProgram(program); gl.deleteBuffer(buffer); }
    };
  }, [list]);

  return (
    <section className={s.root} aria-label="Trabalhos" aria-roledescription="carrossel">
      <div ref={stage} className={s.stage} data-cursor="drag">
        {Array.from({ length: SLOTS }, (_, j) => (
          <a key={j} className={s.slide} draggable={false}>{/* eslint-disable-next-line */}<img alt="" draggable={false} /></a>
        ))}
        <canvas ref={canvas} aria-hidden="true" />
      </div>
      <div className={s.controls}>
        <button type="button" className={s.arrow} onClick={() => api.current(-1)} aria-label="Projeto anterior">←</button>
        <TransitionLink href="/work" label="TRABALHOS" className={s.all}>Veja os meus trabalhos</TransitionLink>
        <button type="button" className={s.arrow} onClick={() => api.current(1)} aria-label="Próximo projeto">→</button>
      </div>
    </section>
  );
}
