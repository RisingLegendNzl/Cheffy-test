// web/src/helpers/targets.js
// The day's calories, protein, fat and carbs for a profile, for showing before a plan is made. The plan itself gets them
// from api/plan/targets.js, so any change there has to be made here too.

const ACTIVITY = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, veryActive: 1.9 };
const GOAL = { maintain: 0, cut_moderate: -0.15, cut_aggressive: -0.25, bulk_lean: 0.15, bulk_aggressive: 0.25 };

// Grams of protein per kg of lean mass
const PROTEIN = {
  maintain: { sedentary: 1.4, light: 1.6, moderate: 1.8, active: 2.0, veryActive: 2.1 },
  cut_moderate: { sedentary: 1.7, light: 1.9, moderate: 2.1, active: 2.2, veryActive: 2.3 },
  cut_aggressive: { sedentary: 1.9, light: 2.1, moderate: 2.2, active: 2.3, veryActive: 2.4 },
  bulk_lean: { sedentary: 1.8, light: 2.0, moderate: 2.2, active: 2.3, veryActive: 2.4 },
  bulk_aggressive: { sedentary: 2.0, light: 2.2, moderate: 2.4, active: 2.5, veryActive: 2.5 },
};
const MOST_PROTEIN = 2.5; // grams per kg of weight

/** { calories, protein, fat, carbs } a day, or null until weight, height, age, activity and goal are filled in. */
export function dailyTargets({ weight, height, age, gender, bodyFat, activityLevel, goal } = {}) {
  const kg = parseFloat(weight), cm = parseFloat(height), years = parseInt(age, 10);
  if (!(kg > 0) || !(cm > 0) || !(years > 0) || !(activityLevel in ACTIVITY) || !(goal in GOAL)) return null;

  const resting = 10 * kg + 6.25 * cm - 5 * years + (gender === 'male' ? 5 : -161); // Mifflin-St Jeor
  const burned = resting * ACTIVITY[activityLevel];
  const calories = Math.max(1200, Math.round(burned + burned * GOAL[goal]));

  const fatShare = parseFloat(bodyFat) / 100;
  const lean = kg * (fatShare > 0 && fatShare < 1 ? 1 - fatShare : 0.85);
  const protein = Math.round(Math.min(lean * PROTEIN[goal][activityLevel], MOST_PROTEIN * kg) / 5) * 5;
  const fat = (calories * (goal === 'maintain' ? 0.3 : 0.25)) / 9;
  const carbs = Math.max(0, calories - protein * 4 - fat * 9) / 4;
  return { calories, protein, fat: Math.round(fat), carbs: Math.round(carbs) };
}
