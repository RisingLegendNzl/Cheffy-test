// web/src/components/SwapSheet.jsx
// What can take an ingredient's place: what it does in the dish, how close each idea is, and what it does to the numbers and
// the bill. Nothing changes until one is picked, and then the recipe is written again first. See helpers/swap.js.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { formatIngredientName } from '../helpers/humanize';
import { pairChanges } from '../helpers/pairing';
import { differenceOf, differenceSaid, placesOf } from '../helpers/swap';
import { chosenProduct, dollars } from '../helpers/packs';
import { Button } from '../prep/Button';
import { Segment } from '../prep/form';
import { Icon, TapeName, Ticket, Tub } from '../prep/pieces';
import { Sheet } from '../prep/Sheet';

const SWAP_Z = 10010; // over the recipe and the product page
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const Option = ({ option, difference, pairs, busy, disabled, problem, meals, onPick }) => {
  const { name, fit, changes, how, from, result, check = [] } = option, price = result && chosenProduct(result)?.price;
  return (
    <li className="ps-card ps-product">
      <div className="ps-swap-top">
        <Tub name={formatIngredientName(name)} w={62} h={56} />
        <div>
          <p className="ps-product-name">{formatIngredientName(name)}</p>
          <div className="ps-product-facts">
            <span className={`ps-deal ${fit === 'close' ? 'is-on' : 'is-amber'}`}>{fit === 'close' ? 'Close match' : 'Changes the dish'}</span>
            {from === 'home' && <span className="ps-tag is-quiet">At home</span>}
            {from === 'list' && <span className="ps-tag is-quiet">On your list</span>}
            {price > 0 && <Ticket size={15}>{dollars(price)}</Ticket>}
          </div>
        </div>
      </div>
      <p className="ps-swap-says">{changes}.{how && ` ${how}.`}</p>
      {check.length > 0 && <p className="ps-swap-says"><b>Check the pack for {check.join(' and ')}.</b></p>}
      <p className="ps-product-per">{differenceSaid(difference, meals)}</p>
      {pairs.made.map((text) => <p key={text} className="ps-swap-pair"><Icon name="check" size={16} strokeWidth={3.4} />{text}</p>)}
      {pairs.lost.map((text) => <p key={text} className="ps-swap-pair is-lost">{text}</p>)}
      {problem && <p className="ps-note is-bad" role="alert" style={{ marginTop: 12 }}>{problem}</p>}
      <div className="ps-product-acts">
        <Button busy={busy} busyLabel={meals > 1 ? `Rewriting ${meals} recipes…` : 'Rewriting the recipe…'} disabled={disabled} onClick={onPick}>{problem ? 'Try again' : 'Use this instead'}</Button>
      </div>
    </li>
  );
};

const Bones = () => (
  <ul className="ps-meals" aria-hidden="true">
    {[0, 1, 2].map((i) => (
      <li key={i} className="ps-card ps-product ps-bones"><span style={{ width: '46%' }} /><span style={{ width: '88%' }} /><span style={{ width: '62%' }} /><span className="is-btn" /></li>
    ))}
  </ul>
);

/**
 * @param {{ key: string, place: string|null, wish?: string }} swap - The food, and the meal it was tapped in. None from the shopping
 *   list: then it's about all meals with it. wish: what Cheffy had in mind, from an idea in Together.jsx
 */
