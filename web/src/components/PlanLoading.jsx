// web/src/components/PlanLoading.jsx
// The screen shown while a plan is being made. Cheffy lifts on the scale, the dial counts what's done,
// and the tubs fill up with a price as the server finds them: first the shop, then each meal's (see helpers/prepProgress.js).

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheffyScale } from '../prep/scale';
import { DayDots, Icon, Shelves, TapeName, Ticket, Tub } from '../prep/pieces';
import { shortName } from '../prep/food';
import { formatIngredientName } from '../helpers/humanize';
import { EMPTY_PREP } from '../helpers/prepProgress';

const STEPS = [['targets', 'Targets'], ['market', 'Shopping'], ['planning', 'Meals'], ['recipes', 'Recipes']];
const STEP_ORDER = [...STEPS.map(([key]) => key), 'complete'];
const TUBS_PER_MEAL = 4, TUBS_IN_SHOP = 12;
const HOLD_MS = 2600;   // a day stays up at least this long before the screen moves on
const BROWSE_MS = 5000; // how long each day shows once everything is found

const money = (value) => `$${value.toFixed(2)}`;

const mealSlots = (occasions) => ['Breakfast', 'Lunch', 'Dinner', 'Snack 1', 'Snack 2'].slice(0, Math.min(5, Math.max(1, parseInt(occasions, 10) || 3)));

/** The day whose tubs are on show: the first with food still to find, then each day in turn. */
function useShownDay(prep, total) {
  const planned = useMemo(() => Object.keys(prep.days).map(Number).sort((a, b) => a - b), [prep.days]);
  const listed = Object.keys(prep.items).length > 0;
  const next = useMemo(() => {
    if (!planned.length) return null;
    if (!listed) return planned[0];
    return planned.find((day) => prep.days[day].some((meal) => meal.items.some(({ key }) => /waiting|finding/.test(prep.items[key]?.status)))) ?? 'browse';
  }, [planned, listed, prep]);

  const [picked, setPicked] = useState(null);
  const [shown, setShown] = useState(null);
  const since = useRef(0);

  useEffect(() => {
    if (next === null || picked !== null) return undefined;
    const move = (day) => { since.current = Date.now(); setShown(day); };
    if (shown === null) { move(next === 'browse' ? planned[0] : next); return undefined; }
    if (next === 'browse') {
      if (total < 2) return undefined;
      const timer = setTimeout(() => move(planned[(planned.indexOf(shown) + 1) % planned.length]), BROWSE_MS);
      return () => clearTimeout(timer);
    }
    if (next === shown) return undefined;
    const timer = setTimeout(() => move(next), Math.max(0, HOLD_MS - (Date.now() - since.current)));
    return () => clearTimeout(timer);
  }, [next, shown, picked, planned, total]);

  return { day: picked ?? shown, pick: setPicked };
}

const MealShelf = ({ meal, items, most = TUBS_PER_MEAL }) => {
  const shownItems = meal.items.slice(0, most), more = meal.items.length - shownItems.length;
  return (
    <section className="ps-meal-shelf">
      <div className="ps-row" style={{ alignItems: 'flex-end' }}>
        <TapeName as="h3" name={meal.name} />
        {more > 0 && <span className="ps-more">+{more} more</span>}
      </div>
      <Shelves
        items={shownItems.map(({ key, name }, i) => {
          const item = items[key] || { status: 'waiting' }, label = formatIngredientName(name);
          return {
            id: `${key}-${i}`,
            name: shortName(label),
            faint: item.status === 'waiting' || item.status === 'missing',
            tub: item.status === 'waiting' || item.status === 'missing' ? <Tub ghost /> : <Tub name={label} filling={item.status === 'finding'} />,
            tag: {
              finding: <span className="ps-tag">Finding</span>,
              found: item.cost ? <Ticket size={14} className="is-tight">{money(item.cost)}</Ticket> : null,
              missing: <span className="ps-tag is-quiet">Not found</span>,
            }[item.status],
          };
        })}
      />
    </section>
  );
};

/** Before any meals are planned: an empty shelf for each one. */
const EmptyShelf = ({ slot }) => (
  <section className="ps-meal-shelf">
    <TapeName as="h3" name={slot} />
    <Shelves items={Array.from({ length: TUBS_PER_MEAL }, (_, i) => ({ id: i, name: '\u00a0', tub: <Tub ghost /> }))} />
  </section>
);

