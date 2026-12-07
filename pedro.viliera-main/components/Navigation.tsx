'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import { TransitionLink } from './TransitionLink';
import { ContactHeroTitle } from './ContactHeroTitle';

// ✏️ PEDRO: ALTERE OS ITENS DO MENU AQUI
const links = [{ href: '/', label: 'HOME' }, { href: '/work', label: 'TRABALHOS' }, { href: '/lab/editor', label: 'IMAGE LAB' }, { href: '/contact', label: 'CONTATO' }, { href: '/quote', label: 'ORÇAMENTO' }];

const EDGE_GAP = 12;
const COMPACT_THRESHOLD = 56;

export function Navigation() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [compact, setCompact] = useState(false);
  const [compactTop, setCompactTop] = useState(EDGE_GAP + 8);
  const [dragging, setDragging] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const previousScrollY = useRef(0);
  const dragRef = useRef({ active: false, moved: false, pointerId: -1, startY: 0, startTop: 0 });

  useEffect(() => {
    document.documentElement.classList.toggle('menu-open', open);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    addEventListener('keydown', esc);
    return () => {
      document.documentElement.classList.remove('menu-open');
      removeEventListener('keydown', esc);
    };
  }, [open]);

  // Compacta ao descer e devolve a navbar ao topo assim que a rolagem muda de direção.
  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const currentY = Math.max(0, window.scrollY || 0);
        const delta = currentY - previousScrollY.current;
        if (currentY <= 8) {
          setCompact(false);
        } else if (delta > 0.5 && currentY > COMPACT_THRESHOLD) {
          setCompact(true);
        } else if (delta < -0.5) {
          setCompact(false);
        }
        previousScrollY.current = currentY;
      });
    };
    previousScrollY.current = window.scrollY || 0;
    setCompact(previousScrollY.current > COMPACT_THRESHOLD);
    addEventListener('scroll', update, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener('scroll', update);
    };
  }, []);

  // Ao expandir, a posição personalizada deixa de valer: a navbar volta ao topo original.
  useEffect(() => {
    if (!compact) {
      setCompactTop(EDGE_GAP + 8);
      dragRef.current.active = false;
    }
  }, [compact]);

  const clampTop = useCallback((top: number) => {
    const height = headerRef.current?.getBoundingClientRect().height ?? 48;
    const safeTop = EDGE_GAP + (window.visualViewport?.offsetTop ?? 0);
    const safeBottom = window.innerHeight - height - EDGE_GAP;
    return Math.max(safeTop, Math.min(top, safeBottom));
  }, []);

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (!compact || !(event.target as HTMLElement).closest('.nav__compact-link')) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    setDragging(true);
    dragRef.current = {
      active: true,
      moved: false,
      pointerId: event.pointerId,
      startY: event.clientY,
      startTop: headerRef.current?.getBoundingClientRect().top ?? compactTop,
    };
    try { (event.target as HTMLElement).closest('.nav__compact-link')?.setPointerCapture(event.pointerId); } catch {}
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag.active || drag.pointerId !== event.pointerId) return;
    const delta = event.clientY - drag.startY;
    if (Math.abs(delta) > 4) drag.moved = true;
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
      // Impede que o gesto de arraste seja interpretado como clique no link da marca.
      requestAnimationFrame(() => { drag.moved = false; });
    }
  };

  return (
    <>
      <header
        ref={headerRef}
        className={`nav nav--float${compact ? ' nav--compact is-chaos-preview' : ''}${dragging ? ' is-dragging' : ''}`}
        style={compact ? ({ '--nav-compact-top': `${compactTop}px` } as CSSProperties) : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
      >
        <TransitionLink
          href="/"
          className={`nav__logo${compact ? ' nav__compact-link' : ''}`}
          label="PEDRO VILEIRA"
          onNavigate={() => setOpen(false)}
          aria-label="Pedro Vileira — Home"
          onClick={(event: React.MouseEvent<HTMLAnchorElement>) => {
            if (dragRef.current.moved) {
              event.preventDefault();
              event.stopPropagation();
              dragRef.current.moved = false;
            }
          }}
        >
          <>
            <span className="nav__logo-short">PV</span>
            <ContactHeroTitle lines={['PEDRO VILEIRA']} as="span" className="nav__compact-name" />
          </>
        </TransitionLink>
        <nav aria-label="Main" className="nav__links" aria-hidden={compact} inert={compact}>
          {links.map((l) => (
            <TransitionLink key={l.href} href={l.href} label={l.label} aria-current={(l.href === '/' ? path === '/' : path.startsWith(l.href)) ? 'page' : undefined}>{l.label}</TransitionLink>
          ))}
        </nav>
        <button className="nav__btn" aria-expanded={open} aria-controls="menu" onClick={() => setOpen(!open)} tabIndex={compact ? -1 : 0}>{open ? 'CLOSE' : 'MENU'}</button>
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