const SwapSheet = ({ swap: { key, place, wish }, mealPlan, results, uniqueIngredients, about, storeName, onLoad, onSwap, onClose }) => {
  const plan = { mealPlan, results, uniqueIngredients, about }, all = useMemo(() => placesOf(mealPlan, key), [mealPlan, key]);
  const [scope, setScope] = useState(place ? 'one' : 'all');
  const at = useMemo(() => (scope === 'one' ? all.filter(({ id }) => id === place) : all), [all, scope, place]);
  const [answers, setAnswers] = useState({}); // by scope: { does, options } or { error }
  const [making, setMaking] = useState(null), [problems, setProblems] = useState({});
  const loadRef = useRef(onLoad), isOpen = useRef(true);
  loadRef.current = onLoad;
  useEffect(() => { isOpen.current = true; return () => { isOpen.current = false; }; }, []);

  const answer = answers[scope], name = results[key]?.originalIngredient || key;
  useEffect(() => {
    if (answer || at.length === 0) return undefined;
    const stop = new AbortController();
    loadRef.current(key, at, stop.signal, wish).then((found) => setAnswers((prev) => ({ ...prev, [scope]: found })))
      .catch((error) => { if (error.name !== 'AbortError') setAnswers((prev) => ({ ...prev, [scope]: { error: error.message } })); });
    return () => stop.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, scope, answer]);

  const pick = async (option) => {
    setMaking(option.name);
    setProblems({});
    try {
      await onSwap(key, at, option);
      if (isOpen.current) onClose();
    } catch (error) {
      if (isOpen.current) { setProblems({ [option.name]: error.message }); setMaking(null); }
    }
  };

  const dishes = [...new Set(at.map(({ meal }) => meal.name))], options = answer?.options || [];
  return (
    <Sheet label={`Swap ${name}`} onClose={onClose} zIndex={SWAP_Z} title={<h2 className="ps-sheet-title">Swap an ingredient</h2>}>
      <div className="ps-screen">
        <div className="ps-product-top">
          <Tub name={formatIngredientName(name)} w={104} h={94} scale={1.08} />
          <TapeName as="h3" name={formatIngredientName(name)} size={22} smallSize={18} />
        </div>

        {place && all.length > 1 && (
          <Segment label="Where to swap it" value={scope} onChange={(value) => { if (!making) { setScope(value); setProblems({}); } }}
            options={[{ value: 'one', label: 'Only this meal' }, { value: 'all', label: `All ${all.length} meals` }]} />
        )}

        <p className="ps-swap-does">
          {answer?.does && <b>{answer.does}</b>} {answer?.does ? 'in ' : 'In '}{dishes.length > 3 ? `${dishes.slice(0, 2).join(', ')} and ${dishes.length - 2} more` : dishes.length > 1 ? `${dishes.slice(0, -1).join(', ')} and ${dishes.at(-1)}` : dishes[0]}
          {at.length === 1 && mealPlan.length > 1 ? `, on ${DAY_NAMES[(at[0].dayNumber - 1) % 7]}` : ''}.
        </p>

        {!answer && <><p className="ps-swap-does" role="status">Looking at what works in {at.length === 1 ? 'this dish' : 'these dishes'}, what you have, and what {storeName} has…</p><Bones /></>}
        {answer?.error && (
          <div className="ps-note is-bad" role="alert">{answer.error}<div><button type="button" className="ps-btn is-plain" onClick={() => setAnswers((prev) => ({ ...prev, [scope]: undefined }))}>Try again</button></div></div>
        )}
        {answer && !answer.error && options.length === 0 && <p className="ps-note" role="status">Cheffy found nothing that does this job well enough here. It's best kept, or left out.</p>}
        {wish && options.length > 0 && !options.some(({ isWish }) => isWish) && <p className="ps-note">{formatIngredientName(wish)} didn't work out: {storeName} doesn't have it right now, or it doesn't suit {at.length === 1 ? 'this dish' : 'all of these dishes'}.</p>}
        {options.length > 0 && (
          <ul className="ps-meals ps-in">
            {options.map((option) => (
              <Option key={`${scope} ${option.name}`} option={option} difference={differenceOf(plan, { key, option, at })} pairs={pairChanges(plan, { key, option, at })} meals={at.length} busy={making === option.name} disabled={Boolean(making) && making !== option.name} problem={problems[option.name]} onPick={() => pick(option)} />
            ))}
          </ul>
        )}
        {options.length > 0 && <p className="ps-smallprint">The recipe, amounts, totals and shopping list change with it. You can put {formatIngredientName(name).toLowerCase()} back afterwards.</p>}
      </div>
    </Sheet>
  );
};

export default SwapSheet;
