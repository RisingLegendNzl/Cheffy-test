// web/src/components/wizard/PlanSetupWizard.jsx
import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';

// Wizard internals
import { WIZARD_STEPS } from './wizardSteps';
import { STEP_VALIDATORS, isStepValid } from './wizardValidation';
import { Icon, Snap, Tape } from '../../prep/pieces';

// Step content components
import PersonalInfoStep from './PersonalInfoStep';
import FitnessGoalsStep from './FitnessGoalsStep';
import FoodNeedsStep from './FoodNeedsStep';
import MealPreferencesStep from './MealPreferencesStep';
import MealInspirationStep from './MealInspirationStep';
import ReviewStep from './ReviewStep';
import { Button } from '../../prep/Button';

/**
 * PlanSetupWizard
 *
 * Multi-step form wizard that replaces the old inline <form> in MainApp.
 * Owns step navigation and validation state; all form data lives in the parent.
 */
const PlanSetupWizard = ({
  // Form data (owned by App.jsx)
  formData,
  measurementUnits,
  onChange,
  onSliderChange,
  onSubmit,

  // Auth & loading states
  loading,
  isAuthReady,
  userId,
  firebaseConfig,
  firebaseInitializationError,

  // Mobile
  onClose,
  isMobile,
}) => {
  // --- Internal wizard state ---
  const [currentStep, setCurrentStep] = useState(0);
  const [errors, setErrors] = useState({});
  const [slideDirection, setSlideDirection] = useState('right');
  const [isAnimating, setIsAnimating] = useState(false);
  const rootRef = useRef(null);

  // Each step starts at its top, not where the last one was scrolled to
  useEffect(() => {
    const root = rootRef.current;
    if (root && root.getBoundingClientRect().top < 90) root.scrollIntoView({ block: 'start' });
  }, [currentStep]);

  const stepConfig = WIZARD_STEPS[currentStep];
  const isLastStep = currentStep === WIZARD_STEPS.length - 1;
  const isFirstStep = currentStep === 0;

  // Can the user proceed? (validation check without setting errors)
  const canProceed = useMemo(
    () => isStepValid(stepConfig.id, formData),
    [stepConfig.id, formData]
  );

  // --- Error-clearing onChange wrapper ---
  const handleFieldChange = useCallback(
    (e) => {
      onChange(e);
      const fieldName = e.target.name;
      if (errors[fieldName]) {
        setErrors((prev) => {
          const next = { ...prev };
          delete next[fieldName];
          return next;
        });
      }
    },
    [onChange, errors]
  );

  // --- Step navigation ---
  const goForward = useCallback(() => {
    if (isAnimating) return;
    const validator = STEP_VALIDATORS[stepConfig.id];
    if (validator) {
      const stepErrors = validator(formData);
      if (Object.keys(stepErrors).length > 0) {
        setErrors(stepErrors);
        return;
      }
    }

    setSlideDirection('right');
    setIsAnimating(true);
    setTimeout(() => {
      setCurrentStep((s) => s + 1);
      setErrors({});
      setTimeout(() => setIsAnimating(false), 50);
    }, 200);
  }, [isAnimating, stepConfig.id, formData]);

  const goBack = useCallback(() => {
    if (isAnimating || isFirstStep) return;
    setSlideDirection('left');
    setIsAnimating(true);
    setTimeout(() => {
      setCurrentStep((s) => s - 1);
      setErrors({});
      setTimeout(() => setIsAnimating(false), 50);
    }, 200);
  }, [isAnimating, isFirstStep]);

  const canReachStep = useCallback(
    (targetIndex) => {
      if (targetIndex < currentStep) return true;
      if (targetIndex === currentStep) return false;
      for (let i = 0; i < targetIndex; i++) {
        const stepId = WIZARD_STEPS[i].id;
        if (!isStepValid(stepId, formData)) return false;
      }
      return true;
    },
    [currentStep, formData]
  );

  const goToStep = useCallback(
    (targetIndex) => {
      if (isAnimating) return;
      if (targetIndex === currentStep) return;
      if (!canReachStep(targetIndex)) return;
      const direction = targetIndex > currentStep ? 'right' : 'left';
      setSlideDirection(direction);
      setIsAnimating(true);
      setTimeout(() => {
        setCurrentStep(targetIndex);
        setErrors({});
        setTimeout(() => setIsAnimating(false), 50);
      }, 200);
    },
    [isAnimating, currentStep, canReachStep]
  );

  // --- Form submission (only on last step) ---
  const handleFormSubmit = useCallback(
    (e) => {
      e.preventDefault();
      if (isLastStep) {
        onSubmit(e);
      } else {
        goForward();
      }
    },
    [isLastStep, onSubmit, goForward]
  );

  // --- Animation class ---
  const getAnimationClass = () => {
    if (isAnimating) return 'animate-wizardSlideOut';
    return slideDirection === 'right'
      ? 'animate-wizardSlideInRight'
      : 'animate-wizardSlideInLeft';
  };

  // --- Step content renderer ---
  const renderStepContent = () => {
    switch (stepConfig.id) {
      case 'personal':
        return (
          <PersonalInfoStep
            formData={formData}
            onChange={handleFieldChange}
            errors={errors}
            measurementUnits={measurementUnits}
          />
        );
      case 'goals':
        return (
          <FitnessGoalsStep
            formData={formData}
            onChange={handleFieldChange}
            errors={errors}
          />
        );
      case 'needs':
        return <FoodNeedsStep formData={formData} onChange={handleFieldChange} />;
      case 'preferences':
        return (
          <MealPreferencesStep formData={formData} onChange={handleFieldChange} errors={STEP_VALIDATORS.preferences(formData)} />
        );
      case 'inspiration':
        return (
          <MealInspirationStep formData={formData} onChange={handleFieldChange} onSetNeeds={() => goToStep(WIZARD_STEPS.findIndex(({ id }) => id === 'needs'))} onSetFocus={() => goToStep(WIZARD_STEPS.findIndex(({ id }) => id === 'preferences'))} />
        );
      case 'review':
        return <ReviewStep formData={formData} measurementUnits={measurementUnits} />;
      default:
        return null;
    }
  };

  const blocked = loading || !isAuthReady || !firebaseConfig;

  return (
    <div ref={rootRef} className="ps-setup">
      <div className="ps-row">
        <h2 style={{ margin: 0 }}><Tape size={22} turn={-1.4}>Plan setup</Tape></h2>
        {onClose && <Snap icon="close" label="Close plan setup" size={20} className="ps-phone" onClick={onClose} />}
      </div>

      <ol className="ps-setup-steps">
        {WIZARD_STEPS.map((step, i) => {
          const isComplete = i < currentStep, isActive = i === currentStep;
          return (
            <li key={step.id} className={isComplete ? 'is-done' : isActive ? 'is-now' : ''}>
              <button
                type="button"
                className="ps-setup-step"
                disabled={!isActive && !canReachStep(i)}
                aria-current={isActive ? 'step' : undefined}
                aria-label={`Step ${i + 1}: ${step.title}${isComplete ? ', done' : ''}`}
                onClick={() => goToStep(i)}
              >
                {isComplete ? <Icon name="check" size={20} strokeWidth={3.6} /> : i + 1}
              </button>
            </li>
          );
        })}
      </ol>

      <form onSubmit={handleFormSubmit} className="ps-card ps-setup-card">
        <div className={getAnimationClass()}>
          <div className="ps-setup-head">
            <h3 className="ps-title" style={{ fontSize: 24 }}>{stepConfig.title}</h3>
            <p>{stepConfig.subtitle}</p>
          </div>
          {renderStepContent()}
        </div>

        <div className="ps-setup-foot">
          {!isFirstStep && <button type="button" className="ps-btn is-plain" onClick={goBack} disabled={isAnimating}>Back</button>}
          {isLastStep ? (
            <Button type="submit" className="is-red" disabled={blocked} busy={loading} busyLabel="Making your plan…">Generate Plan</Button>
          ) : (
            <button type="button" className="ps-btn" onClick={goForward} disabled={!canProceed || isAnimating}>Continue<Icon name="go" size={18} strokeWidth={2.8} /></button>
          )}
        </div>

        {(!isAuthReady || !firebaseConfig) && isLastStep && (
          <p className="ps-field-error" role="alert" style={{ textAlign: 'center' }}>{firebaseInitializationError || 'Connecting to your account…'}</p>
        )}
      </form>
    </div>
  );
};

export default PlanSetupWizard;
