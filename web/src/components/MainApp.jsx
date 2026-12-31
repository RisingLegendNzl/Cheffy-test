// web/src/components/MainApp.jsx
import React, { useState, useMemo, useCallback, useDeferredValue, useEffect } from 'react';
import { Zap, AlertTriangle, CheckCircle, Package, DollarSign, ExternalLink, Calendar, Users, Menu, X, ChevronsDown, ChevronsUp, ShoppingBag, BookOpen, ChefHat, Tag, Soup, Replace, Target, FileText, Terminal, Loader, ChevronRight, GripVertical, Flame, Droplet, Wheat, ChevronDown, ChevronUp, Download, ListX, Save, FolderDown, User, Check, ListChecks, ListOrdered, Utensils } from 'lucide-react';

// --- Component Imports ---
import MacroRing from './MacroRing';
import MacroBar from './MacroBar';
import InputField from './InputField';
import ProductCard from './ProductCard';
import CollapsibleSection from './CollapsibleSection';
import SubstituteMenu from './SubstituteMenu';
import GenerationProgressDisplay from './GenerationProgressDisplay';
import PlanLoading from './PlanLoading';
import IngredientResultBlock from './IngredientResultBlock';
import MealPlanDisplay from './MealPlanDisplay';
import ShoppingListWithDetails from './ShoppingListWithDetails';
import LogEntry from './LogEntry';
import DiagnosticLogViewer from './DiagnosticLogViewer';
import ProductMatchLogViewer from './ProductMatchLogViewer';
import MacroDebugLogViewer from './MacroDebugLogViewer';
import RecipeModal from './RecipeModal';
import SwapSheet from './SwapSheet';
import TimerDock from './TimerDock';
import EmojiIcon from './EmojiIcon';
import ProfileTab from './ProfileTab';
import SavedPlansModal from './SavedPlansModal';
import PlanSetup from './setup/PlanSetup';
import NewUserProfileGate from './NewUserProfileGate';
import EmptyTabState from './EmptyTabState';

import Header from './Header';
import SettingsPanel from './SettingsPanel';
import SuccessModal from './SuccessModal';
import ToastContainer from './Toast';
import MessagesSheet from './MessagesSheet';


import { Z_INDEX } from '../constants';
import { Field } from '../prep/form';
import { Pop } from '../prep/Sheet';
import { Fold, useTurn } from '../prep/motion';
import { needsLook, unread } from '../helpers/notices';

// Category icon map for shopping list
const CATEGORY_ICONS = {
    'protein': <EmojiIcon code="1f969" alt="meat" />,
    'meat': <EmojiIcon code="1f969" alt="meat" />,
    'poultry': <EmojiIcon code="1f357" alt="poultry" />,
    'seafood': <EmojiIcon code="1f990" alt="seafood" />,
    'dairy': <EmojiIcon code="1f95b" alt="dairy" />,
    'grains': <EmojiIcon code="1f33e" alt="grains" />,
    'vegetables': <EmojiIcon code="1f966" alt="vegetables" />,
    'fruits': <EmojiIcon code="1f34e" alt="fruits" />,
    'fats': <EmojiIcon code="1fad2" alt="fats" />,
    'oils': <EmojiIcon code="1fad2" alt="fats" />,
    'spices': <EmojiIcon code="1f9c2" alt="spices" />,
    'seasonings': <EmojiIcon code="1f9c2" alt="spices" />,
    'condiments': <EmojiIcon code="1f9c8" alt="condiments" />,
    'sauces': <EmojiIcon code="1f9c8" alt="condiments" />,
    'canned': <EmojiIcon code="1f96b" alt="canned" />,
    'frozen': <EmojiIcon code="2744" alt="frozen" />,
    'beverages': <EmojiIcon code="1f964" alt="beverages" />,
    'bakery': <EmojiIcon code="1f35e" alt="bakery" />,
    'snacks': <EmojiIcon code="1f36b" alt="snacks" />,
    'misc': <EmojiIcon code="1f36b" alt="snacks" />,
    'uncategorized': <EmojiIcon code="1f6cd" alt="shopping" />,
    'default': <EmojiIcon code="1f6cd" alt="shopping" />
};

