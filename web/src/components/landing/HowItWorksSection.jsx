// web/src/components/landing/HowItWorksSection.jsx
import React from 'react';
import { Tape } from '../../prep/pieces';

const STEPS = [
  { title: 'Build Your Profile', description: 'Tell us about your dietary preferences, goals, and lifestyle in under two minutes.' },
  { title: 'Get Your Plan', description: 'Our AI instantly crafts a weekly meal plan calibrated to your macros, budget, and local store prices.' },
  { title: 'Track & Adapt', description: 'Monitor your nutrition, mark meals as eaten, and watch your plan evolve with your progress.' },
];

const HowItWorksSection = () => (
  <section id="how-it-works" className="ps-land-band is-paper">
    <div className="ps-land-in">
      <h2 className="ps-title ps-land-title">From sign-up to your first meal plan in minutes</h2>
      <ol className="ps-land-steps">
        {STEPS.map(({ title, description }, i) => (
          <li key={title}>
            <span className="ps-land-num" aria-hidden="true">{i + 1}</span>
            <div>
              <h3><Tape size={20} turn={[-1.2, 0.9, -1][i]}>{title}</Tape></h3>
              <p>{description}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  </section>
);

export default HowItWorksSection;
