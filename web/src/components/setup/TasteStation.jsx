// web/src/components/setup/TasteStation.jsx
// What they feel like eating, and for adults what the menu is about.
import React, { useRef, useState } from 'react';
import { Field, Select } from '../../prep/form';
import { MealPicture } from '../../prep/pieces';
import { needsSaid } from '../../helpers/needs';
import { FOCUS_OPTIONS, FOCUS_PARTS, MOST_PARTS, flipPart, focusHint, focusSaid, isAdult } from '../../helpers/focus';

const EXAMPLES = [
  'Mediterranean — grilled halloumi, lemon herb chicken, falafel bowls',
  'Anime-inspired — ramen like Naruto, Japanese curry, onigiri bento boxes',
  'Spicy Thai street food — pad krapao, tom yum, green curry',
  'Cozy comfort food — mac & cheese, shepherd\'s pie, slow-cooked stews',
  'Mexican fiesta — burrito bowls, carnitas tacos, enchiladas',
  'Clean high-protein — grilled salmon, chicken stir-fry, egg white wraps',
];

const dish = (name, foods) => ({ name, items: Object.entries(foods).map(([key, amount]) => ({ key, amount })) });
// The words go to the cook as they are
const IDEAS = [
  { label: 'Mediterranean', value: 'Mediterranean — grilled halloumi, herb-crusted fish, fresh salads', meal: dish('Greek salad with feta', { feta: 60, tomato: 120, cucumber: 100, 'red onion': 30, lettuce: 60 }) },
  { label: 'Anime ramen', value: 'Anime-inspired — hearty ramen bowls, Japanese curry rice, bento boxes', meal: dish('Pork ramen', { 'ramen noodles': 90, pork: 100, egg: 50, 'spring onion': 15, nori: 3 }) },
  { label: 'Mexican', value: 'Mexican street food — burrito bowls, carnitas tacos, enchiladas', meal: dish('Beef tacos', { 'beef mince': 120, tomato: 80, lettuce: 40, cheddar: 30, avocado: 50 }) },
  { label: 'Spicy curry', value: 'Spicy curries — Thai green curry, butter chicken, laksa', meal: dish('Butter chicken curry with rice', { 'chicken breast': 150, rice: 80, passata: 100 }) },
  { label: 'Comfort food', value: 'Cozy comfort food — mac & cheese, shepherd\'s pie, slow-cooked stews', meal: dish('Pasta with tomato sauce and parmesan', { pasta: 100, passata: 120, parmesan: 25 }) },
  { label: 'Clean and lean', value: 'Clean high-protein — grilled salmon, chicken stir-fry, fresh bowls', meal: dish('Grilled salmon with broccoli and brown rice', { salmon: 150, broccoli: 120, 'brown rice': 70, lemon: 20 }) },
];

const TasteStation = ({ formData, onChange, onGo }) => {
  const [example] = useState(() => EXAMPLES[Math.floor(Math.random() * EXAMPLES.length)]), focusBox = useRef(null);
  const { cuisine, focus = '', focusParts = [] } = formData, set = (name) => (value) => onChange({ target: { name, value } }), setCuisine = set('cuisine');
  const needs = needsSaid(cuisine, formData), said = needs.length > 1 ? `${needs.slice(0, -1).join(', ')} and ${needs.at(-1)}` : needs[0];
  const toFocus = () => {
    focusBox.current?.scrollIntoView({ block: 'center' });
    focusBox.current?.querySelector('select')?.focus({ preventScroll: true });
  };

  return (
    <div className="ps-form">
      <Field label="What do you feel like eating?" hint="Foods you name here go in your plan if your store has them, even if that takes it over your budget." side={Boolean(cuisine?.trim()) && <button type="button" className="ps-link-btn" onClick={() => setCuisine('')}>Clear</button>}>
        {(box) => <textarea {...box} className="ps-input ps-ruled" name="cuisine" rows={4} value={cuisine || ''} onChange={onChange} placeholder={example} />}
      </Field>

      {needs.length > 0 && (
        <div className="ps-note" role="status">
          You mention {said}. Set that under Diet, and Cheffy checks every food and label for it.
          <div><button type="button" className="ps-btn is-plain" onClick={() => onGo('diet')}>Go to Diet</button></div>
        </div>
      )}

      {focusSaid(cuisine, formData) && (
        <div className="ps-note" role="status">
          There's a libido-focused menu for that, further down.
          <div><button type="button" className="ps-btn is-plain" onClick={toFocus}>Choose it there</button></div>
        </div>
      )}

      <div>
        <p className="ps-legend">Or start from an idea</p>
        <div className="ps-plates">
          {IDEAS.map(({ label, value, meal }) => (
            <button key={label} type="button" aria-pressed={cuisine === value} onClick={() => setCuisine(value)}><MealPicture meal={meal} /><span>{label}</span></button>
          ))}
        </div>
      </div>

      {isAdult(formData) && (
        <div ref={focusBox}>
          <Select label="Libido-focused menu" name="focus" value={focus} onChange={onChange} options={FOCUS_OPTIONS} hint={focusHint(focus, focusParts).map((text) => <span key={text} className="ps-hint-part">{text}</span>)} />
          {focus === 'own' && (
            <div role="group" aria-labelledby="focus-parts" style={{ marginTop: 14 }}>
              <p className="ps-legend" id="focus-parts">Your mix <span className="ps-field-optional">({focusParts.length} of {MOST_PARTS})</span></p>
              <div className="ps-choices" style={{ justifyContent: 'flex-start' }}>
                {FOCUS_PARTS.map(({ id, label }) => {
                  const isOn = focusParts.includes(id);
                  return <button key={id} type="button" className="ps-choice" aria-pressed={isOn} disabled={!isOn && focusParts.length >= MOST_PARTS} onClick={() => set('focusParts')(flipPart(focusParts, id))}>{label}</button>;
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default TasteStation;
