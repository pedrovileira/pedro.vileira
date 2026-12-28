'use client';
import { useEffect, useRef, useState } from 'react';
import { TransitionLink } from './TransitionLink';
import { usePageTransition } from './PageTransition';
import s from './HomeCarousel.module.css';

type Item = { slug: string; title: string; sources: string[] };
type Loaded = Item & { src: string };
const SLOTS = 7;
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const easeOut = (x: number) => 1 - (1 - x) ** 3;

const load = (src: string) => new Promise<string>((ok, no) => {
  const i = new window.Image();
  i.onload = () => ok(src); i.onerror = no; i.src = src;
});

// Sem capa, o projeto fica de fora.
async function resolve(item: Item): Promise<Loaded | null> {
  for (const src of item.sources) {
    try { return { ...item, src: await load(src) }; } catch {}
  }
  return null;
}

export function HomeCarousel({ items }: { items: Item[] }) {
  const [list, setList] = useState<Loaded[]>([]);
  const stage = useRef<HTMLDivElement>(null);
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
    const el = stage.current!, n = list.length;
    if (!n) return;
    const slides = Array.from(el.querySelectorAll<HTMLAnchorElement>('a'));
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const mod = (i: number) => ((i % n) + n) % n;

    let w = 0;
    const ro = new ResizeObserver(() => { w = slides[0].offsetWidth; }); ro.observe(el);
    w = slides[0].offsetWidth;

    let pos = 0, target = 0, raf = 0;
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
      const base = Math.round(pos);
      slides.forEach((a, j) => {
        const v = base + j - (SLOTS >> 1), i = mod(v), it = list[i];
        a.style.transform = `translate3d(${(v - pos) * step()}px,0,0)`;
        const img = a.firstElementChild as HTMLImageElement;
        if (a.dataset.i !== String(i)) {
          a.dataset.i = String(i); img.src = it.src; a.href = `/work/${it.slug}`; a.setAttribute('aria-label', it.title);
        }
        a.tabIndex = v === Math.round(target) ? 0 : -1;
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
    };
  }, [list]);

  return (
    <section className={s.root} aria-label="Trabalhos" aria-roledescription="carrossel">
      <div ref={stage} className={s.stage} data-cursor="drag">
        {Array.from({ length: SLOTS }, (_, j) => (
          <a key={j} className={s.slide} draggable={false}>{/* eslint-disable-next-line */}<img alt="" draggable={false} /></a>
        ))}
      </div>
      <div className={s.controls}>
        <button type="button" className={s.arrow} onClick={() => api.current(-1)} aria-label="Projeto anterior">←</button>
        <TransitionLink href="/work" label="TRABALHOS" className={s.all}>Veja os meus trabalhos</TransitionLink>
        <button type="button" className={s.arrow} onClick={() => api.current(1)} aria-label="Próximo projeto">→</button>
      </div>
    </section>
  );
}
