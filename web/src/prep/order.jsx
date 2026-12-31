// web/src/prep/order.jsx
// How an order travels through the kitchen: the docket it's written on, the steel rail it hangs from, and the small chits for messages.
import React, { useEffect, useRef, useState } from 'react';
import { give, isFlung } from '../helpers/motion';
import { useLeave } from './motion';
import { Icon } from './pieces';

/** One line of a docket: the quantity, the red rule, and what it is. onPick makes it a button that goes to where it's changed. */
export const DocketLine = ({ amount, says, more, label, onPick }) => {
  const inside = (
    <>
      <b key={amount} className="ps-entry-amount ps-ink">{amount}</b>
      <span className="ps-entry-says"><span>{says}</span>{more && <span className="ps-entry-more">{more}</span>}</span>
    </>
  );
  return onPick ? <button type="button" className="ps-entry" aria-label={label} onClick={onPick}>{inside}<Icon name="go" size={16} strokeWidth={2.8} /></button> : <div className="ps-entry">{inside}</div>;
};

/** A name written on tape, that can be changed. */
export const TapeInput = React.forwardRef(({ className = '', ...rest }, ref) => <span className={`ps-tape-in ${className}`}><input ref={ref} type="text" {...rest} /></span>);

const STAMPS = { success: 'M5 12.5l4.5 4.500L19 7.5', info: 'M12 11v6M12 7v.2', warning: 'M12 6.500v7M12 17v.2', error: 'M7.500 7.500l9 9M16.500 7.500l-9 9' };
/** The ink stamp that says what kind of message it is. */
export const Stamp = ({ type, size = 30 }) => (
  <svg className={`ps-stamp is-${type}`} width={size} height={size} viewBox="-3 -3 30 30" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="12.500" strokeWidth="2.400" />
    <path d={STAMPS[type] || STAMPS.info} strokeWidth="3" />
  </svg>
);

/** A message on paper. children: what else is on it, such as when it was */
export const Chit = ({ type = 'info', message, children }) => (
  <>
    <Stamp type={type} />
    <div className="ps-chit-text"><p>{message}</p>{children}</div>
  </>
);

/** A message that hangs from the rail until its time is up, or until it's closed or flicked up. It waits while somebody holds or points at it. */
export const HangingChit = ({ message, type = 'info', duration = 3000, action, onClose, over }) => {
  const [isHeld, setIsHeld] = useState(false), slot = useRef(null), grip = useRef(null), latest = useRef(onClose);
  latest.current = onClose;
  useLeave(slot, { part: '.ps-chit', to: { transform: 'translateY(-105%)' }, ms: 280, over });
  useEffect(() => {
    if (!(duration > 0) || isHeld) return undefined;
    const timer = setTimeout(() => latest.current?.(), duration);
    return () => clearTimeout(timer);
  }, [duration, isHeld]);

  // The paper follows the finger, and springs back when it's let go too soon
  const hold = (e) => {
    if (e.pointerType === 'mouse' || grip.current || e.target.closest('button')) return;
    grip.current = { id: e.pointerId, y: e.clientY, at: e.timeStamp, moved: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
    Object.assign(e.currentTarget.style, { animation: 'none', transition: 'none' });
    setIsHeld(true);
  };
  const follow = (e) => {
    if (grip.current?.id !== e.pointerId) return;
    grip.current.moved = e.clientY - grip.current.y;
    e.currentTarget.style.transform = `translateY(${give(grip.current.moved)}px)`;
  };
  const drop = (e) => {
    if (grip.current?.id !== e.pointerId) return;
    const { moved, at } = grip.current;
    grip.current = null;
    if (isFlung(moved, e.timeStamp - at)) { latest.current?.(); return; }
    Object.assign(e.currentTarget.style, { transition: '', transform: '' });
    setIsHeld(false);
  };
  return (
    <div ref={slot} className="ps-chit-slot">
      <div
        className="ps-chit"
        role={type === 'error' ? 'alert' : 'status'}
        onMouseEnter={() => setIsHeld(true)}
        onMouseLeave={() => setIsHeld(false)}
        onFocus={() => setIsHeld(true)}
        onBlur={() => setIsHeld(false)}
        onPointerDown={hold}
        onPointerMove={follow}
        onPointerUp={drop}
        onPointerCancel={drop}
      >
        <Chit type={type} message={message}>{action && <button type="button" className="ps-chit-act" onClick={() => { onClose?.(); action.run(); }}>{action.label}</button>}</Chit>
        <button type="button" className="ps-chit-close" onClick={() => onClose?.()} aria-label="Close message"><Icon name="close" size={18} strokeWidth={2.8} /></button>
      </div>
    </div>
  );
};

/** The steel rail that dockets hang from. */
export const Rail = ({ children, className = '', ...rest }) => (
  <div className={`ps-rail ${className}`} {...rest}><span className="ps-rail-bar" aria-hidden="true" />{children}</div>
);
