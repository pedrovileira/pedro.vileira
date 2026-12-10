'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import { TransitionLink } from './TransitionLink';
import { ContactHeroTitle } from './ContactHeroTitle';
import { prefersReducedMotion } from '@/lib/hooks';
import { clamp, projectRelease, rubberBand, stepSpring, VelocityTracker } from '@/lib/nav-physics';

// ✏️ PEDRO: ALTERE OS ITENS DO MENU AQUI
const links = [{ href: '/', label: 'HOME' }, { href: '/work', label: 'TRABALHOS' }, { href: '/lab/editor', label: 'IMAGE LAB' }, { href: '/contact', label: 'CONTATO' }, { href: '/quote', label: 'ORÇAMENTO' }];

// ⚡ PEDRO — AJUSTE FINO DA NAVBAR (barra → cápsula). Tudo em px / ms / rem.
const COLLAPSE_DISTANCE = 200;   // px de rolagem para a barra virar cápsula (limitado entre 140 e 220 conforme a altura da tela)
const TOP_EPS = 2;               // até aqui conta como "topo absoluto" (tolera subpixel de telas retina)
const IDLE_SETTLE_MS = 180;      // parou de rolar no meio do encolhimento → termina de virar cápsula sozinha
const CLICK_RELEASE_DIST = 64;   // depois de expandir por clique, volta a ser cápsula se a página rolar mais que isso
const CLICK_GRACE_MS = 350;      // ignora a inércia do scroll logo após o clique
const EDGE_GAP = 12;             // distância mínima da cápsula às bordas da tela
const DRAG_THRESHOLD = 6;        // px de movimento para um toque virar arraste (abaixo disso é clique)
const KEY_STEP = 32;             // px por toque nas setas ↑/↓ (acessibilidade)
const CAP_PAD_Y_REM = 0.62;      // respiro vertical da cápsula
const CAP_PAD_X_REM = 1.1;       // respiro lateral da cápsula
const P_OMEGA = 13;              // rapidez do encolhimento/expansão (mola crítica, sem overshoot)
const SPRING_OMEGA = 11.5;       // rigidez da mola do encaixe ao soltar
const SPRING_ZETA = 0.74;        // < 1 = overshoot discreto; 1 = sem overshoot
const PROJECT_S = 0.16;          // quanto da velocidade do arremesso vira deslocamento (s)
const RUBBER_MAX = 8;            // folga elástica máxima além do limite (precisa ser menor que EDGE_GAP)
const CHAOS_PV_ABOVE = 0.1;      // "PV" entra em caos quando o progresso passa daqui
const CHAOS_NAME_BELOW = 0.88;   // o nome fica em caos até o progresso chegar aqui; então se resolve em letras normais

type Phase = 'expanded' | 'morph' | 'compact';
type Api = {
  setMenuOpen: (v: boolean) => void;
  onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerMove: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerEnd: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onClick: (e: ReactMouseEvent<HTMLButtonElement>) => void;
  onKeyDown: (e: ReactKeyboardEvent<HTMLButtonElement>) => void;
};
const setInert = (el: Element, v: boolean) => { (el as HTMLElement & { inert: boolean }).inert = v; };

