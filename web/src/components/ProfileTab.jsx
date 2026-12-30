// web/src/components/ProfileTab.jsx
// The Summary screen: Cheffy on the scale with the goal and the day's calorie target, a tub each for protein, fat and
// carbs, what the plan really comes to, and the details the targets were worked out from.

import React from 'react';
import { GOAL_LABELS, ACTIVITY_LABELS } from '../constants';
import { CheffyScale } from '../prep/scale';
import { Shelves, Tape, Ticket, Tub } from '../prep/pieces';
import { PlanNutrition } from './Nutrition';
import { countryById } from '../helpers/countries';
import { MissingLabels } from './MissingLabels';
import { PlanFocus } from './PlanFocus';

// formData stores kg whichever units the user picked
const formatWeight = (weightKg, units) => {
  if (!weightKg) return 'Not set';
  return units === 'imperial' ? `${(parseFloat(weightKg) * 2.20462).toFixed(1)} lb` : `${weightKg} kg`;
};

const MACROS = [
  { key: 'protein', label: 'Protein', drawing: 'chicken', kcal: 4 },
  { key: 'fat', label: 'Fat', drawing: 'avocado', kcal: 9 },
  { key: 'carbs', label: 'Carbs', drawing: 'rice', kcal: 4 },
];

const ProfileTab = ({ formData, nutritionalTargets, mealPlan, results, about, onEditProfile, onSeeMeals, onReadLabel }) => {
  const planDays = mealPlan?.length || 0;
  const hasPlan = planDays > 0;
  const calories = Math.round(nutritionalTargets?.calories || 0);
  const goal = GOAL_LABELS[formData.goal];
  const goalName = goal?.label || String(formData.goal || '').replace(/_/g, ' ');
  const activity = ACTIVITY_LABELS[formData.activityLevel];

  const facts = [
    ['Weight', formatWeight(formData.weight, formData.measurementUnits)],
    ['Body fat', formData.bodyFat ? `${formData.bodyFat}%` : 'Not set'],
    ['Goal', goalName],
    ['Activity', activity?.label || formData.activityLevel],
    ['Country', countryById(formData.country).name],
  ];

  return (
    <div className="ps-screen">
      {calories > 0 ? (
        <CheffyScale share={1} big={calories.toLocaleString()} unit="kcal a day" small="Your daily target" label="Daily target">
          <h2 className="ps-say-title">{goalName}</h2>
          <p className="ps-say-text">{goal?.description || 'Your goal'}.<br />{activity?.description || ''}</p>
        </CheffyScale>
      ) : hasPlan ? (
        // A plan opened again without its targets, after a refresh
        <CheffyScale share={1} big={String(planDays)} unit={planDays === 1 ? 'day prepped' : 'days prepped'} small="Your meals and shopping list are ready" label="Your plan">
          <h2 className="ps-say-title">Ready to eat</h2>
          <p className="ps-say-text">Open today's boxes, or make a new plan.</p>
        </CheffyScale>
      ) : (
        <CheffyScale share={0} big="0" unit="meals prepped" small="Make a plan to fill the week" label="No plan yet">
          <h2 className="ps-say-title">Let's get prepping</h2>
          <p className="ps-say-text">Tell me your goal and I'll plan your meals and shopping.</p>
        </CheffyScale>
      )}

      {calories > 0 && (
        <section className="ps-meal-shelf" aria-label="Daily protein, fat and carbs">
          <div><Tape as="h2" size={18} turn={-1}>Each day</Tape></div>
          <Shelves
            perShelf={3}
            items={MACROS.map(({ key, label, drawing, kcal }) => {
              const grams = Math.round(nutritionalTargets[key] || 0);
              return {
                id: key,
                name: <>{label}<br /><span className="ps-shelf-sub">{(grams * kcal).toLocaleString()} kcal</span></>,
                tub: <Tub drawing={drawing} />,
                tag: <Ticket size={16} className="is-tight">{grams}g</Ticket>,
              };
            })}
          />
        </section>
      )}

      <MissingLabels results={results} onReadLabel={onReadLabel} />

      <PlanNutrition mealPlan={mealPlan} results={results} targets={nutritionalTargets} />
      <PlanFocus about={about} mealPlan={mealPlan} results={results} />

      <section className="ps-aisle">
        <h2 className="ps-aisle-tab"><Tape size={18} turn={1}>About you</Tape></h2>
        <dl className="ps-card ps-facts" style={{ paddingTop: 14 }}>
          {facts.map(([name, value]) => <div key={name} className="ps-fact"><dt>{name}</dt><dd>{value}</dd></div>)}
        </dl>
      </section>

      <div className="ps-summary-acts">
        {hasPlan && <button type="button" className="ps-btn is-wide" onClick={onSeeMeals}>See your meals</button>}
        {onEditProfile && (
          <button type="button" className={`ps-btn is-wide ps-phone ${hasPlan ? 'is-plain' : 'is-red'}`} onClick={onEditProfile}>
            {hasPlan ? 'Edit details or make a new plan' : 'Set up your plan'}
          </button>
        )}
      </div>
    </div>
  );
};

export default ProfileTab;
