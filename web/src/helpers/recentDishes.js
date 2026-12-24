// web/src/helpers/recentDishes.js
// What the last plans had, so the next one has other dishes and other flavours. It's kept on this device (services/localPlanCache.js)
// and sent along with the question for a new plan. See recentIn() in utils/flavour-styles.js for what's done with it.

const MOST_DISHES = 40; // about two weeks
const MOST_STYLES = 8;  // of the 18 there are, so there's always enough left to choose from

const texts = (value) => (Array.isArray(value) ? value : []).filter((one) => typeof one === 'string' && one.trim());

/**
 * What's known with a plan added to it, the newest first.
 * @param {{ dishes: string[], styles: string[] }|null} recent - As it was
 * @param {{ mealPlan: object[], about: object|null }} plan - about.styles: the flavours it was made with
 */
export function withPlan(recent, { mealPlan, about }) {
  const names = texts((mealPlan || []).flatMap((day) => (day?.meals || []).map((meal) => meal?.name)));
  return {
    dishes: [...new Set([...names, ...texts(recent?.dishes)])].slice(0, MOST_DISHES),
    styles: [...new Set([...(names.length > 0 ? texts(about?.styles) : []), ...texts(recent?.styles)])].slice(0, MOST_STYLES),
  };
}
