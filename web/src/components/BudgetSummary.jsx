// web/src/components/BudgetSummary.jsx
// What the plan's shopping costs next to the budget it was made for: see budgetRows in helpers/budget.js.

import React from 'react';
import { budgetRows } from '../helpers/budget';
import { Tape } from '../prep/pieces';

const Rows = ({ rows }) => (
  <dl className="ps-facts ps-budget">
    {rows.map(({ id, label, value, note }) => (
      <div key={id} className={`ps-fact ${id === 'philosophy' ? 'is-text' : ''}`}>
        <dt>{label}{note && <small>{note}</small>}</dt>
        <dd>{value}</dd>
      </div>
    ))}
  </dl>
);

/** @param {boolean} [isShut] - Only the main numbers, with the rest behind them */
export const BudgetSummary = ({ budget, results, mealPlan, isShut = false }) => {
  const rows = budgetRows({ budget, results, mealPlan });
  if (!rows) return null;
  const valueOf = (id) => rows.find((row) => row.id === id).value;
  if (isShut) {
    return (
      <details className="ps-card ps-budget-more ps-noprint">
        <summary><b>{valueOf('tier')} budget</b><span>{valueOf('total')} of {valueOf('range')}</span></summary>
        <Rows rows={rows} />
      </details>
    );
  }
  return (
    <section className="ps-aisle" aria-label="Your budget">
      <h2 className="ps-aisle-tab"><Tape size={18} turn={-1}>Your budget</Tape></h2>
      <div className="ps-card" style={{ paddingTop: 14 }}><Rows rows={rows} /></div>
    </section>
  );
};
