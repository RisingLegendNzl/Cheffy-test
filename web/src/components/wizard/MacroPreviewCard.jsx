// web/src/components/wizard/MacroPreviewCard.jsx
// A quick estimate of the day's targets, shown before the plan is made.
import React from 'react';

const MacroPreviewCard = ({ formData }) => {
  // Parse inputs
  const w = parseFloat(formData.weight) || 75;
  const h = parseFloat(formData.height) || 180;
  const a = parseInt(formData.age, 10) || 30;
  const g = formData.gender || 'male';

  // Mifflin-St Jeor (mirrors api/plan/targets.js)
  const bmr =
    g === 'male'
      ? 10 * w + 6.25 * h - 5 * a + 5
      : 10 * w + 6.25 * h - 5 * a - 161;

  const activityMultipliers = {
    sedentary: 1.2,
    light: 1.375,
    moderate: 1.55,
    active: 1.725,
    veryActive: 1.9,
  };

  const goalAdjustments = {
    maintain: 0,
    cut_moderate: -0.15,
    cut_aggressive: -0.25,
    bulk_lean: 0.15,
    bulk_aggressive: 0.25,
  };

  const tdee = bmr * (activityMultipliers[formData.activityLevel] || 1.55);
  const adj = goalAdjustments[formData.goal] || 0;
  const calories = Math.max(1200, Math.round(tdee * (1 + adj)));

  // Macro estimation
  const proteinG = Math.round(w * 2);
  const fatG = Math.round((calories * 0.25) / 9);
  const carbG = Math.round((calories - proteinG * 4 - fatG * 9) / 4);

  const readouts = [
    [`${proteinG}g`, 'Protein'],
    [`${fatG}g`, 'Fat'],
    [`${Math.max(0, carbG)}g`, 'Carbs'],
  ];

  return (
    <section className="ps-enamel ps-estimate" aria-label="Estimated daily target">
      <div className="ps-pane-box ps-estimate-main">
        <b>{calories.toLocaleString()} kcal</b>
        <span>a day, estimated</span>
      </div>
      <div className="ps-readouts is-three">
        {readouts.map(([value, label]) => <div key={label} className="ps-pane-box"><b>{value}</b><span>{label}</span></div>)}
      </div>
    </section>
  );
};

export default MacroPreviewCard;
