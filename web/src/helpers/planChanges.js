// web/src/helpers/planChanges.js
// Changes to a saved plan: other products, amounts and swaps. They go to the account, so another device has them too.

/** Which one is right when a plan was changed on this device and in the account: 'here', 'account', or 'same' for no difference. */
export function versionToUse({ here, account }) {
  const [own, theirs] = [here, account].map((at) => Date.parse(at || '') || 0);
  return own === theirs ? 'same' : own > theirs ? 'here' : 'account';
}

const MOST_BYTES = 950000; // Firestore takes a plan of up to 1 MB

/** What of a plan can change once it's saved, the way it's sent. The oldest swaps lose what's needed to put them back when it's too much. */
export function changesOf({ mealPlan, results, uniqueIngredients, budget, about, changedAt }) {
  const plan = JSON.parse(JSON.stringify({ mealPlan, results, uniqueIngredients, budget: budget ?? null, about: about ?? null, changedAt }));
  for (const swap of plan.about?.swaps || []) {
    if (JSON.stringify(plan).length <= MOST_BYTES) break;
    delete swap.food;
    swap.meals.forEach((meal) => { delete meal.before; });
  }
  return plan;
}
