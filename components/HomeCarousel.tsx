'use client';
import { useEffect, useRef, useState } from 'react';
import { TransitionLink } from './TransitionLink';
import { usePageTransition } from './PageTransition';
import s from './HomeCarousel.module.css';

type Item = { slug: string; title: string; sources: string[] };
// Intensidade do vidro (0 desliga). O efeito é estático e independe da transição.
const EDGE = 1.0; // força da refração e da ampliação
const RGB = 1.0;  // aberração cromática
const BEVEL = 0.26; // largura da borda que refrata, em fração da altura
const RADIUS = 0.14; // raio dos cantos, em fração da altura (igual ao do CSS)
const VERT = `attribute vec2 a; uniform vec4 r; uniform vec2 res; varying vec2 p;
void main(){ p = r.xy + a * r.zw; vec2 c = p / res * 2.0 - 1.0; gl_Position = vec4(c.x, -c.y, 0.0, 1.0); }`;

// Cada capa É a placa de vidro: a refração é calculada nas coordenadas da própria imagem,
// seguindo o retângulo arredondado inteiro. Sem lente fixa, senos, ruído ou tempo.
const FRAG = `precision highp float;
varying vec2 p; uniform vec4 card; uniform sampler2D tex;
uniform float ratio; uniform float px; uniform float vel; uniform vec2 k;
// distância até a borda de um retângulo arredondado (negativa por dentro)
float box(vec2 l, vec2 half_, float r){
  vec2 d = abs(l) - half_ + r;
  return min(max(d.x, d.y), 0.0) + length(max(d, 0.0)) - r;
}
vec3 read(vec2 q){
  float ca = card.z / card.w;
  vec2 fit = vec2(min(ca / ratio, 1.0), min(ratio / ca, 1.0));
  return texture2D(tex, (q / card.zw) * fit + 0.5).rgb;   // q relativo ao centro da placa
}
void main(){
  float h = card.w;
  vec2 half_ = card.zw * 0.5, l = p - card.xy - half_;
  float d0 = box(l, half_, h * ${RADIUS.toFixed(3)});
  float a = clamp(0.5 - d0 / px, 0.0, 1.0);
  if (a <= 0.0) discard;

  float bevel = h * BEVEL;                       // espessura da borda curva
  vec2 e = max(abs(l) - half_ + bevel, 0.0);
  vec2 nrm = sign(l) * e / max(length(e), 1e-4); // normal contínua: gira suavemente nos cantos
  float t = clamp(1.0 + box(l, half_, bevel) / bevel, 0.0, 1.0);
  float curve = 1.0 - sqrt(1.0 - 0.96 * t * t);  // perfil de vidro grosso: forte só perto da borda

  // corpo do vidro: ampliação contínua, um pouco maior no centro que nas extremidades
  vec2 n = l / half_, n2 = n * n;
  float zoom = 1.0 - k.x * (0.07 - 0.028 * dot(n2, n2));
  vec2 bend = nrm * h * 0.13 * curve * k.x;
  vec2 q = l * zoom - bend;
  q.x += vel * h * 0.045 * k.x * (1.0 - n2.x);   // a imagem "atrasa" dentro do vidro ao mover

  vec2 ab = bend * (0.045 + 0.03 * abs(vel)) * k.y; // dispersão RGB, só onde há curvatura
  vec3 c = vec3(read(q - ab).r, read(q).g, read(q + ab).b);

  // reflexo da própria superfície: filete na aresta, mais claro no lado voltado para a luz
  float light = pow(abs(dot(nrm, normalize(vec2(-0.6 + vel * 0.9, -0.8)))), 3.0);
  float rim = 1.0 - smoothstep(0.0, h * 0.012, -d0);
  float shine = rim * (0.1 + 0.42 * light) + 0.09 * t * t * t * light;
  c *= 1.0 - 0.07 * t * t * (1.0 - light);       // leve profundidade no lado oposto
  c += shine * (1.0 - c);
  gl_FragColor = vec4(c * a, a);
}`.replace('BEVEL', BEVEL.toFixed(3));

