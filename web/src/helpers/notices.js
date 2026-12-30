// web/src/helpers/notices.js
// The messages Cheffy gave, kept until the app closes so they can be read again. A message is only on the rail for a few seconds.

export const MOST_KEPT = 30;
const SAME = 60 * 1000; // the same one again within this is one message

/** The list with a new message on top. notice: { id, message, type, at } */
export function withNotice(list, notice) {
  const [last] = list, isAgain = last?.message === notice.message && notice.at - last.at < SAME;
  return [notice, ...(isAgain ? list.slice(1) : list)].slice(0, MOST_KEPT);
}

const since = (list, seenAt) => list.filter(({ at }) => at > seenAt);
/** How many came in since they were last looked at. */
export const unread = (list, seenAt) => since(list, seenAt).length;
/** Whether one of those is about something that went wrong. */
export const needsLook = (list, seenAt) => since(list, seenAt).some(({ type }) => type === 'warning' || type === 'error');

const count = (value, word) => `${value} ${word}${value === 1 ? '' : 's'} ago`;
/** "Just now", "5 minutes ago", "2 hours ago" */
export function agoText(at, now = Date.now()) {
  const minutes = Math.floor((now - at) / 60000);
  return minutes < 1 ? 'Just now' : minutes < 60 ? count(minutes, 'minute') : count(Math.floor(minutes / 60), 'hour');
}
