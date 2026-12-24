// web/src/components/RecipeModal.jsx
// One meal's recipe: its picture, its calories and macros, the ingredients in tubs with their amounts, the steps, and
// everything else that's in it. Tapping a step marks where you're up to.

import React, { useEffect, useState } from 'react';
import { formatIngredientName } from '../helpers/humanize.js';
import VoiceCookingButton from './voice/VoiceCookingButton.jsx';
import { shortName } from '../prep/food';
import { Icon, MealPicture, Shelves, Tape, TapeName, Ticket, Tub } from '../prep/pieces';
import { Sheet } from '../prep/Sheet';
import { MealNutrition } from './Nutrition';

const MODAL_Z = 9999;

/** A step with its times in bold: "Simmer for **12 minutes**" */
const StepText = ({ children }) => String(children)
  .split(/(\d+(?:\s*(?:–|-|to)\s*\d+)?\s*(?:hours?|hrs?|minutes?|mins?|seconds?|secs?)\b)/i)
  .map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part));

const getName = (item) => formatIngredientName(typeof item === 'string' ? item : item.key || item.name || item.ingredient || '');

const getAmount = (item) => {
  if (typeof item !== 'object' || item === null) return '';
  const value = item.qty ?? item.qty_value ?? item.quantity_display ?? item.quantity ?? item.amount ?? '';
  const unit = item.unit ?? item.qty_unit ?? '';
  if (value === '') return '';
  return `${value}${/^(g|kg|ml|l)$/i.test(unit) ? '' : unit && ' '}${unit}`;
};

const RecipeModal = ({ meal, results, nutritionalTargets, onClose }) => {
  const [activeStep, setActiveStep] = useState(-1); // -1 = not started

  useEffect(() => { setActiveStep(-1); }, [meal]);

  if (!meal) return null;

  const items = (meal.items?.length ? meal.items : meal.ingredients || []).filter((item) => item && getName(item));
  const steps = meal.instructions || [];
  const kcal = Math.round(meal.subtotal_kcal || 0);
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

        {meal.description && <p className="ps-recipe-about">{meal.description}</p>}

        {kcal > 0 && (
          <section aria-label="Nutrition" className="ps-enamel ps-readouts">
            {readouts.map(([value, label]) => <div key={label} className="ps-pane-box"><b>{value}</b><span>{label}</span></div>)}
          </section>
        )}

        {items.length > 0 && (
          <section aria-label="Ingredients">
            <Shelves
              items={items.map((item, i) => {
                const name = getName(item), amount = getAmount(item);
                return {
                  id: i,
                  name: shortName(name),
                  tub: <Tub name={name} />,
                  tag: amount && <Ticket size={amount.length > 7 ? 12 : 14} className="is-tight">{amount}</Ticket>,
                };
              })}
            />
          </section>
        )}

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

        {steps.length > 0 && <VoiceCookingButton meal={meal} />}

        <MealNutrition meal={meal} results={results} targets={nutritionalTargets} describeItem={getAmount} />
      </div>
    </Sheet>
  );
};

export default RecipeModal;
