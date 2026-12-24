// web/src/components/wizard/MealInspirationStep.jsx
import React, { useState } from 'react';
import { Field } from '../../prep/form';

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

const MealInspirationStep = ({ formData, onChange }) => {
  const [example] = useState(() => INSPIRATION_EXAMPLES[Math.floor(Math.random() * INSPIRATION_EXAMPLES.length)]);
  const setCuisine = (value) => onChange({ target: { name: 'cuisine', value } });
  const hasValue = Boolean(formData.cuisine && formData.cuisine.trim());

  return (
    <div className="ps-form">
      <Field label="What do you feel like eating?" hint="Foods you name here go in your plan if your store has them, even if that takes it over your budget." side={hasValue && <button type="button" className="ps-link-btn" onClick={() => setCuisine('')}>Clear</button>}>
        {(box) => <textarea {...box} name="cuisine" rows={4} value={formData.cuisine || ''} onChange={onChange} placeholder={example} />}
      </Field>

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
