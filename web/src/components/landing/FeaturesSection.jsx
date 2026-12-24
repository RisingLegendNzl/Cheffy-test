// web/src/components/landing/FeaturesSection.jsx
import React from 'react';
import { DayDots, MealPicture, Ticket, Tub } from '../../prep/pieces';
import { Needle } from '../wizard/stepIcons';

const BOWL = { name: 'Chicken rice broccoli', items: [{ key: 'chicken' }, { key: 'rice' }, { key: 'broccoli' }] };
const PASTA = { name: 'Pasta mince parmesan', items: [{ key: 'pasta' }, { key: 'beef mince' }, { key: 'parmesan' }] };

const FEATURES = [
  {
    title: 'AI Meal Generation',
    description: 'Intelligent suggestions shaped by your preferences, restrictions, and nutritional targets — no two plans are the same.',
    picture: <><MealPicture meal={BOWL} /><MealPicture meal={PASTA} /></>,
  },
  {
    title: 'Precision Macro Tracking',
    description: 'Visual breakdowns of protein, carbs, and fats with real-time progress toward your daily goals.',
    picture: [['eggs', '58g', 0.7], ['oil', '22g', 0.55], ['pasta', '96g', 0.85]].map(([drawing, grams, level]) => (
      <span key={drawing} className="ps-land-tub"><Tub drawing={drawing} level={level} ticks /><Ticket size={14} className="is-tight">{grams}</Ticket></span>
    )),
  },
  {
    title: 'Weekly Meal Calendar',
    description: 'Drag-and-drop meal scheduling with automatic grocery list generation based on real local prices.',
    picture: <DayDots active={3} done={[1, 2]} />,
  },
  {
    title: 'Goal Alignment',
    description: "Whether you're cutting, bulking, or maintaining — every plan adapts dynamically to keep you on track.",
    picture: [['Cut', -1.4], ['Maintain', 0], ['Bulk', 1.4]].map(([label, lean]) => <span key={label} className="ps-land-goal"><Needle lean={lean} />{label}</span>),
  },
];

const FeaturesSection = () => (
  <section id="features" className="ps-land-band">
    <div className="ps-land-in">
      <h2 className="ps-title ps-land-title">Everything you need to master your nutrition</h2>
      <p className="ps-land-text">Powerful, intuitive tools designed to make healthy eating simple, sustainable, and genuinely enjoyable.</p>
      <div className="ps-land-grid">
        {FEATURES.map(({ title, description, picture }) => (
          <article key={title} className="ps-card ps-land-card">
            <div className="ps-land-pic" aria-hidden="true">{picture}</div>
            <h3 className="ps-title">{title}</h3>
            <p>{description}</p>
          </article>
        ))}
      </div>
    </div>
  </section>
);

export default FeaturesSection;
