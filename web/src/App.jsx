// web/src/App.jsx
import React, { useState, useCallback, useMemo, useEffect, useRef } from 'react';

// --- Firebase Imports ---
import { initializeApp } from 'firebase/app';
import { initializeAuth, onAuthStateChanged, browserLocalPersistence, indexedDBLocalPersistence } from 'firebase/auth';
import { getFirestore, setLogLevel } from 'firebase/firestore';
import { doc, getDoc, updateDoc } from 'firebase/firestore';

// --- Component Imports ---
import LandingPage from './pages/LandingPage';
import MainApp from './components/MainApp';

// --- Hook Imports ---
import useAppLogic from './hooks/useAppLogic';
import { useResponsive } from './hooks/useResponsive';
import { ThemeProvider } from './contexts/ThemeContext';
import { Cheffy } from './prep/brand';
import { STANDARD } from './helpers/setupForm';
import { withCountry } from './helpers/countries';

// --- What this device keeps, for signing out ---
import { clearAll as clearLocalPlanCache, keptNeeds } from './services/localPlanCache';
import { dropAllPlans } from './services/keptPlans';

// --- Firebase Config variables ---
let firebaseConfig = null;
let firebaseInitializationError = null;
let globalAppId = 'default-app-id';

// The account that's signed in on this device and has finished its setup. Its app opens straight away, while Firebase is
// still checking the session. When that turns out to be over, the landing page comes up instead.
const ACCOUNT_KEY = 'cheffy:account';
const accountHere = () => {
    try { return localStorage.getItem(ACCOUNT_KEY) || null; } catch { return null; }
};
const setAccountHere = (uid) => {
    try {
        if (uid) localStorage.setItem(ACCOUNT_KEY, uid);
        else localStorage.removeItem(ACCOUNT_KEY);
    } catch { /* it's looked up again next time */ }
};

// Accounts from before the setup step have no record of it. One made just now may still get one.
const DAY_MS = 24 * 60 * 60 * 1000;
const isOlderAccount = (user) => Date.now() - Date.parse(user.metadata?.creationTime || '') > DAY_MS;

