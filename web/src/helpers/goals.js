// web/src/helpers/goals.js
// The goals and how active somebody is, for plan setup. What they do to the numbers is in targets.js.

// short: for on a button. why: on the docket, after "kcal a day,". at: where it is on the dial, from 0 to 1
export const GOALS = [
  { value: 'cut_aggressive', label: 'Aggressive cut', short: 'Big cut', about: 'About 25% less than you burn', why: 'for an aggressive cut', at: 0.1 },
  { value: 'cut_moderate', label: 'Moderate cut', short: 'Cut', about: 'About 15% less than you burn', why: 'for a moderate cut', at: 0.3 },
  { value: 'maintain', label: 'Maintain', short: 'Maintain', about: 'As much as you burn, to stay at your weight', why: 'to stay at your weight', at: 0.5 },
  { value: 'bulk_lean', label: 'Lean bulk', short: 'Bulk', about: 'About 15% more than you burn', why: 'for a lean bulk', at: 0.7 },
  { value: 'bulk_aggressive', label: 'Aggressive bulk', short: 'Big bulk', about: 'About 25% more than you burn', why: 'for an aggressive bulk', at: 0.9 },
];

// plates: on each side of the barbell
export const ACTIVITIES = [
  { value: 'sedentary', label: 'Sedentary', short: 'None', about: 'A desk job, and hardly any exercise', plates: 0 },
  { value: 'light', label: 'Lightly active', short: 'Light', about: 'Light exercise, 1 to 3 days a week', plates: 1 },
  { value: 'moderate', label: 'Moderately active', short: 'Medium', about: 'Moderate exercise, 3 to 5 days a week', plates: 2 },
  { value: 'active', label: 'Active', short: 'Hard', about: 'Hard exercise, 6 or 7 days a week', plates: 3 },
  { value: 'veryActive', label: 'Very active', short: 'Daily', about: 'Intense training every day, or a physical job', plates: 4 },
];
