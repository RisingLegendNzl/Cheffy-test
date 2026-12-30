// web/src/components/setup/MealsStation.jsx
import React from 'react';
import { Segment } from '../../prep/form';
import { DAYS } from '../../prep/pieces';
import { LEVEL_OPTIONS, levelHints, levelsOf } from '../../helpers/complexity';

/** The day dots kitchens date their food with. Tapping one plans up to and including that day. */
const Days = ({ days, onChange }) => (
  <div>
    <p className="ps-legend">Days to plan</p>
    <div className="ps-days" role="radiogroup" aria-label="Days to plan">
      {DAYS.map((name, i) => {
        const count = i + 1;
        return (
          <button key={name} type="button" role="radio" className="ps-day" aria-checked={count === days} aria-label={`${count} ${count === 1 ? 'day' : 'days'}`} onClick={() => onChange({ target: { name: 'days', value: count } })}>
            <span className={`ps-day-dot ${count > days ? 'is-waiting' : ''}`} data-day={name}>{name}</span>
          </button>
        );
      })}
    </div>
    <p className="ps-picked"><b>{days === 1 ? '1 day' : `${days} days`}.</b> {days === 1 ? 'Just the one, to try it out.' : days === 7 ? 'A whole week, Monday to Sunday.' : "Start on any day you like."}</p>
  </div>
);

const MEALS = { 3: 'Breakfast, lunch and dinner.', 4: 'Breakfast, lunch, dinner and a snack.', 5: 'Breakfast, lunch, dinner and two snacks.' };
const VARIETY = [
  { value: 'High Repetition', label: 'Repeat', about: 'The same meals on several days, so there\'s less to prep.' },
  { value: 'Balanced Variety', label: 'Some of both', about: 'Some meals come back, the rest are different.' },
  { value: 'Low Repetition', label: 'All different', about: 'Hardly any meal comes back.' },
];

const MealsStation = ({ formData, onChange }) => {
  const set = (name) => (value) => onChange({ target: { name, value } });
  return (
    <div className="ps-form">
      <Days days={Number(formData.days) || 7} onChange={onChange} />

      <div>
        <p className="ps-legend">Meals a day</p>
        <Segment label="Meals a day" options={Object.entries(MEALS).map(([value, say]) => ({ value, label: value, say: `${value} meals: ${say}` }))} value={String(formData.eatingOccasions)} onChange={set('eatingOccasions')} />
        <p className="ps-field-hint">{MEALS[formData.eatingOccasions]}</p>
      </div>

      <fieldset className="ps-levels" aria-describedby="levels-note">
        <legend className="ps-legend">Meal complexity</legend>
        {levelsOf(formData).map(({ meal, name, level }) => (
          <div key={name} className="ps-level">
            <span className="ps-level-meal" aria-hidden="true">{meal}</span>
            <Segment label={meal} options={LEVEL_OPTIONS} value={level} onChange={set(name)} />
          </div>
        ))}
        <p className="ps-field-hint" id="levels-note">{levelHints(formData).map((text) => <span key={text} className="ps-hint-part">{text}</span>)}</p>
      </fieldset>

      <div>
        <p className="ps-legend">Meal variety</p>
        <Segment tight label="Meal variety" options={VARIETY} value={formData.mealVariety} onChange={set('mealVariety')} />
        <p className="ps-field-hint">{VARIETY.find(({ value }) => value === formData.mealVariety)?.about}</p>
      </div>
    </div>
  );
};

export default MealsStation;
