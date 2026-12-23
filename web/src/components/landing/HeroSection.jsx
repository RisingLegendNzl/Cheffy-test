// web/src/components/landing/HeroSection.jsx
import React from 'react';
import { CheffyScale } from '../../prep/scale';
import { Icon, Shelves, Ticket, Tub } from '../../prep/pieces';

const SHELF = [
  { name: 'Chicken', drawing: 'chicken', price: '$21.00' },
  { name: 'Jasmine rice', drawing: 'rice', price: '$3.50' },
  { name: 'Broccoli', drawing: 'broccoli', price: '$8.70' },
  { name: 'Bananas', drawing: 'banana', price: '$5.00' },
];

const HeroSection = ({ onGetStarted }) => (
  <section className="ps-land-band ps-hero">
    <div className="ps-land-in ps-hero-in">
      <div>
        <p className="ps-hero-tag">Powered by the world's most powerful AI</p>
        <h1 className="ps-title ps-hero-title">Eat well, effortlessly.</h1>
        <p className="ps-land-text">
          Cheffy generates personalized meal plans calibrated to your macros, budget, and local grocery
          prices — so every plate moves you closer to your goals.
        </p>
        <div className="ps-hero-act">
          <button type="button" className="ps-btn is-red" onClick={onGetStarted}>Start Your Free Trial<Icon name="go" size={20} strokeWidth={3} /></button>
          <span>7 days free. No credit card required.</span>
        </div>
      </div>

      <div className="ps-hero-show" aria-hidden="true">
        <CheffyScale share={0.62} lifting big="2,400" unit="kcal a day" small="180g of protein, weighed out">
          <p className="ps-say-title">Hi, I'm Cheffy</p>
          <p className="ps-say-text">I plan your meals, weigh your macros and find the prices.</p>
        </CheffyScale>
        <Shelves items={SHELF.map(({ name, drawing, price }) => ({ id: name, name, tub: <Tub drawing={drawing} />, tag: <Ticket size={14} className="is-tight">{price}</Ticket> }))} />
      </div>
    </div>
  </section>
);

export default HeroSection;
