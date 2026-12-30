// web/src/components/wizard/PersonalInfoStep.jsx
// All values are stored as metric (cm, kg) in formData, whichever units are shown.
import React, { useEffect, useState } from 'react';
import { Field, Segment } from '../../prep/form';
import { COUNTRIES } from '../../helpers/countries';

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

// ═════════════════════════════════════════════════════════════════════════════
// PersonalInfoStep — "About You" wizard step
// ═════════════════════════════════════════════════════════════════════════════
const PersonalInfoStep = ({ formData, onChange, errors = {}, measurementUnits = 'metric' }) => {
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

  const weightText = shown('weight', weightUnit, weightUnit === 'lb' ? kgToLb : (kg) => kg);
  const heightText = shown('height', heightUnit, heightUnit === 'ft' ? cmToFtIn : (cm) => cm);

  const handleWeightChange = ({ target: { value } }) => enter('weight', weightUnit, value, weightUnit === 'lb' ? lbToKg(value) : value);
  const handleHeightChange = ({ target: { value } }) => enter('height', 'cm', value, value);
  const handleFtInChange = (change) => {
    const next = { ...heightText, ...change };
    enter('height', 'ft', next, ftInToCm(next.ft, next.inches));
  };

  return (
    <div className="ps-form">
      <Field label="Name" error={errors.name}>
        {(box) => <input {...box} type="text" name="name" value={formData.name || ''} onChange={onChange} placeholder="Enter your name" autoComplete="given-name" required />}
      </Field>

      <div>
        <p className="ps-legend">Country</p>
        <Segment
          label="Country"
          options={COUNTRIES.map(({ id, name }) => ({ value: id, label: name }))}
          value={formData.country}
          onChange={(value) => onChange({ target: { name: 'country', value } })}
        />
        <p className="ps-field-hint">Cheffy shops at stores there. You pick yours under Preferences.</p>
      </div>

      <div>
        <p className="ps-legend">Gender</p>
        <Segment
          label="Gender"
          options={[{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]}
          value={formData.gender}
          onChange={(value) => onChange({ target: { name: 'gender', value } })}
        />
        {errors.gender && <p className="ps-field-error" role="alert">{errors.gender}</p>}
      </div>

      <Field
        label="Weight"
        error={errors.weight}
        side={<Segment small label="Weight unit" options={[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]} value={weightUnit} onChange={setWeightUnit} />}
      >
        {(box) => <input {...box} type="number" inputMode="decimal" value={weightText} onChange={handleWeightChange} placeholder={weightUnit === 'kg' ? '75' : '165'} />}
      </Field>

      <Field
        label="Height"
        error={errors.height}
        side={<Segment small label="Height unit" options={[{ value: 'cm', label: 'cm' }, { value: 'ft', label: 'ft, in' }]} value={heightUnit} onChange={setHeightUnit} />}
      >
        {(box) => (heightUnit === 'cm' ? (
          <input {...box} type="number" inputMode="decimal" value={heightText} onChange={handleHeightChange} placeholder="180" />
        ) : (
          <div className="ps-pair">
            <input {...box} type="number" inputMode="numeric" value={heightText.ft} onChange={(e) => handleFtInChange({ ft: e.target.value })} placeholder="Feet" aria-label="Height, feet" />
            <input {...box} id={undefined} type="number" inputMode="numeric" value={heightText.inches} onChange={(e) => handleFtInChange({ inches: e.target.value })} placeholder="Inches" aria-label="Height, inches" />
          </div>
        ))}
      </Field>

      <Field label="Age" error={errors.age}>
        {(box) => <input {...box} type="number" inputMode="numeric" name="age" value={formData.age || ''} onChange={onChange} placeholder="30" />}
      </Field>

      <Field label="Body fat %" optional error={errors.bodyFat}>
        {(box) => <input {...box} type="number" inputMode="decimal" name="bodyFat" value={formData.bodyFat || ''} onChange={onChange} placeholder="18" />}
      </Field>
    </div>
  );
};

export default PersonalInfoStep;
