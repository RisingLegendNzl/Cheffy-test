// web/src/helpers/authErrors.js
// What to tell someone when signing in or signing up didn't work.

const NO_MATCH = "That email and password don't match an account.";

const REASONS = {
  'auth/invalid-credential': NO_MATCH,
  'auth/user-not-found': NO_MATCH,
  'auth/wrong-password': NO_MATCH,
  'auth/invalid-email': "That email address doesn't look right.",
  'auth/email-already-in-use': "There's already an account with that email. Sign in instead.",
  'auth/weak-password': 'Choose a longer password.',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes, then try again.',
  'auth/network-request-failed': "We couldn't connect. Check your internet and try again.",
  'auth/user-disabled': 'This account has been turned off.',
};

/** A plain sentence for an error from Firebase sign-in. One we don't know keeps its code, so it can be looked up. */
export const authMessage = (error) =>
  REASONS[error?.code] || `Something went wrong. Please try again. (${error?.code || error?.message || 'no reason given'})`;
