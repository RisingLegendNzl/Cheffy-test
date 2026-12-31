// web/src/components/Together.jsx
// What goes well together, in a recipe and over a day: see helpers/pairing.js, which works it out and has the words. On the Meals
// screen it's closed until it's tapped, like the budget on the Shopping screen.

import React, { useMemo } from 'react';
import { formatIngredientName } from '../helpers/humanize';
import { dayTogether, pairsIn } from '../helpers/pairing';
import { Icon, Tape, Tub } from '../prep/pieces';
import { Fold } from '../prep/motion';

const nameOf = (results, key) => formatIngredientName(results[key]?.originalIngredient || key);

const Pair = ({ pair: { slot, text, helpers, helped }, results }) => (
  <li className="ps-match">
    <span className="ps-match-tubs" aria-hidden="true">
      <Tub name={nameOf(results, helpers[0])} w={46} h={42} />
      <span>+</span>
      <Tub name={nameOf(results, helped[0])} w={46} h={42} />
    </span>
    <span>{slot && <b>{slot}</b>}{text}</span>
  </li>
);

/** In a recipe. Nothing when there's nothing to say, or the plan is from before Cheffy knew. */
export const MealTogether = ({ meal, results }) => {
  const pairs = useMemo(() => pairsIn(meal, results), [meal, results]);
  if (pairs.length === 0) return null;
  return (
    <section aria-label="Good together">
      <div className="ps-aisle-tab"><Tape as="h3" size={18} turn={-1.4}>Good together</Tape></div>
      <ul className="ps-card ps-matches">{pairs.map((pair) => <Pair key={pair.id} pair={pair} results={results} />)}</ul>
    </section>
  );
};

const count = (many, one) => `${many} ${one}${many === 1 ? '' : 's'}`;
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Under a day's meals.
 * @param {object} about - { gender, avoid } from the setup form
 * @param {(swap: { key: string, index: number, wish: string }) => void} [onSwap]
 */
export const DayTogether = ({ day, results, about, onSwap }) => {
  const { gender, avoid } = about || {}, found = useMemo(() => dayTogether(day, results, { gender, avoid }), [day, results, gender, avoid]);
  if (!found || (found.pairs.length === 0 && found.sources.length === 0)) return null;
  const { pairs, meals, protein: allProtein, isEven, fibre, sources, ideas, tea } = found;
  return (
    <Fold className="ps-card ps-budget-more ps-together ps-noprint">
      <summary>
        <b>The day together</b>
        <span>{[pairs.length > 0 && count(pairs.length, 'good pair'), ideas.length > 0 && count(ideas.length, 'idea')].filter(Boolean).join(', ') || `${fibre.grams}g fibre`}</span>
        <Icon name="down" size={20} strokeWidth={2.8} />
      </summary>
      <div className="ps-together-in">
        {pairs.length > 0 && (
          <section>
            <h3>Good together</h3>
            <ul className="ps-matches">{pairs.map((pair) => <Pair key={`${pair.place} ${pair.id}`} pair={pair} results={results} />)}</ul>
          </section>
        )}

        {(ideas.length > 0 || tea) && (
          <section>
            <h3>{ideas.length > 0 ? 'To make the day better' : 'Good to know'}</h3>
            <ul className="ps-ideas">
              {ideas.map(({ id, text, swap }) => (
                <li key={id}>{text}{swap && onSwap && <button type="button" className="ps-btn is-plain" onClick={() => onSwap(swap)}><Icon name="swap" size={17} strokeWidth={2.6} />Swap the {nameOf(results, swap.key).toLowerCase()}</button>}</li>
              ))}
              {tea && <li>Tea and coffee with a meal make your body take in less iron from plants. They're better an hour or so before or after.</li>}
            </ul>
          </section>
        )}

        <section>
          <h3>Protein and fibre</h3>
          <table className="ps-spread">
            <thead><tr><th scope="col"><span className="ps-sr">Meal</span></th><th scope="col">Protein</th><th scope="col">Fibre</th></tr></thead>
            <tbody>{meals.map(({ slot, protein, fibre: own }, i) => <tr key={i}><th scope="row">{slot}</th><td>{protein}g</td><td>{own}g</td></tr>)}</tbody>
            <tfoot><tr><th scope="row">The day</th><td>{allProtein}g</td><td>{fibre.grams}g</td></tr></tfoot>
          </table>
          <p>{isEven && 'The protein is spread well over your main meals. '}{fibre.isEnough ? `That's at least the ${fibre.aim}g of fibre that's suggested for a day.` : `${fibre.aim}g of fibre is suggested for a day.`}</p>
        </section>

        {sources.length > 0 && (
          <section>
            <h3>Vitamins, minerals and omega-3</h3>
            <dl className="ps-sources">{sources.map(({ id, name, text }) => <div key={id}><dt>{name}</dt><dd>{capital(text)}</dd></div>)}</dl>
          </section>
        )}

        <p className="ps-smallprint">Food Standards Australia New Zealand's tables have these foods as a source, in the amounts of your meals. Something that isn't listed can still be in your day. This is general information about food: it doesn't measure what your body takes in, and it isn't medical advice.</p>
      </div>
    </Fold>
  );
};
