// web/tailwind.config.js
// Tailwind is only used by the log panels along the bottom of the screen, and for its reset. Everything else is styled in
// src/prep/prep.css. The kitchen palette goes under Tailwind's usual names, so classes like bg-indigo-600 match the rest.

const steps = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900];
const scale = (...hex) => Object.fromEntries(steps.map((step, i) => [step, hex[i]]));
// These have another shade in dark mode: see prep.css
const themed = (step) => `rgb(var(--tw-gray-${step}) / <alpha-value>)`;
const navy = scale('#eef3f8', '#dbe5ef', '#b9cbdd', '#8faac6', '#5f82a6', '#2d4b72', '#1f3552', '#182b44', '#14233a', '#0f1b2d');

export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        indigo: navy, purple: navy, violet: navy,
        gray: scale('#f4f7f5', '#e8eeeb', '#d5ddd9', ...[300, 400, 500, 600, 700, 800, 900].map(themed)),
      },
      fontFamily: { sans: ['Figtree', 'system-ui', 'sans-serif'] },
    },
  },
};
