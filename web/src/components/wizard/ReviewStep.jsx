// web/src/components/wizard/ReviewStep.jsx
import React from 'react';
import MacroPreviewCard from './MacroPreviewCard';
import { budgetFor } from '../../helpers/budget';
import { ALLERGIES, DIETS } from '../../helpers/needs';
import { focusName, isAdult } from '../../helpers/focus';
import { levelsText } from '../../helpers/complexity';
import { countryById, takesPostcode } from '../../helpers/countries';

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
    const totalIn = Math.round(parseFloat(heightCm) / 2.54);
    return `${Math.floor(totalIn / 12)}' ${totalIn % 12}"`;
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

/** "Low, $80 to $100", for as many days as the plan has */
const budgetText = ({ costPriority, days }) => { const { tier, from, to } = budgetFor(costPriority, Number(days) || 7); return `${tier}, $${from} to $${to}`; };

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
        ['Country', countryById(formData.country).name],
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
      ]}
    />
    <Facts
      title="Diet and allergies"
      rows={[
        ['Diet', DIETS.find(({ value }) => value === (formData.diet || ''))?.label],
        ['Allergies', ALLERGIES.filter(({ id }) => formData.allergies?.includes(id)).map(({ label }) => label).join(', ') || 'None'],
        ...(formData.avoid?.trim() ? [['Leaves out', formData.avoid.trim()]] : []),
      ]}
    />
    <Facts
      title="Plan"
      rows={[
        ['Length', `${formData.days} day${formData.days > 1 ? 's' : ''}`],
        ['Meals per day', formData.eatingOccasions],
        ['Complexity', levelsText(formData)],
        ['Store', takesPostcode(formData.store) && formData.postcode ? `${formData.store}, near ${formData.postcode}` : formData.store],
        ['Budget', budgetText(formData)],
        ...(formData.pantry?.trim() ? [['At home', formData.pantry.trim()]] : []),
        ['Variety', formData.mealVariety],
        ...(isAdult(formData) && focusName(formData) ? [['Menu focus', focusName(formData).replace(/^./, (letter) => letter.toUpperCase())]] : []),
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
