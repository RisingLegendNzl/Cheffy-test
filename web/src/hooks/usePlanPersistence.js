// web/src/hooks/usePlanPersistence.js
// Saving, opening, renaming and deleting the user's plans, and bringing the last one back when the app opens.
//
// The user never waits for more than they have to:
// - The plan on screen is kept in localStorage (services/localPlanCache.js) and is back as soon as the app opens.
// - A plan that's saved is kept on the device first (services/keptPlans.js), then goes to the account in the background.
//   When that doesn't work out, or Cheffy is closed before it's done, it's sent again on the next visit.
// - A plan that was saved or opened on this device before opens from there. Others are downloaded once.
// - The list (services/planPersistence.js) has names, dates and which plan is open, not the plans themselves.

import { useState, useEffect, useCallback, useRef } from 'react';
import { flushSync } from 'react-dom';
import * as planService from '../services/planPersistence';
import { cachePlan, getCachedPlan, getCachedMeta, clearCachedPlan, clearAll as clearLocalCache } from '../services/localPlanCache';
import { keepPlan, keptPlan, dropPlan, waitingPlans, setWaiting, doneWaiting } from '../services/keptPlans';

const SIGN_OUT_WAIT_MS = 8000;

const newestFirst = (plans) => [...plans].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
const idsOfOpen = (plans) => plans.filter((plan) => plan.isActive).map((plan) => plan.planId);

/** The one the account has as open. When there are two, as after a save that was cut off, it's the one that changed last. */
const openInAccount = (plans) => plans.filter((plan) => plan.isActive).sort((a, b) => (a.age ?? 1e15) - (b.age ?? 1e15))[0] || null;

/** Whether the account's open plan was opened after `here`, the plan this device had on screen last. Both ages are by their own clock. */
const isNewerThan = (open, here) => (open.age ?? (here.planId ? 0 : Infinity)) < Date.now() - Date.parse(here.savedAt || 0);

/** Which plan is open: what the account says, unless this device has opened another one since. */
function openPlanOf(plans) {
    const open = openInAccount(plans), here = getCachedMeta();
    const own = here?.planId && here.planId !== open?.planId && plans.find((plan) => plan.planId === here.planId);
    return own && !(open && isNewerThan(open, here)) ? own : open;
}