type Loaded = Item & { img: HTMLImageElement; gl: boolean };
const SLOTS = 7;
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const easeOut = (x: number) => 1 - (1 - x) ** 3;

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

    let gl = cv.getContext('webgl', { alpha: true, antialias: true });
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
        for (const u of ['r', 'res', 'card', 'ratio', 'px', 'vel', 'k']) loc[u] = g.getUniformLocation(program, u);
        g.uniform2f(loc.k, EDGE, RGB);
      }
    }
    // Textura no tamanho em que será exibida: nítida e sem serrilhado cintilando durante o deslize.
    const sizes = new Map<number, number>();
    const upload = (cardW: number, scale: number) => {
      const g = gl;
      if (!g) return;
      const max = Math.min(3072, g.getParameter(g.MAX_TEXTURE_SIZE) as number);
      list.forEach((it, i) => {
        if (!it.gl) return;
        const iw = it.img.naturalWidth, ih = it.img.naturalHeight;
        const need = cardW * scale * 1.14 * Math.max(1, (iw / ih) / (16 / 9)); // 1.14 = folga para a ampliação do vidro
        const f = Math.min(1, need / iw, max / iw, max / ih);
        const tw = Math.round(iw * f);
        const old = sizes.get(i);
        if (old && Math.abs(tw - old) < old * 0.15) return;
        const c = document.createElement('canvas');
        c.width = tw; c.height = Math.round(ih * f);
        const ctx = c.getContext('2d')!;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(it.img, 0, 0, c.width, c.height);
        let tex = textures.get(i);
        if (!tex) { tex = g.createTexture()!; textures.set(i, tex); }
        g.bindTexture(g.TEXTURE_2D, tex);
        for (const [p, val] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR]]) g.texParameteri(g.TEXTURE_2D, p, val);
        g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, c);
        sizes.set(i, tw);
      });
    };
    const lost = () => { gl = null; cv.style.display = 'none'; slides.forEach((a) => ((a.firstElementChild as HTMLElement).style.opacity = '1')); };
    cv.addEventListener('webglcontextlost', lost);
    cv.style.display = gl ? '' : 'none';

    let W = 0, H = 0, w = 0, dpr = 1;
    const resize = () => {
      W = el.clientWidth; H = el.clientHeight; w = slides[0].offsetWidth;
      // Resolução nativa da tela (até 3x), limitada a ~8 MP para não pesar.
      dpr = Math.min(devicePixelRatio || 1, 3, Math.sqrt(8e6 / Math.max(1, W * H)));
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      upload(w, dpr);
    };
    const ro = new ResizeObserver(resize); ro.observe(el); resize();

    let pos = 0, target = 0, raf = 0, vel = 0, lastPos = 0, lastTime = 0;
    let tween: { from: number; to: number; start: number; dur: number; ease: (x: number) => number } | null = null;
    // Desliza até o alvo. Se já estiver em movimento (ou após arrastar), só desacelera, sem tranco.
    const slideTo = (to: number, dur = 750, ease = tween ? easeOut : easeInOut) => {
      target = to;
      tween = { from: pos, to, start: performance.now(), dur: reduced ? 1 : dur, ease };
    };
    let drag: { x: number; y: number; start: number; moved: number; samples: [number, number][] } | null = null;
    let dragged = false;
    api.current = (d) => slideTo(Math.round(target) + d);
    const step = () => w * 1.09; // mesmo vão visível de antes entre o card central e os laterais

    const frame = (now: number) => {
      if (tween) {
        const x = Math.max(0, Math.min(1, (now - tween.start) / tween.dur));
        pos = tween.from + (tween.to - tween.from) * tween.ease(x);
        if (x === 1) tween = null;
      }
      // velocidade suavizada (-1 a 1): é o que faz o vidro reagir ao arraste e à inércia
      const dt = Math.max(1, Math.min(64, now - lastTime || 16));
      const goal = reduced ? 0 : Math.max(-1, Math.min(1, ((pos - lastPos) / dt) * 500));
      vel += (goal - vel) * (1 - Math.exp(-dt / 110));
      lastPos = pos; lastTime = now;
      const base = Math.round(pos), h = w * 0.5625;
      if (gl) { gl.viewport(0, 0, cv.width, cv.height); gl.clear(gl.COLOR_BUFFER_BIT); gl.uniform2f(loc.res, W, H); gl.uniform1f(loc.px, 1 / dpr); gl.uniform1f(loc.vel, vel); }
      slides.forEach((a, j) => {
        const v = base + j - (SLOTS >> 1), i = mod(v), it = list[i];
        const x = (v - pos) * step();
        a.style.transform = `translate3d(${x}px,0,0)`;
        const img = a.firstElementChild as HTMLImageElement;
        if (a.dataset.i !== String(i)) {
          a.dataset.i = String(i); img.src = it.img.src; a.href = `/work/${it.slug}`; a.setAttribute('aria-label', it.title);
        }
        a.tabIndex = v === Math.round(target) ? 0 : -1;
        const tex = gl ? textures.get(i) : undefined;
        img.style.opacity = tex ? '0' : '1';
        const cw = w, ch = h, cx = W / 2 + x - cw / 2, cy = (H - ch) / 2;
        if (!gl || !tex || cx - 2 > W || cx + cw + 2 < 0) return;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform4f(loc.r, cx - 2, cy - 2, cw + 4, ch + 4);
        gl.uniform4f(loc.card, cx, cy, cw, ch);
        gl.uniform1f(loc.ratio, it.img.naturalWidth / it.img.naturalHeight);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      });
      raf = requestAnimationFrame(frame);
    };
    const io = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(raf);
      if (e.isIntersecting) { raf = requestAnimationFrame(frame); }
    }, { rootMargin: '100px' });
    io.observe(el);

    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      dragged = false; tween = null; target = pos;
      drag = { x: e.clientX, y: e.clientY, start: pos, moved: 0, samples: [[e.timeStamp, e.clientX]] };
    };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      drag.moved = Math.max(drag.moved, Math.abs(dx));
      if (drag.moved > 6) { dragged = true; target = pos = drag.start - dx / step(); }
      drag.samples.push([e.timeStamp, e.clientX]);
      while (drag.samples.length > 2 && e.timeStamp - drag.samples[0][0] > 100) drag.samples.shift();
    };
    const up = (e: PointerEvent) => {
      if (!drag) return;
      if (dragged) {
        const [t0, x0] = drag.samples[0];
        const fling = e.type === 'pointerup' && e.timeStamp > t0 ? (x0 - e.clientX) / (e.timeStamp - t0) : 0; // px/ms
        const momentum = Math.max(-2, Math.min(2, (fling * 280) / step()));
        slideTo(Math.round(target + momentum), 600, easeOut);
      } else slideTo(Math.round(target), 600, easeOut);
      drag = null;
    };
    const click = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest('a');
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      if (dragged) { dragged = false; return; }
      const offset = slides.indexOf(a) - (SLOTS >> 1) + Math.round(pos) - Math.round(target);
      if (offset) slideTo(Math.round(target) + offset);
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
