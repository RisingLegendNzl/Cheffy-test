// web/src/components/wizard/MacroPreviewCard.jsx
// The day's targets, shown before the plan is made.
import React from 'react';
import { dailyTargets } from '../../helpers/targets';

const MacroPreviewCard = ({ formData }) => {
  const targets = dailyTargets(formData);
  if (!targets) return null;

  const readouts = [
    [`${targets.protein}g`, 'Protein'],
    [`${targets.fat}g`, 'Fat'],
    [`${targets.carbs}g`, 'Carbs'],
  ];

  return (
    <section className="ps-enamel ps-estimate" aria-label="Estimated daily target">
      <div className="ps-pane-box ps-estimate-main">
        <b>{targets.calories.toLocaleString()} kcal</b>
        <span>a day, estimated</span>
      </div>
      <div className="ps-readouts is-three">
        {readouts.map(([value, label]) => <div key={label} className="ps-pane-box"><b>{value}</b><span>{label}</span></div>)}
      </div>
    </section>
  );
};

export default MacroPreviewCard;
