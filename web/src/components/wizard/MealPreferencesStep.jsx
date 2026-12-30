// web/src/components/wizard/MealPreferencesStep.jsx
import React from 'react';
import { Field, Segment, Select } from '../../prep/form';
import { budgetHint, budgetOptions } from '../../helpers/budget';
import { LEVEL_OPTIONS, levelHints, levelsOf } from '../../helpers/complexity';
import { FOCUS_OPTIONS, FOCUS_PARTS, MOST_PARTS, flipPart, focusHint, isAdult } from '../../helpers/focus';
import { aboutStore, countryById, storesIn, takesPostcode } from '../../helpers/countries';
import DayPicker from './DayPicker';

/** How involved breakfast, lunch and dinner are, each by itself. */
const Complexity = ({ formData, onChange }) => (
  <fieldset className="ps-levels" aria-describedby="levels-note">
    <legend className="ps-legend">Meal complexity</legend>
    {levelsOf(formData).map(({ meal, name, level }) => (
      <div key={name} className="ps-level">
        <span className="ps-level-meal" aria-hidden="true">{meal}</span>
        <Segment label={meal} options={LEVEL_OPTIONS} value={level} onChange={(value) => onChange({ target: { name, value } })} />
      </div>
    ))}
    <p className="ps-field-hint" id="levels-note">{levelHints(formData).map((text) => <span key={text} className="ps-hint-part">{text}</span>)}</p>
  </fieldset>
);

/** What the menu is about, for adults. Their own mix has up to three things. */
const Focus = ({ formData: { focus = '', focusParts = [] }, onChange }) => (
  <>
    <Select label="Libido-focused menu" name="focus" value={focus} onChange={onChange} options={FOCUS_OPTIONS} hint={focusHint(focus, focusParts).map((text) => <span key={text} className="ps-hint-part">{text}</span>)} />
    {focus === 'own' && (
      <div role="group" aria-labelledby="focus-parts">
        <p className="ps-legend" id="focus-parts">Your mix <span className="ps-field-optional">({focusParts.length} of {MOST_PARTS})</span></p>
        <div className="ps-choices" style={{ justifyContent: 'flex-start' }}>
          {FOCUS_PARTS.map(({ id, label }) => {
            const isOn = focusParts.includes(id);
            return <button key={id} type="button" className="ps-choice" aria-pressed={isOn} disabled={!isOn && focusParts.length >= MOST_PARTS} onClick={() => onChange({ target: { name: 'focusParts', value: flipPart(focusParts, id) } })}>{label}</button>;
          })}
        </div>
      </div>
    )}
  </>
);

/** Where they shop. In New Zealand every store of a chain has its own prices, so there's a postcode too. */
const Store = ({ formData: { country, store, postcode = '' }, onChange, error }) => (
  <>
    <Select label={`Grocery store in ${countryById(country).name}`} name="store" value={store} onChange={onChange} options={storesIn(country)} hint={aboutStore(store).note} />
    {takesPostcode(store) && (
      <Field label="Your postcode" optional error={postcode && error} hint={`Every ${store} has its own prices. Cheffy uses the one closest to this postcode, or ${aboutStore(store).usual} without one.`}>
        {(box) => <input {...box} type="text" inputMode="numeric" name="postcode" value={postcode} onChange={({ target }) => onChange({ target: { name: 'postcode', value: target.value.replace(/\D/g, '').slice(0, 4) } })} placeholder="1010" autoComplete="postal-code" />}
      </Field>
    )}
  </>
);

const MealPreferencesStep = ({ formData, onChange, errors = {} }) => (
  <div className="ps-form">
    <DayPicker value={formData.days} onChange={onChange} />

    <Select
      label="Meals per day"
      name="eatingOccasions"
      value={formData.eatingOccasions}
      onChange={onChange}
      options={[
        { value: '3', label: '3 meals' },
        { value: '4', label: '4 meals (3 and a snack)' },
        { value: '5', label: '5 meals (3 and 2 snacks)' },
      ]}
    />

    <Complexity formData={formData} onChange={onChange} />

    <Store formData={formData} onChange={onChange} error={errors.postcode} />

    <Select
      label="Budget"
      name="costPriority"
      value={formData.costPriority}
      onChange={onChange}
      options={budgetOptions}
      hint={budgetHint(formData.costPriority, formData.days)}
    />

    <Field label="Already at home" optional hint="Cheffy cooks with these and leaves them off the shopping list. Every plan has olive oil, salt and pepper in it, so name those too if you have them.">
      {(box) => <input {...box} type="text" name="pantry" value={formData.pantry || ''} onChange={onChange} placeholder="Olive oil, salt, pepper, rice" maxLength={300} autoComplete="off" />}
    </Field>

    <Select
      label="Meal variety"
      name="mealVariety"
      value={formData.mealVariety}
      onChange={onChange}
      options={[
        { value: 'High Repetition', label: 'Repeat meals often (easier to prep)' },
        { value: 'Balanced Variety', label: 'Balanced variety' },
        { value: 'Low Repetition', label: 'Rarely repeat a meal' },
      ]}
    />

    {isAdult(formData) && <Focus formData={formData} onChange={onChange} />}
  </div>
);

export default MealPreferencesStep;
