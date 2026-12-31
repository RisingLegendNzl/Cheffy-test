// web/src/components/setup/PlanSetup.jsx
// Plan setup is an order. Six stations, in any order, and one docket at the bottom that writes itself while they're filled in. The
// docket has the buttons, so a plan can be made from anywhere. The answers live in App.jsx and are saved as they change.
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon, Snap, Tape } from '../../prep/pieces';
import { DocketLine } from '../../prep/order';
import { Button } from '../../prep/Button';
import { Count, Thumb, calm, useGrow, useTurn } from '../../prep/motion';
import { STATIONS, firstProblem, headline, orderLines } from '../../helpers/order';
import { CHECKS } from '../../helpers/setupChecks';
import YouStation from './YouStation';
import GoalStation from './GoalStation';
import DietStation from './DietStation';
import MealsStation from './MealsStation';
import ShopStation from './ShopStation';
import TasteStation from './TasteStation';

const SCREENS = { you: YouStation, goal: GoalStation, diet: DietStation, meals: MealsStation, shop: ShopStation, taste: TasteStation };
const SENT = 340; // ms the docket takes to go up, the same as in order.css

/** isFamiliar: they made a plan before, so they don't have to go past every station first. orderNo: which plan this will be */
const PlanSetup = ({ formData, measurementUnits, onChange, onSubmit, loading, isAuthReady, firebaseConfig, firebaseInitializationError, onClose, isMobile, isFamiliar = false, orderNo }) => {
  const [station, setStation] = useState('you'), [seen, setSeen] = useState(() => new Set(['you'])), [tried, setTried] = useState(() => new Set());
  const [isOpen, setIsOpen] = useState(false), [isSent, setIsSent] = useState(false), [looks, setLooks] = useState(0); // looks: counts up to take them to what's missing
  const root = useRef(null), panel = useRef(null), paper = useRef(null), sending = useRef(null), moved = useRef(false);
  useEffect(() => () => clearTimeout(sending.current), []);

  const at = STATIONS.findIndex(({ id }) => id === station), next = STATIONS[at + 1], Screen = SCREENS[station], lines = orderLines(formData);
  const turn = useTurn(at);
  useGrow(paper, isOpen);
  const errors = tried.has(station) || station === 'shop' ? CHECKS[station](formData) : {}; // a postcode is only wrong once it's half typed
  const needs = (id) => tried.has(id) && Object.keys(CHECKS[id](formData)).length > 0;
  const canGenerate = isFamiliar || !next || seen.size === STATIONS.length;
  const isBlocked = loading || !isAuthReady || !firebaseConfig;

  const go = useCallback((id) => {
    moved.current = true;
    setIsOpen(false);
    setStation(id);
    setSeen((prev) => new Set(prev).add(id));
  }, []);
  const showProblem = (id) => {
    setTried((prev) => new Set(prev).add(id));
    if (id !== station) go(id); else setIsOpen(false);
    setLooks((count) => count + 1);
  };

  // Each station starts at its top, not where the last one was scrolled to
  useLayoutEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    if (root.current?.getBoundingClientRect().top < 90) root.current.scrollIntoView({ block: 'start', behavior: 'instant' });
    panel.current?.focus({ preventScroll: true });
  }, [station]);
  useEffect(() => { if (looks > 0) panel.current?.querySelector('[aria-invalid="true"]')?.focus(); }, [looks]);

  const goOn = (e) => {
    e.preventDefault();
    if (Object.keys(CHECKS[station](formData)).length > 0) showProblem(station);
    else if (next) go(next.id);
  };
  const generate = () => {
    if (isBlocked || isSent) return;
    const problem = firstProblem(formData);
    if (problem) {
      showProblem(problem.station);
      return;
    }
    const send = () => {
      setIsSent(false);
      setIsOpen(false);
      onSubmit({ preventDefault: () => {} });
    };
    // On phones the setup makes way for the loading screen, so the docket goes up to the kitchen first
    if (!isMobile || calm()) { send(); return; }
    setIsSent(true);
    sending.current = setTimeout(send, SENT);
  };

  return (
    <form ref={root} noValidate className="ps-setup" onSubmit={goOn}>
      <div className="ps-row">
        <h2 style={{ margin: 0 }}><Tape size={22} turn={-1.4}>Plan setup</Tape></h2>
        {onClose && <Snap icon="close" label="Close plan setup" size={20} className="ps-phone" onClick={onClose} />}
      </div>

      <div className="ps-box">
        <nav className="ps-inserts" aria-label="Plan setup">
          <Thumb />
          {STATIONS.map(({ id, label }) => {
            const isBad = needs(id);
            return <button key={id} type="button" aria-current={id === station ? 'step' : undefined} aria-label={isBad ? `${label}, something's missing` : undefined} className={isBad ? 'is-bad' : seen.has(id) ? 'is-seen' : ''} onClick={() => go(id)}>{label}</button>;
          })}
        </nav>
        <section ref={panel} tabIndex={-1} className="ps-station" aria-labelledby="ps-station-title">
          <div key={station} className={turn || undefined}>
            <h3 id="ps-station-title" className="ps-title">{STATIONS[at].title}</h3>
            <Screen formData={formData} onChange={onChange} errors={errors} measurementUnits={measurementUnits} onGo={go} />
          </div>
        </section>
      </div>

      <div className={`ps-order ${isOpen ? 'is-open' : ''} ${isSent ? 'is-sent' : ''}`}>
        <div className="ps-docket">
          <button type="button" className="ps-docket-top" aria-expanded={isOpen} aria-controls="ps-docket-lines" aria-label={isOpen ? 'Fold the order' : 'Show the whole order'} onClick={() => setIsOpen(!isOpen)}>
            {isOpen ? <span className="ps-docket-who">Order for {formData.name?.trim() || 'you'}</span> : headline(formData).map(({ value, label }) => <span key={label.replace(/s$/, '')} className="ps-docket-num"><b><Count>{value}</Count></b>{label}</span>)}
            {isOpen && orderNo && <span className="ps-docket-no">No. {orderNo}</span>}
            <Icon name="down" size={20} strokeWidth={2.8} />
          </button>
          <div ref={paper} id="ps-docket-lines" className="ps-lines">
            {isOpen ? lines.map((line, i) => <DocketLine key={line.station} {...line} label={`${STATIONS[i].label}: ${line.amount} ${line.says}. Change`} onPick={() => go(line.station)} />)
              : <DocketLine amount={lines[at].amount} says={lines[at].says} />}
          </div>
          {(!isAuthReady || !firebaseConfig) && canGenerate && <p className="ps-field-error" role="alert">{firebaseInitializationError || 'Connecting to your account…'}</p>}
          <div className="ps-docket-acts">
            {next && <button type="submit" className={`ps-btn ${canGenerate ? 'is-plain' : ''}`}>Next: {next.label}</button>}
            {canGenerate && <Button className="is-red" onClick={generate} disabled={isBlocked} busy={loading} busyLabel="Making your plan…">Generate plan</Button>}
          </div>
        </div>
      </div>
    </form>
  );
};

export default PlanSetup;