const PlanLoading = ({ activeStepKey, formData, nutritionalTargets, prep = EMPTY_PREP }) => {
  const totalDays = parseInt(formData?.days, 10) || 7;
  const store = formData?.store || 'the store';
  const { day, pick } = useShownDay(prep, totalDays);

  const items = Object.values(prep.items);
  const found = items.filter((item) => item.status === 'found').length;
  const isPriced = items.every((item) => /found|missing/.test(item.status));
  const spent = items.reduce((sum, item) => sum + (item.cost || 0), 0);
  const plannedDays = Object.keys(prep.days).length;
  const step = STEP_ORDER.indexOf(activeStepKey);
  const span = totalDays === 7 ? 'week' : totalDays === 1 ? 'day' : `${totalDays} days`;

  const kcal = Math.round(nutritionalTargets?.calories || 0), protein = Math.round(nutritionalTargets?.protein || 0);
  const dial = {
    targets: { share: 0, big: 'Targets', small: 'Working out your calories and protein' },
    planning: {
      share: plannedDays / totalDays,
      big: `${plannedDays} of ${totalDays}`,
      unit: totalDays === 1 ? 'day' : 'days',
      small: kcal > 0 ? `Planned for ${kcal.toLocaleString()} kcal and ${protein}g protein` : 'Choosing your meals',
    },
    market: items.length > 0
      ? { share: found / items.length, big: `${found} of ${items.length}`, unit: 'found', small: isPriced ? 'Choosing what fits your budget' : spent > 0 ? `About ${money(spent)} so far at ${store}` : `Checking prices at ${store}` }
      : { share: 0, big: 'Shopping', small: 'Writing your shopping list' },
    recipes: prep.recipes
      ? { share: prep.recipes.done / prep.recipes.total, big: `${prep.recipes.done} of ${prep.recipes.total}`, unit: 'recipes', small: 'Writing the steps for each meal' }
      : { share: 1, big: 'Recipes', small: 'Writing the steps for each meal' },
    complete: { share: 1, big: 'Ready', small: `${totalDays === 1 ? '1 day' : `${totalDays} days`} of meals and your shopping list` },
  }[activeStepKey] || { share: 0.5, big: 'One moment', small: 'Finding the plan you started' };

  const isDone = activeStepKey === 'complete', known = step >= 0;
  const meals = day ? prep.days[day] : null;
  const waiting = Array.from({ length: totalDays }, (_, i) => i + 1).filter((d) => !prep.days[d]);

  return (
    <div className="ps-screen">
      <CheffyScale {...dial} label="Making your plan" lifting={!isDone} trembling={!isDone}>
        <h2 className="ps-say-title">{isDone ? `Your ${span} ${totalDays > 1 && totalDays < 7 ? 'are' : 'is'} ready` : known ? `Prepping your ${span}` : 'Welcome back'}</h2>
        {known ? (
          <ol className="ps-steps">
            {STEPS.map(([key, label]) => {
              const at = STEP_ORDER.indexOf(key), state = isDone || at < step ? 'is-done' : at === step ? 'is-now' : '';
              return (
                <li key={key} className={`ps-step ${state}`} aria-current={state === 'is-now' ? 'step' : undefined}>
                  <span className="ps-step-mark">{state === 'is-done' && <Icon name="check" strokeWidth={4.5} />}</span>
                  {label}
                </li>
              );
            })}
          </ol>
        ) : <p className="ps-say-text">I kept prepping while you were away. Your plan should be here soon.</p>}
      </CheffyScale>
      <p className="ps-sr" role="status">{isDone ? 'Your plan is ready' : known ? `Making your plan: ${STEPS.find(([key]) => key === activeStepKey)?.[1] || ''}` : 'Finding the plan you started'}</p>

      {known && (
        <>
          {meals
            ? meals.map((meal, i) => <MealShelf key={`${day}-${i}`} meal={meal} items={prep.items} />)
            : items.length > 0 ? <MealShelf most={TUBS_IN_SHOP} items={prep.items} meal={{ name: 'Your shopping', items: Object.entries(prep.items).map(([key, { name }]) => ({ key, name })) }} />
            : mealSlots(formData?.eatingOccasions).map((slot) => <EmptyShelf key={slot} slot={slot} />)}

          {totalDays > 1 && (
            <div>
              <DayDots count={totalDays} active={meals ? day : null} waiting={waiting} onSelect={pick} label="Days planned" />
              <p className="ps-days-note">{waiting.length === 0 ? `All ${totalDays} days planned` : `${plannedDays} of ${totalDays} days planned`}</p>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default PlanLoading;
