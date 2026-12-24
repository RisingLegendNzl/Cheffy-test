// web/src/components/wizard/MealInspirationStep.jsx
import React, { useState } from 'react';
import { Field } from '../../prep/form';
import { needsSaid } from '../../helpers/needs';
import { focusSaid } from '../../helpers/focus';

const INSPIRATION_EXAMPLES = [
  'Mediterranean — grilled halloumi, lemon herb chicken, falafel bowls',
  'Anime-inspired — ramen like Naruto, Japanese curry, onigiri bento boxes',
  'Spicy Thai street food — pad krapao, tom yum, green curry',
  'Cozy comfort food — mac & cheese, shepherd\'s pie, slow-cooked stews',
  'Mexican fiesta — burrito bowls, carnitas tacos, enchiladas',
  'Clean high-protein — grilled salmon, chicken stir-fry, egg white wraps',
];

const IDEAS = [
  { label: 'Mediterranean', value: 'Mediterranean — grilled halloumi, herb-crusted fish, fresh salads' },
  { label: 'Anime ramen', value: 'Anime-inspired — hearty ramen bowls, Japanese curry rice, bento boxes' },
  { label: 'Mexican', value: 'Mexican street food — burrito bowls, carnitas tacos, enchiladas' },
  { label: 'Spicy curry', value: 'Spicy curries — Thai green curry, butter chicken, laksa' },
  { label: 'Comfort food', value: 'Cozy comfort food — mac & cheese, shepherd\'s pie, slow-cooked stews' },
  { label: 'Clean and lean', value: 'Clean high-protein — grilled salmon, chicken stir-fry, fresh bowls' },
];

const MealInspirationStep = ({ formData, onChange, onSetNeeds, onSetFocus }) => {
  const [example] = useState(() => INSPIRATION_EXAMPLES[Math.floor(Math.random() * INSPIRATION_EXAMPLES.length)]);
  const setCuisine = (value) => onChange({ target: { name: 'cuisine', value } });
  const hasValue = Boolean(formData.cuisine && formData.cuisine.trim());
  const needs = needsSaid(formData.cuisine, formData), said = needs.length > 1 ? `${needs.slice(0, -1).join(', ')} and ${needs.at(-1)}` : needs[0];

  return (
    <div className="ps-form">
      <Field label="What do you feel like eating?" hint="Foods you name here go in your plan if your store has them, even if that takes it over your budget." side={hasValue && <button type="button" className="ps-link-btn" onClick={() => setCuisine('')}>Clear</button>}>
        {(box) => <textarea {...box} name="cuisine" rows={4} value={formData.cuisine || ''} onChange={onChange} placeholder={example} />}
      </Field>

      {needs.length > 0 && (
        <div className="ps-note" role="status">
          You mention {said}. Set that under Diet &amp; Allergies, and Cheffy checks every food and label for it.
          <div><button type="button" className="ps-btn is-plain" onClick={onSetNeeds}>Set it there</button></div>
        </div>
      )}

      {focusSaid(formData.cuisine, formData) && (
        <div className="ps-note" role="status">
          There's a libido-focused menu for that, under Preferences.
          <div><button type="button" className="ps-btn is-plain" onClick={onSetFocus}>Choose it there</button></div>
        </div>
      )}

      <div>
        <p className="ps-legend">Or start from an idea</p>
        <div className="ps-choices" style={{ justifyContent: 'flex-start' }}>
          {IDEAS.map((idea) => (
            <button key={idea.label} type="button" className="ps-choice" aria-pressed={formData.cuisine === idea.value} onClick={() => setCuisine(idea.value)}>{idea.label}</button>
          ))}
        </div>
      </div>
    </div>
  );
};

export default MealInspirationStep;
