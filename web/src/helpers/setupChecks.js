// web/src/helpers/setupChecks.js
// What each station of plan setup needs before a plan can be made: { fieldName: 'What to do about it' }, or {} when it's fine.
// The stations are in order.js.

import { isPostcode, takesPostcode } from './countries.js';

const VALID_ACTIVITY_LEVELS = ['sedentary', 'light', 'moderate', 'active', 'veryActive'];
const VALID_GOALS = ['maintain', 'cut_moderate', 'cut_aggressive', 'bulk_lean', 'bulk_aggressive'];

export const CHECKS = {
  you: (formData) => {
    const errors = {};

    if (!formData.name || formData.name.trim().length === 0) {
      errors.name = 'Enter your name';
    }

    const height = parseFloat(formData.height);
    const weight = parseFloat(formData.weight);
    const age = parseInt(formData.age, 10);
    const bodyFat = parseFloat(formData.bodyFat);

    if (!formData.height || isNaN(height) || height < 100 || height > 250) {
      errors.height = 'Enter a height between 100 and 250 cm';
    }
    if (!formData.weight || isNaN(weight) || weight < 30 || weight > 300) {
      errors.weight = 'Enter a weight between 30 and 300 kg';
    }
    if (!formData.age || isNaN(age) || age < 13 || age > 99) {
      errors.age = 'Enter an age between 13 and 99';
    }
    if (!formData.gender) {
      errors.gender = 'Choose one';
    }
    // bodyFat is optional, but if provided it must be reasonable
    if (formData.bodyFat && formData.bodyFat !== '' && (isNaN(bodyFat) || bodyFat < 3 || bodyFat > 60)) {
      errors.bodyFat = 'Enter a body fat between 3 and 60%, or leave it empty';
    }

    return errors;
  },

  goal: (formData) => {
    const errors = {};
    if (!formData.activityLevel || !VALID_ACTIVITY_LEVELS.includes(formData.activityLevel)) {
      errors.activityLevel = 'Choose how active you are';
    }
    if (!formData.goal || !VALID_GOALS.includes(formData.goal)) {
      errors.goal = 'Choose a goal';
    }
    return errors;
  },

  // Nobody has to have a diet or an allergy
  diet: () => ({}),

  meals: () => ({}),

  shop: ({ store, postcode }) => (takesPostcode(store) && postcode && !isPostcode(postcode) ? { postcode: 'A postcode has 4 digits' } : {}),

  // Somebody who feels like nothing in particular can leave it empty
  taste: () => ({}),
};
