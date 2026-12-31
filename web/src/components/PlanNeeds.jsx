// web/src/components/PlanNeeds.jsx
// What the plan did about a diet and allergies: see needsRows in helpers/needs.js. On the Shopping screen, closed until it's
// tapped. When something was added after the plan was made, that's said openly, on the Meals screen too.

import React from 'react';
import { describeNeeds, needsRows, notCheckedFor } from '../helpers/needs';
import { Icon } from '../prep/pieces';
import { Fold } from '../prep/motion';

const listed = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]);

/** For a plan from before they said it. */
export const NotChecked = ({ about, formData }) => {
  const missing = notCheckedFor(about, formData);
  if (missing.length === 0) return null;
  return (
    <div className="ps-note is-bad ps-noprint" role="status">
      <b>This plan wasn't checked for {listed(missing)}.</b> It was made before that was in your setup, so a food in it may not suit you. Make a new plan, or check each food yourself.
    </div>
  );
};

export const PlanNeeds = ({ about }) => {
  const rows = needsRows(about);
  if (!rows) return null;
  return (
    <Fold className="ps-card ps-budget-more ps-noprint">
      <summary>
        <b>Diet and allergies</b>
        <span>{describeNeeds(about.needs)}</span>
        <Icon name="down" size={20} strokeWidth={2.8} />
      </summary>
      <dl className="ps-facts ps-budget">
        {rows.map(({ id, label, value, note }) => (
          <div key={id} className="ps-fact"><dt>{label}{note && <small>{note}</small>}</dt><dd>{value}</dd></div>
        ))}
      </dl>
    </Fold>
  );
};

/** What there is to say about a product for someone who can't have everything: { text, short, isBad }. Null for most. */
export function productNeeds(product) {
  const { problem, open = [], traces = [] } = product || {};
  if (problem) return { isBad: true, short: `Has ${problem.say}`, text: `This has ${problem.say} in it, and you've said you don't have that.` };
  if (open.length > 0) return { isBad: true, short: `Check for ${listed(open)}`, text: `Nothing shows that this is without ${listed(open)}. Read the pack before you buy it.` };
  if (traces.length > 0) return { isBad: false, short: `Traces of ${listed(traces)}`, text: `The label says there can be traces of ${listed(traces)} in it.` };
  return null;
}
