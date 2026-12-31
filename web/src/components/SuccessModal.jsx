// web/src/components/SuccessModal.jsx
// Shown when a plan is ready: its docket, back on the rail. The plan needs a name before it can be opened, so there is no close
// button and tapping outside does nothing. onViewPlan(planName) saves it and opens the meals.

import React, { useEffect, useId, useRef, useState } from 'react';
import { Z_INDEX } from '../constants';
import { Cheffy } from '../prep/brand';
import { DocketLine, Rail, TapeInput } from '../prep/order';
import { useScrollLock } from '../prep/Sheet';
import { useLeave } from '../prep/motion';
import { Button } from '../prep/Button';

/** lines: [{ amount: '28', says: 'meals', more }] */
const Ready = ({ title, lines = [], onViewPlan }) => {
  const [planName, setPlanName] = useState(''), [nameError, setNameError] = useState(''), [isSubmitting, setIsSubmitting] = useState(false);
  const root = useRef(null), inputRef = useRef(null), id = useId(), name = planName.trim();
  useScrollLock();
  useLeave(root, { part: '.ps-ready-in', to: { transform: 'translateY(-112vh)' }, ms: 420 });

  // The box is ready to type in once the docket hangs still
  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 700);
    return () => clearTimeout(timer);
  }, []);

  const view = async (e) => {
    e.preventDefault();
    if (isSubmitting) return; // guard against double-click
    if (!name) {
      setNameError('Give your plan a name first.');
      inputRef.current?.focus();
      return;
    }
    setIsSubmitting(true);
    try {
      await onViewPlan?.(name);
    } catch (err) {
      console.error('[SuccessModal] onViewPlan error:', err);
      setNameError('Your plan couldn\'t be saved. Check your connection and try again.');
      setIsSubmitting(false);
    }
  };

  return (
    <div ref={root} className="ps-ready" style={{ zIndex: Z_INDEX.modal }}>
      <div className="ps-ready-in" role="dialog" aria-modal="true" aria-labelledby={`${id}-title`}>
        <Cheffy size={128} lifting className="ps-ready-who" />
        <Rail>
          <div className="ps-ready-slot">
            <form className="ps-docket" noValidate onSubmit={view}>
              <h2 id={`${id}-title`}>{title}</h2>
              <div className="ps-lines">{lines.map((line) => <DocketLine key={line.says} {...line} />)}</div>
              <div className="ps-field-top"><label htmlFor={id}>Name your plan</label></div>
              <TapeInput
                ref={inputRef}
                id={id}
                value={planName}
                onChange={(e) => { setPlanName(e.target.value); setNameError(''); }}
                placeholder="Week 1 cut"
                maxLength={80}
                disabled={isSubmitting}
                autoComplete="off"
                enterKeyHint="go"
                aria-invalid={nameError ? true : undefined}
                aria-describedby={nameError ? `${id}-note` : undefined}
              />
              {nameError && <p id={`${id}-note`} className="ps-field-error" role="alert">{nameError}</p>}
              <Button type="submit" className="is-red is-wide" busy={isSubmitting} busyLabel="Saving…">View my plan</Button>
            </form>
          </div>
        </Rail>
      </div>
    </div>
  );
};

const SuccessModal = ({ isVisible, ...rest }) => (isVisible ? <Ready {...rest} /> : null);

export default SuccessModal;
