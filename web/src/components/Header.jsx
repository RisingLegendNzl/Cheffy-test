// web/src/components/Header.jsx
// The apron banner with Cheffy's label, the menu, and the Summary / Meals / Shopping tabs below it.
// Fixed to the top. It gets shorter once the page is scrolled; the spacer keeps its full height, so
// the page doesn't jump.

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { User, Settings, LogOut, Bookmark } from 'lucide-react';
import { Z_INDEX, APP_CONFIG } from '../constants';
import { LogoLabel } from '../prep/brand';
import { Snap } from '../prep/pieces';
import { Spinner } from '../prep/Button';

const TABS = [
  { id: 'profile', label: 'Summary' },
  { id: 'meals', label: 'Meals' },
  { id: 'ingredients', label: 'Shopping' },
];

const APRON_HEIGHT = 92;
const TABS_HEIGHT = 70;

const Header = ({
  userId,
  userName,
  onOpenSettings,
  onNavigateToProfile,
  onSignOut,
  onOpenSavedPlans,
  onHeaderHeightChange,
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

  const reportHeight = useCallback(() => {
    if (headerRef.current && onHeaderHeightChange) {
      onHeaderHeightChange(headerRef.current.getBoundingClientRect().height);
    }
  }, [onHeaderHeightChange]);

  useEffect(() => { reportHeight(); }, [isScrolled, tabsHidden, reportHeight]);

  useEffect(() => {
    window.addEventListener('resize', reportHeight);
    return () => window.removeEventListener('resize', reportHeight);
  }, [reportHeight]);

  useEffect(() => {
    if (!isMenuOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setIsMenuOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isMenuOpen]);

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
    setIsMenuOpen(false);
    if (action) action();
  };

  return (
    <>
      <header ref={headerRef} className={`ps-apron ${isScrolled ? 'is-short' : ''}`} style={{ zIndex: Z_INDEX.sticky }}>
        <div className="ps-apron-cloth">
          <div className="ps-apron-row">
            <h1 style={{ margin: 0, lineHeight: 0 }}><LogoLabel /></h1>
            <Snap
              icon={isMenuOpen ? 'close' : 'menu'}
              label={isMenuOpen ? 'Close menu' : 'Menu'}
              aria-expanded={isMenuOpen}
              onClick={() => setIsMenuOpen(!isMenuOpen)}
            />
          </div>
        </div>

        {!tabsHidden && (
          <div className="ps-tabs-bar">
            <nav aria-label="Sections" className={`ps-tabs ${tabsDisabled ? 'is-off' : ''}`}>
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

      {isMenuOpen && (
        <>
          <div
            className="ps-shade"
            style={{ zIndex: Z_INDEX.sticky - 1 }}
            onClick={() => setIsMenuOpen(false)}
          />
          <div
            className="ps-card ps-menu ps-in"
            style={{ top: `calc(${isScrolled ? 70 : 96}px + env(safe-area-inset-top))`, zIndex: Z_INDEX.sticky + 1 }}
          >
            {userId && (
              <p className="ps-menu-who">
                Signed in as <b>{displayName}</b>
              </p>
            )}
            <button type="button" className="ps-menu-item" onClick={choose(onNavigateToProfile)}><User size={20} />Edit Profile</button>
            <button type="button" className="ps-menu-item" onClick={choose(onOpenSavedPlans)}><Bookmark size={20} />My Saved Plans</button>
            <button type="button" className="ps-menu-item" onClick={choose(onOpenSettings)}><Settings size={20} />Settings</button>
            {userId && (
              <button type="button" className="ps-menu-item is-out" onClick={signOut} disabled={isLeaving} aria-busy={isLeaving || undefined}>{isLeaving ? <><Spinner size={20} />Signing out…</> : <><LogOut size={20} />Sign Out</>}</button>
            )}
            <p className="ps-menu-version">Version {APP_CONFIG.version}</p>
          </div>
        </>
      )}

      <div className="ps-noprint" aria-hidden="true" style={{ height: `calc(${APRON_HEIGHT + (tabsHidden ? 0 : TABS_HEIGHT)}px + env(safe-area-inset-top))` }} />
    </>
  );
};

export default Header;
