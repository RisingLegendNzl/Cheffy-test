// web/src/components/landing/PricingSection.jsx
import React from 'react';
import { Icon } from '../../prep/pieces';

const FEATURES = [
  'AI Meal Generation',
  'Personalized Macro Tracking',
  'Weekly Meal Planning Calendar',
  'Automatic Grocery Lists',
  'Unlimited Recipe Substitutes',
  'Health Goal & Progress Monitoring',
];

const PLANS = [
  { name: 'Monthly Plan', price: '$5', per: 'a month' },
  { name: 'Yearly Plan', price: '$55', per: 'a year', was: '$60', badge: 'Best Value' },
];

const PricingSection = ({ onGetStarted }) => (
  <section id="pricing" className="ps-land-band">
    <div className="ps-land-in">
      <h2 className="ps-title ps-land-title">Simple, transparent pricing for everyone</h2>
      <p className="ps-land-text">Start with a 7-day free trial. Cancel anytime. One plan, all features included.</p>
      <div className="ps-land-prices">
        {PLANS.map(({ name, price, per, was, badge }) => (
          <article key={name} className="ps-card ps-land-price">
            <div className="ps-row"><h3 className="ps-label-text">{name}</h3>{badge && <span className="ps-tag">{badge}</span>}</div>
            <p className="ps-price-ticket"><b>{price}</b> <span>{per}</span>{was && <s aria-label={`was ${was}`}>{was}</s>}</p>
            <ul>{FEATURES.map((feature) => <li key={feature}><Icon name="check" size={17} strokeWidth={3.6} />{feature}</li>)}</ul>
            <button type="button" className={`ps-btn is-wide ${badge ? 'is-red' : ''}`} onClick={onGetStarted}>Start 7-Day Trial</button>
          </article>
        ))}
      </div>
    </div>
  </section>
);

export default PricingSection;
