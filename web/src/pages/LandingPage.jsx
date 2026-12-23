// web/src/pages/LandingPage.jsx
import React, { useState, useEffect } from 'react';
import HeroSection from '../components/landing/HeroSection';
import FeaturesSection from '../components/landing/FeaturesSection';
import HowItWorksSection from '../components/landing/HowItWorksSection';
import PricingSection from '../components/landing/PricingSection';
import CTASection from '../components/landing/CTASection';
import Footer from '../components/landing/Footer';
import AuthModal from '../components/AuthModal';
import { LogoLabel } from '../prep/brand';
import { Snap } from '../prep/pieces';

/**
 * Main Landing Page Component
 * Entry point for non-authenticated users
 */
const LandingPage = ({ onSignUp, onSignIn, authLoading = false }) => {
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const handleGetStarted = () => {
    setShowAuthModal(true);
    setMobileMenuOpen(false);
  };

  const handleCloseAuthModal = () => {
    if (!authLoading) {
      setShowAuthModal(false);
    }
  };

  const handleSignUp = async (credentials) => {
    await onSignUp(credentials);
  };

  const handleSignIn = async (credentials) => {
    await onSignIn(credentials);
  };

  const navLinks = [
    { label: 'Features', href: '#features' },
    { label: 'How It Works', href: '#how-it-works' },
    { label: 'Pricing', href: '#pricing' },
  ];

  return (
    <div className="ps-bench ps-land">
      {/* ─── Navigation Header ─── */}
      <header className={`ps-apron ${scrolled ? 'is-short' : ''}`}>
        <div className="ps-apron-cloth">
          <div className="ps-apron-row">
            <a href="#" aria-label="Cheffy, back to top" style={{ lineHeight: 0 }}><LogoLabel /></a>
            <nav className="ps-land-nav ps-wide" aria-label="Page sections">
              {navLinks.map((link) => <a key={link.label} href={link.href}>{link.label}</a>)}
              <button type="button" className="ps-btn is-paper" onClick={handleGetStarted}>Get Started Free</button>
            </nav>
            <Snap
              icon={mobileMenuOpen ? 'close' : 'menu'}
              label={mobileMenuOpen ? 'Close menu' : 'Menu'}
              aria-expanded={mobileMenuOpen}
              className="ps-phone"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            />
          </div>
        </div>
        {mobileMenuOpen && (
          <nav className="ps-card ps-menu ps-in ps-phone" aria-label="Page sections" style={{ top: `calc(${scrolled ? 70 : 96}px + env(safe-area-inset-top))` }}>
            {navLinks.map((link) => <a key={link.label} href={link.href} className="ps-menu-item" onClick={() => setMobileMenuOpen(false)}>{link.label}</a>)}
            <button type="button" className="ps-btn is-red is-wide" style={{ marginTop: 8 }} onClick={handleGetStarted}>Get Started Free</button>
          </nav>
        )}
      </header>

      {/* ─── Main Content ─── */}
      <main>
        <HeroSection onGetStarted={handleGetStarted} />
        <FeaturesSection />
        <HowItWorksSection />
        <PricingSection onGetStarted={handleGetStarted} />
        <CTASection onGetStarted={handleGetStarted} />
      </main>

      {/* ─── Footer ─── */}
      <Footer />

      {/* ─── Auth Modal ─── */}
      <AuthModal
        isOpen={showAuthModal}
        onClose={handleCloseAuthModal}
        onSignUp={handleSignUp}
        onSignIn={handleSignIn}
        loading={authLoading}
      />
    </div>
  );
};

export default LandingPage;