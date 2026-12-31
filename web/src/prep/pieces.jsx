// web/src/prep/pieces.jsx
// The kitchen things every screen is built from: tape labels, price tickets, tubs, meal pictures, shelves, day dots.
import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { foodFor, foodSrc } from './food';
import { LogoMark } from './brand';

/** An id that is safe inside url(#…). */
export const useShapeId = () => `ps${useId().replace(/\W/g, '')}`;

const cx = (...names) => names.filter(Boolean).join(' ');

/** A butcher's ticket for a price or an amount. */
export const Ticket = ({ children, size = 17, className, style }) => (
  <span className={cx('ps-ticket', className)} style={{ fontSize: size, ...style }}>{children}</span>
);

/** A strip of kitchen tape with marker writing. `turn` is its tilt in degrees. */
export const Tape = ({ as: Tag = 'span', children, size = 17, turn = -1.2, className, style, ...rest }) => (
  <Tag className={cx('ps-tape', className)} style={{ fontSize: size, '--turn': `${turn}deg`, ...style }} {...rest}>{children}</Tag>
);

const MARKER = '"Permanent Marker", "Marker Felt", cursive';
const TAPE_ENDS = 1.56; // the space at the two ends of a strip, in em
let pen;
const inkWidth = (text, size) => {
  pen = pen || document.createElement('canvas').getContext('2d');
  pen.font = `400 ${size}px ${MARKER}`;
  return pen.measureText(text).width;
};

/** Breaks a name into as few lines as fit `room` pixels, evened out so no line is much shorter. */
function linesFor(name, room, size) {
  const words = String(name || '').replace(/-/g, '-\u200b').split(/[\s\u200b]+/).filter(Boolean);
  const wrap = (limit) => words.reduce((lines, word) => {
    const last = lines[lines.length - 1];
    const longer = last === undefined ? word : `${last}${last.endsWith('-') ? '' : ' '}${word}`;
    if (last !== undefined && inkWidth(longer, size) <= limit) lines[lines.length - 1] = longer;
    else lines.push(word);
    return lines;
  }, []);
  let best = wrap(room);
  for (let limit = room - 5; limit > 40; limit -= 5) {
    const next = wrap(limit);
    if (next.length > best.length) break;
    best = next;
  }
  return best;
}

/**
 * A meal's name on tape, one strip per line, fitted to the space it's in. Read out as one name.
 * Names that need more than two strips use `smallSize`.
 */
export const TapeName = ({ as: Tag = 'span', name, size = 17, smallSize = size, className }) => {
  const ref = useRef(null);
  const [fit, setFit] = useState({ lines: [name], size });

  useLayoutEffect(() => {
    const el = ref.current;
    let live = true;
    const refit = () => {
      if (!live || !el.clientWidth) return;
      const at = (px) => linesFor(name, el.clientWidth - px * TAPE_ENDS - 1, px);
      let px = size, lines = at(size);
      if (lines.length > 2 && smallSize < size) { px = smallSize; lines = at(smallSize); }
      // One very long word: shrink the writing until it fits
      const widest = Math.max(...lines.map((line) => inkWidth(line, px) + px * TAPE_ENDS));
      if (widest > el.clientWidth) px = Math.max(11, Math.floor(px * 10 * el.clientWidth / widest) / 10);
      setFit((prev) => (prev.size === px && prev.lines.join('\n') === lines.join('\n') ? prev : { lines, size: px }));
    };
    refit();
    const watcher = new ResizeObserver(refit);
    watcher.observe(el);
    document.fonts?.load(`${size}px "Permanent Marker"`).then(refit, () => {});
    return () => { live = false; watcher.disconnect(); };
  }, [name, size, smallSize]);

  return (
    <Tag ref={ref} className={cx('ps-tape-name', className)} aria-label={name}>
      {fit.lines.map((line, i) => (
        <Tape key={i} size={fit.size} turn={[-1.2, 0.8, -0.6][i % 3]} aria-hidden="true">{line}</Tape>
      ))}
    </Tag>
  );
};

