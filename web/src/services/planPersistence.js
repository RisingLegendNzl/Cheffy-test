// web/src/services/planPersistence.js
// The user's saved plans in Firestore, at plans/<user>/saved_plans/<plan>.
//
// A plan is a few hundred KB, so whole ones only travel when they have to: up when a plan is saved, and down when it's opened
// on a device that doesn't have it. The list, a new name and which plan is open take a few bytes each.

import { collection, doc, setDoc, getDoc, getDocs, updateDoc, deleteDoc, query, orderBy, writeBatch } from 'firebase/firestore';

import { changesOf } from '../helpers/planChanges';

const PLANS = 'saved_plans';
const LIST_TIMEOUT_MS = 20000;

const planRef = (db, userId, planId) => doc(db, 'plans', userId, PLANS, planId);

function needs(given) {
    const missing = Object.keys(given).filter((name) => !given[name]);
    if (missing.length > 0) throw new Error(`Missing ${missing.join(' and ')}`);
}

// ── Saving ──

/** A plan the way it's saved. It's the one on screen, so it's the open one from the start. */
export function planToSave({ planName, mealPlan, results, uniqueIngredients, budget, about, formData, nutritionalTargets }) {
    if (!mealPlan || mealPlan.length === 0) throw new Error('Cannot save empty meal plan');
    // Through JSON, because Firestore turns down a plan with an undefined value in it. changesOf() keeps it small enough too.
    return {
        ...JSON.parse(JSON.stringify({
            planId: `plan_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`,
            name: planName || `Plan ${new Date().toLocaleDateString()}`,
            days: mealPlan.length,
            formData: formData || {},
            nutritionalTargets: nutritionalTargets || {},
            createdAt: new Date().toISOString(),
            changedAt: null, // until it's changed after this
            isActive: true,
        })),
        ...changesOf({ mealPlan, results: results || {}, uniqueIngredients: uniqueIngredients || [], budget, about }),
    };
}

/**
 * Saves a plan. Saving the same one twice leaves one.
 * @param {string[]} [options.open] - The plans that were open until now
 */
export async function savePlan({ userId, db, plan, open = [] }) {
    needs({ userId, db, plan });
    const others = open.filter((id) => id !== plan.planId);
    if (others.length > 0) {
        try {
            const batch = writeBatch(db);
            batch.set(planRef(db, userId, plan.planId), plan);
            others.forEach((id) => batch.update(planRef(db, userId, id), { isActive: false }));
            await batch.commit();
            return;
        } catch (error) {
            if (error.code !== 'not-found') throw error; // the other one was deleted on another device
        }
    }
    await setDoc(planRef(db, userId, plan.planId), plan);
}

/** Saves what was changed in a plan that's in the account. plan: with changedAt */
export async function updatePlan({ userId, db, planId, plan }) {
    needs({ userId, db, planId, plan });
    await updateDoc(planRef(db, userId, planId), changesOf(plan));
}

// ── The list ──

const LIST_FIELDS = ['planId', 'name', 'createdAt', 'changedAt', 'isActive', 'days', 'formData.days'];

/** A value in Firestore's own format: { stringValue: "Week 1" } → "Week 1" */
function valueOf(field) {
    const [[type, value] = []] = Object.entries(field || {});
    if (type === 'mapValue') return Object.fromEntries(Object.entries(value.fields || {}).map(([name, inner]) => [name, valueOf(inner)]));
    if (type === 'integerValue') return Number(value);
    return type === 'nullValue' ? null : value;
}

const forList = ({ planId, name, createdAt, changedAt, isActive, days, formData, mealPlan }, more) => ({
    planId, name, createdAt, changedAt: changedAt || null, isActive: Boolean(isActive), days: Number(days) || mealPlan?.length || Number(formData?.days) || 0, ...more,
});

/**
 * Asks Firestore for a few fields of every plan. Its package for the browser can't do that and always downloads all of them
 * whole, which made everything that has to do with saved plans slow.
 */
async function askForList({ userId, db, auth }) {
    const { projectId } = db.app.options;
    await auth.authStateReady?.();
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw Object.assign(new Error('not signed in'), { isFinal: true });

    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), LIST_TIMEOUT_MS);
    try {
        const response = await fetch(`https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/plans/${encodeURIComponent(userId)}:runQuery`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                structuredQuery: {
                    select: { fields: LIST_FIELDS.map((fieldPath) => ({ fieldPath })) },
                    from: [{ collectionId: PLANS }],
                    orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }],
                },
            }),
            signal: stop.signal,
        });
        if (!response.ok) throw new Error(`status ${response.status}`);
        return (await response.json()).filter((row) => row.document).map(({ document, readTime }) => {
            const age = Date.parse(readTime) - Date.parse(document.updateTime);
            return forList({ planId: document.name.split('/').pop(), ...valueOf({ mapValue: document }) }, Number.isFinite(age) ? { age } : {});
        });
    } finally {
        clearTimeout(timer);
    }
}

/**
 * The saved plans without what's in them, the newest first.
 * @returns {Promise<{ planId, name, createdAt, changedAt, isActive, days, age }[]>} age: how long ago it last changed, in ms. Left out
 *   when that isn't known.
 */
export async function listPlans({ userId, db, auth }) {
    needs({ userId, db, auth });
    try {
        return await askForList({ userId, db, auth });
    } catch (error) {
        if (error.isFinal) throw error;
        console.warn('[PLAN_SERVICE] The short list didn\'t work, so all plans are downloaded whole:', error.message);
        const found = await getDocs(query(collection(db, 'plans', userId, PLANS), orderBy('createdAt', 'desc')));
        if (found.metadata?.fromCache) throw new Error('offline'); // it answers with an empty list then
        return Object.assign(found.docs.map((one) => forList({ planId: one.id, ...one.data() })), { slow: error.message });
    }
}

// ── One plan ──

export async function loadPlan({ userId, db, planId }) {
    needs({ userId, db, planId });
    const found = await getDoc(planRef(db, userId, planId));
    if (!found.exists()) throw new Error('Plan not found');
    return found.data();
}

export async function deletePlan({ userId, db, planId }) {
    needs({ userId, db, planId });
    await deleteDoc(planRef(db, userId, planId));
}

export async function renamePlan({ userId, db, planId, newName }) {
    needs({ userId, db, planId });
    if (!newName?.trim()) throw new Error('Plan name cannot be empty');
    await updateDoc(planRef(db, userId, planId), { name: newName.trim() });
}

/**
 * Makes a plan the open one, and closes the rest.
 * @param {string[]} [options.open] - The plans that are open now, when that's known
 */
export async function setActivePlan({ userId, db, auth, planId, open }) {
    needs({ userId, db, planId });
    const change = async (isOpen) => {
        const batch = writeBatch(db);
        batch.update(planRef(db, userId, planId), { isActive: true });
        isOpen.filter((id) => id !== planId).forEach((id) => batch.update(planRef(db, userId, id), { isActive: false }));
        await batch.commit();
    };
    if (open) {
        try {
            await change(open);
            return;
        } catch (error) {
            if (error.code !== 'not-found') throw error; // one of them was deleted on another device
        }
    }
    await change((await listPlans({ userId, db, auth })).filter((plan) => plan.isActive).map((plan) => plan.planId));
}
