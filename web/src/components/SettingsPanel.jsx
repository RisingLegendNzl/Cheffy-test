// web/src/components/SettingsPanel.jsx
import React from 'react';
import { Trash2 } from 'lucide-react';
import { APP_CONFIG } from '../constants';
import { useTheme } from '../contexts/ThemeContext';
import { OptionCard, Segment } from '../prep/form';
import { Sheet } from '../prep/Sheet';
import ShopConnections from './ShopConnections';
import { Button, useAction } from '../prep/Button';
import { clearQuestion, isEditedHere } from '../services/localPlanCache';
import { AI_MODELS, REASONING, USUAL_MODEL, modelOf } from '../helpers/aiModels';

const SettingsPanel = ({
  isOpen,
  onClose,
  onClearDevice,
  hasUnsavedPlan = false,
  isMakingPlan = false,
  country, // its stores
  // Measurement units
  measurementUnits = 'metric',
  onMeasurementUnitsChange,
  // Logs
  showOrchestratorLogs = false,
  onToggleOrchestratorLogs,
  showMacroDebugLog = false,
  onToggleMacroDebugLog = () => {},
  showProductMatchTrace = false,
  onToggleProductMatchTrace = () => {},
  // AI Model
  selectedModel = USUAL_MODEL,
  onModelChange = () => {},
  thinking,
  onThinkingChange = () => {},
}) => {
  const { theme, setTheme } = useTheme();
  const picked = modelOf(selectedModel) || modelOf(USUAL_MODEL), level = thinking || picked.preset;
  const clear = useAction(async () => {
    await onClearDevice?.();
    onClose();
  });

  if (!isOpen) return null;

  const handleClear = () => {
    if (window.confirm(clearQuestion({ isSaved: !hasUnsavedPlan, isEdited: isEditedHere() }))) clear.run();
  };

  const logs = [
    { label: 'Orchestrator logs', value: showOrchestratorLogs, toggle: onToggleOrchestratorLogs },
    { label: 'Product match trace', value: showProductMatchTrace, toggle: onToggleProductMatchTrace },
    { label: 'Macro debug log', value: showMacroDebugLog, toggle: onToggleMacroDebugLog },
  ];

  return (
    <Sheet label="Settings" onClose={onClose} title={<h2 className="ps-sheet-title">Settings</h2>}>
      <div className="ps-form" style={{ gap: 26 }}>
        <section>
          <h3 className="ps-legend">Appearance</h3>
          <Segment label="Appearance" options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} value={theme} onChange={setTheme} />
        </section>

        <section>
          <h3 className="ps-legend">Units</h3>
          <Segment
            label="Units"
            options={[{ value: 'metric', label: 'Metric (kg, cm)' }, { value: 'imperial', label: 'Imperial (lb, ft)' }]}
            value={measurementUnits}
            onChange={(units) => onMeasurementUnitsChange?.(units)}
          />
        </section>

        <section>
          <h3 className="ps-legend">AI model</h3>
          <div className="ps-options" role="radiogroup" aria-label="AI model">
            {AI_MODELS.map((model) => (
              <OptionCard
                key={model.value}
                label={model.label}
                badge={model.tier}
                description={model.description}
                selected={selectedModel === model.value}
                onClick={() => onModelChange(model.value)}
              />
            ))}
          </div>
          <h4 className="ps-legend" style={{ margin: '22px 0 8px' }}>Reasoning level for {picked.name}</h4>
          <div className="ps-options" role="radiogroup" aria-label={`Reasoning level for ${picked.name}`}>
            {REASONING.map(({ value, label, description }) => (
              <OptionCard
                key={value}
                label={label}
                badge={value === picked.preset ? `${picked.name}'s default` : null}
                description={description}
                selected={level === value}
                onClick={() => onThinkingChange(value)}
              />
            ))}
          </div>
          <p className="ps-field-hint">A higher level takes longer and uses more of your OpenAI credit. Extra High can take up to five minutes for a plan.</p>
        </section>

        <ShopConnections country={country} />

        <section>
          <h3 className="ps-legend">Developer logs</h3>
          <div className="ps-card ps-facts">
            {logs.map(({ label, value, toggle }) => (
              <button key={label} type="button" role="switch" aria-checked={Boolean(value)} className="ps-fact ps-switch-row" onClick={() => toggle?.(!value)}>
                <span>{label}</span>
                <span className="ps-switch" />
              </button>
            ))}
          </div>
        </section>

        <section>
          <h3 className="ps-legend">This device</h3>
          <p className="ps-field-hint" style={{ marginTop: 0 }}>{isMakingPlan ? "Your plan is still being made. You can clear this device when it's ready." : 'Takes the plan and your answers off this device. Saved plans and your profile stay in your account.'}</p>
          <Button className="is-danger is-wide" onClick={handleClear} disabled={isMakingPlan} busy={clear.busy} busyLabel="Clearing…"><Trash2 size={18} />Clear this device</Button>
        </section>

        <p className="ps-menu-version">Cheffy {APP_CONFIG.version}</p>
      </div>
    </Sheet>
  );
};

export default SettingsPanel;
