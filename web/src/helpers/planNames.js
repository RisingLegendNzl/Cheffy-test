// web/src/helpers/planNames.js
// New names of saved plans that are on their way to the account, and the last name the account is known to have.

export function pendingNames() {
    const plans = new Map(); // plan → { name: the newest, known: what the account has, left: how many are under way }

    const finish = (planId, entry) => {
        entry.left -= 1;
        if (entry.left <= 0) plans.delete(planId);
    };

    return {
        /** @param {string} before - The name until now. The account has that one, unless another new name is still under way. */
        start(planId, name, before) {
            const entry = plans.get(planId) || { known: before, left: 0 };
            plans.set(planId, { ...entry, name, left: entry.left + 1 });
        },
        saved(planId, name) {
            const entry = plans.get(planId);
            if (!entry) return;
            entry.known = name;
            finish(planId, entry);
        },
        /** @returns {string|null} The name to go back to, or null when it has a newer one by now */
        failed(planId, name) {
            const entry = plans.get(planId);
            if (!entry) return null;
            finish(planId, entry);
            return entry.name === name ? entry.known : null;
        },
        nameOf: (planId) => plans.get(planId)?.name,
    };
}