const usePlanPersistence = ({
    userId,
    isAuthReady,
    db,
    auth,
    mealPlan,
    results,
    uniqueIngredients,
    budget,
    formData,
    nutritionalTargets,
    showToast,
    onLog,
    onUnsavedPlan,
    setMealPlan,
    setResults,
    setUniqueIngredients,
    setBudget,
    recalculateTotalCost,
    setFormData,
    setNutritionalTargets,
    setSelectedDay
}) => {
    const [savedPlans, setSavedPlans] = useState([]);
    const [activePlanId, setActivePlanId] = useState(null);
    const [plansState, setPlansState] = useState('loading'); // of the list: 'loading', 'ready' or 'failed'
    const [savingPlan, setSavingPlan] = useState(false);
    const [loadingPlan, setLoadingPlan] = useState(false);

    // As they are now, for what comes back later
    const now = useRef({});
    now.current = { mealPlan, savedPlans, userId };
    const changes = useRef(0);         // goes up when a plan is saved, opened, renamed or deleted here
    const sending = useRef(new Set()); // saves on their way to the account
    const startedFor = useRef(null);

    const say = useCallback((message, type, duration) => { if (showToast) showToast(message, type, duration); }, [showToast]);
    /** A line in the developer logs, with how long it took. */
    const note = useCallback((message, since, level = 'INFO') => {
        const text = since ? `${message} in ${((Date.now() - since) / 1000).toFixed(1)} s` : message;
        console.log(`[PLANS] ${text}`);
        if (onLog) onLog({ timestamp: new Date().toISOString(), level, tag: 'PLANS', message: text });
    }, [onLog]);

    /** Changes the list on screen. An answer from the account that was asked for before this no longer counts. */
    const changeList = useCallback((change) => {
        changes.current += 1;
        setSavedPlans((prev) => change(prev));
    }, []);

    // ── The list ───────────────────────────────────────────────────────
    /** @returns {Promise<object[]|null>} Null when it couldn't be loaded */
    const listPlans = useCallback(async () => {
        if (!userId || !db || !auth) return [];
        const began = Date.now();
        setPlansState((prev) => (prev === 'ready' ? prev : 'loading'));
        try {
            let found, onTheirWay, at;
            do { // once more when something was saved, opened, renamed or deleted in the meantime
                at = changes.current;
                onTheirWay = waitingPlans(userId);
                found = await planService.listPlans({ userId, db, auth });
                if (now.current.userId !== userId) return [];
            } while (at !== changes.current);

            // The ones being saved aren't in there yet
            const stillWaiting = new Set(waitingPlans(userId).map(({ planId }) => planId)), openHere = getCachedMeta()?.planId;
            const added = onTheirWay.filter(({ planId }) => !found.some((plan) => plan.planId === planId))
                .map((plan) => ({ ...plan, waiting: stillWaiting.has(plan.planId), isActive: plan.planId === openHere, age: 0 }));
            const plans = newestFirst([...added, ...found]);
            note(found.slow ? `The short list of saved plans didn't work (${found.slow}). Downloaded all ${found.length} of them` : `Listed ${plans.length} saved ${plans.length === 1 ? 'plan' : 'plans'}`, began, found.slow ? 'WARN' : 'INFO');
            setSavedPlans(plans);
            setActivePlanId(openPlanOf(plans)?.planId ?? null);
            setPlansState('ready');
            return plans;
        } catch (error) {
            console.error('[PLANS] The list couldn\'t be loaded:', error);
            note(`The saved plans couldn't be listed: ${error.message}`, null, 'WARN');
            setPlansState((prev) => (prev === 'ready' ? prev : 'failed'));
            return null;
        }
    }, [userId, db, auth, note]);

    // ── Saving ─────────────────────────────────────────────────────────
    /** Sends a plan to the account. It's on the device by now, unless isKept is false. */
    const sendPlan = useCallback(async (plan, { open = [], isKept = true } = {}) => {
        const began = Date.now(), job = planService.savePlan({ userId, db, plan, open });
        sending.current.add(job);
        setSavingPlan(true);
        try {
            await job;
            doneWaiting(plan.planId);
            setSavedPlans((prev) => prev.map((one) => (one.planId === plan.planId ? { ...one, waiting: false } : one)));
            note(`Saved "${plan.name}"`, began, 'SUCCESS');
            say('Plan saved successfully!', 'success');
            return true;
        } catch (error) {
            console.error('[PLANS] Not saved:', error);
            note(`"${plan.name}" couldn't be saved: ${error.message}`, null, 'ERROR');
            if (isKept) say("Your plan is on this device, but it couldn't be saved to your account yet. Cheffy tries again next time you open it.", 'error', 9000);
            else say('Failed to save plan', 'error');
            return false;
        } finally {
            sending.current.delete(job);
            setSavingPlan(sending.current.size > 0);
        }
    }, [userId, db, note, say]);

    const savePlan = useCallback(async (planName) => {
        if (!userId || !db) {
            say('Please sign in to save plans', 'warning');
            return null;
        }
        if (!mealPlan || mealPlan.length === 0) {
            say('No meal plan to save', 'warning');
            return null;
        }

        const plan = planService.planToSave({ planName, mealPlan, results, uniqueIngredients, budget, formData, nutritionalTargets });
        const { planId, name, createdAt, days } = plan, open = idsOfOpen(now.current.savedPlans);
        const isKept = await keepPlan(userId, plan) && setWaiting(userId, plan);
        const add = () => {
            changeList((prev) => [{ planId, name, createdAt, days, isActive: true, waiting: isKept }, ...prev.map((one) => (one.isActive ? { ...one, isActive: false } : one))]);
            setActivePlanId(planId);
            cachePlan(plan, { planId, planName: name });
        };

        if (isKept) {
            add();
            sendPlan(plan, { open });
            return plan;
        }
        // Nothing to fall back on, so wait until the account has it
        if (!await sendPlan(plan, { open, isKept })) return null;
        add();
        return plan;
    }, [userId, db, mealPlan, results, uniqueIngredients, budget, formData, nutritionalTargets, say, changeList, sendPlan]);

    /** Plans that didn't make it to the account last time. */
    const sendWaiting = useCallback(async () => {
        for (const { planId, name, createdAt, days } of waitingPlans(userId)) {
            const isOpen = getCachedMeta()?.planId === planId;
            let plan = await keptPlan(userId, planId);
            if (!plan && isOpen) { // the browser made room, but it's still the plan on screen
                const { meta, ...cached } = getCachedPlan() || {};
                if (cached.mealPlan) plan = { planId, createdAt, days, ...cached };
            }
            if (plan) await sendPlan({ ...plan, name, isActive: isOpen });
            else doneWaiting(planId);
        }
    }, [userId, sendPlan]);

    /** Waits for saves that are on their way, before signing out. */
    const finishSaving = useCallback(async () => {
        if (sending.current.size === 0) return;
        await Promise.race([Promise.allSettled([...sending.current]), new Promise((resolve) => setTimeout(resolve, SIGN_OUT_WAIT_MS))]);
    }, []);

    // ── Opening ────────────────────────────────────────────────────────
    /** Puts a plan on screen. withForm: also fills in the setup form the way it was for this plan. */
    const showPlan = useCallback((plan, { withForm = true } = {}) => {
        // The first day goes in together with the meals: another day may not exist in this plan
        if (setSelectedDay) setSelectedDay(1);
        if (setMealPlan && plan.mealPlan) setMealPlan(plan.mealPlan);
        if (setResults && plan.results) setResults(plan.results);
        if (setUniqueIngredients && plan.uniqueIngredients) setUniqueIngredients(plan.uniqueIngredients);
        if (setBudget) setBudget(plan.budget || null); // plans from before 24 December 2026 have none
        if (withForm && setFormData && plan.formData && Object.keys(plan.formData).length > 0) setFormData((prev) => ({ ...prev, ...plan.formData }));
        if (setNutritionalTargets && plan.nutritionalTargets?.calories) setNutritionalTargets(plan.nutritionalTargets);
        if (recalculateTotalCost && plan.results) recalculateTotalCost(plan.results);
    }, [setSelectedDay, setMealPlan, setResults, setUniqueIngredients, setBudget, setFormData, setNutritionalTargets, recalculateTotalCost]);

    /** From this device, or else from the account. */
    const fetchPlan = useCallback(async (planId) => {
        const began = Date.now(), kept = await keptPlan(userId, planId);
        const plan = kept || await planService.loadPlan({ userId, db, planId });
        if (!kept) keepPlan(userId, plan);
        const name = now.current.savedPlans.find((one) => one.planId === planId)?.name || plan.name;
        note(`Opened "${name}" from ${kept ? 'this device' : 'your account'}`, began);
        return { ...plan, planId, name };
    }, [userId, db, note]);

    const loadPlan = useCallback(async (planId) => {
        if (!userId || !db) {
            say('Please sign in to load plans', 'warning');
            return false;
        }
        if (!planId) {
            say('Invalid plan ID', 'error');
            return false;
        }

        setLoadingPlan(true);
        try {
            const plan = await fetchPlan(planId);
            flushSync(() => showPlan(plan));
            cachePlan(plan, { planId, planName: plan.name });

            // The account hears which one is open afterwards
            const open = idsOfOpen(now.current.savedPlans);
            changeList((prev) => prev.map((one) => (one.isActive === (one.planId === planId) ? one : { ...one, isActive: one.planId === planId })));
            setActivePlanId(planId);
            planService.setActivePlan({ userId, db, auth, planId, open }).catch((error) => note(`"${plan.name}" couldn't be marked as open: ${error.message}`, null, 'WARN'));

            say(`Loaded: ${plan.name}`, 'success');
            return true;
        } catch (error) {
            console.error('[PLANS] Not opened:', error);
            note(`A plan couldn't be opened: ${error.message}`, null, 'ERROR');
            say('Failed to load plan', 'error');
            return false;
        } finally {
            setLoadingPlan(false);
        }
    }, [userId, db, auth, say, note, fetchPlan, showPlan, changeList]);

    // ── Deleting and renaming ──────────────────────────────────────────
    const deletePlan = useCallback(async (planId) => {
        if (!userId || !db) {
            say('Please sign in to delete plans', 'warning');
            return false;
        }
        if (!planId) {
            say('Invalid plan ID', 'error');
            return false;
        }

        try {
            await planService.deletePlan({ userId, db, planId });
            doneWaiting(planId);
            dropPlan(userId, planId);
            if (getCachedMeta()?.planId === planId) clearCachedPlan();
            setActivePlanId((prev) => (prev === planId ? null : prev));
            changeList((prev) => prev.filter((one) => one.planId !== planId));
            say('Plan deleted', 'success');
            return true;
        } catch (error) {
            console.error('[PLANS] Not deleted:', error);
            say('Failed to delete plan', 'error');
            return false;
        }
    }, [userId, db, say, changeList]);

    /** Throws when it didn't work, so the list can show that next to the name. */
    const renamePlan = useCallback(async (planId, newName) => {
        if (!userId || !db) {
            say('Please sign in to rename plans', 'warning');
            return;
        }
        const name = newName?.trim();
        if (!planId || !name) {
            say('Invalid plan name', 'error');
            return;
        }

        try {
            const waiting = waitingPlans(userId).find((one) => one.planId === planId);
            if (waiting) setWaiting(userId, { ...waiting, name });
            await planService.renamePlan({ userId, db, planId, newName: name });
            changeList((prev) => prev.map((one) => (one.planId === planId ? { ...one, name } : one)));
            say('Plan renamed successfully', 'success');
        } catch (error) {
            console.error('[PLANS] Not renamed:', error);
            say('Failed to rename plan', 'error');
            listPlans();
            throw error;
        }
    }, [userId, db, say, changeList, listPlans]);

    const setActivePlan = useCallback(async (planId) => {
        if (!userId || !db || !planId) return false;
        try {
            await planService.setActivePlan({ userId, db, auth, planId });
            changeList((prev) => prev.map((one) => ({ ...one, isActive: one.planId === planId })));
            setActivePlanId(planId);
            return true;
        } catch (error) {
            console.error('[PLANS] Not marked as open:', error);
            return false;
        }
    }, [userId, db, auth, changeList]);

    // ── Opening the app ────────────────────────────────────────────────
    useEffect(() => {
        // Nothing of the last account stays behind
        startedFor.current = null;
        changes.current += 1;
        setSavedPlans([]);
        setActivePlanId(null);
        setPlansState('loading');
    }, [userId]);

    useEffect(() => {
        if (!userId || !db || !isAuthReady || startedFor.current === userId) return;
        startedFor.current = userId;

        // The plan that was on screen last, straight away
        const cached = getCachedPlan(), here = cached?.meta || {};
        if (cached) {
            note(`Your last plan is back${here.planId ? '' : ". It hasn't been saved yet"}`);
            showPlan(cached);
            if (here.planId) setActivePlanId(here.planId);
            else if (onUnsavedPlan) onUnsavedPlan(cached);
        }

        // Then what the account says. Another device can have opened another plan since.
        const before = cached ? cached.mealPlan : now.current.mealPlan;
        const isUntouched = () => now.current.userId === userId && now.current.mealPlan === before;
        (async () => {
            sendWaiting();
            const plans = await listPlans();
            if (!plans || !isUntouched()) return;

            const open = openPlanOf(plans);
            if (cached && open?.planId === here.planId) {
                // The account may have missed that this one was opened
                if (open && openInAccount(plans)?.planId !== here.planId) setActivePlan(here.planId);
                return;
            }
            if (cached && !here.planId && !(open && isNewerThan(open, here))) return; // not saved yet, and the last thing that happened
            if (!open) return;
            const plan = await fetchPlan(open.planId);
            if (!isUntouched()) return;
            showPlan(plan, { withForm: false }); // the form has the latest from the profile
            cachePlan(plan, { planId: plan.planId, planName: plan.name });
        })().catch((error) => {
            console.error('[PLANS] The open plan couldn\'t be loaded:', error);
            note(`Your open plan couldn't be loaded: ${error.message}`, null, 'WARN');
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [userId, db, isAuthReady]);

    return {
        savedPlans,
        plansState,
        activePlanId,
        savingPlan,
        loadingPlan,
        savePlan,
        loadPlan,
        listPlans,
        deletePlan,
        renamePlan,
        setActivePlan,
        finishSaving,
        clearLocalCache,
    };
};

export default usePlanPersistence;
