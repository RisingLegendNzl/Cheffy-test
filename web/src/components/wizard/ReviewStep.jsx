// web/src/components/wizard/ReviewStep.jsx
import React from 'react';
import MacroPreviewCard from './MacroPreviewCard';

// Human-readable label maps
const ACTIVITY_LABELS = {
  sedentary: 'Sedentary',
  light: 'Lightly Active',
  moderate: 'Moderately Active',
  active: 'Active',
  veryActive: 'Very Active',
};

const GOAL_LABELS = {
  maintain: 'Maintain',
  cut_moderate: 'Moderate Cut',
  cut_aggressive: 'Aggressive Cut',
  bulk_lean: 'Lean Bulk',
  bulk_aggressive: 'Aggressive Bulk',
};

// ── Conversion helpers ──
const formatHeight = (heightCm, units) => {
  if (!heightCm) return '—';
  if (units === 'imperial') {
    const totalIn = parseFloat(heightCm) / 2.54;
    const ft = Math.floor(totalIn / 12);
    const inches = Math.round(totalIn % 12);
    return `${ft}' ${inches}"`;
  }
  return `${heightCm} cm`;
};

const formatWeight = (weightKg, units) => {
  if (!weightKg) return '—';
  if (units === 'imperial') {
    return `${(parseFloat(weightKg) * 2.20462).toFixed(1)} lb`;
  }
  return `${weightKg} kg`;
};

const Facts = ({ title, rows }) => (
  <section>
    <h3 className="ps-legend">{title}</h3>
    <dl className="ps-facts is-flat">
      {rows.map(([name, value]) => <div key={name} className="ps-fact"><dt>{name}</dt><dd>{value || '—'}</dd></div>)}
    </dl>
  </section>
);

const ReviewStep = ({ formData, measurementUnits = 'metric' }) => (
  <div className="ps-form">
    <MacroPreviewCard formData={formData} />

    <Facts
      title="You"
      rows={[
        ['Name', formData.name],
        ['Height', formatHeight(formData.height, measurementUnits)],
        ['Weight', formatWeight(formData.weight, measurementUnits)],
        ['Age', formData.age],
        ['Body fat', formData.bodyFat ? `${formData.bodyFat}%` : 'Not set'],
        ['Gender', formData.gender === 'male' ? 'Male' : 'Female'],
      ]}
    />
    <Facts
      title="Goals"
      rows={[
        ['Activity', ACTIVITY_LABELS[formData.activityLevel] || formData.activityLevel],
        ['Goal', GOAL_LABELS[formData.goal] || formData.goal],
        ['Diet', formData.dietary === 'None' ? 'No restrictions' : formData.dietary],
      ]}
    />
    <Facts
      title="Plan"
      rows={[
        ['Length', `${formData.days} day${formData.days > 1 ? 's' : ''}`],
        ['Meals per day', formData.eatingOccasions],
        ['Store', formData.store],
        ['Budget', formData.costPriority],
        ['Variety', formData.mealVariety],
      ]}
    />
    {formData.cuisine && formData.cuisine.trim() && (
      <section>
        <h3 className="ps-legend">Meal inspiration</h3>
        <p style={{ margin: 0, fontSize: 15, lineHeight: '22px' }}>{formData.cuisine}</p>
      </section>
    )}
  </div>
);

export default ReviewStep;
