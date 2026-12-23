// web/src/components/wizard/FitnessGoalsStep.jsx
import React from 'react';
import { OptionCard } from '../../prep/form';
import { Barbell, Needle } from './stepIcons';

const ACTIVITY_OPTIONS = [
  { value: 'sedentary', plates: 0, label: 'Sedentary', desc: 'Desk job, minimal exercise' },
  { value: 'light', plates: 1, label: 'Lightly Active', desc: 'Light exercise 1–3 days a week' },
  { value: 'moderate', plates: 2, label: 'Moderately Active', desc: 'Moderate exercise 3–5 days a week' },
  { value: 'active', plates: 3, label: 'Active', desc: 'Hard exercise 6–7 days a week' },
  { value: 'veryActive', plates: 4, label: 'Very Active', desc: 'Intense daily training or physical job' },
];

const GOAL_OPTIONS = [
  { value: 'cut_aggressive', lean: -2, label: 'Aggressive Cut', desc: 'About 25% fewer calories' },
  { value: 'cut_moderate', lean: -1, label: 'Moderate Cut', desc: 'About 15% fewer calories' },
  { value: 'maintain', lean: 0, label: 'Maintain', desc: 'Stay at your current weight' },
  { value: 'bulk_lean', lean: 1, label: 'Lean Bulk', desc: 'About 15% more calories' },
  { value: 'bulk_aggressive', lean: 2, label: 'Aggressive Bulk', desc: 'About 25% more calories' },
];

const Group = ({ title, name, error, options, picture, value, onChange }) => (
  <div role="radiogroup" aria-label={title}>
    <p className="ps-legend">{title}</p>
    {error && <p className="ps-field-error" role="alert" style={{ marginBottom: 8 }}>{error}</p>}
    <div className="ps-options">
      {options.map((opt) => (
        <OptionCard
          key={opt.value}
          icon={picture(opt)}
          label={opt.label}
          description={opt.desc}
          selected={value === opt.value}
          onClick={() => onChange({ target: { name, value: opt.value } })}
        />
      ))}
    </div>
  </div>
);

const FitnessGoalsStep = ({ formData, onChange, errors }) => (
  <div className="ps-form" style={{ gap: 24 }}>
    <Group title="How active are you?" name="activityLevel" error={errors.activityLevel} options={ACTIVITY_OPTIONS} picture={(opt) => <Barbell plates={opt.plates} />} value={formData.activityLevel} onChange={onChange} />
    <Group title="What's your goal?" name="goal" error={errors.goal} options={GOAL_OPTIONS} picture={(opt) => <Needle lean={opt.lean} />} value={formData.goal} onChange={onChange} />
  </div>
);

export default FitnessGoalsStep;
