// web/src/constants.js

/**
 * Design System Constants for Cheffy
 * Centralized design tokens for consistency across the app
 */

// ============================================
// COLOR PALETTE
// ============================================
export const COLORS = {
  // Primary Brand Colors (apron navy)
  primary: {
    50: '#eef3f8',
    100: '#dbe5ef',
    200: '#b9cbdd',
    300: '#8faac6',
    400: '#5f82a6',
    500: '#2d4b72',
    600: '#1f3552',  // Main brand color
    700: '#182b44',
    800: '#14233a',
    900: '#0f1b2d',
  },
  
  // Secondary Colors (butcher's red)
  secondary: {
    50: '#fdf2f0',
    100: '#fbe9e6',
    200: '#f5c9c3',
    300: '#eb9f96',
    400: '#dc6f63',
    500: '#c8382c',
    600: '#c0342a',
    700: '#9e2a22',
    800: '#7d221b',
    900: '#5e1a15',
  },
  
  // Semantic Colors
  success: {
    light: '#e2f0e8',
    main: '#247a43',
    dark: '#17603f',
  },
  warning: {
    light: '#fef3c7',
    main: '#f59e0b',
    dark: '#d97706',
  },
  error: {
    light: '#fbe9e6',
    main: '#c0342a',
    dark: '#9e2a22',
  },
  info: {
    light: '#e1edf8',
    main: '#2c6cc0',
    dark: '#1f4f86',
  },
  
  // Neutral Grays
  gray: {
    50: '#f4f7f5',
    100: '#e8eeeb',
    200: '#d5ddd9',
    300: '#c3cec9',
    400: '#6b7a73',
    500: '#5d6b64',
    600: '#4a5851',
    700: '#35423c',
    800: '#243029',
    900: '#17221d',
  },
  
  // Macro Colors (for nutrition displays)
  macros: {
    protein: {
      light: '#d1fae5',
      main: '#10b981',
      dark: '#059669',
      icon: '💪',
    },
    fat: {
      light: '#fef3c7',
      main: '#f59e0b',
      dark: '#d97706',
      icon: '🥑',
    },
    carbs: {
      light: '#fed7aa',
      main: '#f97316',
      dark: '#ea580c',
      icon: '🌾',
    },
    calories: {
      light: '#fee2e2',
      main: '#ef4444',
      dark: '#dc2626',
      icon: '🔥',
    },
  },
  
  // Background Colors
  background: {
    primary: '#ffffff',
    secondary: '#f9fafb',
    tertiary: '#f3f4f6',
  },

  // Wizard step colors
  wizard: {
    steps: {
      complete: '#247a43',  // same as success.main
      active: '#2d4b72',    // same as primary[500]
      upcoming: '#c3cec9',  // same as gray[300]
    },
    accents: ['#2d4b72', '#e5812a', '#247a43', '#c0342a'],
  },
};

// ============================================
// SPACING SYSTEM (8px grid)
// ============================================
export const SPACING = {
  0: '0',
  1: '0.25rem',   // 4px
  2: '0.5rem',    // 8px
  3: '0.75rem',   // 12px
  4: '1rem',      // 16px
  5: '1.25rem',   // 20px
  6: '1.5rem',    // 24px
  8: '2rem',      // 32px
  10: '2.5rem',   // 40px
  12: '3rem',     // 48px
  16: '4rem',     // 64px
  20: '5rem',     // 80px
  24: '6rem',     // 96px
};

// ============================================
// TYPOGRAPHY
// ============================================
export const TYPOGRAPHY = {
  fontFamily: {
    sans: "'Figtree', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    display: "'Bitter', Rockwell, Georgia, serif",
    mono: "'Fira Code', 'Courier New', monospace",
  },
  
  fontSize: {
    xs: '0.75rem',      // 12px
    sm: '0.875rem',     // 14px
    base: '1rem',       // 16px
    lg: '1.125rem',     // 18px
    xl: '1.25rem',      // 20px
    '2xl': '1.5rem',    // 24px
    '3xl': '1.875rem',  // 30px
    '4xl': '2.25rem',   // 36px
    '5xl': '3rem',      // 48px
    '6xl': '3.75rem',   // 60px
  },
  
  fontWeight: {
    light: '300',
    normal: '400',
    medium: '500',
    semibold: '600',
    bold: '700',
    extrabold: '800',
  },
  
  lineHeight: {
    tight: '1.25',
    normal: '1.5',
    relaxed: '1.75',
  },
};

// ============================================
// SHADOWS (Elevation system)
// ============================================
export const SHADOWS = {
  none: 'none',
  sm: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
  base: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)',
  md: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)',
  lg: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)',
  xl: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
  '2xl': '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
  inner: 'inset 0 2px 4px 0 rgba(0, 0, 0, 0.06)',
  
  // Colored shadows for brand elements
  primary: '0 10px 25px -5px rgba(31, 53, 82, 0.3)',
  success: '0 10px 25px -5px rgba(23, 96, 63, 0.3)',
  error: '0 10px 25px -5px rgba(192, 52, 42, 0.3)',
};

// ============================================
// BORDER RADIUS
// ============================================
export const RADIUS = {
  none: '0',
  sm: '0.25rem',    // 4px
  base: '0.5rem',   // 8px
  md: '0.75rem',    // 12px
  lg: '1rem',       // 16px
  xl: '1.5rem',     // 24px
  '2xl': '2rem',    // 32px
  full: '9999px',   // Pill shape
};

