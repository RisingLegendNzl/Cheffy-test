// web/src/components/wizard/PersonalInfoStep.jsx
// All values are stored as metric (cm, kg) in formData, whichever units are shown.
import React, { useState, useEffect, useCallback } from 'react';
import { Field, Segment } from '../../prep/form';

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
  const totalIn = val / 2.54;
  const ft = Math.floor(totalIn / 12);
  const inches = Math.round(totalIn % 12);
  return { ft: String(ft), inches: String(inches) };
};
const ftInToCm = (ft, inches) => {
  const f = parseInt(ft || 0, 10);
  const i = parseInt(inches || 0, 10);
  if (isNaN(f) && isNaN(i)) return '';
  return ((f * 12 + i) * 2.54).toFixed(1);
};

// ═════════════════════════════════════════════════════════════════════════════
// PersonalInfoStep — "About You" wizard step
// ═════════════════════════════════════════════════════════════════════════════
const PersonalInfoStep = ({ formData, onChange, errors = {}, measurementUnits = 'metric' }) => {
  // ── Local unit state (defaults from app-level setting) ──
  const [weightUnit, setWeightUnit] = useState(
    measurementUnits === 'imperial' ? 'lb' : 'kg'
  );
  const [heightUnit, setHeightUnit] = useState(
    measurementUnits === 'imperial' ? 'ft' : 'cm'
  );

  // ── Local display values (user sees their preferred unit) ──
  const [displayWeight, setDisplayWeight] = useState('');
  const [displayFt, setDisplayFt] = useState('');
  const [displayIn, setDisplayIn] = useState('');
  const [displayHeightCm, setDisplayHeightCm] = useState('');

  // ── Initialise display values from formData (metric) ──
  useEffect(() => {
    if (weightUnit === 'lb') {
      setDisplayWeight(formData.weight ? kgToLb(formData.weight) : '');
    } else {
      setDisplayWeight(formData.weight || '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (heightUnit === 'ft') {
      if (formData.height) {
        const { ft, inches } = cmToFtIn(formData.height);
        setDisplayFt(ft);
        setDisplayIn(inches);
      }
    } else {
      setDisplayHeightCm(formData.height || '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Unit-switch handlers ──
  const handleWeightUnitChange = useCallback(
    (newUnit) => {
      if (newUnit === weightUnit) return;
      setWeightUnit(newUnit);
      if (newUnit === 'lb') {
        setDisplayWeight(formData.weight ? kgToLb(formData.weight) : '');
      } else {
        setDisplayWeight(formData.weight || '');
      }
    },
    [weightUnit, formData.weight]
  );

  const handleHeightUnitChange = useCallback(
    (newUnit) => {
      if (newUnit === heightUnit) return;
      setHeightUnit(newUnit);
      if (newUnit === 'ft') {
        if (formData.height) {
          const { ft, inches } = cmToFtIn(formData.height);
          setDisplayFt(ft);
          setDisplayIn(inches);
        } else {
          setDisplayFt('');
          setDisplayIn('');
        }
      } else {
        setDisplayHeightCm(formData.height || '');
      }
    },
    [heightUnit, formData.height]
  );

  // ── Input handlers (always write metric to formData) ──
  const handleWeightChange = (e) => {
    const val = e.target.value;
    setDisplayWeight(val);
    const metricVal = weightUnit === 'lb' ? lbToKg(val) : val;
    onChange({ target: { name: 'weight', value: metricVal } });
  };

  const handleHeightCmChange = (e) => {
    const val = e.target.value;
    setDisplayHeightCm(val);
    onChange({ target: { name: 'height', value: val } });
  };

  const handleFtChange = (e) => {
    const val = e.target.value;
    setDisplayFt(val);
    const cm = ftInToCm(val, displayIn);
    onChange({ target: { name: 'height', value: cm } });
  };

  const handleInChange = (e) => {
    const val = e.target.value;
    setDisplayIn(val);
    const cm = ftInToCm(displayFt, val);
    onChange({ target: { name: 'height', value: cm } });
  };

  return (
    <div className="ps-form">
      <Field label="Name" error={errors.name}>
        {(box) => <input {...box} type="text" name="name" value={formData.name || ''} onChange={onChange} placeholder="Enter your name" autoComplete="given-name" required />}
      </Field>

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
        side={<Segment small label="Weight unit" options={[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]} value={weightUnit} onChange={handleWeightUnitChange} />}
      >
        {(box) => <input {...box} type="number" inputMode="decimal" value={displayWeight} onChange={handleWeightChange} placeholder={weightUnit === 'kg' ? '75' : '165'} />}
      </Field>

      <Field
        label="Height"
        error={errors.height}
        side={<Segment small label="Height unit" options={[{ value: 'cm', label: 'cm' }, { value: 'ft', label: 'ft, in' }]} value={heightUnit} onChange={handleHeightUnitChange} />}
      >
        {(box) => (heightUnit === 'cm' ? (
          <input {...box} type="number" inputMode="decimal" value={displayHeightCm} onChange={handleHeightCmChange} placeholder="180" />
        ) : (
          <div className="ps-pair">
            <input {...box} type="number" inputMode="numeric" value={displayFt} onChange={handleFtChange} placeholder="Feet" aria-label="Height, feet" />
            <input {...box} id={undefined} type="number" inputMode="numeric" value={displayIn} onChange={handleInChange} placeholder="Inches" aria-label="Height, inches" />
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
