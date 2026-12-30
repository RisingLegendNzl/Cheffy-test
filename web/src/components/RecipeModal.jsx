// web/src/components/RecipeModal.jsx
// One meal's recipe: its picture, its calories and macros, the ingredients in tubs with their amounts, the steps, and
// everything else that's in it. Tapping a step marks where you're up to, and tapping an ingredient is for swapping it.

import React, { useEffect, useState } from 'react';
import { formatIngredientName } from '../helpers/humanize.js';
import { amountOf, describeWater, nameOf, tagOf } from '../helpers/amounts.js';
import { effortText } from '../helpers/complexity.js';
import { notesOf } from '../helpers/chefNotes.js';
import { canPutBack, canSwap, swapsIn } from '../helpers/swap.js';
import VoiceCookingButton from './voice/VoiceCookingButton.jsx';
import { shortName } from '../prep/food';
import { Icon, MealPicture, Shelves, Tape, TapeName, Ticket, Tub } from '../prep/pieces';
import { Sheet } from '../prep/Sheet';
import { MealNutrition } from './Nutrition';
import { MealTogether } from './Together';

const MODAL_Z = 9999;

/** A step with its times in bold: "Simmer for **12 minutes**" */
const StepText = ({ children }) => String(children)
  .split(/(\d+(?:\s*(?:–|-|to)\s*\d+)?\s*(?:hours?|hrs?|minutes?|mins?|seconds?|secs?)\b)/i)
  .map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part));

const getName = (item) => formatIngredientName(nameOf(item));
const NO_SWAP = /^(?:(?:sea|table|cooking|rock) )*salt$/i;

