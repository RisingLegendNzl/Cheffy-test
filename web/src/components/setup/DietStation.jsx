// web/src/components/setup/DietStation.jsx
// Diet, allergies and foods to leave out. They're checked on every food, product and swap: see utils/food-needs.js.
import React from 'react';
import { Field } from '../../prep/form';
import { Shelves, Tape, Tub } from '../../prep/pieces';
import { ALLERGIES, DIETS } from '../../helpers/needs';
import { hasLabels } from '../../helpers/countries';

const DRAWINGS = { gluten: 'bread', milk: 'milk', egg: 'eggs', peanut: 'peanut-butter', treenut: 'almonds', soy: 'soy-sauce', sesame: 'seeds', fish: 'white-fish', shellfish: 'prawns', lupin: 'chickpeas' };
const NAMES = { gluten: 'Gluten, wheat' }; // short enough for under a tub

const DietStation = ({ formData, onChange }) => {
  const chosen = formData.allergies || [], diet = formData.diet || '';
  const flip = (id) => onChange({ target: { name: 'allergies', value: chosen.includes(id) ? chosen.filter((one) => one !== id) : ALLERGIES.map((one) => one.id).filter((one) => one === id || chosen.includes(one)) } });
  return (
    <div className="ps-form">
      <div>
        <p className="ps-legend">Diet</p>
        <div className="ps-diets" role="radiogroup" aria-label="Diet">
          {DIETS.map(({ value, label }) => <button key={label} type="button" role="radio" className="ps-choice" aria-checked={diet === value} aria-label={label} onClick={() => onChange({ target: { name: 'diet', value } })}>{label.replace(/ \(.*/, '')}</button>)}
        </div>
        {diet === 'pescatarian' && <p className="ps-field-hint">Fish, but no meat.</p>}
      </div>

      <div role="group" aria-labelledby="needs-allergies" aria-describedby="needs-allergies-note">
        <p className="ps-legend" id="needs-allergies">Allergies and intolerances</p>
        <p className="ps-field-hint" id="needs-allergies-note" style={{ margin: '0 0 10px' }}>{chosen.length > 0
          ? `Cheffy keeps these out, also when you ask for a dish that has them. ${hasLabels(formData.store) ? 'It checks each label it can read, but products change, so always read the pack too.' : "It can't read labels in New Zealand and goes by what a food usually has in it, so always read the pack."}`
          : 'Tap what has to stay off your shelf.'}</p>
        <Shelves
          perShelf={5}
          className="ps-off-shelf"
          onPick={flip}
          items={ALLERGIES.map(({ id, label }) => {
            const isOff = chosen.includes(id);
            return { id, pick: id, pressed: isOff, label: `No ${label.toLowerCase()}`, name: NAMES[id] || label, faint: isOff, tub: <Tub key={isOff ? 'off' : 'on'} drawing={DRAWINGS[id]} ghost={isOff} className={isOff ? 'is-off' : 'is-back'} />, tag: isOff && <Tape size={15} turn={-6}>No</Tape> };
          })}
        />
      </div>

      <Field label="Foods to leave out" optional hint="Anything you don't like or don't eat.">
        {(box) => <input {...box} type="text" name="avoid" value={formData.avoid || ''} onChange={onChange} placeholder="Mushrooms, olives, pork" maxLength={200} autoComplete="off" />}
      </Field>
    </div>
  );
};

export default DietStation;