export function Navigation() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const probeRef = useRef<HTMLSpanElement>(null);
  const linksRef = useRef<HTMLElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const capsuleRef = useRef<HTMLButtonElement>(null);
  const pvRef = useRef<HTMLSpanElement>(null);
  const nameRef = useRef<HTMLSpanElement>(null);
  const api = useRef<Api | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('menu-open', open);
    api.current?.setMenuOpen(open);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    addEventListener('keydown', esc);
    return () => {
      document.documentElement.classList.remove('menu-open');
      removeEventListener('keydown', esc);
    };
  }, [open]);

  // ── Controlador da navbar ────────────────────────────────────────────────────────────────────
  // Um único listener de scroll e um loop de requestAnimationFrame que só roda enquanto algo se move.
  // Nenhum setState por frame: o progresso (--p) e a posição (--ty) são escritos direto no elemento,
  // e o CSS (globals.css, bloco "NAVBAR") interpola tamanho, opacidades e bordas a partir deles.
  useEffect(() => {
    const header = headerRef.current!, probe = probeRef.current!, links = linksRef.current!;
    const btn = btnRef.current!, capsule = capsuleRef.current!, pv = pvRef.current!, name = nameRef.current!;
    const logo = header.querySelector<HTMLElement>('.nav__logo')!;
    const root = document.documentElement;
    const mq = matchMedia('(prefers-reduced-motion: reduce)');

    const s = {
      scrollY: 0, lastScrollAt: 0,
      ratchet: 0,                         // maior progresso atingido desde que saiu do topo (só zera no topo absoluto)
      clickExpanded: false, clickAt: 0, clickY: 0, menuOpen: false,
      p: { x: 0, v: 0 }, pTarget: 0,      // progresso exibido (mola) e alvo
      pos: { x: 0, v: 0 }, yTarget: 0, springing: false, frac: 0, // posição vertical da cápsula (px) e fração 0..1 entre os limites
      drag: null as null | { id: number; startClientX: number; startClientY: number; startY: number; moved: boolean; tracker: VelocityTracker },
      dragEndAt: 0,
      phase: 'expanded' as Phase, pvChaos: false, nameChaos: false, wantFocus: false, needMeasure: true,
      y0: 16, safeTop: 0, safeBottom: 0, minY: EDGE_GAP, maxY: EDGE_GAP, collapseDist: COLLAPSE_DISTANCE,
    };
    let raf = 0, last = 0;

    const readScroll = () => { s.scrollY = Math.max(0, window.scrollY || root.scrollTop || 0); return s.scrollY; };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(frame); };
    const saveFrac = () => { const span = s.maxY - s.minY; s.frac = span > 1 ? clamp((s.pos.x - s.minY) / span, 0, 1) : 0; };

    // Mede o que depende de layout/fonte/viewport. Roda no mount, em resize/rotação/barra do navegador mobile e quando a fonte carrega.
    const measure = () => {
      const pcs = getComputedStyle(probe);
      s.y0 = parseFloat(pcs.height) || 16;                    // topo da barra expandida (--sp-2)
      s.safeTop = parseFloat(pcs.paddingTop) || 0;            // safe areas (notch / home indicator)
      s.safeBottom = parseFloat(pcs.paddingBottom) || 0;
      const vv = window.visualViewport;
      const vTop = vv?.offsetTop ?? 0, vH = vv?.height ?? window.innerHeight, vw = root.clientWidth;
      const rem = parseFloat(getComputedStyle(root).fontSize) || 16;
      header.style.setProperty('--cap-pad-y', `${CAP_PAD_Y_REM * rem}px`);
      const hcs = getComputedStyle(header);
      const border = parseFloat(hcs.borderTopWidth) || 0;
      const contentH = header.getBoundingClientRect().height - 2 * (parseFloat(hcs.paddingTop) || 0) - 2 * border;
      const capH = contentH + 2 * CAP_PAD_Y_REM * rem + 2 * border;
      const capW = Math.min(name.offsetWidth + 2 * CAP_PAD_X_REM * rem + 2 * border, vw - 2 * EDGE_GAP);
      header.style.setProperty('--cap-left', `${Math.max(EDGE_GAP, (vw - capW) / 2)}px`);
      s.minY = vTop + s.safeTop + EDGE_GAP;
      s.maxY = Math.max(s.minY, vTop + vH - capH - s.safeBottom - EDGE_GAP);
      s.collapseDist = clamp(vH * 0.22, 140, COLLAPSE_DISTANCE + 20);
      // a posição é guardada como fração: se a barra do navegador mobile aparecer/sumir, a cápsula continua colada onde estava
      if (!s.drag && !s.springing) s.pos.x = s.minY + s.frac * (s.maxY - s.minY);
      else s.pos.x = clamp(s.pos.x, s.minY - RUBBER_MAX, s.maxY + RUBBER_MAX);
    };

    // Regra do estado: a barra só volta ao tamanho original no topo absoluto (ou por clique / menu aberto).
    // O progresso só AUMENTA enquanto há rolagem (catraca): subir um pouco a página nunca expande.
    const computeTarget = (now: number) => {
      if (s.scrollY <= TOP_EPS) { s.ratchet = 0; s.clickExpanded = false; }
      else {
        s.ratchet = Math.max(s.ratchet, clamp(s.scrollY / s.collapseDist, 0, 1));
        if (s.ratchet < 1 && now - s.lastScrollAt > IDLE_SETTLE_MS) s.ratchet = 1; // parou no meio: termina de encolher
      }
      s.pTarget = s.menuOpen || s.clickExpanded ? 0 : s.ratchet;
    };

    const setPhase = (ph: Phase) => {
      s.phase = ph;
      header.dataset.phase = ph;
      const off = ph !== 'expanded';
      setInert(links, off); setInert(btn, off); setInert(logo, off); // itens ocultos saem da ordem de tab e dos leitores de tela
      if (ph === 'expanded' && s.wantFocus) { s.wantFocus = false; logo.focus({ preventScroll: true }); }
    };

    const apply = () => {
      const p = s.p.x;
      header.style.setProperty('--p', p.toFixed(4));
      header.style.setProperty('--ty', `${(s.y0 + (s.pos.x - s.y0) * p).toFixed(2)}px`);
      const ph: Phase = p < 0.004 ? 'expanded' : p > 0.996 ? 'compact' : 'morph';
      if (ph !== s.phase) setPhase(ph);
      // ChaosText: o estado é função do progresso, então nunca fica preso (em p=0 e p=1 as letras estão sempre normais)
      const rm = mq.matches;
      const pvOn = !rm && p > CHAOS_PV_ABOVE, nameOn = !rm && p < CHAOS_NAME_BELOW;
      if (pvOn !== s.pvChaos) { s.pvChaos = pvOn; pv.classList.toggle('is-chaos-preview', pvOn); }
      if (nameOn !== s.nameChaos) { s.nameChaos = nameOn; name.classList.toggle('is-chaos-preview', nameOn); }
    };

    function frame(t: number) {
      raf = 0;
      const dt = last ? Math.min(0.05, (t - last) / 1000) : 1 / 60;
      last = t;
      if (s.needMeasure) { s.needMeasure = false; measure(); }
      computeTarget(t);
      if (mq.matches) { s.p.x = s.pTarget; s.p.v = 0; }
      else { stepSpring(s.p, s.pTarget, dt, P_OMEGA, 1); s.p.x = clamp(s.p.x, 0, 1); }
      if (Math.abs(s.p.x - s.pTarget) < 5e-4 && Math.abs(s.p.v) < 2e-3) { s.p.x = s.pTarget; s.p.v = 0; }
      // topo absoluto: a posição personalizada só é descartada quando a barra já terminou de expandir (a cápsula "viaja" de volta junto)
      if (s.scrollY <= TOP_EPS && s.p.x === 0 && s.frac !== 0) { s.frac = 0; s.pos.x = s.minY; s.pos.v = 0; s.springing = false; }
      if (s.springing && !s.drag) {
        if (mq.matches) { s.pos.x = s.yTarget; s.pos.v = 0; }
        else {
          stepSpring(s.pos, s.yTarget, dt, SPRING_OMEGA, SPRING_ZETA);
          const lo = s.minY - RUBBER_MAX, hi = s.maxY + RUBBER_MAX;
          if (s.pos.x < lo || s.pos.x > hi) { s.pos.x = clamp(s.pos.x, lo, hi); s.pos.v = 0; } // nunca sai da tela
        }
        if (Math.abs(s.pos.x - s.yTarget) < 0.15 && Math.abs(s.pos.v) < 6) { s.pos.x = s.yTarget; s.pos.v = 0; s.springing = false; saveFrac(); }
      }
      apply();
      const idlePending = !s.menuOpen && !s.clickExpanded && s.scrollY > TOP_EPS && s.ratchet < 1;
      if (s.p.x !== s.pTarget || s.springing || idlePending || s.needMeasure) schedule();
      else last = 0;
    }

    const onScroll = () => {
      const y = readScroll();
      s.lastScrollAt = performance.now();
      // "retomou a navegação": depois de expandir por clique, rolar o bastante volta para a cápsula
      if (s.clickExpanded && s.lastScrollAt - s.clickAt > CLICK_GRACE_MS && Math.abs(y - s.clickY) > CLICK_RELEASE_DIST) s.clickExpanded = false;
      schedule();
    };
    const remeasure = () => { s.needMeasure = true; schedule(); };

    api.current = {
      setMenuOpen: (v) => { s.menuOpen = v; schedule(); },
      onPointerDown: (e) => {
        if (s.phase !== 'compact' || (e.pointerType === 'mouse' && e.button !== 0)) return;
        s.drag = { id: e.pointerId, startClientX: e.clientX, startClientY: e.clientY, startY: s.pos.x, moved: false, tracker: new VelocityTracker() };
        s.springing = false; s.pos.v = 0;
        try { capsule.setPointerCapture(e.pointerId); } catch { /* alguns navegadores recusam captura em pointercancel */ }
      },
      onPointerMove: (e) => {
        const d = s.drag;
        if (!d || d.id !== e.pointerId) return;
        if (!d.moved) {
          if (Math.hypot(e.clientX - d.startClientX, e.clientY - d.startClientY) <= DRAG_THRESHOLD) return;
          d.moved = true; // sem reancorar: a cápsula passa a acompanhar exatamente o deslocamento do dedo/mouse desde o início do gesto
          header.classList.add('is-dragging');
        }
        e.preventDefault();
        s.pos.x = rubberBand(d.startY + (e.clientY - d.startClientY), s.minY, s.maxY, RUBBER_MAX);
        d.tracker.push(performance.now(), s.pos.x);
        apply(); // direto, sem esperar o próximo frame: segue o dedo em tempo real
      },
      onPointerEnd: (e) => {
        const d = s.drag;
        if (!d || d.id !== e.pointerId) return;
        s.drag = null;
        header.classList.remove('is-dragging');
        try { capsule.releasePointerCapture(e.pointerId); } catch { /* já liberado */ }
        if (!d.moved) return; // foi um toque: o onClick cuida
        const now = performance.now();
        s.dragEndAt = now;
        const v = e.type === 'pointercancel' ? 0 : d.tracker.velocity(now);
        s.pos.v = v;
        s.yTarget = projectRelease(s.pos.x, v, s.minY, s.maxY, PROJECT_S);
        s.springing = true;
        schedule();
      },
      onClick: (e) => {
        if (performance.now() - s.dragEndAt < 80) { e.preventDefault(); return; } // o "click" que sobra depois de um arraste
        if (s.phase !== 'compact') return;
        s.clickExpanded = true; s.clickAt = performance.now(); s.clickY = s.scrollY;
        s.wantFocus = e.detail === 0; // click vindo do teclado: leva o foco para a barra expandida
        schedule();
      },
      onKeyDown: (e) => {
        const dir = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
        if (!dir || s.phase !== 'compact') return;
        e.preventDefault();
        s.yTarget = clamp((s.springing ? s.yTarget : s.pos.x) + dir * KEY_STEP, s.minY, s.maxY);
        s.springing = true; schedule();
      },
    };

    // início: sem animação (ex.: recarregou no meio da página → já nasce cápsula)
    header.dataset.phase = 'expanded';
    measure(); readScroll(); computeTarget(performance.now());
    s.p.x = s.pTarget; apply();
    schedule();

    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', remeasure);
    addEventListener('orientationchange', remeasure);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', remeasure); // barra de endereço dinâmica do iOS/Android
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    fonts?.ready.then(remeasure);
    fonts?.addEventListener?.('loadingdone', remeasure);
    const ro = new ResizeObserver(remeasure);
    ro.observe(name);
    mq.addEventListener('change', remeasure);

    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('scroll', onScroll);
      removeEventListener('resize', remeasure);
      removeEventListener('orientationchange', remeasure);
      vv?.removeEventListener('resize', remeasure);
      fonts?.removeEventListener?.('loadingdone', remeasure);
      ro.disconnect();
      mq.removeEventListener('change', remeasure);
      api.current = null;
    };
  }, []);

  return (
    <>
      <header ref={headerRef} className="nav nav--float" data-phase="expanded">
        <TransitionLink href="/" className="nav__logo" label="PEDRO VILEIRA" onNavigate={() => setOpen(false)} aria-label="Pedro Vileira — Home">
          <>
            {/* "PV" (barra expandida) e o nome (cápsula) usam o mesmo ChaosText do site; o estado do caos é controlado pela Navigation (classe is-chaos-preview nestes wrappers) */}
            <span ref={pvRef} className="nav__layer nav__logo-short" aria-hidden="true">
              <ContactHeroTitle lines={['PV']} as="span" manual />
            </span>
            <span ref={nameRef} className="nav__layer nav__compact-name t-display" aria-hidden="true">
              <ContactHeroTitle lines={['PEDRO VILEIRA']} as="span" manual />
            </span>
          </>
        </TransitionLink>
        <nav ref={linksRef} aria-label="Main" className="nav__links">
          {links.map((l) => (
            <TransitionLink key={l.href} href={l.href} label={l.label} aria-current={(l.href === '/' ? path === '/' : path.startsWith(l.href)) ? 'page' : undefined}>{l.label}</TransitionLink>
          ))}
        </nav>
        <button ref={btnRef} className="nav__btn" aria-expanded={open} aria-controls="menu" onClick={() => setOpen(!open)}>{open ? 'CLOSE' : 'MENU'}</button>
        {/* Cápsula compacta: um único botão cobre toda a área (clique expande; arrastar move). Só existe visualmente no estado compacto. */}
        <button
          ref={capsuleRef}
          type="button"
          className="nav__capsule"
          aria-label="Expandir navegação — PEDRO VILEIRA"
          aria-expanded="false"
          onPointerDown={(e) => api.current?.onPointerDown(e)}
          onPointerMove={(e) => api.current?.onPointerMove(e)}
          onPointerUp={(e) => api.current?.onPointerEnd(e)}
          onPointerCancel={(e) => api.current?.onPointerEnd(e)}
          onClick={(e) => api.current?.onClick(e)}
          onKeyDown={(e) => api.current?.onKeyDown(e)}
        />
      </header>
      {/* sonda invisível: lê topo da barra (--sp-2) e safe areas em px */}
      <span ref={probeRef} className="nav__probe" aria-hidden="true" />
      <div id="menu" className={`menu ${open ? 'is-open' : ''}`} inert={!open}>
        <nav aria-label="Mobile">
          {links.map((l, i) => (
            <TransitionLink key={l.href} href={l.href} label={l.label} onNavigate={() => setOpen(false)} className="menu__item t-headline" style={{ '--i': i } as CSSProperties}>{l.label}</TransitionLink>
          ))}
        </nav>
      </div>
    </>
  );
}
