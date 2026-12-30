// web/src/components/wizard/FoodNeedsStep.jsx
// Diet, allergies and foods to leave out. They're checked on every food, product and swap: see utils/food-needs.js.
import React from 'react';
import { Field, Select } from '../../prep/form';
import { ALLERGIES, DIETS } from '../../helpers/needs';
import { hasLabels } from '../../helpers/countries';

const FoodNeedsStep = ({ formData, onChange }) => {
  const chosen = formData.allergies || [];
  const flip = (id) => onChange({ target: { name: 'allergies', value: chosen.includes(id) ? chosen.filter((one) => one !== id) : ALLERGIES.map((one) => one.id).filter((one) => one === id || chosen.includes(one)) } });
  return (
    <div className="ps-form">
      <Select label="Diet" name="diet" value={formData.diet || ''} onChange={onChange} options={DIETS} />

      <div role="group" aria-labelledby="needs-allergies" aria-describedby="needs-allergies-note">
        <p className="ps-legend" id="needs-allergies">Allergies and intolerances</p>
        <div className="ps-choices" style={{ justifyContent: 'flex-start' }}>
          {ALLERGIES.map(({ id, label }) => (
            <button key={id} type="button" className="ps-choice" aria-pressed={chosen.includes(id)} onClick={() => flip(id)}>{label}</button>
          ))}
        </div>
        <p className="ps-field-hint" id="needs-allergies-note">{chosen.length > 0
          ? `Cheffy keeps these out, also when you ask for a dish that has them. ${hasLabels(formData.store) ? 'It checks each label it can read, but products change, so always read the pack too.' : "It can't read labels in New Zealand and goes by what a food usually has in it, so always read the pack."}`
          : 'Tap all that apply.'}</p>
      </div>

      <Field label="Foods to leave out" optional hint="Anything you don't like or don't eat.">
        {(box) => <input {...box} type="text" name="avoid" value={formData.avoid || ''} onChange={onChange} placeholder="Mushrooms, olives, pork" maxLength={200} autoComplete="off" />}
      </Field>
    </div>
  );
};

export default FoodNeedsStep;