// --- MAIN APP COMPONENT ---
const App = () => {
    // --- Top-level UI State ---
    const [contentView, setContentView] = useState('profile');
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const [authLoading, setAuthLoading] = useState(false);

    // --- Firebase State ---
    const [auth, setAuth] = useState(null);
    const [db, setDb] = useState(null);
    const [userId, setUserId] = useState(accountHere);
    const [isAuthReady, setIsAuthReady] = useState(() => Boolean(accountHere()));
    const [appId, setAppId] = useState('default-app-id');

    // --- New User Onboarding State ---
    const [isNewUser, setIsNewUser] = useState(false);
    const [profileSetupComplete, setProfileSetupComplete] = useState(true); // default true so returning users aren't gated
    const [profileSetupSaving, setProfileSetupSaving] = useState(false);

    // --- Form Data State (needed by hook and MainApp) ---
    const [formData, setFormData] = useState(() => ({ ...STANDARD, ...keptNeeds() }));
    
    const [nutritionalTargets, setNutritionalTargets] = useState({ 
        calories: 0, protein: 0, fat: 0, carbs: 0 
    });

    // --- Responsive ---
    const { isMobile, isDesktop } = useResponsive();

    // --- Derive landing page visibility instead of using separate state ---
    const showLandingPage = isAuthReady && !userId;

    // --- Firebase Initialization and Auth Effect ---
    useEffect(() => {
        const firebaseConfigStr = typeof __firebase_config !== 'undefined' 
            ? __firebase_config 
            : import.meta.env.VITE_FIREBASE_CONFIG;
            
        const currentAppId = typeof __app_id !== 'undefined' 
            ? __app_id 
            : import.meta.env.VITE_APP_ID || 'default-app-id';
        
        setAppId(currentAppId);
        globalAppId = currentAppId;

        if (firebaseConfigStr) {
            try {
                const parsedConfig = typeof firebaseConfigStr === 'string' 
                    ? JSON.parse(firebaseConfigStr) 
                    : firebaseConfigStr;
                firebaseConfig = parsedConfig;

                const app = initializeApp(parsedConfig);
                // Sessions survive page reloads. Not getAuth(): that also gets ready for signing in with a pop-up, which Cheffy
                // doesn't have, and on phones the whole app waits for it.
                const authInstance = initializeAuth(app, { persistence: [browserLocalPersistence, indexedDBLocalPersistence] });
                const dbInstance = getFirestore(app);

                // Suppress verbose Firestore logs in production
                try { setLogLevel('error'); } catch (e) { /* ignore */ }

                setAuth(authInstance);
                setDb(dbInstance);

                const unsubscribe = onAuthStateChanged(authInstance, async (user) => {
                    if (user) {
                        console.log("[FIREBASE] User authenticated:", user.uid);
                        setUserId(user.uid);

                        // Finished the setup, on this device or in an earlier visit. It stays that way, so it isn't asked again.
                        if (accountHere() === user.uid) {
                            setIsAuthReady(true);
                            return;
                        }

                        // --- NEW USER DETECTION ---
                        // Check the 'users' Firestore document to determine if profile setup is complete.
                        try {
                            const userDocRef = doc(dbInstance, 'users', user.uid);
                            const userSnap = await getDoc(userDocRef);

                            if (userSnap.exists()) {
                                const userData = userSnap.data();
                                const hasCompletedSetup = userData.profileSetupComplete === true;

                                if (!hasCompletedSetup) {
                                    // New user who hasn't completed profile setup yet
                                    console.log("[ONBOARDING] New user detected — showing profile gate.");
                                    setIsNewUser(true);
                                    setProfileSetupComplete(false);
                                } else {
                                    // Returning user who already completed setup
                                    console.log("[ONBOARDING] Returning user — profile setup already complete.");
                                    setAccountHere(user.uid);
                                    setIsNewUser(false);
                                    setProfileSetupComplete(true);
                                }
                            } else {
                                // No user doc at all (edge case: legacy user or doc not created)
                                // Treat as returning user — don't block them
                                console.log("[ONBOARDING] No user doc found — treating as returning user.");
                                if (isOlderAccount(user)) setAccountHere(user.uid);
                                setIsNewUser(false);
                                setProfileSetupComplete(true);
                            }
                        } catch (err) {
                            console.error("[ONBOARDING] Error checking user doc:", err);
                            // On error, don't block the user
                            setIsNewUser(false);
                            setProfileSetupComplete(true);
                        }
                    } else {
                        console.log("[FIREBASE] No user signed in.");
                        setAccountHere(null);
                        setUserId(null);
                        // Reset onboarding state on sign-out
                        setIsNewUser(false);
                        setProfileSetupComplete(true);
                    }
                    setIsAuthReady(true);
                });
                return () => unsubscribe();
            } catch (initError) {
                console.error("[FIREBASE] Initialization failed:", initError);
                setIsAuthReady(true);
            }
        }
    }, []);

    // --- Business Logic Hook ---
    const logic = useAppLogic({
        auth,
        db,
        userId,
        isAuthReady,
        appId,
        formData,
        setFormData,
        nutritionalTargets,
        setNutritionalTargets
    });

    // --- Form Handlers ---
    const handleChange = (e) => {
        const { name, value } = e.target;
        setFormData(prev => (name === 'country' ? withCountry(prev, value) : { ...prev, [name]: value })); // the stores are other ones there
        if (name === 'days') {
            const newDays = parseInt(value, 10);
            if (!isNaN(newDays) && newDays < logic.selectedDay) {
                logic.setSelectedDay(newDays);
            }
        }
    };

    const handleSliderChange = (e) => {
        const value = parseInt(e.target.value, 10);
        setFormData(prev => ({ ...prev, days: value }));
        if (value < logic.selectedDay) {
            logic.setSelectedDay(value);
        }
    };

    // --- Auth Handlers with Loading State ---
    // When it doesn't work, both give back the reason for the form to show.
    const handleSignUp = useCallback(async (credentials) => {
        setAuthLoading(true);
        try {
            await logic.handleSignUp(credentials);
            // After sign-up, the onAuthStateChanged callback will detect the new user
            // via the 'users' doc (which handleSignUp creates WITHOUT profileSetupComplete).
            // Force the profile gate to appear.
            setIsNewUser(true);
            setProfileSetupComplete(false);
            setContentView('profile');
            return null;
        } catch (error) {
            return error.message;
        } finally {
            setAuthLoading(false);
        }
    }, [logic]);

    const handleSignIn = useCallback(async (credentials) => {
        setAuthLoading(true);
        try {
            await logic.handleSignIn(credentials);
            // The onAuthStateChanged callback handles new-user detection for sign-in too
            setContentView('profile');
            return null;
        } catch (error) {
            return error.message;
        } finally {
            setAuthLoading(false);
        }
    }, [logic]);

    const handleSignOut = useCallback(async () => {
        // A plan that's still on its way to the account gets there first. Then nothing of this user stays on the device.
        await logic.finishSaving();
        clearLocalPlanCache();
        dropAllPlans();
        setAccountHere(null);

        await logic.handleSignOut();
        setContentView('profile');
        // Reset onboarding state
        setIsNewUser(false);
        setProfileSetupComplete(true);
    }, [logic]);

    // --- Complete Profile Setup Handler (called from NewUserProfileGate) ---
    const handleCompleteProfileSetup = useCallback(async () => {
        if (!db || !userId) return;

        setProfileSetupSaving(true);
        try {
            // 1. Save the name to the profile document
            await logic.handleSaveProfile(true); // silent save

            // 2. Mark profileSetupComplete in the 'users' document
            const userDocRef = doc(db, 'users', userId);
            await updateDoc(userDocRef, {
                profileSetupComplete: true,
                profileSetupCompletedAt: new Date().toISOString()
            });

            console.log("[ONBOARDING] Profile setup marked as complete.");
            setAccountHere(userId);

            // 3. Update local state
            setIsNewUser(false);
            setProfileSetupComplete(true);

            logic.showToast('Profile saved! Welcome to Cheffy!', 'success');
        } catch (err) {
            console.error("[ONBOARDING] Error completing profile setup:", err);
            logic.showToast('Failed to save profile. Please try again.', 'error');
        } finally {
            setProfileSetupSaving(false);
        }
    }, [db, userId, logic]);

    // --- Edit Profile Handler ---
    const handleEditProfile = useCallback(() => {
        setIsSettingsOpen(false);
        setContentView('profile');
        setTimeout(() => {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }, 100);
    }, []);

    // --- Render ---
    // Gate rendering on isAuthReady. Before Firebase resolves the session,
    // show a branded loading screen instead of flashing the landing page.
    if (!isAuthReady) {
        return (
            <div className="ps-bench ps-splash" role="status">
                <Cheffy size={150} lifting />
                <p>Loading Cheffy…</p>
            </div>
        );
    }

    return (
        <ThemeProvider userId={userId}>
            {showLandingPage ? (
                <LandingPage
                    onSignUp={handleSignUp}
                    onSignIn={handleSignIn}
                    authLoading={authLoading}
                />
            ) : (
                <MainApp
                    // User & Auth
                    userId={userId}
                    isAuthReady={isAuthReady}
                    firebaseConfig={firebaseConfig}
                    firebaseInitializationError={firebaseInitializationError}
                    
                    // Form Data
                    formData={formData}
                    handleChange={handleChange}
                    handleSliderChange={handleSliderChange}
                    
                    // Nutritional Targets
                    nutritionalTargets={nutritionalTargets}
                    
                    // Results & Plan
                    results={logic.results}
                    uniqueIngredients={logic.uniqueIngredients}
                    mealPlan={logic.mealPlan}
                    totalCost={logic.totalCost}
                    budget={logic.budget}
                    about={logic.about}
                    categorizedResults={logic.categorizedResults}
                    hasInvalidMeals={logic.hasInvalidMeals}
                    
                    // UI State
                    loading={logic.loading}
                    error={logic.error}
                    eatenMeals={logic.eatenMeals}
                    selectedDay={logic.selectedDay}
                    setSelectedDay={logic.setSelectedDay}
                    contentView={contentView}
                    setContentView={setContentView}
                    isMenuOpen={isMenuOpen}
                    setIsMenuOpen={setIsMenuOpen}
                    
                    // Logs
                    diagnosticLogs={logic.diagnosticLogs}
                    showOrchestratorLogs={logic.showOrchestratorLogs}
                    setShowOrchestratorLogs={logic.setShowOrchestratorLogs}
                    showFailedIngredientsLogs={logic.showFailedIngredientsLogs}
                    setShowFailedIngredientsLogs={logic.setShowFailedIngredientsLogs}
                    failedIngredientsHistory={logic.failedIngredientsHistory}
                    logHeight={logic.logHeight}
                    setLogHeight={logic.setLogHeight}
                    isLogOpen={logic.isLogOpen}
                    setIsLogOpen={logic.setIsLogOpen} 
                    latestLog={logic.latestLog}
                    
                    // Macro Debug Log props (with defensive defaults)
                    macroDebug={logic.macroDebug || {}}
                    showMacroDebugLog={logic.showMacroDebugLog ?? false}
                    setShowMacroDebugLog={logic.setShowMacroDebugLog || (() => {})}
                    handleDownloadMacroDebugLogs={logic.handleDownloadMacroDebugLogs || (() => {})}


                    // Generation State
                    generationStepKey={logic.generationStepKey}
                    generationStatus={logic.generationStatus}
                    prep={logic.prep}
                    
                    // Nutrition labels
                    labelState={logic.labelState}
                    
                    // Modal State
                    selectedMeal={logic.selectedMeal}
                    setSelectedMeal={logic.setSelectedMeal}
                    showSuccessModal={logic.showSuccessModal}
                    setShowSuccessModal={logic.setShowSuccessModal}
                    planStats={logic.planStats}
                    
                    // Settings
                    isSettingsOpen={isSettingsOpen}
                    setIsSettingsOpen={setIsSettingsOpen}
                    // AI Model
                    selectedModel={logic.selectedModel}
                    setSelectedModel={logic.setSelectedModel}
                    thinking={logic.thinking}
                    setThinking={logic.setThinking}
                    
                    // Toasts
                    toasts={logic.toasts}
                    removeToast={logic.removeToast}
                    notices={logic.notices}
                    noticesSeenAt={logic.noticesSeenAt}
                    markNoticesSeen={logic.markNoticesSeen}
                    
                    // Handlers
                    handleGeneratePlan={logic.handleGeneratePlan}
                    // handleLoadProfile/SaveProfile removed as UI triggers for them are gone
                    handleReadLabel={logic.handleReadLabel}
                    loadSwaps={logic.loadSwaps}
                    makeSwap={logic.makeSwap}
                    handlePutBack={logic.handlePutBack}
                    handleSubstituteSelection={logic.handleSubstituteSelection}
                    handleQuantityChange={logic.handleQuantityChange}
handleDownloadMatchTraceReport={logic.handleDownloadMatchTraceReport || (() => {})}
matchTraces={logic.matchTraces || []}
showMatchTraceLogs={logic.showMatchTraceLogs ?? false}
setShowMatchTraceLogs={logic.setShowMatchTraceLogs || (() => {})}
// ADDED: Pass the new Product Match Trace state
showProductMatchTrace={logic.showProductMatchTrace || false}
setShowProductMatchTrace={logic.setShowProductMatchTrace || (() => {})}
                    handleDownloadLogs={logic.handleDownloadLogs}
                    onToggleMealEaten={logic.onToggleMealEaten}
                    handleRefresh={logic.handleRefresh}
                    handleClearDevice={logic.handleClearDevice}
                    handleEditProfile={handleEditProfile}
                    handleSignOut={handleSignOut}
                    showToast={logic.showToast}
                    
                    // Plan Persistence - NEW
                    savedPlans={logic.savedPlans}
                    plansState={logic.plansState}
                    refreshSavedPlans={logic.handleListPlans}
                    activePlanId={logic.activePlanId}
                    handleSavePlan={logic.handleSavePlan}
                    handleLoadPlan={logic.handleLoadPlan}
                    handleDeletePlan={logic.handleDeletePlan}
                     handleRenamePlan={logic.handleRenamePlan}
                    savingPlan={logic.savingPlan}
                    loadingPlan={logic.loadingPlan}

                    // Responsive
                    isMobile={isMobile}
                    isDesktop={isDesktop}

                    // --- NEW: Onboarding / New User Props ---
                    isNewUser={isNewUser}
                    profileSetupComplete={profileSetupComplete}
                    profileSetupSaving={profileSetupSaving}
                    onCompleteProfileSetup={handleCompleteProfileSetup}
                />
            )}
        </ThemeProvider>
    );
};

export default App;

