// web/src/components/wizard/MealPreferencesStep.jsx
import React from 'react';
import { Field, Select } from '../../prep/form';
import DayPicker from './DayPicker';

const MealPreferencesStep = ({ formData, onChange }) => (
  <div className="ps-form">
    <DayPicker value={formData.days} onChange={onChange} />

    <Select
      label="Meals per day"
      name="eatingOccasions"
      value={formData.eatingOccasions}
      onChange={onChange}
      options={[
        { value: '3', label: '3 meals' },
        { value: '4', label: '4 meals (3 and a snack)' },
        { value: '5', label: '5 meals (3 and 2 snacks)' },
      ]}
    />

    <Select
      label="Diet"
      name="dietary"
      value={formData.dietary}
      onChange={onChange}
      options={[
        { value: 'None', label: 'No restrictions' },
        { value: 'Vegetarian', label: 'Vegetarian' },
      ]}
    />

    <Select
      label="Grocery store"
      name="store"
      value={formData.store}
      onChange={onChange}
      options={[
        { value: 'Woolworths', label: 'Woolworths' },
        { value: 'Coles', label: 'Coles' },
      ]}
    />

    <Select
      label="Budget"
      name="costPriority"
      value={formData.costPriority}
      onChange={onChange}
      options={[
        { value: 'Extreme Budget', label: 'Extreme budget' },
        { value: 'Best Value', label: 'Best value' },
        { value: 'Quality Focus', label: 'Quality focus' },
      ]}
    />

    <Select
      label="Meal variety"
      name="mealVariety"
      value={formData.mealVariety}
      onChange={onChange}
      options={[
        { value: 'High Repetition', label: 'Repeat meals often (easier to prep)' },
        { value: 'Balanced Variety', label: 'Balanced variety' },
        { value: 'Low Repetition', label: 'Rarely repeat a meal' },
      ]}
    />

    <Field label="Cuisine" optional>
      {(box) => <input {...box} type="text" name="cuisine" value={formData.cuisine || ''} onChange={onChange} placeholder="Mediterranean, spicy Thai…" />}
    </Field>
  </div>
);

export default MealPreferencesStep;