/** What was swapped in this meal, with a way back, and what the store didn't have. */
const Swapped = ({ meal, results, swaps, about, storeName, onPutBack }) => {
  const standIns = [...new Set((meal.items || []).map(({ food }) => food))].filter((food) => results?.[food]?.insteadOf);
  if (swaps.length === 0 && standIns.length === 0) return null;
  return (
    <div className="ps-swapped">
      {standIns.map((food) => <p key={food} className="ps-note">{formatIngredientName(results[food].originalIngredient)} instead of {results[food].insteadOf}, which {storeName} didn't have.</p>)}
      {swaps.map(({ id, from, to }) => (
        <div key={id} className="ps-note ps-swapped-row">
          <span>{formatIngredientName(to)} instead of {from}.</span>
          {canPutBack(about, id) && <button type="button" className="ps-link-btn" onClick={() => onPutBack(id)}>Put back</button>}
        </div>
      ))}
    </div>
  );
};

/** The meal's place in the plan, "2.1": see placesOf in helpers/swap.js */
function placeOf(mealPlan, meal) {
  for (const [d, day] of (mealPlan || []).entries()) {
    const m = (day?.meals || []).findIndex((one) => one === meal || (one?.items && one.items === meal.items)); // its totals can be newer than the one that was opened
    if (m >= 0) return `${d}.${m}`;
  }
  return null;
}

const RecipeModal = ({ meal, results, nutritionalTargets, onClose, mealPlan, about, storeName = 'the store', onSwap, onPutBack }) => {
  const [activeStep, setActiveStep] = useState(-1); // -1 = not started

  useEffect(() => { setActiveStep(-1); }, [meal]);

  if (!meal) return null;

  const items = (meal.items?.length ? meal.items : meal.ingredients || []).filter((item) => item && getName(item)).map((item) => ({ name: getName(item), amount: tagOf(item), food: onSwap && item.food && !NO_SWAP.test(item.key) && canSwap({ mealPlan, results }, item.food) ? item.food : null }));
  if (meal.water > 0) items.push({ name: 'Water', amount: describeWater(meal.water) }); // not one of the plan's foods, but it's in the recipe
  const canPick = items.some(({ food }) => food), place = placeOf(mealPlan, meal);
  const steps = meal.instructions || [];
  const kcal = Math.round(meal.subtotal_kcal || 0), effort = effortText(meal), notes = notesOf(meal);
  const readouts = [
    [kcal.toLocaleString(), 'kcal'],
    [`${Math.round(meal.subtotal_protein || 0)}g`, 'Protein'],
    [`${Math.round(meal.subtotal_fat || 0)}g`, 'Fat'],
    [`${Math.round(meal.subtotal_carbs || 0)}g`, 'Carbs'],
  ];
  const finished = steps.length > 0 && activeStep >= steps.length - 1;

  return (
    <Sheet label={meal.name} onClose={onClose} zIndex={MODAL_Z} banner>
      <div className="ps-screen">
        <div className="ps-recipe-top">
          <MealPicture meal={meal} big />
          <TapeName as="h2" name={meal.name} size={24} smallSize={20} className="ps-recipe-name" />
        </div>

        {(meal.description || effort) && (
          <div className="ps-recipe-intro">
            {meal.description && <p className="ps-recipe-about">{meal.description}</p>}
            {effort && <p className="ps-recipe-effort"><Icon name="clock" size={17} strokeWidth={2.4} />{effort}</p>}
          </div>
        )}

        {kcal > 0 && (
          <section aria-label="Nutrition" className="ps-enamel ps-readouts">
            {readouts.map(([value, label]) => <div key={label} className="ps-pane-box"><b>{value}</b><span>{label}</span></div>)}
          </section>
        )}

        {items.length > 0 && (
          <section aria-label="Ingredients">
            <Shelves
              onPick={(food) => onSwap({ key: food, place })}
              items={items.map(({ name, amount, food }, i) => ({
                id: i,
                name: shortName(name),
                tub: <Tub name={name} />,
                tag: amount && <Ticket size={amount.length > 7 ? 12 : 14} className="is-tight">{amount}</Ticket>,
                pick: food, label: `Swap ${name}${amount ? `, ${amount}` : ''}`,
              }))}
            />
            {canPick && <p className="ps-smallprint ps-swap-hint"><Icon name="swap" size={16} strokeWidth={2.6} />Tap an ingredient to swap it</p>}
          </section>
        )}

        <Swapped meal={meal} results={results} swaps={swapsIn(about, place)} about={about} storeName={storeName} onPutBack={onPutBack} />

        <MealTogether meal={meal} results={results} />

        {steps.length > 0 && (
          <section aria-label="Steps">
            <div className="ps-aisle-tab"><Tape as="h3" size={18} turn={-1.4}>Method</Tape></div>
            <ol className="ps-card ps-steps-list" style={{ paddingTop: 18 }}>
              {steps.map((step, i) => {
                const isDone = i < activeStep || (finished && i === activeStep);
                return (
                  <li key={i}>
                    <button
                      type="button"
                      className={`ps-cook-step ${isDone ? 'is-done' : ''}`}
                      aria-current={i === activeStep && !finished ? 'step' : undefined}
                      onClick={() => setActiveStep(i === activeStep ? -1 : i)}
                    >
                      <span className="ps-cook-num">{isDone ? <Icon name="check" size={16} strokeWidth={4} /> : i + 1}</span>
                      <span><StepText>{step}</StepText></span>
                    </button>
                  </li>
                );
              })}
            </ol>
            {finished && <p className="ps-note is-good ps-in" role="status" style={{ marginTop: 12, textAlign: 'center' }}>All done. Enjoy your meal!</p>}
          </section>
        )}

        {notes.length > 0 && (
          <section aria-label="Chef's notes">
            <div className="ps-aisle-tab"><Tape as="h3" size={18} turn={1.2}>Chef's notes</Tape></div>
            <dl className="ps-card ps-chef-notes">
              {notes.map(({ id, label, text }) => <div key={id}><dt>{label}</dt><dd>{text}</dd></div>)}
            </dl>
          </section>
        )}

        {steps.length > 0 && <VoiceCookingButton meal={meal} />}

        <MealNutrition meal={meal} results={results} targets={nutritionalTargets} describeItem={amountOf} />
      </div>
    </Sheet>
  );
};

export default RecipeModal;
