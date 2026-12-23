// web/src/components/landing/CTASection.jsx
import React from 'react';
import { Cheffy } from '../../prep/brand';
import { Icon } from '../../prep/pieces';

const BENEFITS = [
  '7-day free trial, no credit card required',
  'Cancel anytime, no commitments',
  'Personalized meal plans from day one',
];

const CTASection = ({ onGetStarted }) => (
  <section className="ps-land-close">
    <div className="ps-land-in">
      <Cheffy size={170} lifting />
      <h2 className="ps-title ps-land-title">Your healthier meals are one click away</h2>
      <p className="ps-land-text">Join thousands already hitting their nutrition goals with AI-powered plans tailored to their lifestyle.</p>
      <button type="button" className="ps-btn is-red" onClick={onGetStarted}>Start Your Free Trial<Icon name="go" size={20} strokeWidth={3} /></button>
      <ul>{BENEFITS.map((benefit) => <li key={benefit}><Icon name="check" size={17} strokeWidth={3.6} />{benefit}</li>)}</ul>
    </div>
  </section>
);

export default CTASection;