// ============================================
// TRANSITIONS
// ============================================
export const TRANSITIONS = {
  duration: {
    fast: '150ms',
    base: '200ms',
    medium: '300ms',
    slow: '500ms',
  },
  timing: {
    ease: 'ease',
    easeIn: 'ease-in',
    easeOut: 'ease-out',
    easeInOut: 'ease-in-out',
    spring: 'cubic-bezier(0.68, -0.55, 0.265, 1.55)',
  },
};

// ============================================
// BREAKPOINTS (for responsive design)
// ============================================
export const BREAKPOINTS = {
  sm: '640px',
  md: '768px',
  lg: '1024px',
  xl: '1280px',
  '2xl': '1536px',
};

// ============================================
// Z-INDEX LAYERS
// ============================================
export const Z_INDEX = {
  base: 0,
  dropdown: 1000,
  sticky: 1020,
  fixed: 1030,
  modalBackdrop: 1040,
  modal: 1050,
  popover: 1060,
  tooltip: 1070,
};

// ============================================
// COMPONENT SIZES
// ============================================
export const SIZES = {
  button: {
    sm: {
      height: '2rem',      // 32px
      padding: '0.5rem 1rem',
      fontSize: TYPOGRAPHY.fontSize.sm,
    },
    md: {
      height: '2.5rem',    // 40px
      padding: '0.625rem 1.25rem',
      fontSize: TYPOGRAPHY.fontSize.base,
    },
    lg: {
      height: '3rem',      // 48px
      padding: '0.75rem 1.5rem',
      fontSize: TYPOGRAPHY.fontSize.lg,
    },
  },
  
  input: {
    sm: {
      height: '2rem',      // 32px
      padding: '0.5rem 0.75rem',
      fontSize: TYPOGRAPHY.fontSize.sm,
    },
    md: {
      height: '2.5rem',    // 40px
      padding: '0.625rem 1rem',
      fontSize: TYPOGRAPHY.fontSize.base,
    },
    lg: {
      height: '3rem',      // 48px
      padding: '0.75rem 1.25rem',
      fontSize: TYPOGRAPHY.fontSize.lg,
    },
  },
  
  icon: {
    xs: '1rem',     // 16px
    sm: '1.25rem',  // 20px
    md: '1.5rem',   // 24px
    lg: '2rem',     // 32px
    xl: '3rem',     // 48px
  },
};

// ============================================
// ANIMATION PRESETS
// ============================================
export const ANIMATIONS = {
  fadeIn: 'fadeIn',
  slideUp: 'slideUp',
  slideDown: 'slideDown',
  slideLeft: 'slideLeft',
  slideRight: 'slideRight',
  scaleIn: 'scaleIn',
  bounce: 'bounce',
  spin: 'spin',
  pulse: 'pulse',
  shimmer: 'shimmer',
};

// ============================================
// APP-SPECIFIC CONSTANTS
// ============================================
export const APP_CONFIG = {
  name: 'Cheffy',
  tagline: 'Your Personal Meal Planning Assistant',
  version: '1.0.0',
  
  // Feature flags
  features: {
    firebase: true,
    analytics: false,
    darkMode: false,
    mealImages: false, // Enable when image generation is added
  },
  
  // Limits
  limits: {
    maxDays: 7,
    minDays: 1,
    maxSubstitutes: 5,
    maxIngredients: 50,
  },
  
  // Default values
  defaults: {
    store: 'Woolworths',
    eatingOccasions: '3',
    costPriority: 'Best Value',
    mealVariety: 'Balanced Variety',
  },
};

// ============================================
// GOAL LABELS (human-readable)
// ============================================
export const GOAL_LABELS = {
  maintain: {
    label: 'Maintain Weight',
    description: 'Maintain current weight',
    icon: '⚖️',
    color: COLORS.info.main,
  },
  cut_moderate: {
    label: 'Moderate Cut',
    description: '15% calorie deficit',
    icon: '📉',
    color: COLORS.primary[500],
  },
  cut_aggressive: {
    label: 'Aggressive Cut',
    description: '25% calorie deficit',
    icon: '⚡',
    color: COLORS.error.main,
  },
  bulk_lean: {
    label: 'Lean Bulk',
    description: '15% calorie surplus',
    icon: '📈',
    color: COLORS.success.main,
  },
  bulk_aggressive: {
    label: 'Aggressive Bulk',
    description: '25% calorie surplus',
    icon: '💪',
    color: COLORS.success.dark,
  },
};

// ============================================
// ACTIVITY LEVEL LABELS
// ============================================
export const ACTIVITY_LABELS = {
  sedentary: {
    label: 'Sedentary',
    description: 'Little to no exercise',
    icon: '🛋️',
  },
  light: {
    label: 'Lightly Active',
    description: 'Light exercise 1-3 days/week',
    icon: '🚶',
  },
  moderate: {
    label: 'Moderately Active',
    description: 'Moderate exercise 3-5 days/week',
    icon: '🏃',
  },
  active: {
    label: 'Very Active',
    description: 'Hard exercise 6-7 days/week',
    icon: '🏋️',
  },
  veryActive: {
    label: 'Extremely Active',
    description: 'Very hard exercise & physical job',
    icon: '💪',
  },
};

// Export default for convenience
export default {
  COLORS,
  SPACING,
  TYPOGRAPHY,
  SHADOWS,
  RADIUS,
  TRANSITIONS,
  BREAKPOINTS,
  Z_INDEX,
  SIZES,
  ANIMATIONS,
  APP_CONFIG,
  GOAL_LABELS,
  ACTIVITY_LABELS,
};

