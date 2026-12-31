// web/src/components/BudgetSummary.jsx
// What the plan's shopping costs next to the budget it was made for: see budgetRows in helpers/budget.js. On the Shopping
// screen, closed until it's tapped.

import React from 'react';
import { budgetRows } from '../helpers/budget';
import { Icon } from '../prep/pieces';
import { Fold } from '../prep/motion';

export const BudgetSummary = ({ budget, about, results, mealPlan }) => {
  const rows = budgetRows({ budget, about, results, mealPlan });
  if (!rows) return null;
  const valueOf = (id) => rows.find((row) => row.id === id).value;
  return (
    <Fold className="ps-card ps-budget-more ps-noprint">
      <summary>
        <b>Your budget</b>
        <span>{valueOf('total')} of {valueOf('range')}</span>
        <Icon name="down" size={20} strokeWidth={2.8} />
      </summary>
      <dl className="ps-facts ps-budget">
        {rows.map(({ id, label, value, note }) => (
          <div key={id} className={`ps-fact ${id === 'philosophy' ? 'is-text' : ''}`}>
            <dt>{label}{note && <small>{note}</small>}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </Fold>
  );
};
