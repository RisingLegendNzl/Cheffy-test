// web/src/components/SuccessModal.jsx
// Shown when a plan is ready. The plan needs a name before it can be opened, so there is no close
// button and tapping outside does nothing. onViewPlan(planName) saves it and opens the meals.

import React, { useEffect, useState, useRef, useCallback } from 'react';
import { Z_INDEX } from '../constants';
import { Cheffy } from '../prep/brand';
import { Tape } from '../prep/pieces';
import { Field } from '../prep/form';
import { useScrollLock } from '../prep/Sheet';

const SuccessModal = ({
    isVisible,
    title = 'Success!',
    message,
    stats = [],
    onViewPlan,
}) => {

    // ── Plan Name State ──
    const [planName, setPlanName] = useState('');
    const [nameError, setNameError] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const inputRef = useRef(null);

    useScrollLock(isVisible);

    // ── Reset internal state every time the modal opens ──
    useEffect(() => {
        if (isVisible) {
            setPlanName('');
            setNameError('');
            setIsSubmitting(false);
            // Focus input after the entrance animation settles
            const timer = setTimeout(() => inputRef.current?.focus(), 350);
            return () => clearTimeout(timer);
        }
    }, [isVisible]);

    // ── Derived state ──
    const trimmedName = planName.trim();
    const isNameValid = trimmedName.length > 0;

    // ── Handlers ──
    const handleNameChange = useCallback((e) => {
        setPlanName(e.target.value);
        setNameError('');
    }, []);

    const handleViewPlan = useCallback(async () => {
        if (!isNameValid) {
            setNameError('Please enter a plan name to continue.');
            inputRef.current?.focus();
            return;
        }
        if (isSubmitting) return; // guard against double-click

        setIsSubmitting(true);
        try {
            if (onViewPlan) {
                await onViewPlan(trimmedName);
            }
            // onClose is called by MainApp after onViewPlan succeeds
        } catch (err) {
            console.error('[SuccessModal] onViewPlan error:', err);
            setNameError('Something went wrong. Please try again.');
            setIsSubmitting(false);
        }
    }, [isNameValid, isSubmitting, trimmedName, onViewPlan]);

    const handleKeyDown = useCallback((e) => {
        if (e.key === 'Enter' && isNameValid && !isSubmitting) {
            handleViewPlan();
        }
    }, [isNameValid, isSubmitting, handleViewPlan]);

    // ── Early return ──
    if (!isVisible) return null;

    return (
        <div className="ps-pop" style={{ zIndex: Z_INDEX.modal }}>
            <div className="ps-card ps-pop-card ps-in" role="dialog" aria-modal="true" aria-label={title}>
                <Cheffy size={150} lifting />
                <h2><Tape size={24} turn={-1.4}>{title}</Tape></h2>
                {message && <p className="ps-pop-text">{message}</p>}

                {stats.length > 0 && (
                    <div className="ps-enamel ps-readouts is-three">
                        {stats.map((stat) => <div key={stat.label} className="ps-pane-box"><b>{stat.value}</b><span>{Number(stat.value) === 1 ? stat.label.replace(/s$/, '') : stat.label}</span></div>)}
                    </div>
                )}

                <div style={{ width: '100%' }}>
                    <Field label="Name your plan" error={nameError}>
                        {(box) => (
                            <input
                                {...box}
                                ref={inputRef}
                                type="text"
                                value={planName}
                                onChange={handleNameChange}
                                onKeyDown={handleKeyDown}
                                placeholder="Week 1 cut"
                                maxLength={80}
                                disabled={isSubmitting}
                                autoComplete="off"
                            />
                        )}
                    </Field>
                </div>

                <button type="button" className="ps-btn is-red is-wide" onClick={handleViewPlan} disabled={!isNameValid || isSubmitting}>
                    {isSubmitting ? 'Saving…' : 'View My Plan'}
                </button>
            </div>
        </div>
    );
};

export default SuccessModal;
