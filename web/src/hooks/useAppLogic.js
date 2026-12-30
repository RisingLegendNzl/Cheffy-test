// web/src/hooks/useAppLogic.js
import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import { doc, setDoc, getDoc } from 'firebase/firestore';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, updateProfile } from 'firebase/auth';
import usePlanPersistence from './usePlanPersistence';
import { authMessage } from '../helpers/authErrors';
import { withNotice } from '../helpers/notices';
import { priceList } from '../helpers/packs';
import { withoutActions } from '../helpers/messages';
import { STANDARD, formFrom, profileOf } from '../helpers/setupForm';
import { needsOf } from '../helpers/needs';
import { EMPTY_PREP, PREP_EVENTS, applyPrepEvent } from '../helpers/prepProgress';
import { accountAi, aiFromAccount, levelOf, savedAi, withLevel, withModel } from '../helpers/aiModels';
import { withLabelRead, withNewNutrition } from '../helpers/nutrition';
import { placesOf, putBack, swapMade, swapQuestion, withSwap } from '../helpers/swap';
import { withPlan } from '../helpers/recentDishes';
import { persistRunId, getPendingRun, clearPendingRun } from '../services/runRecovery';
import {
    cachePlan,
    getCachedPlan,
    keepChanges,
    keepNeeds,
    keepRecent,
    keptRecent,
    markEdited,
    cacheLogs,
    getCachedLogs,
    cacheRunId,
    getCachedRunState,
    clearRunState
} from '../services/localPlanCache';

// --- CONFIGURATION ---
const ORCHESTRATOR_TARGETS_API_URL = '/api/plan/targets';
const ORCHESTRATOR_DAY_API_URL = '/api/plan/day';
const ORCHESTRATOR_FULL_PLAN_API_URL = '/api/plan/generate-full-plan';
const PLAN_STATUS_API_URL = '/api/plan/status';
const NUTRITION_API_URL = '/api/nutrition-search';
const SWAP_API_URL = '/api/price-search?swap=';
const MAX_SUBSTITUTES = 5;

// --- MOCK DATA ---
const MOCK_PRODUCT_TEMPLATE = {
    name: "Placeholder (API DOWN)", 
    brand: "MOCK DATA", 
    price: 15.99, 
    size: "1kg",
    url: "#api_down_mock_product", 
    unit_price_per_100: 1.59,
};

/** Lets the server finish a stream that has nothing more to say, so it doesn't look like the app has gone. */
async function readToEnd(reader) {
    try { while (!(await reader.read()).done); } catch { /* the plan is here already */ }
}

// --- SSE Stream Parser ---
function processSseChunk(value, buffer, decoder) {
    const chunk = decoder.decode(value, { stream: true });
    buffer += chunk;
    
    const events = [];
    let lines = buffer.split('\n\n');
    
    for (let i = 0; i < lines.length - 1; i++) {
        const message = lines[i];
        if (message.trim().length === 0) continue;
        
        let eventType = 'message';
        let eventData = '';
        
        message.split('\n').forEach(line => {
            if (line.startsWith('event: ')) {
                eventType = line.substring(7).trim();
            } else if (line.startsWith('data: ')) {
                eventData += line.substring(6).trim();
            }
        });

        if (eventData) {
            try {
                const jsonData = JSON.parse(eventData);
                events.push({ eventType, data: jsonData });
            } catch (e) {
                console.error("SSE: Failed to parse JSON data:", eventData, e);
                events.push({
                    eventType: 'log_message', 
                    data: {
                        timestamp: new Date().toISOString(),
                        level: 'CRITICAL',
                        tag: 'SSE_PARSE',
                        message: 'Failed to parse incoming SSE JSON data.',
                        data: { raw: eventData.substring(0, 100) + '...' }
                    }
                });
            }
        }
    }
    
    let newBuffer = lines[lines.length - 1];
    return { events, newBuffer };
}

const SETTINGS = ['showLogs', 'showMatchTraceLogs', 'showMacroDebugLog', 'showProductMatchTrace', 'selectedModel', 'aiLevels', 'look', 'measurementUnits'];
// The log panel used to be on for everyone, chosen or not, and was saved that way. So the choice has a name of its own now.
const LOGS_KEY = 'cheffy_show_logs', OLD_LOGS_KEY = 'cheffy_show_orchestrator_logs';
const AI_KEY = 'cheffy_ai', OLD_AI_KEY = 'cheffy_selected_model';
const settingsText = (settings) => JSON.stringify(SETTINGS.map((name) => (name === 'aiLevels' && settings[name] ? Object.entries(settings[name]).sort() : settings[name] ?? null)));

/**
 * Custom hook that encapsulates all business logic from App.jsx
 * Handles plan generation, profile management, auth, and UI interactions
 */
