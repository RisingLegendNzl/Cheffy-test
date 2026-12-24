// web/src/helpers/messages.js

/** The ones that go away by themselves. One with a button stays until it's closed, so it goes when somebody else signs in. */
export const withoutActions = (toasts) => toasts.filter((toast) => !toast.action);
