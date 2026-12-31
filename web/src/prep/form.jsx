// web/src/prep/form.jsx
// Labels, boxes and choices for every form.
import React, { useId } from 'react';
import { Icon } from './pieces';
import { Thumb } from './motion';

/** A labelled box. `children` is a function given the props that tie the box to its label and error. */
export const Field = ({ label, optional = false, error, hint, side, children }) => {
  const id = useId();
  const note = error || hint;
  return (
    <div className="ps-field">
      <div className="ps-field-top">
        <label htmlFor={id}>{label}{optional && <span className="ps-field-optional"> (optional)</span>}</label>
        {side}
      </div>
      {children({ id, className: 'ps-input', 'aria-invalid': error ? true : undefined, 'aria-describedby': note ? `${id}-note` : undefined })}
      {note && <p id={`${id}-note`} className={error ? 'ps-field-error' : 'ps-field-hint'} role={error ? 'alert' : undefined}>{note}</p>}
    </div>
  );
};

export const Select = ({ label, name, value, onChange, options, error, hint }) => (
  <Field label={label} error={error} hint={hint}>
    {(box) => (
      <span className="ps-select">
        <select {...box} name={name} value={value} onChange={onChange}>
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <Icon name="down" size={18} strokeWidth={2.8} />
      </span>
    )}
  </Field>
);

/** A few short choices side by side. `small` sits next to a label, and `tight` has longer words or more of them. say: the whole of it, for a screen reader */
export const Segment = ({ label, options, value, onChange, small = false, tight = false }) => (
  <div className={`ps-segment ${small ? 'is-small' : ''} ${tight ? 'is-tight' : ''}`} role="radiogroup" aria-label={label}>
    <Thumb />
    {options.map((option) => (
      <button key={option.value} type="button" role="radio" aria-checked={value === option.value} aria-label={option.say} onClick={() => onChange(option.value)}>{option.label}</button>
    ))}
  </div>
);

/** A full-width choice with a short explanation, for lists where one is picked. */
export const OptionCard = ({ icon, label, description, badge, selected, onClick }) => (
  <button type="button" role="radio" aria-checked={selected} className="ps-option" onClick={onClick}>
    {icon && <span className="ps-option-icon">{icon}</span>}
    <span className="ps-option-text">
      <b>{label}{badge && <span className="ps-option-badge">{badge}</span>}</b>
      {description && <span>{description}</span>}
    </span>
    <span className="ps-option-dot">{selected && <Icon name="check" size={15} strokeWidth={4.2} />}</span>
  </button>
);
