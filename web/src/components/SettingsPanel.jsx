// web/src/components/SettingsPanel.jsx
import React from 'react';
import { Trash2 } from 'lucide-react';
import { APP_CONFIG } from '../constants';
import { useTheme } from '../contexts/ThemeContext';
import { OptionCard, Segment } from '../prep/form';
import { Sheet } from '../prep/Sheet';
import ShopConnections from './ShopConnections';
import { Button, useAction } from '../prep/Button';

// --- AI Model definitions ---
const AI_MODELS = [
  {
    value: 'gpt-5.1',
    label: 'GPT-5.1',
    badge: 'Recommended',
    description: 'Best for full meal plan creativity and detailed recipes',
  },
  {
    value: 'gpt-4.1',
    label: 'GPT-4.1',
    badge: null,
    description: 'Good balance of speed and creativity',
  },
  {
    value: 'gpt-4.1-mini',
    label: 'GPT-4.1 Mini',
    badge: null,
    description: 'Faster generation with moderate detail',
  },
  {
    value: 'o4-mini',
    label: 'o4-mini',
    badge: 'Reasoning',
    description: 'Lightweight, quick responses for testing or small tasks',
  },
];

const SettingsPanel = ({
  isOpen,
  onClose,
  onClearDevice,
  hasUnsavedPlan = false,
  isMakingPlan = false,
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
  selectedModel = 'gpt-5.1',
  onModelChange = () => {},
}) => {
  const { theme, setTheme } = useTheme();
  const clear = useAction(async () => {
    await onClearDevice?.();
    onClose();
  });

  if (!isOpen) return null;

  const handleClear = () => {
    const lost = hasUnsavedPlan ? "The plan on screen isn't saved to your account, so it will be gone for good." : 'Your saved plans and profile stay in your account.';
    if (window.confirm(`Take the plan and your answers off this device? ${lost}`)) clear.run();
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
                badge={model.badge}
                description={model.description}
                selected={selectedModel === model.value}
                onClick={() => onModelChange(model.value)}
              />
            ))}
          </div>
        </section>

        <ShopConnections />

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
