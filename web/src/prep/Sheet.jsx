// web/src/prep/Sheet.jsx
// A full-screen page over the app on phones, and a panel in the middle on wider screens.
import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Z_INDEX } from '../constants';
import { LogoLabel } from './brand';
import { Snap } from './pieces';
import { useLeave } from './motion';

let locks = 0, unlock = null;
const open = []; // one can be over another: the swaps over a recipe

/** Stops the page behind from scrolling, and puts it back where it was once the last page over it closes. */
export function useScrollLock(active = true) {
  useEffect(() => {
    if (!active) return undefined;
    locks += 1;
    if (locks === 1) {
      const { body } = document, scrollY = window.scrollY;
      const before = { position: body.style.position, top: body.style.top, width: body.style.width, overflow: body.style.overflow };
      Object.assign(body.style, { position: 'fixed', top: `-${scrollY}px`, width: '100%', overflow: 'hidden' });
      unlock = () => {
        Object.assign(body.style, before);
        window.scrollTo({ top: scrollY, behavior: 'instant' });
      };
    }
    return () => {
      locks -= 1;
      if (locks === 0) unlock();
    };
  }, [active]);
}

const isPanel = () => window.matchMedia('(min-width: 672px)').matches;

/** On phones it comes in from the right, and goes back there. */
export const Sheet = ({ label, onClose, zIndex = Z_INDEX.modal, banner = false, title, children }) => {
  const root = useRef(null), panelRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useScrollLock();
  useLeave(root, { part: '.ps-sheet-body', to: () => (isPanel() ? { transform: 'scale(.97)', opacity: 0 } : { transform: 'translateX(100%)' }), ms: isPanel() ? 180 : 320 });

  useEffect(() => {
    const opener = document.activeElement, own = {};
    open.push(own);
    panelRef.current?.focus({ preventScroll: true });
    // Only the one on top. The two cooking screens sit over a recipe and close on their own.
    const onKey = (e) => { if (e.key === 'Escape' && open.at(-1) === own && !document.querySelector(':is(.ps-voice, .ps-cook):not([data-gone])')) closeRef.current?.(); };
    window.addEventListener('keydown', onKey);
    return () => {
      open.splice(open.indexOf(own), 1);
      window.removeEventListener('keydown', onKey);
      opener?.focus?.({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <div ref={root} className="ps-sheet" data-scroll-lock="" style={{ zIndex }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={panelRef} className="ps-sheet-body ps-bench" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
        {banner ? (
          <div className="ps-apron is-inside">
            <div className="ps-apron-cloth">
              <div className="ps-apron-row" style={{ justifyContent: 'flex-start' }}>
                <Snap icon="back" label="Back" onClick={onClose} />
                <LogoLabel />
              </div>
            </div>
          </div>
        ) : (
          <div className="ps-sheet-head">
            <Snap icon="back" label="Back" onClick={onClose} />
            {title}
          </div>
        )}
        <div className="ps-sheet-scroll">{children}</div>
      </div>
    </div>,
    document.body,
  );
};

/** A small card in the middle, for one question. A tap next to it closes it. */
export const Pop = ({ label, onClose, zIndex = Z_INDEX.modal, children }) => {
  const root = useRef(null);
  useLeave(root, { part: '.ps-pop-card', to: { transform: 'scale(.97)', opacity: 0 }, ms: 170 });
  return (
    <div ref={root} className="ps-pop" style={{ zIndex }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="ps-card ps-pop-card ps-in" role="dialog" aria-modal="true" aria-label={label}>{children}</div>
    </div>
  );
};
