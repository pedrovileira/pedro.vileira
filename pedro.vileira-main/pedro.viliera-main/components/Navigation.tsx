'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import { TransitionLink } from './TransitionLink';
import { ContactHeroTitle } from './ContactHeroTitle';

// ✏️ PEDRO: ALTERE OS ITENS DO MENU AQUI
const links = [{ href: '/', label: 'HOME' }, { href: '/work', label: 'TRABALHOS' }, { href: '/lab/editor', label: 'IMAGE LAB' }, { href: '/contact', label: 'CONTATO' }, { href: '/quote', label: 'ORÇAMENTO' }];

const EDGE_GAP = 12;
const COLLAPSE_DISTANCE = 180;
const COMPACT_THRESHOLD = 176;

export function Navigation() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [compact, setCompact] = useState(false);
  const [clickExpanded, setClickExpanded] = useState(false);
  const [chaosPreview, setChaosPreview] = useState(false);
  const [collapseProgress, setCollapseProgress] = useState(0);
  const [compactTop, setCompactTop] = useState(EDGE_GAP + 8);
  const [dragging, setDragging] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const dragRef = useRef({ active: false, moved: false, pointerId: -1, startY: 0, startTop: 0 });
  const isCompact = compact && !clickExpanded;

  // Executa o ChaosText apenas durante a entrada no estado compacto.
  // Em seguida remove a prévia para revelar novamente as letras originais.
  useEffect(() => {
    if (!isCompact) {
      setChaosPreview(false);
      return;
    }
    setChaosPreview(true);
    const timer = window.setTimeout(() => setChaosPreview(false), 1050);
    return () => window.clearTimeout(timer);
  }, [isCompact]);

  useEffect(() => {
    document.documentElement.classList.toggle('menu-open', open);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    addEventListener('keydown', esc);
    return () => {
      document.documentElement.classList.remove('menu-open');
      removeEventListener('keydown', esc);
    };
  }, [open]);

  // A navbar só expande automaticamente no topo absoluto. Subir a página não altera o estado.
  // O progresso é atualizado continuamente para que a redução acompanhe a rolagem.
  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const y = Math.max(0, window.scrollY || 0);
        const progress = Math.min(1, y / COLLAPSE_DISTANCE);
        setCollapseProgress(progress);
        if (y <= 2) {
          setCompact(false);
          setClickExpanded(false);
          setCompactTop(EDGE_GAP + 8);
        } else {
          setClickExpanded(false);
          if (y >= COMPACT_THRESHOLD) setCompact(true);
        }
      });
    };
    update();
    addEventListener('scroll', update, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener('scroll', update);
    };
  }, []);

  const clampTop = useCallback((top: number) => {
    const height = headerRef.current?.getBoundingClientRect().height ?? 48;
    const safeTop = EDGE_GAP + (window.visualViewport?.offsetTop ?? 0);
    const safeBottom = window.innerHeight - height - EDGE_GAP;
    return Math.max(safeTop, Math.min(top, safeBottom));
  }, []);

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (!isCompact || !(event.target as HTMLElement).closest('.nav__compact-link')) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    dragRef.current = {
      active: true,
      moved: false,
      pointerId: event.pointerId,
      startY: event.clientY,
      startTop: headerRef.current?.getBoundingClientRect().top ?? compactTop,
    };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch {}
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag.active || drag.pointerId !== event.pointerId) return;
    const delta = event.clientY - drag.startY;
    if (Math.abs(delta) > 5) {
      drag.moved = true;
      setDragging(true);
    }
    if (drag.moved) {
      event.preventDefault();
      setCompactTop(clampTop(drag.startTop + delta));
    }
  };

  const finishDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag.active || drag.pointerId !== event.pointerId) return;
    drag.active = false;
    setDragging(false);
    if (drag.moved) {
      const height = headerRef.current?.getBoundingClientRect().height ?? 48;
      const currentTop = headerRef.current?.getBoundingClientRect().top ?? compactTop;
      const midpoint = window.innerHeight / 2;
      const snappedTop = currentTop + height / 2 < midpoint
        ? EDGE_GAP + (window.visualViewport?.offsetTop ?? 0)
        : window.innerHeight - height - EDGE_GAP;
      setCompactTop(clampTop(snappedTop));
      // Mantém o gesto como arraste, sem disparar o clique no link.
      requestAnimationFrame(() => { drag.moved = false; });
    }
  };

  const handleCompactClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (dragRef.current.moved) {
      event.preventDefault();
      event.stopPropagation();
      dragRef.current.moved = false;
      return;
    }
    if (isCompact) {
      event.preventDefault();
      event.stopPropagation();
      setClickExpanded(true);
      setCollapseProgress(0);
    }
  };

  const progressScale = 1 - collapseProgress * 0.76;
  const navStyle = {
    '--nav-compact-top': `${compactTop}px`,
    '--nav-collapse-progress': collapseProgress,
    transform: isCompact ? undefined : `translateX(-50%) scaleX(${progressScale}) scaleY(${1 - collapseProgress * 0.12})`,
  } as CSSProperties;

  return (
    <>
      <header
        ref={headerRef}
        className={`nav nav--float${isCompact ? ' nav--compact' : ''}${chaosPreview ? ' is-chaos-preview' : ''}${clickExpanded ? ' nav--click-expanded' : ''}${dragging ? ' is-dragging' : ''}`}
        style={navStyle}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
      >
        <TransitionLink
          href="/"
          className={`nav__logo${isCompact ? ' nav__compact-link' : ''}`}
          label="PEDRO VILEIRA"
          onNavigate={() => setOpen(false)}
          aria-label="Pedro Vileira — Home"
          onClick={handleCompactClick}
        >
          <>
            <span className="nav__logo-short">PV</span>
            <ContactHeroTitle lines={['PEDRO VILEIRA']} as="span" className="nav__compact-name" />
          </>
        </TransitionLink>
        <nav aria-label="Main" className="nav__links" aria-hidden={isCompact} inert={isCompact}>
          {links.map((l) => (
            <TransitionLink key={l.href} href={l.href} label={l.label} aria-current={(l.href === '/' ? path === '/' : path.startsWith(l.href)) ? 'page' : undefined}>{l.label}</TransitionLink>
          ))}
        </nav>
        <button className="nav__btn" aria-expanded={open} aria-controls="menu" onClick={() => setOpen(!open)} tabIndex={isCompact ? -1 : 0}>{open ? 'CLOSE' : 'MENU'}</button>
      </header>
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
