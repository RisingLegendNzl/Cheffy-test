// web/src/components/Header.jsx
// The apron banner with Cheffy's label, the menu in its pockets, and the Summary / Meals / Shopping tabs below it.
// Fixed to the top. It gets shorter once the page is scrolled; the spacer keeps its full height, so the page doesn't jump.

import React, { useState, useEffect, useRef } from 'react';
import { Z_INDEX, APP_CONFIG } from '../constants';
import { LogoLabel } from '../prep/brand';
import { Snap } from '../prep/pieces';
import { Spinner } from '../prep/Button';
import { ApronCloth, Pocket } from '../prep/Apron';
import { Stamp } from '../prep/order';
import { Thumb } from '../prep/motion';
import { headline } from '../helpers/order';

const TABS = [
  { id: 'profile', label: 'Summary' },
  { id: 'meals', label: 'Meals' },
  { id: 'ingredients', label: 'Shopping' },
];

const APRON_HEIGHT = 92;
const TABS_HEIGHT = 70;

const SteelDial = () => (
  <svg width="62" height="62" viewBox="0 0 62 62">
    <circle cx="31" cy="31" r="29" fill="#8b9aa2" /><circle cx="31" cy="31" r="27" fill="#dfe6ea" />
    {[-120, -80, -40, 0, 40, 80, 120].map((deg) => <path key={deg} d="M31 6.500v5" transform={`rotate(${deg} 31 31)`} stroke="#1f3552" strokeWidth="2.200" strokeLinecap="round" />)}
    <circle cx="31" cy="31" r="16.500" fill="#f7fafb" stroke="#8b9aa2" /><path d="M31 18v9" transform="rotate(40 31 31)" stroke="#c0342a" strokeWidth="3.600" strokeLinecap="round" />
  </svg>
);

const Header = ({
  userId,
  userName,
  formData,
  savedCount = null,
  unread = 0,
  isUrgent = false,
  onOpenSettings,
  onNavigateToProfile,
  onOpenMessages,
  onSignOut,
  onOpenSavedPlans,
  activeTab = 'profile',
  onTabChange,
  tabsHidden = false,
  tabsDisabled = false,
}) => {
  const [isScrolled, setIsScrolled] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const headerRef = useRef(null);

  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > 20);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const height = (isScrolled ? 66 : APRON_HEIGHT) + (tabsHidden ? 0 : TABS_HEIGHT);
  // Messages hang right under it
  useEffect(() => { document.documentElement.style.setProperty('--ps-head', `${height}px`); }, [height]);

  const closeMenu = () => {
    // Back to the button that opened it, unless something else has it already
    if (headerRef.current?.querySelector('.ps-drop')?.contains(document.activeElement)) headerRef.current.querySelector('.ps-snap')?.focus({ preventScroll: true });
    setIsMenuOpen(false);
  };

  const displayName = (() => {
    if (userName && userName.trim()) return userName.trim();
    if (userId && userId.startsWith('local_')) return 'Local User';
    return userId || 'User';
  })();

  // Signing out waits for a plan that's still being saved, so the menu stays open and says so
  const signOut = async () => {
    setIsLeaving(true);
    try { await onSignOut?.(); } finally { setIsLeaving(false); setIsMenuOpen(false); }
  };

  const choose = (action) => () => {
    closeMenu();
    if (action) action();
  };

  const [kcal, days] = headline(formData || {});
  return (
    <>
      <header ref={headerRef} className={`ps-apron ${isScrolled ? 'is-short' : ''} ${isMenuOpen ? 'is-down' : ''}`} style={{ zIndex: Z_INDEX.sticky }}>
        <ApronCloth
          isDown={isMenuOpen}
          onUp={closeMenu}
          row={(
            <>
              <h1 style={{ margin: 0, lineHeight: 0 }}><LogoLabel /></h1>
              <span className="ps-snap-spot">
                <Snap
                  icon={isMenuOpen ? 'close' : 'menu'}
                  label={isMenuOpen ? 'Close menu' : isUrgent ? 'Menu, with a message about something that went wrong' : 'Menu'}
                  aria-expanded={isMenuOpen}
                  onClick={() => (isMenuOpen ? closeMenu() : setIsMenuOpen(true))}
                />
                {isUrgent && !isMenuOpen && <span className="ps-snap-dot" aria-hidden="true" />}
              </span>
            </>
          )}
        >
          <nav className="ps-pockets" aria-label="Menu">
            <Pocket className="is-chest" name="Plan setup" about="You, your goal, diet and shop" onClick={choose(onNavigateToProfile)} inside={<span className="ps-poke-docket"><b>{kcal.value}</b> kcal a day <i /> <b>{days.value}</b> {days.label}</span>} />
            <div className="ps-waist">
              <Pocket name="Saved plans" about={savedCount === null ? 'Open one again' : savedCount === 0 ? 'None yet' : `${savedCount} saved`} onClick={choose(onOpenSavedPlans)} inside={<><span className="ps-poke-plan" style={{ rotate: '-7deg' }} /><span className="ps-poke-plan" style={{ rotate: '4deg', marginLeft: -16 }} /></>} />
              <Pocket name="Messages" about={unread === 0 ? 'Nothing new' : `${unread} new`} count={unread} isUrgent={isUrgent} onClick={choose(onOpenMessages)} inside={<><span className="ps-poke-chit" style={{ rotate: '-6deg' }}><Stamp type="info" size={20} /></span><span className="ps-poke-chit" style={{ rotate: '5deg', marginLeft: -14 }}><Stamp type={isUrgent ? 'error' : 'success'} size={20} /></span></>} />
              <Pocket name="Settings" about="AI, units, look" onClick={choose(onOpenSettings)} inside={<SteelDial />} />
            </div>
          </nav>
          <div className="ps-bib-foot">
            {userId && <p>Signed in as <b>{displayName}</b></p>}
            {userId && <button type="button" className="ps-bib-out" onClick={signOut} disabled={isLeaving} aria-busy={isLeaving || undefined}>{isLeaving ? <><Spinner size={18} />Signing out…</> : 'Sign out'}</button>}
            <span className="ps-care">Version {APP_CONFIG.version}</span>
          </div>
        </ApronCloth>

        {!tabsHidden && (
          <div className="ps-tabs-bar">
            <nav aria-label="Sections" className={`ps-tabs ${tabsDisabled ? 'is-off' : ''}`}>
              <Thumb />
              {TABS.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  className="ps-tab"
                  aria-current={activeTab === id ? 'page' : undefined}
                  disabled={tabsDisabled}
                  onClick={() => onTabChange && onTabChange(id)}
                >
                  {label}
                </button>
              ))}
            </nav>
          </div>
        )}
      </header>

      <div className={`ps-shade ${isMenuOpen ? 'is-on' : ''}`} style={{ zIndex: Z_INDEX.sticky - 1 }} onClick={closeMenu} />

      <div className="ps-noprint" aria-hidden="true" style={{ height: `calc(${APRON_HEIGHT + (tabsHidden ? 0 : TABS_HEIGHT)}px + env(safe-area-inset-top))` }} />
    </>
  );
};

export default Header;