/**
 * A prep tub with food in it. `level` is how full it is (0 to 1), `ghost` is a tub not filled yet,
 * `filling` moves the food up and down while its price is being looked up.
 */
export const Tub = ({ name, drawing, w = 80, h = 72, level = 1, scale = 0.95, ghost = false, filling = false, ticks = false, className, ...rest }) => {
  const id = useShapeId();
  const taper = w * 0.07, top = 10, base = h - 5;
  const side = `M5 ${top}H${w - 5}L${w - 5 - taper} ${base - 8}q-.8 8 -8.6 8H${13.6 + taper}q-7.8 0 -8.6 -8Z`;
  const frame = { viewBox: `0 0 ${w} ${h}`, width: w, height: h, 'aria-hidden': true, className: cx('ps-tub', className), ...rest };
  if (ghost) {
    return (
      <svg {...frame}>
        <path d={side} className="ps-tub-ghost" strokeWidth="1.6" strokeDasharray="5 4" />
        <path d={`M4 ${top - 2}H${w - 4}`} className="ps-tub-ghost" fill="none" strokeWidth="2.6" strokeLinecap="round" strokeDasharray="9 5" />
      </svg>
    );
  }
  const food = drawing || foodFor(name);
  const iw = Math.max(120 * scale, w), ih = iw / 1.2, room = base - top - 8;
  return (
    <svg {...frame}>
      <clipPath id={id}><path d={side} /></clipPath>
      <path d={side} className="ps-tub-glass" />
      <g clipPath={`url(#${id})`}>
        {food ? (
          <g className={cx('ps-tub-food', filling && 'is-filling')} style={filling ? undefined : { transform: `translateY(${((1 - level) * room).toFixed(1)}px)` }}>
            <image href={foodSrc(food)} x={(w - iw) / 2} y={top + 8} width={iw} height={ih} />
          </g>
        ) : (
          <g transform={`translate(${w / 2 - 17} ${h / 2 - 14}) scale(.28)`} opacity=".9"><LogoMark size={120} cloth="#eef3f1" accent="#c0342a" /></g>
        )}
        <rect x={w * 0.12} y={top} width={w * 0.075} height={h} fill="#fff" opacity=".42" />
        <rect x={w * 0.225} y={top} width={w * 0.025} height={h} fill="#fff" opacity=".3" />
        <rect x="0" y={top} width={w} height="7" fill="#17221d" opacity=".07" />
      </g>
      {ticks && (
        <path
          d={[0.2, 0.35, 0.5, 0.65, 0.8].map((q, i) => `M${(w - 7 - taper * q).toFixed(1)} ${(top + (base - top) * q).toFixed(1)}h${i % 2 ? -9 : -5}`).join('')}
          stroke="#17221d" strokeOpacity=".38" strokeWidth="1.5"
        />
      )}
      <path d={side} className="ps-tub-edge" fill="none" strokeWidth="1.7" />
      <rect x="1.4" y="1.4" width={w - 2.8} height="10.4" rx="5.2" className="ps-tub-lid" strokeWidth="1.7" />
      <path d={`M7 8.8H${w - 7}`} stroke="#c9d3cf" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
};

// The dishes load next to the app, so they never hold up its start
let dishes = null, loading = null;
const loadDishes = () => {
  loading = loading || import('./dishes').then((module) => { dishes = module; }, () => { loading = null; });
  return loading;
};
loadDishes();

/**
 * What a meal looks like: the dish it is, with its own ingredients on it. `eaten` leaves the empty plate,
 * `big` is the wide one on a recipe, with the ingredients beside the dish.
 */
export const MealPicture = ({ meal, eaten = false, big = false, className, children }) => {
  const [ready, setReady] = useState(Boolean(dishes));
  useEffect(() => {
    if (ready) return undefined;
    let live = true;
    loadDishes().then(() => { if (live && dishes) setReady(true); });
    return () => { live = false; };
  }, [ready]);
  const picture = useMemo(() => (ready ? dishes.pictureOf(meal, { wide: big }) : null), [ready, meal, big]);
  return (
    <span className={cx('ps-dish', big && 'ps-dish-big', eaten && 'is-eaten', className)} data-dish={picture?.kind}>
      {picture && <img src={picture.dish} alt="" draggable={false} />}
      {picture?.food && <img src={picture.food} alt="" draggable={false} className="ps-dish-food" />}
      {children}
    </span>
  );
};

/** Tubs standing on steel shelves, four to a shelf, with their names on the rail. */
/** onPick: makes the items with `pick` in them buttons, and gets that back. label: what the button does, for a screen reader. pressed: for one that can be on or off */
export const Shelves = ({ items, perShelf = 4, className, onPick }) => {
  const rows = [];
  for (let i = 0; i < items.length; i += perShelf) rows.push(items.slice(i, i + perShelf));
  return (
    <div className={cx('ps-shelves', className)} style={{ '--per': perShelf }}>
      {rows.map((row, r) => (
        <ul key={r} className="ps-shelf">
          {row.map((item) => {
            const inside = (
              <>
                <span className="ps-shelf-tub">{item.tub}{item.tag && <span className="ps-shelf-tag">{item.tag}</span>}</span>
                <span className={cx('ps-shelf-name', item.faint && 'is-faint')}>{item.name}</span>
              </>
            );
            return onPick && item.pick
              ? <li key={item.id}><button type="button" className="ps-shelf-item" aria-label={item.label} aria-pressed={item.pressed} onClick={() => onPick(item.pick)}>{inside}</button></li>
              : <li key={item.id} className="ps-shelf-item">{inside}</li>;
          })}
        </ul>
      ))}
    </div>
  );
};

export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * The coloured day dots kitchens use to date food.
 * `done` days show a tick, `waiting` days are outlines until they are planned.
 */
export const DayDots = ({ count = 7, active = null, done = [], waiting = [], onSelect, className, label = 'Days' }) => (
  <div className={cx('ps-days', className)} role="group" aria-label={label} data-few={count < 5 || undefined}>
    {Array.from({ length: count }, (_, i) => {
      const day = i + 1, name = DAYS[i % 7], on = day === active, isDone = done.includes(day), wait = waiting.includes(day);
      const dot = (
        <span className={cx('ps-day-dot', on && 'is-on', wait && 'is-waiting')} data-day={name}>
          {name}
          {isDone && <Icon name="check" size={11} strokeWidth={4.5} className="ps-day-done" />}
        </span>
      );
      const say = `${name}, day ${day}${isDone ? ', all eaten' : ''}${wait ? ', not planned yet' : ''}`;
      return onSelect && !wait
        ? <button key={day} type="button" className="ps-day" aria-pressed={on} aria-label={say} onClick={() => onSelect(day)}>{dot}</button>
        : <span key={day} className="ps-day" role="img" aria-label={say}>{dot}</span>;
    })}
  </div>
);

const ICONS = {
  check: 'M5 12.5l4.5 4.5L19 7.5',
  menu: 'M4 7h16M4 12h16M4 17h16',
  close: 'M6 6l12 12M18 6L6 18',
  back: 'M15 5l-7 7 7 7',
  go: 'M9 5l7 7-7 7',
  down: 'M5 9l7 7 7-7',
  copy: 'M9 9h11v11H9zM15 5V4H4v11h1',
  print: 'M7 8V3h10v5M7 17H4V8h16v9h-3M7 14h10v7H7z',
  share: 'M12 15V4M8 7.5l4-4 4 4M5 12v8h14v-8',
  swap: 'M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4',
  play: 'M8 5.5v13l10.5-6.5z',
  pause: 'M9 6v12M15 6v12',
  clock: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 7.5V12l3 2',
  mic: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v4',
};

/** The few plain line icons the prep pieces need. */
export const Icon = ({ name, size = 22, strokeWidth = 2.2, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
    <path d={ICONS[name]} />
  </svg>
);

/** A round metal button, like the snap on an apron. */
export const Snap = ({ icon, label, size = 22, className, ...rest }) => (
  <button type="button" aria-label={label} className={cx('ps-snap', className)} {...rest}><Icon key={icon} name={icon} size={size} strokeWidth={2.4} /></button>
);
