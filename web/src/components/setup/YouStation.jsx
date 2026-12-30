// web/src/components/setup/YouStation.jsx
// All values are stored as metric (cm, kg) in formData, whichever units are shown.
import React, { useEffect, useId, useState } from 'react';
import { Segment } from '../../prep/form';
import { Icon } from '../../prep/pieces';
import { TapeInput } from '../../prep/order';

// ── Conversion helpers ──────────────────────────────────────────────────────
const kgToLb = (kg) => {
  const val = parseFloat(kg);
  return isNaN(val) ? '' : (val * 2.20462).toFixed(1);
};
const lbToKg = (lb) => {
  const val = parseFloat(lb);
  return isNaN(val) ? '' : (val / 2.20462).toFixed(1);
};
const cmToFtIn = (cm) => {
  const val = parseFloat(cm);
  if (isNaN(val)) return { ft: '', inches: '' };
  const totalIn = Math.round(val / 2.54);
  return { ft: String(Math.floor(totalIn / 12)), inches: String(totalIn % 12) };
};
const ftInToCm = (ft, inches) => {
  const f = parseInt(ft || 0, 10);
  const i = parseInt(inches || 0, 10);
  if ((isNaN(f) && isNaN(i)) || !(ft || inches)) return '';
  return ((f * 12 + i) * 2.54).toFixed(1);
};

/** A window in the enamel with a number in it. other: the unit it can be changed to. `children` is given the props that tie the box to its label and error. */
const Window = ({ label, optional = false, error, unit, other, onUnit, children }) => {
  const id = useId();
  return (
    <div className={`ps-window ${error ? 'is-bad' : ''}`}>
      <label htmlFor={id}>{label}{optional && <span> (optional)</span>}</label>
      <div className="ps-window-pane">
        {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': error ? `${id}-note` : undefined })}
        {other ? <button type="button" className="ps-window-unit" aria-label={`In ${unit}. Change to ${other}`} onClick={onUnit}>{unit.split(' and ').at(-1)}<Icon name="swap" size={15} strokeWidth={2.6} /></button> : <span className="ps-window-unit" aria-hidden="true">{unit}</span>}
      </div>
      {error && <p id={`${id}-note`} role="alert">{error}</p>}
    </div>
  );
};

const YouStation = ({ formData, onChange, errors, measurementUnits }) => {
  const nameId = useId();
  // The units chosen in settings, which can load after this opens
  const [weightIn, heightIn] = measurementUnits === 'imperial' ? ['lb', 'ft'] : ['kg', 'cm'];
  const [weightUnit, setWeightUnit] = useState(weightIn);
  const [heightUnit, setHeightUnit] = useState(heightIn);
  useEffect(() => { setWeightUnit(weightIn); setHeightUnit(heightIn); }, [weightIn, heightIn]);

  // What was typed, and the kg or cm it came to. It's shown as typed for as long as that's the value and the unit.
  // After any other change, such as a saved profile that loads, the boxes follow formData.
  const [typed, setTyped] = useState({});
  const shown = (name, unit, fromMetric) => {
    const now = String(formData[name] ?? '');
    return typed[name]?.unit === unit && typed[name].metric === now ? typed[name].text : fromMetric(now);
  };
  const enter = (name, unit, text, metric) => {
    setTyped((prev) => ({ ...prev, [name]: { unit, text, metric } }));
    onChange({ target: { name, value: metric } });
  };

  const isLb = weightUnit === 'lb', isFeet = heightUnit === 'ft';
  const weightText = shown('weight', weightUnit, isLb ? kgToLb : (kg) => kg);
  const heightText = shown('height', heightUnit, isFeet ? cmToFtIn : (cm) => cm);
  const feet = (change) => {
    const next = { ...heightText, ...change };
    enter('height', 'ft', next, ftInToCm(next.ft, next.inches));
  };

  return (
    <div className="ps-form">
      <div className="ps-field">
        <div className="ps-field-top"><label htmlFor={nameId}>Name</label></div>
        <TapeInput id={nameId} name="name" value={formData.name || ''} onChange={onChange} placeholder="Your name" autoComplete="given-name" maxLength={60} aria-invalid={errors.name ? true : undefined} aria-describedby={errors.name ? `${nameId}-note` : undefined} />
        {errors.name && <p id={`${nameId}-note`} className="ps-field-error" role="alert">{errors.name}</p>}
      </div>

      <div className="ps-enamel ps-windows">
        <Window label="Weight" error={errors.weight} unit={weightUnit} other={isLb ? 'kg' : 'lb'} onUnit={() => setWeightUnit(isLb ? 'kg' : 'lb')}>
          {(box) => <input {...box} type="number" inputMode="decimal" step="any" value={weightText} onChange={({ target: { value } }) => enter('weight', weightUnit, value, isLb ? lbToKg(value) : value)} placeholder={isLb ? '165' : '75'} />}
        </Window>
        <Window label="Height" error={errors.height} unit={isFeet ? 'ft and in' : 'cm'} other={isFeet ? 'cm' : 'ft and in'} onUnit={() => setHeightUnit(isFeet ? 'cm' : 'ft')}>
          {(box) => (isFeet ? (
            <>
              <input {...box} type="number" inputMode="numeric" value={heightText.ft} onChange={(e) => feet({ ft: e.target.value })} placeholder="5" aria-label="Height, feet" /><span className="ps-window-ft" aria-hidden="true">ft</span>
              <input {...box} id={undefined} type="number" inputMode="numeric" value={heightText.inches} onChange={(e) => feet({ inches: e.target.value })} placeholder="11" aria-label="Height, inches" />
            </>
          ) : <input {...box} type="number" inputMode="decimal" step="any" value={heightText} onChange={({ target: { value } }) => enter('height', 'cm', value, value)} placeholder="180" />)}
        </Window>
        <Window label="Age" error={errors.age} unit="years">
          {(box) => <input {...box} type="number" inputMode="numeric" name="age" value={formData.age || ''} onChange={onChange} placeholder="30" />}
        </Window>
        <Window label="Body fat" optional error={errors.bodyFat} unit="%">
          {(box) => <input {...box} type="number" inputMode="decimal" step="any" name="bodyFat" value={formData.bodyFat || ''} onChange={onChange} placeholder="18" />}
        </Window>
      </div>

      <div>
        <p className="ps-legend">Gender</p>
        <Segment label="Gender" options={[{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]} value={formData.gender} onChange={(value) => onChange({ target: { name: 'gender', value } })} />
        {errors.gender && <p className="ps-field-error" role="alert">{errors.gender}</p>}
      </div>
    </div>
  );
};

export default YouStation;