/**
 * MainApp - Pure presentational component
 * Receives all data and handlers via props
 * Renders the main application UI
 */
/** Fades a tab in when you go to it, but not the first one: that would only make Cheffy look slower to open. */
let hasShownTab = false;
const TABS = ['profile', 'meals', 'ingredients'];
const TabFade = ({ turn, children }) => {
    const [isFading] = useState(hasShownTab);
    useEffect(() => { hasShownTab = true; }, []);
    return <div className={isFading ? turn || 'ps-tab-in' : undefined}>{children}</div>;
};

const MainApp = ({
    // User & Auth
    userId,
    isAuthReady,
    firebaseConfig,
    firebaseInitializationError,
    
    // Form Data
    formData,
    handleChange,
    handleSliderChange,
    
    // Nutritional Targets
    nutritionalTargets,
    
    // Results & Plan
    results,
    uniqueIngredients,
    mealPlan,
    totalCost,
    budget,
    about,
    categorizedResults,
    hasInvalidMeals,
    
    // UI State
    loading,
    error,
    eatenMeals,
    selectedDay,
    setSelectedDay,
    contentView,
    setContentView,
    isMenuOpen,
    setIsMenuOpen,
    
    // Logs
    diagnosticLogs,
    showOrchestratorLogs,
    setShowOrchestratorLogs,
    showMatchTraceLogs,
    setShowMatchTraceLogs,
    matchTraces,
    logHeight,
    setLogHeight,
    isLogOpen,
    setIsLogOpen,
    latestLog,
    
    // Macro Debug Log props
    macroDebug = {},
    showMacroDebugLog = false,
    setShowMacroDebugLog = () => {},
    handleDownloadMacroDebugLogs = () => {},

    // ADDED: Product Match Trace Props (Fix)
    showProductMatchTrace = false,
    setShowProductMatchTrace = () => {},
    
    // Generation State
    generationStepKey,
    generationStatus,
    prep,
    
    // Nutrition Cache
    labelState,
    
    // Modal State
    selectedMeal,
    setSelectedMeal,
    showSuccessModal,
    setShowSuccessModal,
    planStats,
    
    // Settings
    isSettingsOpen,
    setIsSettingsOpen,
    
    // AI Model
    selectedModel,
    setSelectedModel,
    thinking,
    setThinking,
    
    // Toasts
    toasts,
    removeToast,
    
    // Handlers
    handleGeneratePlan,
    handleReadLabel,
    handleSubstituteSelection,
    handleQuantityChange,
    loadSwaps,
    makeSwap,
    handlePutBack,
    handleDownloadMatchTraceReport,
    handleDownloadLogs,
    onToggleMealEaten,
    handleRefresh,
    handleClearDevice,
    handleEditProfile,
    handleSignOut,
    showToast,
    notices = [],
    noticesSeenAt = 0,
    markNoticesSeen = () => {},
    
    // Plan Persistence
    savedPlans,
    plansState,
    refreshSavedPlans,
    activePlanId,
    handleSavePlan,
    handleLoadPlan,
    handleDeletePlan,
    handleRenamePlan,
    savingPlan,
    loadingPlan,
    
    // Responsive
    isMobile,
    isDesktop,

    // --- NEW: Onboarding / New User Props ---
    isNewUser = false,
    profileSetupComplete = true,
    profileSetupSaving = false,
    onCompleteProfileSetup = () => {},
}) => {
    
    useEffect(() => {
    // Ensure smooth scrolling when tabs are shown/hidden
    document.documentElement.style.scrollBehavior = 'smooth';
    return () => {
        document.documentElement.style.scrollBehavior = 'auto';
    };
}, []);
    

    // Determine if we should show the new-user profile gate
    const showProfileGate = isNewUser && !profileSetupComplete;

    // Create a wrapped handler that closes meal when changing tabs
    // Also blocks navigation if profile setup is not complete for new users
    const handleTabChange = (newTab) => {
        // Block navigation if new user hasn't completed profile setup
        if (showProfileGate) {
            return;
        }
        // Close meal detail if open
        if (selectedMeal) {
            setSelectedMeal(null);
        }
        // Change the tab
        setContentView(newTab);
    };
    
    const hasLogs = showOrchestratorLogs || showProductMatchTrace || showMacroDebugLog;

    // A failed plan stays "loading" for two more seconds; show the message straight away
    const isMakingPlan = loading && generationStepKey !== 'error';

    // On phones the setup form closes first, so the loading screen is what you see
    const handleGenerateAndRedirect = (e) => {
        setContentView('profile');
        setIsMenuOpen(false);
        window.scrollTo({ top: 0, behavior: 'instant' });
        return handleGeneratePlan(e);
    };

    // On phones plan setup is a page of its own, which starts at its top
    useEffect(() => { if (isMenuOpen && isMobile) window.scrollTo({ top: 0, behavior: 'instant' }); }, [isMenuOpen, isMobile]);

    // The ingredient that's being swapped: { key, place }
    const [swapping, setSwapping] = useState(null);

    // The messages are open while this has the moment they were last looked at, so the new ones can be marked
    const [seenBefore, setSeenBefore] = useState(null);

    // The tab itself answers at once, and what's on it is made right after: see activeTab on the Header
    const tab = useDeferredValue(contentView), turn = useTurn(TABS.indexOf(tab)); // turn: which side it comes from

    // Local state for SavedPlansModal
    const [showSavedPlansModal, setShowSavedPlansModal] = useState(false);
    const [savePlanName, setSavePlanName] = useState('');
    const [showSavePlanPrompt, setShowSavePlanPrompt] = useState(false);
    
    const PlanCalculationErrorPanel = () => (
        <div className="ps-screen">
            <div className="ps-note is-bad" role="alert">
                <b>This plan can't be shown.</b> The nutrition for some of its meals couldn't be worked out. Please make a new plan. For the details, turn on the logs in Settings.
                {error && <pre className="ps-note-more">{error}</pre>}
            </div>
        </div>
    );

    // Handle opening saved plans
    const handleOpenSavedPlans = () => {
        setShowSavedPlansModal(true);
        refreshSavedPlans?.(); // for what changed on another device
    };

// Close Saved Plans before navigating to Edit Profile
// Ensures both views are never in the DOM simultaneously
const handleEditProfileClean = useCallback(() => {
    if (showSavedPlansModal) {
        setShowSavedPlansModal(false);
    }
    // Delegate to the parent-provided handler after a tick
    // so the modal has time to unmount cleanly
    setTimeout(() => {
        handleEditProfile();
    }, 50);
}, [showSavedPlansModal, handleEditProfile]);

    // Create a local handler for viewing recipe
    const handleViewRecipe = useCallback((meal) => {
        setSelectedMeal(meal);
    }, [setSelectedMeal]);
    
    // Memoize content for meals tab
    const mealPlanContent = useMemo(() => {
        if (!mealPlan || mealPlan.length === 0) return null;
        return (
            <MealPlanDisplay
                mealPlan={mealPlan}
                results={results}
                selectedDay={selectedDay}
                setSelectedDay={setSelectedDay}
                eatenMeals={eatenMeals}
                onToggleMealEaten={onToggleMealEaten}
                formData={formData}
                about={about}
                nutritionalTargets={nutritionalTargets}
                onViewRecipe={handleViewRecipe}
                onReadLabel={handleReadLabel}
                showToast={showToast}
                onSwap={setSwapping}
            />
        );
    }, [
        mealPlan, 
        results,
        selectedDay, 
        eatenMeals, 
        formData, 
        about,
        nutritionalTargets, 
        handleViewRecipe, 
        handleReadLabel,
        onToggleMealEaten, 
        setSelectedDay,
        showToast
    ]);

    // Memoize shopping list content
    const shoppingListContent = useMemo(() => {
        if (!results || Object.keys(results).length === 0) return null;
        
        return (
            <ShoppingListWithDetails
                ingredients={uniqueIngredients}
                results={results}
                totalCost={totalCost}
                budget={budget}
                about={about}
                formData={formData}
                mealPlan={mealPlan}
                storeName={formData?.store || 'Woolworths'}
                categorizedResults={categorizedResults}
                onSelectSubstitute={handleSubstituteSelection}
                onQuantityChange={handleQuantityChange}
                onShowToast={showToast}
                labelState={labelState}
                onReadLabel={handleReadLabel}
                onSwap={setSwapping}
            />
        );
    }, [
        results, 
        uniqueIngredients, 
        totalCost, 
        budget,
        about,
        mealPlan,
        formData, 
        categorizedResults, 
        handleSubstituteSelection, 
        handleQuantityChange, 
        handleReadLabel,
        labelState,
        showToast
    ]);

    return (
        <>
            {/* --- NEW USER PROFILE GATE --- */}
            {showProfileGate && (
                <NewUserProfileGate
                    formData={formData}
                    onChange={handleChange}
                    onComplete={onCompleteProfileSetup}
                    saving={profileSetupSaving}
                />
            )}

            <Header 
    userId={userId}
    userName={formData?.name || ''}
    formData={formData}
    savedCount={plansState === 'ready' ? savedPlans?.length || 0 : null}
    unread={unread(notices, noticesSeenAt)}
    isUrgent={needsLook(notices, noticesSeenAt)}
    onOpenMessages={() => {
        setSeenBefore(noticesSeenAt);
        markNoticesSeen();
    }}
    onOpenSettings={() => setIsSettingsOpen(true)}
    onNavigateToProfile={() => {
        handleTabChange('profile');
        setIsMenuOpen(true);
    }}
    onSignOut={handleSignOut}
    onOpenSavedPlans={handleOpenSavedPlans}
    activeTab={contentView}
    onTabChange={handleTabChange}
    tabsHidden={showSavedPlansModal || isSettingsOpen || isMakingPlan || (isMenuOpen && isMobile)}
    tabsDisabled={showProfileGate}
/>
    
            <div className={`ps-bench ps-page ${hasLogs ? 'has-logs' : ''}`}>
                <div className="ps-cols">
                    {/* --- Plan setup: the left column, or its own page on phones --- */}
                    <div className={`ps-col-setup ${isMenuOpen ? '' : 'is-shut'}`}>
                        <PlanSetup
                            formData={formData}
                            onChange={handleChange}
                            onSubmit={handleGenerateAndRedirect}
                            loading={loading}
                            isAuthReady={isAuthReady}
                            firebaseConfig={firebaseConfig}
                            firebaseInitializationError={firebaseInitializationError}
                            onClose={() => setIsMenuOpen(false)}
                            isMobile={isMobile}
                            measurementUnits={formData.measurementUnits || 'metric'}
                            isFamiliar={mealPlan?.length > 0 || savedPlans?.length > 0 || nutritionalTargets?.calories > 0}
                            orderNo={plansState === 'ready' ? (savedPlans?.length || 0) + 1 : null}
                        />
                    </div>

                    {/* --- The plan --- */}
                    <main className={`ps-col-plan ${isMenuOpen ? 'is-shut' : ''}`}>
                        {isMakingPlan ? (
                            <PlanLoading
                                activeStepKey={generationStepKey}
                                formData={formData}
                                nutritionalTargets={nutritionalTargets}
                                prep={prep}
                                thinking={thinking}
                            />
                        ) : hasInvalidMeals ? (
                            <PlanCalculationErrorPanel />
                        ) : (
                            <TabFade key={tab} turn={turn}>
                                {error && (
                                    <div className="ps-screen" style={{ marginBottom: 16 }}>
                                        <div className="ps-note is-bad" role="alert">
                                            <b>Your plan couldn't be made.</b> Something went wrong on the way. Your answers are still here, so you can try again.
                                            <Fold className="ps-note-why">
                                                <summary>What went wrong</summary>
                                                <p>{error}</p>
                                            </Fold>
                                            <button type="button" className="ps-btn is-red" disabled={loading} onClick={() => handleGenerateAndRedirect({ preventDefault: () => {} })}>Try again</button>
                                        </div>
                                    </div>
                                )}

                                {tab === 'profile' && (
                                    <ProfileTab
                                        formData={formData}
                                        nutritionalTargets={nutritionalTargets}
                                        mealPlan={mealPlan}
                                        results={results}
                                        about={about}
                                        onEditProfile={() => setIsMenuOpen(true)}
                                        onSeeMeals={() => handleTabChange('meals')}
                                        onReadLabel={handleReadLabel}
                                    />
                                )}

                                {tab === 'meals' && mealPlan?.length > 0 && mealPlanContent}

                                {tab === 'ingredients' && Object.keys(results)?.length > 0 && shoppingListContent}

                                {(tab === 'meals' || tab === 'ingredients') && (!results || Object.keys(results).length === 0) && (
                                    <EmptyTabState tab={tab} onStart={() => setIsMenuOpen(true)} />
                                )}
                            </TabFade>
                        )}
                    </main>
                </div>
            </div>

            <ToastContainer toasts={toasts} onRemoveToast={removeToast} />
            {seenBefore !== null && <MessagesSheet notices={notices} seenAt={seenBefore} onClose={() => setSeenBefore(null)} />}
            
                        <SuccessModal
                isVisible={showSuccessModal}
                title="Your plan is ready"
                lines={[
                    ...planStats.map(({ label, value }) => ({ amount: String(value), says: Number(value) === 1 ? label.toLowerCase().replace(/s$/, '') : label.toLowerCase() })),
                    ...(budget ? [{ amount: `$${Math.round(totalCost)}`, says: 'for the shopping', more: `Your ${budget.tier} budget is $${budget.from} to $${budget.to}` }] : []),
                ]}
                onViewPlan={async (planName) => {
                    // Save the plan using the user-provided name, then navigate
                    if (handleSavePlan) {
                        await handleSavePlan(planName);
                    }
                    setShowSuccessModal(false);
                    handleTabChange('meals');
                }}
            />

    
            <SettingsPanel
                isOpen={isSettingsOpen}
                onClose={() => setIsSettingsOpen(false)}
                onClearDevice={handleClearDevice}
                hasUnsavedPlan={mealPlan?.length > 0 && !activePlanId}
                isMakingPlan={loading}
                onEditProfile={handleEditProfileClean}
                showOrchestratorLogs={showOrchestratorLogs}
                onToggleOrchestratorLogs={setShowOrchestratorLogs}
                
                // MAPPING FIX: Map new state to potentially legacy props for safety
                // We pass BOTH the legacy naming conventions and the new naming conventions
                // to ensure SettingsPanel works regardless of its internal state.
                
                // Legacy Props (if SettingsPanel uses them)
                setShowMatchTraceLogs={setShowProductMatchTrace}
                onToggleFailedIngredientsLogs={setShowProductMatchTrace}
                showMatchTraceLogs={showProductMatchTrace}
                
                // New Props (Standardized)
                showProductMatchTrace={showProductMatchTrace}
                onToggleProductMatchTrace={setShowProductMatchTrace}
                
                showMacroDebugLog={showMacroDebugLog}
                onToggleMacroDebugLog={setShowMacroDebugLog}

                selectedModel={selectedModel}
                onModelChange={setSelectedModel}
                thinking={thinking}
                onThinkingChange={setThinking}
                country={formData.country}
                measurementUnits={formData.measurementUnits || 'metric'}
                onMeasurementUnitsChange={(units) => {
                    handleChange({ target: { name: 'measurementUnits', value: units } });
                    showToast(`Units changed to ${units === 'imperial' ? 'Imperial (lb, ft)' : 'Metric (kg, cm)'}`, 'success');
                }}
            />

            {/* Save Plan Prompt */}
            {showSavePlanPrompt && (
                <Pop label="Save this plan" onClose={() => setShowSavePlanPrompt(false)}>
                    <div style={{ width: '100%' }}>
                        <Field label="Name this plan" optional>
                            {(box) => <input {...box} type="text" value={savePlanName} onChange={(e) => setSavePlanName(e.target.value)} placeholder="Week 1 cut" />}
                        </Field>
                    </div>
                    <div className="ps-setup-foot" style={{ width: '100%', marginTop: 0 }}>
                        <button type="button" className="ps-btn is-plain" onClick={() => setShowSavePlanPrompt(false)}>Cancel</button>
                        <button
                            type="button"
                            className="ps-btn"
                            disabled={savingPlan}
                            onClick={async () => {
                                await handleSavePlan(savePlanName || undefined);
                                setShowSavePlanPrompt(false);
                                setSavePlanName('');
                            }}
                        >
                            {savingPlan ? 'Saving…' : 'Save'}
                        </button>
                    </div>
                </Pop>
            )}

            {/* Saved Plans Modal */}
            <SavedPlansModal
                isOpen={showSavedPlansModal}
                onClose={() => setShowSavedPlansModal(false)}
                savedPlans={savedPlans || []}
                plansState={plansState}
                onRetry={refreshSavedPlans}
                activePlanId={mealPlan?.length > 0 ? activePlanId : null}
                onLoadPlan={handleLoadPlan}
                onDeletePlan={handleDeletePlan}
                 onRenamePlan={handleRenamePlan}
                loadingPlan={loadingPlan}
            />
    
            {/* The logs, only when they're turned on in Settings */}
            {hasLogs && (
                <div className="ps-noprint fixed bottom-0 left-0 right-0 z-[100] flex flex-col-reverse">
                    {showOrchestratorLogs && (
                        <DiagnosticLogViewer logs={diagnosticLogs} height={logHeight} setHeight={setLogHeight} isOpen={isLogOpen} setIsOpen={setIsLogOpen} onDownloadLogs={handleDownloadLogs} />
                    )}
                    {showProductMatchTrace && <ProductMatchLogViewer matchTraces={matchTraces} onDownload={handleDownloadMatchTraceReport} />}
                    {showMacroDebugLog && <MacroDebugLogViewer macroDebug={macroDebug} onDownload={handleDownloadMacroDebugLogs} />}
                </div>
            )}

            <TimerDock mealPlan={mealPlan} onOpenMeal={setSelectedMeal} />

            {selectedMeal && (
                <RecipeModal 
                    meal={selectedMeal} 
                    results={results}
                    nutritionalTargets={nutritionalTargets}
                    onClose={() => setSelectedMeal(null)} 
                    mealPlan={mealPlan}
                    about={about}
                    storeName={formData?.store}
                    onSwap={setSwapping}
                    onPutBack={handlePutBack}
                />
            )}

            {swapping && results?.[swapping.key] && (
                <SwapSheet
                    key={`${swapping.key} ${swapping.place}`}
                    swap={swapping}
                    mealPlan={mealPlan}
                    results={results}
                    uniqueIngredients={uniqueIngredients}
                    about={about}
                    storeName={results[swapping.key].store || formData?.store}
                    onLoad={loadSwaps}
                    onSwap={makeSwap}
                    onClose={() => setSwapping(null)}
                />
            )}
        </>
    );
};

export default MainApp;

