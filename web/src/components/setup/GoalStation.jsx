// web/src/components/setup/GoalStation.jsx
// The goal turns the needle and how active they are loads the bar. The day's calories and macros follow straight away.
import React from 'react';
import { Segment } from '../../prep/form';
import { Dial } from '../../prep/scale';
import { ACTIVITIES, GOALS } from '../../helpers/goals';
import { dailyTargets } from '../../helpers/targets';
import { Count, Thumb } from '../../prep/motion';
import { Barbell } from './pictures';

const GoalStation = ({ formData, onChange, errors, onGo }) => {
  const goal = GOALS.find(({ value }) => value === formData.goal), activity = ACTIVITIES.find(({ value }) => value === formData.activityLevel), targets = dailyTargets(formData);
  return (
    <div className="ps-form">
      <div>
        <div className="ps-enamel ps-goal">
          <div className="ps-scale" role="status" aria-label={targets ? `${targets.calories.toLocaleString()} kcal a day: ${targets.protein} g protein, ${targets.fat} g fat and ${targets.carbs} g carbs` : 'Not known yet'}>
            <div className="ps-scale-face" style={{ '--h': 124 }} aria-hidden="true">
              <svg viewBox="0 0 350 124" className="ps-scale-art"><Dial top={5} share={goal?.at ?? 0.5} /></svg>
              <p className={`ps-at ps-at-center ps-dial-big is-cheffy ${targets ? '' : 'is-words'}`} style={{ '--x': 16, '--y': 51, '--w': 318 }}>{targets ? <><b><Count ms={700}>{targets.calories.toLocaleString()}</Count></b> kcal a day</> : <b>Not known yet</b>}</p>
              <p className="ps-at ps-at-center ps-dial-small" style={{ '--x': 24, '--y': 92, '--w': 302 }}>{targets ? `${targets.protein} g protein, ${targets.fat} g fat, ${targets.carbs} g carbs` : 'Cheffy needs your numbers first'}</p>
            </div>
          </div>
          <div className="ps-keys" role="radiogroup" aria-label="Your goal">
            <Thumb />
            {GOALS.map(({ value, label, short, about }) => <button key={value} type="button" role="radio" aria-checked={value === formData.goal} aria-label={`${label}: ${about}`} onClick={() => onChange({ target: { name: 'goal', value } })}>{short}</button>)}
          </div>
        </div>
        {goal && <p className="ps-picked"><b>{goal.label}.</b> {goal.about}.</p>}
        {errors.goal && <p className="ps-field-error" role="alert">{errors.goal}</p>}
        {!targets && <button type="button" className="ps-btn is-plain" style={{ marginTop: 10 }} onClick={() => onGo('you')}>Fill in your numbers</button>}
      </div>

      <div>
        <p className="ps-legend">How much do you train?</p>
        <Barbell plates={activity?.plates ?? 0} />
        <Segment tight label="How much you train" options={ACTIVITIES.map(({ value, short, label, about }) => ({ value, label: short, say: `${label}: ${about}` }))} value={formData.activityLevel} onChange={(value) => onChange({ target: { name: 'activityLevel', value } })} />
        {activity && <p className="ps-picked"><b>{activity.label}.</b> {activity.about}.</p>}
        {errors.activityLevel && <p className="ps-field-error" role="alert">{errors.activityLevel}</p>}
      </div>
    </div>
  );
};

export default GoalStation;
