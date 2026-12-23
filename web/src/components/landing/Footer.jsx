// web/src/components/landing/Footer.jsx
import React from 'react';
import { Twitter, Facebook, Instagram, Linkedin } from 'lucide-react';
import { LogoLabel } from '../../prep/brand';

const COLUMNS = [
  { title: 'Product', links: [['Features', '#features'], ['Pricing', '#pricing'], ['FAQ', '#faq'], ['Roadmap', '#roadmap']] },
  { title: 'Company', links: [['About', '#about'], ['Blog', '#blog'], ['Careers', '#careers'], ['Contact', '#contact']] },
];

const SOCIAL = [
  { Icon: Twitter, href: '#twitter', label: 'Twitter' },
  { Icon: Facebook, href: '#facebook', label: 'Facebook' },
  { Icon: Instagram, href: '#instagram', label: 'Instagram' },
  { Icon: Linkedin, href: '#linkedin', label: 'LinkedIn' },
];

const Footer = () => (
  <footer className="ps-land-foot">
    <div className="ps-land-in">
      <div className="ps-foot-cols">
        <div className="ps-foot-brand">
          <LogoLabel />
          <p>AI-powered meal planning and macro tracking for a healthier you.</p>
          <div className="ps-foot-social">
            {SOCIAL.map(({ Icon, href, label }) => <a key={label} href={href} aria-label={label}><Icon size={20} /></a>)}
          </div>
        </div>
        {COLUMNS.map(({ title, links }) => (
          <div key={title}>
            <h4>{title}</h4>
            <ul>{links.map(([label, href]) => <li key={label}><a href={href}>{label}</a></li>)}</ul>
          </div>
        ))}
      </div>
      <p className="ps-foot-end">© {new Date().getFullYear()} Cheffy. All rights reserved.</p>
    </div>
  </footer>
);

export default Footer;
