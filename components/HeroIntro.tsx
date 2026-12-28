'use client';
import { useEffect, useRef } from 'react';

// Abertura da Home controlada pelo scroll. Anima as MESMAS letras do ChaosText do hero (translate/rotate/scale,
// que não brigam com o `transform` do hover), então o último quadro é o próprio layout original: sem troca de tela.
// Tudo é função do progresso (0 a 1), por isso voltar o scroll reproduz a animação ao contrário.

type Pose = [x: number, y: number, h: number, r: number]; // centro (fração da largura/altura), altura da letra (fração da tela), rotação

// ✏️ PEDRO — a composição gigante. Ordem: P E D R O, V I L E I R A
const DESKTOP: Pose[] = [
  [0.07, 0.33, 0.84, -9], [0.29, 0.17, 0.62, 7], [0.52, 0.36, 0.78, -4], [0.75, 0.19, 0.66, 11], [0.97, 0.35, 0.88, -7],
  [0.11, 0.87, 0.20, 6], [0.24, 0.84, 0.17, -8], [0.36, 0.89, 0.21, 4], [0.50, 0.85, 0.18, -5], [0.63, 0.88, 0.22, 9], [0.76, 0.84, 0.18, -6], [0.90, 0.87, 0.21, 5],
];
const MOBILE: Pose[] = [
  [0.16, 0.17, 0.40, -10], [0.86, 0.25, 0.34, 9], [0.20, 0.45, 0.38, 6], [0.84, 0.56, 0.36, -8], [0.38, 0.69, 0.29, 11],
  [0.09, 0.91, 0.09, 6], [0.23, 0.89, 0.08, -8], [0.36, 0.92, 0.095, 4], [0.50, 0.89, 0.085, -5], [0.63, 0.92, 0.095, 8], [0.77, 0.89, 0.085, -6], [0.91, 0.91, 0.095, 5],
];

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const phase = (p: number, a: number, b: number) => ease(clamp((p - a) / (b - a)));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function HeroIntro({ children }: { children: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const track = root.current;
    const hero = track?.querySelector<HTMLElement>('.hero');
    const title = hero?.querySelector<HTMLElement>('.hero__title');
    if (!track || !hero || !title) return;
    const letters = Array.from(title.querySelectorAll<HTMLElement>('.chaos__ch'));
    const motion = matchMedia('(prefers-reduced-motion: reduce)');

    let base: { x: number; y: number; h: number }[] = [];
    let block = { x: 0, y: 0, w: 0, h: 0 };
    let top = 0, vw = 0, vh = 0, raf = 0;

    // offsetTop/Left ignoram transforms: a medição é a posição final, mesmo no meio da animação
    const offset = (el: HTMLElement) => {
      let x = 0, y = 0;
      for (let n: HTMLElement | null = el; n && n !== hero; n = n.offsetParent as HTMLElement | null) { x += n.offsetLeft; y += n.offsetTop; }
      return { x, y };
    };

    const render = () => {
      raf = 0;
      if (motion.matches || !base.length) return;
      const range = track.offsetHeight - hero.offsetHeight;
      const p = clamp((top - track.getBoundingClientRect().top) / Math.max(1, range));
      const poses = vw < 768 ? MOBILE : DESKTOP;
      const heroTop = hero.getBoundingClientRect().top;
      const cx = vw / 2, cy = vh / 2 - heroTop; // centro da tela, em coordenadas do hero
      const s0 = Math.min((vw * (vw < 768 ? 0.92 : 0.7)) / block.w, (vh * 0.6) / block.h, 1);

      letters.forEach((el, i) => {
        const b = base[i], [px, py, ph, pr] = poses[i % poses.length];
        const lag = ((i * 5) % 12) / 240; // cada letra sai e chega num tempo próprio
        const out = phase(p, 0.06 + lag, 0.38 + lag);   // explosão
        const back = phase(p, 0.54 + lag, 0.82 + lag);  // reconstrução
        const drift = clamp((p - 0.38) / 0.2) - 0.5;    // respiro no auge, também preso ao scroll
        const sx = cx + (b.x - block.x) * s0, sy = cy + (b.y - block.y) * s0; // início: nome centralizado
        const bx = px * vw + drift * vw * 0.05 * (i % 2 ? 1 : -1), by = py * vh - heroTop + drift * vh * 0.04 * (i % 3 - 1);
        const big = (ph * vh) / b.h;
        const x = mix(mix(sx, bx, out), b.x, back);
        const y = mix(mix(sy, by, out), b.y, back);
        const s = mix(mix(s0, big, out), 1, back);
        const r = mix(mix(0, pr + drift * 6, out), 0, back);
        el.style.translate = `${(x - b.x).toFixed(1)}px ${(y - b.y).toFixed(1)}px`;
        el.style.scale = s.toFixed(4);
        el.style.rotate = `${r.toFixed(2)}deg`;
        // ChaosText: fontes, cores e símbolos entram letra a letra no auge e saem na reconstrução
        el.classList.toggle('is-chaos', i % 3 === 1 && p > 0.28 + lag && p < 0.6 + lag);
      });

      const reveal = phase(p, 0.8, 0.96);
      hero.style.setProperty('--pv-reveal', reveal.toFixed(3));
      hero.toggleAttribute('data-intro-hidden', reveal < 0.05);
    };
    const queue = () => { if (!raf) raf = requestAnimationFrame(render); };

    const measure = () => {
      if (motion.matches) {
        letters.forEach((el) => { el.style.translate = el.style.scale = el.style.rotate = ''; el.classList.remove('is-chaos'); });
        hero.removeAttribute('data-intro-hidden');
        hero.style.top = '';
        return;
      }
      vw = document.documentElement.clientWidth;
      vh = window.innerHeight;
      top = Math.min(0, vh - hero.offsetHeight); // hero mais alto que a tela: gruda pelo final, sem cortar nada
      hero.style.top = `${top}px`;
      base = letters.map((el) => { const o = offset(el); return { x: o.x + el.offsetWidth / 2, y: o.y + el.offsetHeight / 2, h: el.offsetHeight }; });
      const o = offset(title);
      block = { x: o.x + title.offsetWidth / 2, y: o.y + title.offsetHeight / 2, w: title.offsetWidth, h: title.offsetHeight };
      queue();
    };

    const ro = new ResizeObserver(measure);
    ro.observe(hero); ro.observe(title);
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', measure);
    motion.addEventListener('change', measure);
    document.fonts.addEventListener('loadingdone', measure);
    document.fonts.ready.then(measure);
    measure();
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('scroll', queue);
      window.removeEventListener('resize', measure);
      motion.removeEventListener('change', measure);
      document.fonts.removeEventListener('loadingdone', measure);
    };
  }, []);

  return <div ref={root} className="pv-intro">{children}</div>;
}
