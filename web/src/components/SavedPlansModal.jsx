// web/src/components/SavedPlansModal.jsx
// Plans the user has saved: load, rename or delete them. Every plan can be loaded, the open one included.
// plansState: 'loading' until the list is there, then 'ready', or 'failed'. waiting: a plan that's still being saved.

import React, { useState, useRef, useEffect } from 'react';
import { Trash2, Pencil, Check, X } from 'lucide-react';
import { Cheffy } from '../prep/brand';
import { DAYS } from '../prep/pieces';
import { Sheet } from '../prep/Sheet';
import { Button } from '../prep/Button';

const SavedPlansModal = ({
    isOpen,
    onClose,
    savedPlans,
    plansState = 'ready',
    onRetry,
    activePlanId,
    onLoadPlan,
    onDeletePlan,
    onRenamePlan,
    loadingPlan
}) => {
    const [loadingId, setLoadingId] = useState(null);
    const [renamingPlanId, setRenamingPlanId] = useState(null);
    const [renameValue, setRenameValue] = useState('');
    const [renameError, setRenameError] = useState('');
    const renameInputRef = useRef(null);

    // ── Clean state reset when modal closes ──
    useEffect(() => {
        if (!isOpen) {
            setRenamingPlanId(null);
            setRenameValue('');
            setRenameError('');
        }
    }, [isOpen]);

    if (!isOpen) return null;

    const handleLoadClick = async (planId) => {
        setLoadingId(planId);
        const success = await onLoadPlan(planId);
        setLoadingId(null);
        if (success) {
            onClose();
        }
    };

    // Gone from the list straight away. It comes back with a message when that didn't work: see usePlanPersistence.js
    const handleDeleteClick = (planId) => {
        if (window.confirm('Are you sure you want to delete this plan?')) onDeletePlan(planId);
    };

    // ── Rename handlers ──
    const startRename = (plan) => {
        setRenamingPlanId(plan.planId);
        setRenameValue(plan.name || '');
        setRenameError('');
        setTimeout(() => renameInputRef.current?.focus(), 50);
    };

    const cancelRename = () => {
        setRenamingPlanId(null);
        setRenameValue('');
        setRenameError('');
    };

    const confirmRename = () => {
        if (!renameValue.trim()) {
            setRenameError('Name cannot be empty.');
            renameInputRef.current?.focus();
            return;
        }
        onRenamePlan?.(renamingPlanId, renameValue);
        cancelRename();
    };

    const handleRenameKeyDown = (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            confirmRename();
        } else if (e.key === 'Escape') {
            e.stopPropagation(); // leave the page itself open
            cancelRename();
        }
    };

    const busy = loadingPlan;

    return (
        <Sheet label="My saved plans" onClose={onClose} title={<h2 className="ps-sheet-title">My Saved Plans</h2>}>
            {plansState === 'failed' && (
                <div className="ps-note is-bad" role="alert" style={{ marginBottom: 14 }}>
                    <p style={{ margin: 0 }}><b>Your saved plans couldn't be loaded.</b> They're still in your account. Check your connection and try again.</p>
                    <button type="button" className="ps-btn is-red" onClick={() => onRetry?.()}>Try again</button>
                </div>
            )}
            {(!savedPlans || savedPlans.length === 0) ? plansState === 'failed' ? null : plansState === 'loading' ? (
                <div className="ps-card ps-empty" role="status">
                    <Cheffy size={132} lifting />
                    <p>Getting your saved plans…</p>
                </div>
            ) : (
                <div className="ps-card ps-empty">
                    <Cheffy size={132} />
                    <p>No saved plans yet. Make a plan and give it a name to keep it here.</p>
                </div>
            ) : (
                <ul className="ps-plans">
                    {savedPlans.map((plan) => {
                        const isActive = plan.planId === activePlanId;
                        const name = plan.name || 'Untitled Plan';
                        const days = Number(plan.days) || plan.mealPlan?.length || 0;

                        if (renamingPlanId === plan.planId) {
                            return (
                                <li key={plan.planId} className="ps-card ps-plan">
                                    <div className="ps-plan-edit">
                                        <input
                                            ref={renameInputRef}
                                            type="text"
                                            className="ps-input"
                                            aria-label="Plan name"
                                            aria-invalid={renameError ? true : undefined}
                                            value={renameValue}
                                            onChange={(e) => { setRenameValue(e.target.value); setRenameError(''); }}
                                            onKeyDown={handleRenameKeyDown}
                                        />
                                        <button type="button" className="ps-step-btn" aria-label="Save name" onClick={confirmRename}><Check size={20} /></button>
                                        <button type="button" className="ps-step-btn" aria-label="Cancel" onClick={cancelRename}><X size={20} /></button>
                                    </div>
                                    {renameError && <p className="ps-field-error" role="alert">{renameError}</p>}
                                </li>
                            );
                        }

                        return (
                            <li key={plan.planId} className={`ps-card ps-plan ${isActive ? 'is-open' : ''}`}>
                                <div className="ps-row">
                                    <div style={{ minWidth: 0 }}>
                                        <h3 className="ps-plan-name">{name}</h3>
                                        <p className="ps-plan-when">
                                            {plan.createdAt
                                                ? new Date(plan.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
                                                : 'Unknown date'}
                                            {days > 0 && `, ${days} ${days === 1 ? 'day' : 'days'}`}
                                            {plan.waiting && ', still being saved'}
                                        </p>
                                        {isActive && <p className="ps-plan-now">Open now</p>}
                                    </div>
                                    <div className="ps-count">
                                        <button type="button" className="ps-step-btn" aria-label={`Rename ${name}`} onClick={() => startRename(plan)} disabled={busy}><Pencil size={18} /></button>
                                        <button type="button" className="ps-step-btn is-out" aria-label={`Delete ${name}`} onClick={() => handleDeleteClick(plan.planId)} disabled={busy}><Trash2 size={18} /></button>
                                    </div>
                                </div>
                                {days > 0 && (
                                    <div className="ps-plan-days" aria-hidden="true">
                                        {Array.from({ length: Math.min(7, days) }, (_, i) => <span key={i} className="ps-day-dot is-mini" data-day={DAYS[i]} />)}
                                    </div>
                                )}
                                <Button className={`is-wide ${isActive ? 'is-plain' : ''}`} aria-label={`Load plan ${name}`} onClick={() => handleLoadClick(plan.planId)} disabled={busy} busy={loadingId === plan.planId} busyLabel="Loading…">Load plan</Button>
                            </li>
                        );
                    })}
                </ul>
            )}
        </Sheet>
    );
};

export default SavedPlansModal;