const useAppLogic = ({ 
    auth, 
    db, 
    userId, 
    isAuthReady, 
    appId,
    formData,
    setFormData,
    nutritionalTargets,
    setNutritionalTargets
}) => {
    // --- Refs ---
    const abortControllerRef = useRef(null);
    const currentRunIdRef = useRef(null);
    const planRef = useRef({}); // the plan as it is now, for answers that come in later
    const pickedRef = useRef({}); // the product picked last for a food
    const isChanged = useRef(false); // the shopping list, since it was last kept on this device
    // What the account has of the profile and the settings, as text. Null until that's known: nothing is saved before then,
    // or a slow connection would have the standard form saved over the user's own.
    const savedProfile = useRef(null);
    const savedSettings = useRef(null);
    const hadSettings = useRef([LOGS_KEY, OLD_LOGS_KEY].some((key) => localStorage.getItem(key) !== null)); // on this device, before today
    
    // --- State ---
    const [results, setResults] = useState({});
    const [uniqueIngredients, setUniqueIngredients] = useState([]);
    const [budget, setBudget] = useState(null); // what the plan's shopping was for: see helpers/budget.js
    const [about, setAbout] = useState(null); // what else the plan kept to, and what was swapped since: see helpers/needs.js and swap.js
    const [mealPlan, setMealPlan] = useState([]);
    const [totalCost, setTotalCost] = useState(0);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [eatenMeals, setEatenMeals] = useState({});
    const [selectedDay, setSelectedDay] = useState(1);
    const [diagnosticLogs, setDiagnosticLogs] = useState(() => getCachedLogs());
    const [labelState, setLabelState] = useState({}); // looking for a product's label, by its link: 'reading', 'off' or 'failed'
    const [logHeight, setLogHeight] = useState(250);
    const [isLogOpen, setIsLogOpen] = useState(false);
    
    // REPLACED: failedIngredientsHistory -> matchTraces
    const [matchTraces, setMatchTraces] = useState([]);
    
    const [statusMessage, setStatusMessage] = useState({ text: '', type: '' });
    
    // Macro Debug State
    const [macroDebug, setMacroDebug] = useState(null);

    const [showMacroDebugLog, setShowMacroDebugLog] = useState(
      () => JSON.parse(localStorage.getItem('cheffy_show_macro_debug_log') ?? 'false')
    );
    
    // Product Match Trace State (NEW FIX)
    const [showProductMatchTrace, setShowProductMatchTrace] = useState(
      () => JSON.parse(localStorage.getItem('cheffy_show_product_match_trace') ?? 'false')
    );

    const [showOrchestratorLogs, setShowOrchestratorLogs] = useState(
      () => localStorage.getItem(LOGS_KEY) === 'true'
    );
    
    // Legacy: Keeping for compatibility but superseding with showProductMatchTrace logic
    const [showMatchTraceLogs, setShowMatchTraceLogs] = useState(
      () => JSON.parse(localStorage.getItem('cheffy_show_match_trace_logs') ?? 'false')
    );

    // [FIX] Ref for SSE closure to read current toggle value (Updated to use Product Match Trace)
    const showProductMatchTraceRef = useRef(showProductMatchTrace);
    useEffect(() => { 
        showProductMatchTraceRef.current = showProductMatchTrace; 
    }, [showProductMatchTrace]);
    
    const [generationStepKey, setGenerationStepKey] = useState(null);
    const [generationStatus, setGenerationStatus] = useState("Ready to generate plan."); 
    const [prep, setPrep] = useState(EMPTY_PREP); // What's been planned, priced and written so far

    const [selectedMeal, setSelectedMeal] = useState(null);
    // useBatchedMode REMOVED — batched generation is now always enabled.

    // --- The AI model and how hard it thinks, kept on this device and in the account: see helpers/aiModels.js ---
    const [ai, setAi] = useState(() => savedAi({ now: localStorage.getItem(AI_KEY), before: localStorage.getItem(OLD_AI_KEY) }));
    const selectedModel = ai.model, thinking = levelOf(ai);
    const setSelectedModel = useCallback((model) => setAi((prev) => withModel(prev, model)), []), setThinking = useCallback((level) => setAi((prev) => withLevel(prev, level)), []);

    const [toasts, setToasts] = useState([]);
    const [notices, setNotices] = useState([]), [noticesSeenAt, setNoticesSeenAt] = useState(0); // every message since Cheffy was opened: see helpers/notices.js
    const [showSuccessModal, setShowSuccessModal] = useState(false);
    const [planStats, setPlanStats] = useState([]);

    // --- Cleanup Effect (Aborts pending requests on unmount) ---
    useEffect(() => {
        return () => {
            if (abortControllerRef.current) {
                console.log("[CLEANUP] Aborting pending request on unmount.");
                abortControllerRef.current.abort();
            }
        };
    }, []);

    // --- PERSISTENCE FIX: Resume polling if a run was in-flight before refresh ---
    useEffect(() => {
        const { runId, state } = getCachedRunState();
        if (!runId || !state) return;

        // Only resume if we don't already have a plan loaded
        if (mealPlan && mealPlan.length > 0) {
            clearRunState();
            return;
        }
        
        
        console.log(`[MOUNT] Found in-flight run ${runId} (state: ${state}). Resuming polling…`);
        currentRunIdRef.current = runId;

        // Fire-and-forget poll
        (async () => {
            try {
                const recovered = await pollForCompletedPlan(runId);
                if (recovered) {
                    setMealPlan(recovered.mealPlan || []);
                    setResults(recovered.results || {});
                    setUniqueIngredients(recovered.uniqueIngredients || []);
                    setBudget(recovered.budget || null);
                    setAbout(recovered.about || null);
                    recalculateTotalCost(recovered.results || {});
                    if (recovered.macroDebug) setMacroDebug(recovered.macroDebug);

                    setGenerationStepKey('complete');
                    setGenerationStatus('Plan recovered after refresh!');
                    setError(null);

                    cachePlan({
                        mealPlan: recovered.mealPlan || [],
                        results: recovered.results || {},
                        uniqueIngredients: recovered.uniqueIngredients || [],
                        budget: recovered.budget || null,
                        about: recovered.about || null,
                        formData: formData,
                        nutritionalTargets: nutritionalTargets
                    });

                    showToast('Plan recovered after refresh!', 'success');
                } else {
                    setGenerationStatus('Previous generation could not be recovered. You can start a new one.');
                    setGenerationStepKey(null);
                    showToast("Your last plan couldn't be finished. You can make a new one.", 'warning', 6000);
                }
            } catch (err) {
                console.error('[MOUNT] Poll recovery failed:', err);
                setGenerationStatus('Previous generation could not be recovered.');
                setGenerationStepKey(null);
                showToast("Your last plan couldn't be finished. You can make a new one.", 'warning', 6000);
            } finally {
                clearRunState();
                setLoading(false);
            }
        })();

        // Show loading state while polling
        setLoading(true);
        setGenerationStatus('Recovering plan from previous session…');
        setGenerationStepKey('reconnecting');

        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []); // Intentionally empty deps — runs once on mount only




    // --- Mount-time run recovery (survives tab close / refresh) ---
    useEffect(() => {
        if (!isAuthReady || !userId || loading) return;

        const pendingRun = getPendingRun();
        if (!pendingRun) return;

        console.log('[RECOVERY] Found pending run from previous session:', pendingRun.runId);

        // Kick off polling in the background
        const recover = async () => {
            setLoading(true);
            setGenerationStepKey('reconnecting');
            setGenerationStatus('Resuming plan generation from previous session…');

            try {
                const recovered = await pollForCompletedPlan(pendingRun.runId);
                if (recovered) {
                    setMealPlan(recovered.mealPlan || []);
                    setResults(recovered.results || {});
                    setUniqueIngredients(recovered.uniqueIngredients || []);
                    setBudget(recovered.budget || null);
                    setAbout(recovered.about || null);
                    recalculateTotalCost(recovered.results || {});
                    if (recovered.macroDebug) setMacroDebug(recovered.macroDebug);

                    setGenerationStepKey('complete');
                    setGenerationStatus('Plan recovered successfully!');
                    setError(null);

                    showToast('Plan recovered from previous session!', 'success');

                } else {
                    console.warn('[RECOVERY] Polling timed out for pending run:', pendingRun.runId);
                    setGenerationStepKey(null);
                    setGenerationStatus('Ready to generate plan.');
                }
            } catch (err) {
                console.error('[RECOVERY] Recovery failed:', err);
                setError(null);
                setGenerationStepKey(null);
                setGenerationStatus('Ready to generate plan.');
            } finally {
                clearPendingRun();
                setLoading(false);
            }
        };

        recover();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isAuthReady, userId]);

    // --- Persist Log Visibility Preferences ---
    useEffect(() => {
      localStorage.setItem(LOGS_KEY, JSON.stringify(showOrchestratorLogs));
    }, [showOrchestratorLogs]);

    // Persistence for Product Match Trace (NEW)
    useEffect(() => {
        localStorage.setItem('cheffy_show_product_match_trace', JSON.stringify(showProductMatchTrace));
        // Clear traces when disabled to clean up state immediately
        if (!showProductMatchTrace) {
            setMatchTraces([]);
        }
    }, [showProductMatchTrace]);

    // Legacy: Persist showMatchTraceLogs instead of showFailedIngredientsLogs
    useEffect(() => {
      localStorage.setItem('cheffy_show_match_trace_logs', JSON.stringify(showMatchTraceLogs));
    }, [showMatchTraceLogs]);
    
    // Macro Debug Log Persistence
    useEffect(() => {
      localStorage.setItem('cheffy_show_macro_debug_log', JSON.stringify(showMacroDebugLog));
    }, [showMacroDebugLog]);

    // Diagnostic logs survive a refresh. A plan sends hundreds of lines, so they're written down once a second at most.
    const logsRef = useRef(diagnosticLogs);
    const logsTimer = useRef(null);
    logsRef.current = diagnosticLogs;
    useEffect(() => {
        if (diagnosticLogs.length === 0 || logsTimer.current) return;
        logsTimer.current = setTimeout(() => {
            logsTimer.current = null;
            cacheLogs(logsRef.current);
        }, 1000);
    }, [diagnosticLogs]);
    useEffect(() => {
        const writeNow = () => { if (logsTimer.current) cacheLogs(logsRef.current); };
        window.addEventListener('pagehide', writeNow);
        return () => window.removeEventListener('pagehide', writeNow);
    }, []);

    useEffect(() => { localStorage.setItem(AI_KEY, JSON.stringify(ai)); localStorage.removeItem(OLD_AI_KEY); }, [ai]);

    /** @param {{ label: string, run: Function }} [action] - A button in the message. That one stays until it's closed, or until
     *  something else is said. No message at all takes it away. */
    const showToast = useCallback((message, type = 'info', duration = type === 'error' || type === 'warning' ? 6000 : 3000, action = null) => {
        const id = Date.now();
        setToasts(message ? [{ id, message, type, duration: action ? 0 : duration, action }] : []);
        if (message) setNotices((prev) => withNotice(prev, { id, message, type, at: id }));
    }, []);
    const markNoticesSeen = useCallback(() => setNoticesSeenAt(Date.now()), []);
    
    const removeToast = useCallback((id) => {
      setToasts(prev => prev.filter(toast => toast.id !== id));
    }, []);
    
    const recalculateTotalCost = useCallback((currentResults) => {
        setTotalCost(priceList(currentResults).total);
    }, []);

    const addLog = useCallback((entry) => setDiagnosticLogs(prev => [...prev, entry]), []);

    /** Asks for a name again when Cheffy was closed before the last plan got one. Null takes the question back: another plan is on the screen now. */
    const handleUnsavedPlan = useCallback((plan) => {
        if (!plan) return setShowSuccessModal(false);
        if (getCachedRunState().runId) return; // a newer plan is on its way
        const { mealPlan: days, uniqueIngredients: items } = plan;
        setPlanStats([
            { label: 'Days', value: days.length },
            { label: 'Meals', value: days.reduce((sum, day) => sum + (day?.meals?.length || 0), 0) },
            { label: 'Items', value: items?.length || 0 },
        ]);
        setShowSuccessModal(true);
    }, []);

    // --- Plan Persistence Hook Call ---
    const planPersistence = usePlanPersistence({
        userId: userId || null,
        isAuthReady: isAuthReady || false,
        db: db || null,
        auth: auth || null,
        mealPlan: mealPlan || [],
        results: results || {},
        uniqueIngredients: uniqueIngredients || [],
        budget,
        about,
        formData: formData || {},
        nutritionalTargets: nutritionalTargets || {},
        showToast: showToast || (() => {}),
        onLog: addLog,
        onUnsavedPlan: handleUnsavedPlan,
        setMealPlan: setMealPlan || (() => {}),
        setResults: setResults || (() => {}),
        setUniqueIngredients: setUniqueIngredients || (() => {}),
        setBudget,
        setAbout,
        recalculateTotalCost: recalculateTotalCost || (() => {}),
        setFormData: setFormData || (() => {}),
        setNutritionalTargets: setNutritionalTargets || (() => {}),
        setSelectedDay: setSelectedDay || (() => {}),
    });

    // --- Profile & Settings Handlers ---
    const handleLoadProfile = useCallback(async (silent = false) => {
        if (!isAuthReady || !userId || !db || userId.startsWith('local_')) {
            if (!silent) {
                showToast('Please sign in to load your profile', 'warning');
            }
            return false;
        }
    
        try {
            const profileRef = doc(db, 'profile', userId);
            const profileSnap = await getDoc(profileRef);
    
            if (profileSnap.exists()) {
                const data = profileSnap.data();
                
                const form = formFrom(data);
                setFormData(form);
                
                if (data.nutritionalTargets) {
                    // A plan that's already on screen keeps its own
                    setNutritionalTargets(prev => (planRef.current.mealPlan?.length > 0 && prev.calories > 0 ? prev : data.nutritionalTargets));
                }
                savedProfile.current = JSON.stringify(profileOf(form, data.nutritionalTargets || {}));
                
                console.log("[PROFILE] Profile loaded successfully");
                if (!silent) {
                    showToast('Profile loaded successfully!', 'success');
                }
                
                return true;
                
            } else {
                console.log("[PROFILE] No saved profile found");
                savedProfile.current = '';
                if (!silent) {
                    showToast('No saved profile found', 'info');
                }
                return false;
            }
            
        } catch (error) {
            console.error("[PROFILE] Error loading profile:", error);
            if (!silent) {
                showToast('Failed to load profile', 'error');
            }
            return false;
        }
    }, [userId, db, isAuthReady, showToast, setFormData, setNutritionalTargets]);

    const handleSaveSettings = useCallback(async () => {
        if (!isAuthReady || !userId || !db || userId.startsWith('local_')) {
            return;
        }

        const settings = {
            showLogs: showOrchestratorLogs,
            showMatchTraceLogs: showMatchTraceLogs, // Legacy
            showMacroDebugLog: showMacroDebugLog,
            showProductMatchTrace: showProductMatchTrace,
            ...accountAi(ai),
            look: localStorage.getItem('cheffy-look') || 'light', // light or dark, see ThemeContext
            measurementUnits: formData.measurementUnits || 'metric',
        };
        const text = settingsText(settings);
        if (savedSettings.current === null || savedSettings.current === text) return; // not known yet, or nothing new

        try {
            await setDoc(doc(db, 'settings', userId), { ...settings, lastUpdated: new Date().toISOString() });
            savedSettings.current = text;
            console.log("[SETTINGS] Settings saved successfully");
        } catch (error) {
            console.error("[SETTINGS] Error saving settings:", error);
        }
    }, [showOrchestratorLogs, showMatchTraceLogs, showMacroDebugLog, showProductMatchTrace, ai, userId, db, isAuthReady, formData.measurementUnits]);
    const saveSettingsRef = useRef(handleSaveSettings);
    saveSettingsRef.current = handleSaveSettings;

    /** On a new device the settings come from the account. A device that has its own keeps them, and the account gets those. */
    const handleLoadSettings = useCallback(async () => {
        if (!isAuthReady || !userId || !db || userId.startsWith('local_')) {
            return;
        }

        try {
            const settingsRef = doc(db, 'settings', userId);
            const settingsSnap = await getDoc(settingsRef);
            const data = settingsSnap.exists() ? settingsSnap.data() : null;
            savedSettings.current = data ? settingsText(data) : '';

            if (!data || hadSettings.current) {
                saveSettingsRef.current();
                return;
            }
            hadSettings.current = true;

            setShowOrchestratorLogs(data.showLogs ?? false);

            // UPDATED: Load showMatchTraceLogs, fallback to old key if missing, default to FALSE
            setShowMatchTraceLogs(data.showMatchTraceLogs ?? data.showFailedIngredientsLogs ?? false);

            setShowMacroDebugLog(data.showMacroDebugLog ?? false);
            setShowProductMatchTrace(data.showProductMatchTrace ?? false);

            setAi(aiFromAccount(data));

            // Load measurement units from settings if available
            if (data.measurementUnits) {
                setFormData(prev => ({ ...prev, measurementUnits: data.measurementUnits }));
            }

            console.log("[SETTINGS] Settings loaded successfully");
        } catch (error) {
            console.error("[SETTINGS] Error loading settings:", error);
        }
    }, [userId, db, isAuthReady, setFormData]);

    const handleSaveProfile = useCallback(async (silent = false) => {
        if (!isAuthReady || !userId || !db || userId.startsWith('local_')) {
            if (!silent) {
                showToast('Please sign in to save your profile', 'warning');
            }
            return;
        }

        try {
            const profile = profileOf(formData, nutritionalTargets);
            await setDoc(doc(db, 'profile', userId), { ...profile, lastUpdated: new Date().toISOString() });
            savedProfile.current = JSON.stringify(profile);
            
            console.log("[PROFILE] Profile saved successfully");
            if (!silent) {
                showToast('Profile saved successfully!', 'success');
            }
            
        } catch (error) {
            console.error("[PROFILE] Error saving profile:", error);
            if (!silent) {
                showToast('Failed to save profile', 'error');
            }
            return;
        }
    }, [formData, nutritionalTargets, userId, db, isAuthReady, showToast]);

    // --- Auto-Save/Load Effects ---
    useEffect(() => { if (userId) keepNeeds(formData); }, [userId, formData.diet, formData.allergies, formData.avoid, formData.country, formData.postcode, formData.store]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        if (!userId || userId.startsWith('local_') || !isAuthReady) return;
        
        const timeoutId = setTimeout(() => {
            const isNew = savedProfile.current !== null && savedProfile.current !== JSON.stringify(profileOf(formData, nutritionalTargets));
            if (isNew) handleSaveProfile(true);
        }, 2000);
        
        return () => clearTimeout(timeoutId);
    }, [formData, nutritionalTargets, userId, isAuthReady, handleSaveProfile]);

    useEffect(() => {
        if (userId && !userId.startsWith('local_') && isAuthReady) {
            handleSaveSettings();
        }
    }, [showOrchestratorLogs, showMatchTraceLogs, showMacroDebugLog, showProductMatchTrace, userId, isAuthReady, handleSaveSettings, formData.measurementUnits]);

    useEffect(() => {
        if (!userId || userId.startsWith('local_') || !isAuthReady || !db) return undefined;
        savedProfile.current = null;
        savedSettings.current = null;

        // Keeps trying when there's no answer, since nothing is saved until both are known
        let isOver = false, timer = null;
        const load = async (pause) => {
            await Promise.all([savedProfile.current === null && handleLoadProfile(true), savedSettings.current === null && handleLoadSettings()]);
            if (!isOver && (savedProfile.current === null || savedSettings.current === null)) timer = setTimeout(() => load(Math.min(pause * 2, 60000)), pause);
        };
        load(3000);
        return () => { isOver = true; clearTimeout(timer); };
    }, [userId, isAuthReady, db, handleLoadProfile, handleLoadSettings]);

    // Another account, or none: nothing of the last one stays on screen
    const lastUser = useRef(userId);
    const clearScreen = useCallback(() => {
        setMealPlan([]);
        setResults({});
        setUniqueIngredients([]);
        setBudget(null);
        setAbout(null);
        setTotalCost(0);
        setEatenMeals({});
        setSelectedDay(1);
        setSelectedMeal(null);
        setShowSuccessModal(false);
    }, []);
    useEffect(() => {
        if (lastUser.current && lastUser.current !== userId) {
            clearScreen();
            setToasts(withoutActions);
            setNotices([]);
        }
        lastUser.current = userId;
    }, [userId, clearScreen]);

    /**
     * Takes the plan and the answers off this device. The account isn't touched, so the answers are read from there again:
     * emptying the form instead would save an empty profile over the one in the account.
     */
    const clearPlansHere = planPersistence.clearDevice;
    const handleClearDevice = useCallback(async () => {
        isChanged.current = false;
        clearTimeout(logsTimer.current);
        logsTimer.current = null;
        clearPendingRun();
        clearScreen();
        setError(null);
        setDiagnosticLogs([]);
        setMatchTraces([]);
        setMacroDebug(null);
        planRef.current = { mealPlan: [], results: {}, uniqueIngredients: [] };
        await clearPlansHere();
        await handleLoadProfile(true);
        showToast('This device is cleared', 'success');
    }, [clearScreen, clearPlansHere, handleLoadProfile, showToast]);

    // --- App Feature Handlers ---
    const handleRefresh = useCallback(async () => {
      if (mealPlan.length > 0) {
        await new Promise(resolve => setTimeout(resolve, 1000));
        showToast('Data refreshed!', 'success');
      }
    }, [mealPlan, showToast]);
    

    const getResponseErrorDetails = useCallback(async (response) => {
        let errorMsg = `HTTP ${response.status}`;
        try {
            const clonedResponse = response.clone();
            try {
                const errorData = await clonedResponse.json();
                errorMsg = errorData.message || JSON.stringify(errorData);
            } catch (jsonErr) {
                errorMsg = await response.text() || `HTTP ${response.status} - Could not read body`;
            }
        } catch (e) {
            console.error('[ERROR] Could not read error response body:', e);
            errorMsg = `HTTP ${response.status} - Could not read response body`;
        }
        return errorMsg;
    }, []);

    const pollForCompletedPlan = useCallback(async (runId) => {
        if (!runId) return null;

        const MAX_POLLS = 200;
        const POLL_INTERVAL_MS = 3000;
        const MAX_MISSES = 5;

        setGenerationStatus('Connection lost — checking for completed plan…');
        setGenerationStepKey('reconnecting');

        let failure = null;
        let misses = 0; // answers in a row without news of this plan: no record of it, or storage that can't be reached
        for (let i = 0; i < MAX_POLLS; i++) {
            try {
                const res = await fetch(`${PLAN_STATUS_API_URL}?runId=${encodeURIComponent(runId)}`);
                if (!res.ok) {
                    console.warn(`[POLL] Status endpoint returned ${res.status}`);
                    if (++misses >= MAX_MISSES) return null;
                    await new Promise(r => setTimeout(r, POLL_INTERVAL_MS));
                    continue;
                }
                const data = await res.json();

                if (data.status === 'complete' && data.payload) {
                    return data.payload;
                }
                if (data.status === 'failed') {
                    failure = data.payload?.error || 'Plan generation failed on server';
                }
                misses = data.status === 'unknown' ? misses + 1 : 0;
            } catch (err) {
                console.warn(`[POLL] Poll attempt ${i + 1} error:`, err.message);
            }
            // Nothing is coming, so stop here instead of checking for ten minutes
            if (failure) throw new Error(failure);
            if (misses >= MAX_MISSES) return null;
            await new Promise(r => setTimeout(r, POLL_INTERVAL_MS));
        }
        return null;
    }, []);

    const handleGeneratePlan = useCallback(async (e) => {
        e.preventDefault();
        
        if (abortControllerRef.current) {
            console.log('[GENERATE] Aborting previous request.');
            abortControllerRef.current.abort();
        }
        clearPendingRun();
        abortControllerRef.current = new AbortController();
        currentRunIdRef.current = null;
        const signal = abortControllerRef.current.signal;
        const recent = withPlan(keptRecent(), { mealPlan, about }); // the plan on screen makes room for one with other dishes
        keepRecent(recent);

        setLoading(true);
        setError(null);
        setDiagnosticLogs([]);
        setLabelState({});
        if (nutritionalTargets.calories === 0) {
            setNutritionalTargets({ calories: 0, protein: 0, fat: 0, carbs: 0 });
        }
        setResults({});
        setUniqueIngredients([]);
        setBudget(null);
        setAbout(null);
        setMealPlan([]);
        setTotalCost(0);
        setEatenMeals({});
        
        // UPDATED: Reset matchTraces instead of failedIngredientsHistory
        setMatchTraces([]);
        
        setPrep(EMPTY_PREP);
        setGenerationStepKey('targets');
        setMacroDebug(null);

        let targets;

        try {
            const targetsResponse = await fetch(ORCHESTRATOR_TARGETS_API_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(formData),
                signal: signal,
            });

            if (!targetsResponse.ok) {
                const errorMsg = await getResponseErrorDetails(targetsResponse);
                throw new Error(`Failed to calculate targets: ${errorMsg}`);
            }

            const targetsData = await targetsResponse.json();
            targets = targetsData.nutritionalTargets;
            setNutritionalTargets(targets);
            setDiagnosticLogs(prev => [...prev, ...(targetsData.logs || [])]);
            
        } catch (err) {
            if (err.name === 'AbortError') {
                console.log('[GENERATE] Targets request aborted.');
                setLoading(false);
                return;
            }
            console.error("Plan generation failed critically at Targets:", err);
            setError(`Critical failure: ${err.message}`);
            setGenerationStepKey('error');
            setLoading(false);
            setDiagnosticLogs(prev => [...prev, {
                timestamp: new Date().toISOString(), level: 'CRITICAL', tag: 'FRONTEND', message: `Critical failure: ${err.message}`
            }]);
            return;
        }

        setGenerationStatus("Generating full plan...");
            
            try {
                const planResponse = await fetch(ORCHESTRATOR_FULL_PLAN_API_URL, {
                    method: 'POST',
                    headers: { 
                        'Content-Type': 'application/json',
                        'Accept': 'text/event-stream' 
                    },
                    body: JSON.stringify({
                        formData,
                        nutritionalTargets: targets,
                        preferredModel: selectedModel, thinking,
                        recent
                    }),
                    signal: signal,
                });

                if (!planResponse.ok) {
                    const errorMsg = await getResponseErrorDetails(planResponse);
                    throw new Error(`Full plan request failed (${planResponse.status}): ${errorMsg}`);
                }

                const headerRunId = planResponse.headers.get('X-Cheffy-Run-Id');
                if (headerRunId) {
                    currentRunIdRef.current = headerRunId;
                    cacheRunId(headerRunId, 'generating');
                    console.log('[GENERATE] Got run_id from header:', headerRunId);
                }
                
                const reader = planResponse.body.getReader();
                const decoder = new TextDecoder();
                let buffer = '';
                let planComplete = false;

                while (true) {
                    const { value, done } = await reader.read();
                    if (done) {
                        if (!planComplete) {
                            console.error("Stream ended unexpectedly before 'plan:complete' event.");
                            throw Object.assign(new Error('The connection closed before your plan was ready.'), { interrupted: true });
                        }
                        break;
                    }
                    
                    const { events, newBuffer } = processSseChunk(value, buffer, decoder);
                    buffer = newBuffer;

                    for (const event of events) {
                        const eventData = event.data;

                        if (PREP_EVENTS.includes(event.eventType)) {
                            setPrep(prev => applyPrepEvent(prev, event.eventType, eventData));
                            continue;
                        }
                        
                        switch (event.eventType) {
                            case 'log_message':
                                setDiagnosticLogs(prev => [...prev, eventData]);
                                break;
                            
                            case 'plan:start':
                                if (eventData.run_id) {
                                    currentRunIdRef.current = eventData.run_id;
                                    cacheRunId(eventData.run_id, 'generating');
                                }
                                break;
                            
                            case 'phase:start':
                                const phaseMap = {
                                    'meals': 'planning',
                                    'market': 'market',
                                    'writer': 'recipes',
                                    'finalize': 'recipes'
                                };
                                const stepKey = phaseMap[eventData.name];
                                if (stepKey) {
                                    setGenerationStepKey(stepKey);
                                    if(eventData.description) setGenerationStatus(eventData.description);
                                }
                                break;
                            
                            case 'ingredient:found':
                                setResults(prev => ({
                                    ...prev,
                                    [eventData.key]: eventData.data
                                }));
                                break;
                                
                            // UPDATED: Handle new match_trace event with NEW toggle check
                            case 'ingredient:match_trace':
                                // Check the new toggle ref to control collection
                                if (eventData.trace && showProductMatchTraceRef.current) {
                                    setMatchTraces(prev => [...prev, eventData.trace]);
                                }
                                break;

                            case 'ingredient:failed':
                                // Removed setFailedIngredientsHistory() call as that state is gone.
                                // We rely on match_trace for history now.
                                // Still updating results to show failure status in the UI lists.
                                setResults(prev => ({
                                    ...prev,
                                    [eventData.key]: {
                                        originalIngredient: eventData.key,
                                        normalizedKey: eventData.key,
                                        source: 'failed',
                                        error: eventData.reason,
                                        allProducts: [],
                                        currentSelectionURL: MOCK_PRODUCT_TEMPLATE.url
                                    }
                                }));
                                break;

                            case 'plan:complete':
                                planComplete = true;
                                clearPendingRun();
                                setMealPlan(eventData.mealPlan || []);
                                setResults(eventData.results || {});
                                setUniqueIngredients(eventData.uniqueIngredients || []);
                                setBudget(eventData.budget || null);
                                setAbout(eventData.about || null);
                                recalculateTotalCost(eventData.results || {});
                                
                                if (eventData.macroDebug) {
                                    setMacroDebug(eventData.macroDebug);
                                }
                                
                                setGenerationStepKey('complete');
                                setGenerationStatus('Plan generation complete!');
                                
                                setPlanStats([
                                  { label: 'Days', value: formData.days },
                                  { label: 'Meals', value: eventData.mealPlan?.length * (parseInt(formData.eatingOccasions) || 3) },
                                  { label: 'Items', value: eventData.uniqueIngredients?.length || 0 },
                                ]);
                                
                                setTimeout(() => {
                                  setShowSuccessModal(true);
                                }, 500);

                                // [FIX] Auto-save removed — plans save only when user clicks "Save Plan".
                                // cachePlan() below handles local persistence for refresh survival.
                                cachePlan({
                                    mealPlan: eventData.mealPlan || [],
                                    results: eventData.results || {},
                                    uniqueIngredients: eventData.uniqueIngredients || [],
                                    budget: eventData.budget || null,
                                    about: eventData.about || null,
                                    formData: formData,
                                    nutritionalTargets: nutritionalTargets
                                });
                                clearRunState();
                                break;

                            case 'error':
                                throw new Error(eventData.message || 'Unknown backend error');
                        }
                    }

                    if (planComplete) {
                        readToEnd(reader); // the server is only putting its copy away, so nothing waits for that
                        break;
                    }
                }
                
            } catch (err) {
                if (err.name === 'AbortError') {
                    console.log('[GENERATE] Batched request aborted.');
                    return;
                }

                let reason = err;
                const isStreamInterrupt = (
                    err.interrupted ||
                    err instanceof TypeError ||
                    /load failed|network|failed to fetch|aborted|readable/i.test(err.message)
                );

                if (isStreamInterrupt && currentRunIdRef.current) {
                    console.warn('[GENERATE] Stream interrupted, attempting recovery via polling...', err.message);
                    cacheRunId(currentRunIdRef.current, 'polling');
                    setDiagnosticLogs(prev => [...prev, {
                        timestamp: new Date().toISOString(), level: 'WARN', tag: 'FRONTEND',
                        message: `Stream interrupted: ${err.message}. Polling for server-side result…`
                    }]);

                    try {
                        const recovered = await pollForCompletedPlan(currentRunIdRef.current);
                        if (recovered) {
                            clearPendingRun();
                            setMealPlan(recovered.mealPlan || []);
                            setResults(recovered.results || {});
                            setUniqueIngredients(recovered.uniqueIngredients || []);
                            setBudget(recovered.budget || null);
                            setAbout(recovered.about || null);
                            recalculateTotalCost(recovered.results || {});
                            if (recovered.macroDebug) setMacroDebug(recovered.macroDebug);

                            setGenerationStepKey('complete');
                            setGenerationStatus('Plan recovered successfully!');
                            setError(null);

                            setPlanStats([
                                { label: 'Days', value: formData.days },
                                { label: 'Meals', value: recovered.mealPlan?.length * (parseInt(formData.eatingOccasions) || 3) },
                                { label: 'Items', value: recovered.uniqueIngredients?.length || 0 },
                            ]);

                            showToast('Plan recovered after connection interruption!', 'success');
                            
                            cachePlan({
                                mealPlan: recovered.mealPlan || [],
                                results: recovered.results || {},
                                uniqueIngredients: recovered.uniqueIngredients || [],
                                budget: recovered.budget || null,
                                about: recovered.about || null,
                                formData: formData,
                                nutritionalTargets: nutritionalTargets
                            });
                            clearRunState();
                            return;
                        }
                    } catch (pollErr) {
                        console.error('[GENERATE] Recovery polling failed:', pollErr);
                        reason = pollErr; // why the plan failed, rather than that the connection dropped
                    }
                }

                clearPendingRun();
                console.error("Batched plan generation failed critically:", reason);
                setError(`Critical failure: ${reason.message}`);
                setGenerationStepKey('error');
                clearRunState();
                setDiagnosticLogs(prev => [...prev, {
                    timestamp: new Date().toISOString(), level: 'CRITICAL', tag: 'FRONTEND',
                    message: `Critical failure: ${reason.message}`
                }]);
            } finally {
                 setTimeout(() => setLoading(false), 2000);
            }
        
    }, [formData, isLogOpen, mealPlan, about, recalculateTotalCost, selectedModel, thinking, showToast, nutritionalTargets, error, pollForCompletedPlan, getResponseErrorDetails]);

    planRef.current = { mealPlan, results, uniqueIngredients, budget, about };
    const { planChanged } = planPersistence;

    // Other products and more packs are still there when the app opens again
    useEffect(() => {
        if (!isChanged.current) return undefined;
        const timer = setTimeout(() => {
            isChanged.current = false;
            keepChanges({ mealPlan, results, uniqueIngredients, budget, about });
            planChanged({ mealPlan, results, uniqueIngredients, budget, about }); // a saved plan's changes go to the account too
        }, 300);
        return () => clearTimeout(timer);
    }, [mealPlan, results, uniqueIngredients, budget, about, planChanged]);

    // What they can't have, for the server. As text it shows whether a product was checked for it.
    const needs = useMemo(() => needsOf({ diet: formData.diet, allergies: formData.allergies, avoid: formData.avoid }), [formData.diet, formData.allergies, formData.avoid]);
    const needsText = needs ? JSON.stringify(needs) : '';

    /**
     * Looks up a product's nutrition label, and whether it's something they can have. Both are kept with the product, so a saved
     * plan has them too.
     * @returns {Promise<object|null|undefined>} Null when it has none, undefined when that isn't known
     */
    const handleReadLabel = useCallback(async (key, product) => {
        const food = planRef.current.results?.[key];
        if (!food || !product?.url || (product.label !== undefined && (!needs || product.checkedFor === needsText))) return product?.label;
        const say = (state) => setLabelState(prev => ({ ...prev, [product.url]: state }));
        say('reading');
        try {
            const question = {
                store: food.store || formData.store || '', product: String(product.product_id || product.url),
                name: product.name || '', size: product.size || '', food: food.originalIngredient || key
            };
            // An allergy doesn't belong in an address
            const response = await fetch(needs ? NUTRITION_API_URL : `${NUTRITION_API_URL}?${new URLSearchParams(question)}`, needs
                ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...question, needs }) } : undefined);
            if (!response.ok) throw new Error(`Nutrition API Error ${response.status}`);
            const { label, asked, facts, problem, traces, open } = await response.json();
            // Worked out from the plan as it is by now. When it's the product that was picked, its meals change with it.
            const { meals, ...plan } = withLabelRead(planRef.current, key, product.url, { label, asked, facts, ...(needs && { checked: { checkedFor: needsText, problem, traces, open } }) });
            planRef.current = { ...planRef.current, ...plan }; // another label can come in before this one is on the screen
            if (asked) isChanged.current = true;
            setResults(plan.results);
            if (meals > 0) {
                setMealPlan(plan.mealPlan);
                showToast(`Nutrition updated in ${meals === 1 ? '1 meal' : `${meals} meals`}`, 'success');
            }
            say(asked ? 'read' : 'off');
            return asked ? label : undefined;
        } catch (err) {
            console.error('Failed to read the label of', product.name, ':', err);
            say('failed');
            return undefined;
        }
    }, [formData.store, needs, needsText, showToast]);

    const handleSubstituteSelection = useCallback(async (key, newProduct) => {
        const before = planRef.current.results?.[key]?.currentSelectionURL;
        pickedRef.current[key] = newProduct.url;
        isChanged.current = true;
        markEdited();
        setResults(prev => {
            const { userQuantity, ...item } = prev[key];
            const previous = item.allProducts?.find(p => p?.url === item.currentSelectionURL);
            const updatedItem = { ...item, currentSelectionURL: newProduct.url };
            // 7 loose apples isn't 7 bags of them, so for another size the count is worked out again
            if (userQuantity && previous?.size === newProduct.size) updatedItem.userQuantity = userQuantity;
            const newResults = { ...prev, [key]: updatedItem };
            recalculateTotalCost(newResults); 
            return newResults;
        });

        // The meals with this food come to something else now, by the label of the new product. The portions stay the same.
        const label = await handleReadLabel(key, newProduct);
        const { mealPlan: meals, results: foods } = planRef.current;
        if (pickedRef.current[key] !== newProduct.url || !foods?.[key]) return; // another one was picked in the meantime
        const picked = {
            ...foods[key],
            currentSelectionURL: newProduct.url,
            allProducts: (foods[key].allProducts || []).map(p => (label !== undefined && p?.url === newProduct.url ? { ...p, label } : p))
        };
        const updated = withNewNutrition(meals, { ...foods, [key]: picked }, key);
        isChanged.current = true;
        if (updated.meals > 0) setMealPlan(updated.plan);

        const { problem, open = [] } = picked.allProducts.find(p => p?.url === newProduct.url) || {}, other = (picked.allProducts || []).find(p => p?.url === before && p.url !== newProduct.url);
        const undo = other && { label: 'Undo', run: () => latestPick.current(key, other) };
        if (needs && problem) showToast(`${newProduct.name} has ${problem.say} in it, and you've said you don't have that.`, 'error', 0, undo);
        else if (needs && open.length > 0) showToast(`Nothing shows that ${newProduct.name} is without ${open.join(' and ')}. Read the pack before you buy it.`, 'warning', 0, undo);
        else if (updated.meals > 0) showToast(`Nutrition updated in ${updated.meals === 1 ? '1 meal' : `${updated.meals} meals`}`, 'success');
    }, [recalculateTotalCost, handleReadLabel, needs, showToast]);
    const latestPick = useRef(handleSubstituteSelection); // for "Undo", which can be pressed much later
    latestPick.current = handleSubstituteSelection;

    // ── Swapping an ingredient: see helpers/swap.js ──
    /** Puts a plan with a swap in it, or without it again, on the screen. renamed: [{ dayNumber, from, to }], for the ticks */
    const showSwapped = useCallback((plan, renamed) => {
        isChanged.current = true;
        markEdited();
        planRef.current = plan;
        setMealPlan(plan.mealPlan);
        setResults(plan.results);
        setUniqueIngredients(plan.uniqueIngredients);
        setAbout(plan.about);
        recalculateTotalCost(plan.results);
        setEatenMeals(prev => {
            const next = { ...prev };
            for (const { dayNumber, from, to } of renamed.filter((one) => one.from !== one.to)) {
                const { [from]: eaten, ...day } = next[`day${dayNumber}`] || {};
                if (eaten !== undefined) next[`day${dayNumber}`] = { ...day, [to]: eaten };
            }
            return next;
        });
    }, [recalculateTotalCost]);

    const askSwap = useCallback(async (step, question, signal) => {
        let response;
        try {
            response = await fetch(`${SWAP_API_URL}${step}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(question), signal });
        } catch (error) {
            if (error.name === 'AbortError') throw error;
            throw new Error("Cheffy can't be reached. Check your connection and try again.");
        }
        const answer = await response.json().catch(() => null);
        if (!response.ok || !answer) throw new Error(answer?.message || "That didn't work. Please try again.");
        return answer;
    }, []);
    const aboutSwaps = useMemo(() => ({ store: formData.store, postcode: formData.postcode, pantry: formData.pantry, needs, preferredModel: selectedModel, thinking }), [formData.store, formData.postcode, formData.pantry, needs, selectedModel, thinking]);

    /** What can take a food's place in some of its meals. at: from placesOf(). wish: a food they'd like instead */
    const loadSwaps = useCallback((key, at, signal, wish) => askSwap('options', swapQuestion(planRef.current, key, at, { ...aboutSwaps, wish }), signal), [askSwap, aboutSwaps]);

    const putBackRef = useRef(null); // for "Undo", which can be pressed much later
    /** Makes a swap. Throws with the reason when it didn't work out, and then nothing has changed. */
    const makeSwap = useCallback(async (key, at, option) => {
        const made = await askSwap('make', swapMade(swapQuestion(planRef.current, key, at, aboutSwaps), option));
        const plan = planRef.current, now = placesOf(plan.mealPlan, key).filter(({ id }) => at.some((place) => place.id === id));
        // Another plan can be open by now, or one of these meals swapped
        if (now.length !== at.length || now.some(({ id, meal }) => meal.items !== at.find((place) => place.id === id).meal.items)) throw new Error('Your plan changed in the meantime, so nothing was swapped.');
        const next = withSwap(plan, { key, option, made, at: now }), swap = next.about.swaps.at(-1);
        showSwapped(next, now.map(({ id, dayNumber, meal }) => ({ dayNumber, from: meal.name, to: swap.meals.find((one) => one.id === id).name })));
        setSelectedMeal(prev => { const place = prev && now.find(({ meal }) => meal.items === prev.items); return place ? next.mealPlan[place.day].meals[place.index] : prev; });
        showToast(`${option.name.charAt(0).toUpperCase()}${option.name.slice(1)} instead of ${swap.from}${at.length > 1 ? ` in ${at.length} meals` : ''}`, 'success', 0, { label: 'Undo', run: () => putBackRef.current(swap.id) });
    }, [askSwap, aboutSwaps, showSwapped, showToast]);

    const handlePutBack = useCallback((id) => {
        const plan = planRef.current, swap = plan.about?.swaps?.find((one) => one.id === id), next = putBack(plan, id);
        if (next === plan || !swap) { showToast("That can't be put back anymore: one of its meals was changed again since.", 'warning', 6000); return; }
        showSwapped(next, swap.meals.map(({ dayNumber, name, before }) => ({ dayNumber, from: name, to: before.name })));
        setSelectedMeal(prev => { const place = prev && swap.meals.find(({ id: at }) => { const [d, m] = at.split('.').map(Number); return plan.mealPlan[d].meals[m].items === prev.items; }); if (!place) return prev; const [d, m] = place.id.split('.').map(Number); return next.mealPlan[d].meals[m]; });
        showToast(`${swap.from.charAt(0).toUpperCase()}${swap.from.slice(1)} is back`, 'success');
    }, [showSwapped, showToast]);
    putBackRef.current = handlePutBack;

    const handleQuantityChange = useCallback((key, newQuantity) => {
    isChanged.current = true;
    markEdited();
    setResults(prev => {
        if (!prev[key]) {
            console.error(`[handleQuantityChange] Error: Ingredient key "${key}" not found.`);
            return prev;
        }
        const safeQty = Math.max(1, newQuantity);
        const updatedItem = { ...prev[key], userQuantity: safeQty };
        const newResults = { ...prev, [key]: updatedItem };
        recalculateTotalCost(newResults); 
        return newResults;
    });
}, [recalculateTotalCost]); 

    // REPLACED: handleDownloadFailedLogs -> handleDownloadMatchTraceReport
    const handleDownloadMatchTraceReport = useCallback(() => {
        if (matchTraces.length === 0) return;
        
        let output = '';
        output += '═══════════════════════════════════════════════════════\n';
        output += '  PRODUCT MATCH TRACE REPORT\n';
        output += `  Generated: ${new Date().toISOString()}\n`;
        output += `  Total: ${matchTraces.length}\n`;
        output += `  Success: ${matchTraces.filter(t => t.outcome === 'success').length}\n`;
        output += `  Failed: ${matchTraces.filter(t => t.outcome === 'failed').length}\n`;
        output += '═══════════════════════════════════════════════════════\n\n';
        
        for (const trace of matchTraces) {
            const icon = trace.outcome === 'success' ? '[OK]' : trace.outcome === 'failed' ? '[FAIL]' : '[ERR]';
            output += `${icon} ${trace.ingredient}\n`;
            output += '-'.repeat(55) + '\n';
            output += `  Queries: T="${trace.queries.tight || 'N/A'}" N="${trace.queries.normal || 'N/A'}" W="${trace.queries.wide || 'N/A'}"\n`;
            output += `  Required: [${trace.validationRules.requiredWords.join(', ')}]\n`;
            output += `  Negative: [${trace.validationRules.negativeKeywords.join(', ')}]\n`;
            output += `  Categories: [${trace.validationRules.allowedCategories.join(', ')}]\n`;
            
            for (const attempt of trace.attempts) {
                output += `\n  [${attempt.status}] ${attempt.queryType.toUpperCase()} → "${attempt.queryString}"\n`;
                output += `    Raw: ${attempt.rawCount} | Pass: ${attempt.passCount} | Best: ${attempt.bestScore}\n`;
                
                for (const raw of attempt.rawResults) {
                    output += `      • "${raw.name}" ($${raw.price || '?'})\n`;
                }
                for (const scored of attempt.scoredResults) {
                    output += `      ★ "${scored.name}" score=${scored.score}\n`;
                }
                for (const rej of attempt.rejections) {
                    output += `      ✗ "${rej.name}" → ${rej.reason}\n`;
                }
            }
            
            if (trace.selection) {
                output += `\n  ► SELECTED: "${trace.selection.productName}" score=${trace.selection.score || 'N/A'} via ${trace.selection.viaQueryType}\n`;
            } else if (trace.outcome === 'failed') {
                output += `\n  ► FAILED: ${trace.failureReason || 'No match'}\n`;
            }
            output += `  Duration: ${trace.durationMs}ms\n\n`;
        }
        
        const blob = new Blob([output], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        link.download = `cheffy_match_trace_${timestamp}.txt`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    }, [matchTraces]);

    const handleDownloadLogs = useCallback(() => {
        if (!diagnosticLogs || diagnosticLogs.length === 0) return;
        let logContent = "Cheffy Orchestrator Logs\n=========================\n\n";
        diagnosticLogs.forEach(log => {
            if (log && typeof log === 'object' && log.timestamp) {
                const time = new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3 });
                logContent += `${time} [${log.level || 'N/A'}] [${log.tag || 'N/A'}] ${log.message || ''}\n`;
                if (log.data) {
                    try {
                        logContent += `  Data: ${JSON.stringify(log.data, null, 2)}\n`;
                    } catch (e) {
                        logContent += `  Data: [Could not serialize: ${e.message}]\n`;
                    }
                }
                logContent += "\n";
            } else {
                 logContent += `[Invalid Log Entry: ${JSON.stringify(log)}]\n\n`;
            }
        });
        const blob = new Blob([logContent], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        link.download = `cheffy_orchestrator_logs_${timestamp}.txt`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    }, [diagnosticLogs]); 

    const handleDownloadMacroDebugLogs = useCallback(() => {
      if (!macroDebug || Object.keys(macroDebug).length === 0) return;
      const logContent = JSON.stringify(macroDebug, null, 2);
      const blob = new Blob([logContent], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      link.download = `cheffy_macro_debug_${timestamp}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }, [macroDebug]);

    const handleSignUp = useCallback(async ({ name, email, password }) => {
        try {
            console.log("[AUTH] Starting sign up process...");
            
            if (!auth) {
                throw new Error("Firebase not initialized");
            }

            const userCredential = await createUserWithEmailAndPassword(auth, email, password);
            const user = userCredential.user;
            
            console.log("[AUTH] User created:", user.uid);

            if (name) {
                await updateProfile(user, { displayName: name });
            }

            const trialStartDate = new Date();
            const trialEndDate = new Date();
            trialEndDate.setDate(trialEndDate.getDate() + 7);

            if (db) {
                await setDoc(doc(db, 'users', user.uid), {
                    name: name || '',
                    email: email,
                    createdAt: trialStartDate.toISOString(),
                    trialStartDate: trialStartDate.toISOString(),
                    trialEndDate: trialEndDate.toISOString(),
                    accountStatus: 'trial',
                    appId: appId,
                    profileSetupComplete: false
                });
                console.log("[AUTH] User profile saved to Firestore");
            }
            
            showToast(`Welcome ${name}! Your 7-day trial has started.`, 'success');
            
        } catch (error) {
            console.error("[AUTH] Sign up error:", error);
            const message = authMessage(error);
            // Signed in, but something after that failed. The form is gone by now, so say it here
            if (auth?.currentUser) showToast(message, 'error');
            throw new Error(message);
        }
    }, [auth, db, appId, showToast]);

    const handleSignIn = useCallback(async ({ email, password }) => {
        try {
            console.log("[AUTH] Starting sign in process...");
            
            if (!auth) {
                throw new Error("Firebase not initialized");
            }

            const userCredential = await signInWithEmailAndPassword(auth, email, password);
            const user = userCredential.user;
            
            console.log("[AUTH] User signed in:", user.uid);
            
            showToast('Welcome back!', 'success');
            
        } catch (error) {
            console.error("[AUTH] Sign in error:", error);
            throw new Error(authMessage(error));
        }
    }, [auth, showToast]);

    const handleSignOut = useCallback(async () => {
        try {
            if (auth) {
                await auth.signOut();
                console.log("[FIREBASE] User signed out");
            }
            
            setMealPlan([]);
            
            setFormData(STANDARD);
            setNutritionalTargets({ calories: 0, protein: 0, fat: 0, carbs: 0 });
            
            showToast('Signed out successfully', 'success');
        } catch (error) {
            console.error("[FIREBASE] Sign out error:", error);
            showToast('Error signing out', 'error');
        }
    }, [auth, showToast, setFormData, setNutritionalTargets]);

    const onToggleMealEaten = useCallback((day, mealName) => {
        setEatenMeals(prev => {
            const dayKey = `day${day}`;
            const dayMeals = { ...(prev[dayKey] || {}) };
            dayMeals[mealName] = !dayMeals[mealName];
            return { ...prev, [dayKey]: dayMeals };
        });
    }, []); 

    // --- Computed Values ---
    const categorizedResults = useMemo(() => {
        const groups = {};
        Object.entries(results || {}).forEach(([normalizedKey, item]) => {
            if (item && item.originalIngredient) {
                const category = item.category || 'Uncategorized';
                if (!groups[category]) groups[category] = [];
                 if (!groups[category].some(existing => existing.originalIngredient === item.originalIngredient)) {
                      groups[category].push({ normalizedKey: normalizedKey, ingredient: item.originalIngredient, ...item });
                 }
            }
        });
        const sortedCategories = Object.keys(groups).sort();
        const sortedGroups = {};
        for (const category of sortedCategories) {
            sortedGroups[category] = groups[category];
        }
        return sortedGroups;
    }, [results]); 

    const hasInvalidMeals = useMemo(() => {
        if (!mealPlan || mealPlan.length === 0) return false;
        return mealPlan.some(dayPlan =>
            !dayPlan || !Array.isArray(dayPlan.meals) || dayPlan.meals.some(meal =>
                !meal || typeof meal.subtotal_kcal !== 'number' || meal.subtotal_kcal <= 0
            )
        );
    }, [mealPlan]); 

    const latestLog = diagnosticLogs.length > 0 ? diagnosticLogs[diagnosticLogs.length - 1] : null;

    // --- Return all handlers and computed values ---
    return {
        // State
        results,
        uniqueIngredients,
        budget,
        about,
        mealPlan,
        totalCost,
        loading,
        error,
        eatenMeals,
        selectedDay,
        diagnosticLogs,
        labelState,
        logHeight,
        isLogOpen,
        // REPLACED: failedIngredientsHistory -> matchTraces
        matchTraces,
        statusMessage,
        showOrchestratorLogs,
        // REPLACED: showFailedIngredientsLogs -> showMatchTraceLogs
        showMatchTraceLogs,
        // NEW: showProductMatchTrace
        showProductMatchTrace,
        generationStepKey,
        generationStatus,
        prep,
        selectedMeal,
        selectedModel,
        thinking,
        toasts,
        notices,
        noticesSeenAt,
        markNoticesSeen,
        showSuccessModal,
        planStats,
        macroDebug, 
        showMacroDebugLog,
        categorizedResults,
        hasInvalidMeals,
        latestLog,
        
        // Setters
        setSelectedDay,
        setLogHeight,
        setIsLogOpen,
        setShowOrchestratorLogs,
        // REPLACED: setShowFailedIngredientsLogs -> setShowMatchTraceLogs
        setShowMatchTraceLogs,
        // NEW: setShowProductMatchTrace
        setShowProductMatchTrace,
        setShowMacroDebugLog,
        setSelectedMeal,
        setSelectedModel,
        setThinking,
        setShowSuccessModal,

        // Handlers
        showToast,
        removeToast,
        handleLoadProfile,
        handleSaveProfile,
        handleLoadSettings,
        handleSaveSettings,
        handleRefresh,
        handleClearDevice,
        handleGeneratePlan,
        handleReadLabel,
        handleSubstituteSelection,
        handleQuantityChange,
        loadSwaps,
        makeSwap,
        handlePutBack,
        // REPLACED: handleDownloadFailedLogs -> handleDownloadMatchTraceReport
        handleDownloadMatchTraceReport,
        handleDownloadLogs,
        handleDownloadMacroDebugLogs,
        handleSignUp,
        handleSignIn,
        handleSignOut,
        onToggleMealEaten,
        
        // Plan persistence additions
        savedPlans: planPersistence.savedPlans,
        plansState: planPersistence.plansState,
        finishSaving: planPersistence.finishSaving,
        activePlanId: planPersistence.activePlanId,
        handleSavePlan: planPersistence.savePlan,
        handleLoadPlan: planPersistence.loadPlan,
        handleDeletePlan: planPersistence.deletePlan,
        handleRenamePlan: planPersistence.renamePlan,
        savingPlan: planPersistence.savingPlan,
        loadingPlan: planPersistence.loadingPlan,
        handleListPlans: planPersistence.listPlans,
        handleSetActivePlan: planPersistence.setActivePlan,
    };
};

export default useAppLogic;

