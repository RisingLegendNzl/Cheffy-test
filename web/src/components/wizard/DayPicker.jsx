// web/src/components/wizard/DayPicker.jsx
import React from 'react';

const DAYS = [1, 2, 3, 4, 5, 6, 7];

const DayPicker = ({ value, onChange }) => {
  const days = Number(value);
  return (
    <div>
      <p className="ps-legend">Days to plan</p>
      <div className="ps-days-pick" role="radiogroup" aria-label="Days to plan">
        {DAYS.map((day) => (
          <button
            key={day}
            type="button"
            role="radio"
            aria-checked={day === days}
            aria-label={`${day} day${day > 1 ? 's' : ''}`}
            onClick={() => onChange({ target: { name: 'days', value: day } })}
          >
            {day}
          </button>
        ))}
      </div>
    </div>
  );
};

export default DayPicker;
