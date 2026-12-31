// web/src/components/Nutrition.jsx
// Nutrition the way it's printed on a pack: everything on a product's label, everything in a meal with what each
// ingredient adds, and everything in a day or a plan. The adding up is done in helpers/nutrition.js.

import React, { useEffect, useState } from 'react';
import { formatIngredientName } from '../helpers/humanize';
import { addUp, amountIn, countedRows, describeAmount, inKcal, inKj, isLess, rowKey, tableRows } from '../helpers/nutrition';
import { hasLabels } from '../helpers/countries';
import { describeSmall, mostOf, vitaminsIn, vitaminsOf, worthListing } from '../helpers/vitamins';
import { Icon } from '../prep/pieces';
import { Fold } from '../prep/motion';

const None = () => <span aria-hidden="true">–</span>;

/** Energy goes in twice. Its unit is in the name, which keeps the columns narrow enough for a phone. */
const linesOf = (row) => (row.say ? [row] : row.id === 'energy'
  ? [{ ...row, name: 'Energy (kcal)', say: inKcal }, { ...row, name: 'Energy (kJ)', say: inKj, again: true, hint: undefined }]
  : [{ ...row, say: (value, column) => describeAmount(value, row.unit, isLess(row, column)) }]);

/** Where the two longest names may split when a phone has no room for them. */
const withSplit = (name) => name.replace(/(mono|poly)(?=unsaturated)/i, '$1\u00ad');

/** columns: [{ head, amount, column }] or [{ head, percent }], with what a row has there. rows: { id, name, unit, part, hint }. */
const Label = ({ title, about, columns, rows, children }) => (
  <section className="ps-nip">
    <h3 className="ps-nip-title">{title}</h3>
    {about && <p className="ps-nip-about">{about}</p>}
    <table>
      <thead>
        <tr><th scope="col"><span className="ps-sr">Nutrient</span></th>{columns.map(({ head }) => <th key={head} scope="col">{head}</th>)}</tr>
      </thead>
      <tbody>
        {rows.flatMap(linesOf).map((line) => (
          <tr key={`${line.id} ${line.name}`} className={line.part || line.again ? `is-part${line.again ? ' is-again' : ''}` : undefined}>
            <th scope="row">{withSplit(line.name)}{line.hint && <small>{line.hint}</small>}</th>
            {columns.map(({ head, amount, percent, column }) => {
              const value = (amount || percent)(line), none = value === null || value === undefined;
              return <td key={head}>{percent && line.again ? null : none ? <None /> : percent ? `${Math.round(value)}%` : line.say(value, column)}</td>;
            })}
          </tr>
        ))}
      </tbody>
    </table>
    {children}
  </section>
);

const Fact = ({ name, children }) => <p className="ps-nip-fact"><b>{name}</b> {children}</p>;

// ── A product ──

