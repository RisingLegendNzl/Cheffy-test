// web/src/services/keptPlans.js
// Saved plans kept on this device, so one that was saved or opened here before opens straight away. When a plan was changed on
// another device since (changedAt, which comes with the list from the account), it's downloaded again.
//
// A plan that's being saved also waits here until the account has it. When Cheffy is closed before that, it's sent again on
// the next visit: see hooks/usePlanPersistence.js.

const SHELF = 'cheffy-plans'; // in the browser's cache storage, which has room for more than localStorage does
const MOST = 20;
const WAITING = 'cheffy:cache:waiting';

// Only a name for it on the shelf. Nothing is ever asked from the server at this address.
const placeOf = (userId, planId) => `/kept-plans/${encodeURIComponent(userId)}/${encodeURIComponent(planId)}`;

/** @returns {Promise<boolean>} False when this browser can't keep it, as in some private windows */
export async function keepPlan(userId, plan) {
    try {
        const shelf = await caches.open(SHELF);
        await shelf.put(placeOf(userId, plan.planId), new Response(JSON.stringify(plan), { headers: { 'Content-Type': 'application/json' } }));
        const kept = await shelf.keys(); // the oldest first
        await Promise.all(kept.slice(0, Math.max(0, kept.length - MOST)).map((old) => shelf.delete(old)));
        return true;
    } catch (error) {
        console.warn('[KEPT_PLANS] Not kept on this device:', error?.message);
        return false;
    }
}

/** @returns {Promise<object|null>} */
export async function keptPlan(userId, planId) {
    try {
        const found = await (await caches.open(SHELF)).match(placeOf(userId, planId));
        const plan = found ? await found.json() : null;
        return plan?.planId === planId && Array.isArray(plan.mealPlan) && plan.mealPlan.length > 0 ? plan : null;
    } catch {
        return null;
    }
}

export async function dropPlan(userId, planId) {
    try {
        await (await caches.open(SHELF)).delete(placeOf(userId, planId));
    } catch { /* it wasn't kept */ }
}

/** For signing out. The ones the account doesn't have yet stay: they're sent when their user is back, and nobody else sees them. */
export async function dropAllPlans() {
    const waiting = [...readWaiting(), ...readList(UNSENT)].map(({ userId, planId }) => placeOf(userId, planId));
    try {
        if (waiting.length === 0) {
            await caches.delete(SHELF);
            return;
        }
        const shelf = await caches.open(SHELF), kept = await shelf.keys();
        await Promise.all(kept.filter(({ url }) => !waiting.includes(new URL(url).pathname)).map((old) => shelf.delete(old)));
    } catch { /* nothing was kept */ }
}

// ── Plans the account doesn't have yet ──

const readWaiting = () => {
    try {
        const list = JSON.parse(localStorage.getItem(WAITING));
        return Array.isArray(list) ? list : [];
    } catch {
        return [];
    }
};
const writeWaiting = (list) => {
    try {
        if (list.length > 0) localStorage.setItem(WAITING, JSON.stringify(list));
        else localStorage.removeItem(WAITING);
        return true;
    } catch {
        return false;
    }
};

/** @returns {{ planId: string, name: string, createdAt: string, days: number }[]} */
export const waitingPlans = (userId) => readWaiting().filter((one) => one.userId === userId).map(({ userId: _, ...plan }) => plan);

/** Also for a new name. @returns {boolean} False when it can't be written down */
export const setWaiting = (userId, { planId, name, createdAt, days }) => writeWaiting([...readWaiting().filter((one) => one.planId !== planId), { userId, planId, name, createdAt, days }]);

export const doneWaiting = (planId) => writeWaiting(readWaiting().filter((one) => one.planId !== planId));

// ── Deletes the account hasn't done yet ──
// Cheffy can be closed before it has. They're finished on the next visit.

const DELETING = 'cheffy:cache:deleting', UNSENT = 'cheffy:cache:unsent';
const readList = (name) => {
    try {
        const list = JSON.parse(localStorage.getItem(name));
        return Array.isArray(list) ? list : [];
    } catch {
        return [];
    }
};
const writeList = (name, list) => {
    try {
        if (list.length > 0) localStorage.setItem(name, JSON.stringify(list));
        else localStorage.removeItem(name);
    } catch { /* then it isn't finished on the next visit */ }
};
const others = (name, userId, planId) => readList(name).filter((one) => one.userId !== userId || one.planId !== planId);
const listOf = (name) => ({
    add: (userId, planId) => writeList(name, [...others(name, userId, planId), { userId, planId }]),
    remove: (userId, planId) => writeList(name, others(name, userId, planId)),
    all: (userId) => readList(name).filter((one) => one.userId === userId).map(({ planId }) => planId),
});

export const { add: setDeleting, remove: doneDeleting, all: unfinishedDeletes } = listOf(DELETING);

// ── Changes the account doesn't have yet ──
// The changed plan is on the shelf above.
export const { add: setUnsent, remove: doneSending, all: unsentPlans } = listOf(UNSENT);
