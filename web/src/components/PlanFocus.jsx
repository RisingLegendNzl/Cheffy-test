// web/src/components/PlanFocus.jsx
// What the plan has for the focus of its menu: see focusRows in helpers/focus.js. On the Summary screen, closed until it's tapped.
// It goes by the name of the foods, so whoever looks over somebody's shoulder sees a menu and nothing else.

import React from 'react';
import { focusName, focusRows } from '../helpers/focus';
import { Icon } from '../prep/pieces';
import { Fold } from '../prep/motion';

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

export const PlanFocus = ({ about, mealPlan, results }) => {
  const rows = focusRows(about, mealPlan, results);
  if (!rows) return null;
  const name = capital(focusName({ focus: 'own', focusParts: about.focus.parts }));
  return (
    <Fold className="ps-card ps-budget-more ps-noprint">
      <summary>
        <b>Menu focus</b>
        <span>{about.focus.id === 'mix' ? 'A balanced mix' : name}</span>
        <Icon name="down" size={20} strokeWidth={2.8} />
      </summary>
      {about.focus.id === 'mix' && <p className="ps-focus-about">{name}.</p>}
      <dl className="ps-facts ps-budget">
        {rows.map(({ id, label, value, note }) => (
          <div key={id} className="ps-fact"><dt>{label}{note && <small>{note}</small>}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      <p className="ps-smallprint ps-focus-about">These foods belong in a healthy way of eating. They're no treatment, and no promise about how you'll feel.</p>
    </Fold>
  );
};