const inWords = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0]);
const inText = (name) => (/^(?:Vitamin|Folate|[A-Z][a-z]+ \(B)/.test(name) ? name.replace(/^V/, 'v').replace(/^([A-Z])(?=[a-z])/, (letter) => letter.toLowerCase()) : name.toLowerCase());

/** All the vitamins and minerals of a food. They're hardly ever on a label, so they come from FSANZ's tables, also for a product with one. */
const Vitamins = ({ nutrients, name }) => {
  const rows = vitaminsOf(nutrients), most = mostOf(rows);
  if (rows.length === 0) return <p className="ps-note">Food Standards Australia New Zealand has no vitamins and minerals for {name}, so Cheffy can't say what's in it.</p>;
  return (
    <Label
      title="Vitamins and minerals"
      about={most.length > 0 && `Most of all ${inWords(most.map((row) => inText(row.name)))}.`}
      columns={[{ head: 'Per 100g', amount: (row) => row.per100 }, { head: '% of a day', percent: (row) => row.daily }]}
      rows={rows.map((row) => ({ ...row, say: (value) => describeSmall(value, row.unit) }))}
    >
      <div className="ps-nip-more">
        <p>From the food tables of Food Standards Australia New Zealand, for “{nutrients.of}”{nutrients.near ? ", which is the closest food they have. Another food's vitamins can be a little different" : ''}. Cooking takes some of the vitamin C and folate away.</p>
        <p>% of a day is for an average adult, by the Food Standards Code. It has none for potassium, and sodium is one to keep low.</p>
      </div>
    </Label>
  );
};

// What the meals make of a label that's for the food with more or less water in it
const COUNTED = {
  mixed: ({ grams }) => `Its numbers are for the food mixed with water. Your meals weigh it as it comes out of the pack${grams ? `, and ${grams}g of that is one serving` : ''}.`,
  cooked: () => "Its numbers are for the food once it's cooked. Your meals weigh it dry.",
  dry: () => "Its numbers are for the food before it's cooked. Your meals weigh it cooked.",
  strong: () => "Its numbers are for the food undiluted. Your meals have it made up with water.",
};
const totalsOf = (label) => {
  const per100 = (id) => countedRows(label).find((row) => row.id === id)?.per100 || 0;
  return { kcal: per100('energy') / 4.184, protein: per100('protein'), fat: per100('fat'), carbs: per100('carbs') };
};

// Why a label's numbers aren't used. The last two are only in plans from before labels like that were worked out.
const WHY_NOT = {
  numbers: "Its numbers don't add up",
  mixed: "Its numbers include the milk it's made with",
  cooked: "It's for the food once it's cooked and your meals weigh it dry",
  unlike: "Its numbers don't fit the food in your meals",
};
const inShort = ({ kcal, protein, fat, carbs }) => `${Math.round(kcal)} kcal, ${describeAmount(protein, 'g')} protein, ${describeAmount(fat, 'g')} fat and ${describeAmount(carbs, 'g')} carbs per 100g`;

/**
 * The label of a product, or Cheffy's own numbers for the food when there's no label to show.
 * @param {object|null} product - With its label: undefined when nobody looked yet, and null when it has none. No product when
 *   the store didn't have the food.
 * @param {boolean} picked - It's the one on the shopping list
 * @param {object} facts - Cheffy's own numbers for the food. added: they weren't in the plan, which is from before they were kept
 * @param {'reading'|'off'|'failed'} [state] - Of looking for the label
 * @param {() => void} onRead - Looks for it
 */
export const ProductNutrition = ({ product, picked, facts, food, store, state, onRead }) => {
  const label = product ? product.label : null, name = formatIngredientName(food).toLowerCase();
  const [asked, setAsked] = useState(false);
  useEffect(() => { if (label === undefined) onRead?.(); setAsked(true); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (label === undefined && (!asked || state === 'reading')) return <p className="ps-nip-wait" role="status">Reading the nutrition label...</p>;

  const title = 'Nutrition information', per100 = (unit) => ({ head: `Per 100${unit}`, amount: (row) => row.per100, column: 'per100' });
  const inMeals = (picked || !product) && facts && !facts.added, hasVitamins = (picked || !product) && facts?.nutrients !== undefined; // they're the same for the others, and not in plans from before they were kept
  const words = label && (
    <>
      {label.stars && <Fact name="Health stars">{label.stars} out of 5</Fact>}
      {label.ingredients && <Fact name="Ingredients">{label.ingredients}</Fact>}
      {label.contains.length > 0 && <Fact name="Contains">{label.contains.join(', ')}</Fact>}
      {label.mayContain.length > 0 && <Fact name="May contain">{label.mayContain.join(', ')}</Fact>}
      {label.claims.length > 0 && <Fact name="Also on the label">{label.claims.join(', ')}</Fact>}
      {(label.ingredients || label.contains.length > 0 || label.mayContain.length > 0) && <p>If you have an allergy, check the pack itself too.</p>}
    </>
  );

  if (label?.nutrients.length > 0) {
    const { serving, servings, per, nutrients } = label;
    const size = [serving && `One serving is ${serving}`, servings && `${servings} in the pack`].filter(Boolean).join(', ');
    const hasDaily = nutrients.some(({ daily }) => daily !== undefined);
    const columns = [
      ...(nutrients.some(({ perServing }) => perServing !== null) ? [{ head: 'Per serving', amount: (row) => row.perServing, column: 'perServing' }] : []),
      ...(hasDaily ? [{ head: '% of a day', percent: (row) => row.daily }] : []),
      per100(per),
    ];
    const instead = !label.used && WHY_NOT[label.why] && facts && !facts.added
      && `${WHY_NOT[label.why]}, so ${picked ? 'your meals use' : 'with this product, your meals would use'} Cheffy's own: ${inShort(facts)}.`;
    return (
      <>
        <Label title={title} about={size && `${size}.`} columns={columns} rows={nutrients}>
          <div className="ps-nip-more">
            {words}
            {hasDaily && <p>% of a day is for one serving, and an average adult who eats 8,700 kJ a day.</p>}
            {label.used && COUNTED[label.how] && <p>{COUNTED[label.how](label)} That makes it {inShort(totalsOf(label))}.</p>}
            <p>This is the product's label at {store}. {instead || (label.used && inMeals && 'Your meals are worked out with it.')}</p>
          </div>
        </Label>
        {hasVitamins && <Vitamins nutrients={facts.nutrients} name={name} />}
      </>
    );
  }

  if (facts?.source === 'missing') return <p className="ps-note">There are no nutrition numbers for {name} yet, so your meals don't count it.</p>;
  if (!facts) return <p className="ps-note" role="alert">The nutrition for this product couldn't be looked up. Open it again to retry.</p>;
  const reason = !product || state === 'off' ? '' : !hasLabels(store) ? `Cheffy can't read labels at ${store}.` : label !== undefined ? `${store} has no nutrition numbers for this product.` : "The label couldn't be read just now.";
  const { of: listedAs, near } = facts.nutrients || {};
  const from = facts.source === 'estimate' ? `Cheffy doesn't know ${name} yet, so these numbers are a rough estimate.`
    : listedAs && !near ? `These are the numbers of Food Standards Australia New Zealand for “${listedAs}”.` : `These are Cheffy's own numbers for ${name}.`;
  return (
    <>
      <Label title={title} columns={[per100('g')]} rows={tableRows(facts)}>
        <div className="ps-nip-more">
          {words}
          <p>
            {reason} {from}
            {inMeals && ' Your meals are worked out with them.'}
            {state === 'off' && product && ` To see product labels, connect ${store} in Settings.`}
          </p>
        </div>
      </Label>
      {hasVitamins && <Vitamins nutrients={facts.nutrients} name={name} />}
    </>
  );
};

// ── A meal, a day and a plan ──

const withHints = ({ rows, foods }) => rows.map((row) => (row.from < foods ? { ...row, hint: `from ${row.from} of ${foods} foods` } : row));
const hasGaps = ({ rows, foods }) => rows.some(({ from }) => from < foods);
const ofADay = (sum) => ({ ...sum, rows: worthListing(sum) });
const GAPS = 'Where only some of the foods have a number, the real amount can be higher.';
const FROM = { label: 'from the label', table: "Cheffy's number", estimate: 'an estimate', missing: 'not counted: no numbers for it' };

const TARGETS = { energy: 'calories', protein: 'protein', fat: 'fat', carbs: 'carbs' };
const targetOf = (targets, id) => (TARGETS[id] && targets?.[TARGETS[id]] > 0 ? targets[TARGETS[id]] * (id === 'energy' ? 4.184 : 1) : null);

/** Everything in a meal, and what each ingredient adds. Nothing for a plan from before labels were read. */
export const MealNutrition = ({ meal, results, targets, describeItem }) => {
  const sum = addUp(meal.items, results);
  if (!sum) return null;
  const share = ({ id, amount }) => { const target = targetOf(targets, id); return target && (amount / target) * 100; };
  return (
    <Label
      title="Nutrition in this meal"
      columns={[{ head: 'This meal', amount: (row) => row.amount }, ...(targets?.calories > 0 ? [{ head: 'Of your day', percent: share }] : [])]}
      rows={withHints(sum)}
    >
      <table className="ps-nip-parts">
        <caption>What each ingredient adds</caption>
        <thead><tr><th scope="col"><span className="ps-sr">Ingredient</span></th>{['kcal', 'Protein', 'Fat', 'Carbs'].map((head) => <th key={head} scope="col">{head}</th>)}</tr></thead>
        <tbody>
          {sum.parts.map(({ item, source, kcal, protein, fat, carbs }, i) => (
            <tr key={`${item.food}-${i}`}>
              <th scope="row">{formatIngredientName(item.key)}<small>{[describeItem(item), FROM[source]].filter(Boolean).join(', ')}</small></th>
              <td>{Math.round(kcal)}</td>
              {[protein, fat, carbs].map((grams, k) => <td key={k}>{describeAmount(grams, 'g')}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ps-nip-more">
        {hasGaps(sum) && <p>{GAPS}</p>}
        {sum.parts.some(({ source }) => source === 'table' || source === 'estimate') && <p>Cheffy uses its own numbers for foods without a label, like most fresh fruit, veg and meat.</p>}
      </div>
    </Label>
  );
};

/**
 * The vitamins and minerals of a day, or an average one, closed until it's tapped. Labels hardly ever have them, so nearly all of it is what
 * FSANZ measured in foods like these. That's an estimate, and the words say so.
 */
const VitaminsAdded = ({ items, days = 1, results }) => {
  const sum = vitaminsIn(items, results);
  if (!sum) return null;
  const { without } = sum, rows = sum.rows.filter(({ id }) => id !== 'sodium'); // that's in the table above
  return (
    <Fold className="ps-card ps-budget-more ps-noprint">
      <summary><b>Vitamins and minerals</b><span>{days > 1 ? 'A day, estimated' : 'Estimated'}</span><Icon name="down" size={20} strokeWidth={2.8} /></summary>
      <div className="ps-together-in">
        <table className="ps-spread">
          <thead><tr><th scope="col"><span className="ps-sr">Nutrient</span></th><th scope="col">{days > 1 ? 'Average' : 'About'}</th><th scope="col">% of a day</th></tr></thead>
          <tbody>{rows.map(({ id, name, unit, amount, daily }) => <tr key={id}><th scope="row">{name}</th><td>{describeSmall(amount / days, unit)}</td><td>{daily === undefined ? <None /> : `${Math.round(daily / days)}%`}</td></tr>)}</tbody>
        </table>
        <p className="ps-smallprint">
          An estimate, from what Food Standards Australia New Zealand measured in foods like these, or a product's own label where that has it.{without.length > 0 && ` There are no numbers for ${inWords(without)}, so ${without.length > 1 ? "those don't" : "that doesn't"} count.`} The foods are counted as you buy them, and cooking takes some of the vitamin C and folate.
        </p>
        <p className="ps-smallprint">% of a day is for an average adult, by the Food Standards Code. It has none for potassium. This is about what's in the food, not how much of it your body takes in.</p>
      </div>
    </Fold>
  );
};

/** Everything in the day, next to the targets, and what's been eaten of it. */
export const DayNutrition = ({ meals, isEaten, results, targets }) => {
  const items = (list) => list.flatMap((meal) => meal.items || []), all = addUp(items(meals), results), sum = all && ofADay(all);
  if (!sum) return null;
  const eaten = addUp(items(meals.filter(isEaten)), results), eatenOf = new Map((eaten?.rows || []).map((row) => [rowKey(row), row]));
  const columns = [
    ...(eaten ? [{ head: 'Eaten', amount: (row) => (eatenOf.has(rowKey(row)) ? amountIn(eatenOf.get(rowKey(row)), row.unit) : 0) }] : []),
    { head: 'Planned', amount: (row) => row.amount },
    ...(targets?.calories > 0 ? [{ head: 'Target', amount: (row) => targetOf(targets, row.id) }] : []),
  ];
  return (
    <>
      <Label title="Nutrition for the day" columns={columns} rows={withHints(sum)}>
        {hasGaps(sum) && <div className="ps-nip-more"><p>{GAPS}</p></div>}
      </Label>
      <VitaminsAdded items={items(meals)} results={results} />
    </>
  );
};

/** What the plan comes to on an average day, next to the targets. */
export const PlanNutrition = ({ mealPlan, results, targets }) => {
  const days = (mealPlan || []).filter((day) => day?.meals?.length > 0), items = days.flatMap(({ meals }) => meals.flatMap((meal) => meal?.items || [])), all = addUp(items, results), sum = all && ofADay(all);
  if (!sum) return null;
  const columns = [
    { head: days.length === 1 ? 'Planned' : 'Average', amount: (row) => row.amount / days.length },
    ...(targets?.calories > 0 ? [{ head: 'Target', amount: (row) => targetOf(targets, row.id) }] : []),
  ];
  return (
    <>
      <Label title={days.length === 1 ? 'Nutrition for the day' : 'Nutrition on an average day'} columns={columns} rows={withHints(sum)}>
        {hasGaps(sum) && <div className="ps-nip-more"><p>{GAPS}</p></div>}
      </Label>
      <VitaminsAdded items={items} days={days.length} results={results} />
    </>
  );
};
