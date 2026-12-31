// web/src/components/Toast.jsx
// What Cheffy has to say, on the rail under the banner. They're kept too: see MessagesSheet.jsx.
import React from 'react';
import { HangingChit, Rail } from '../prep/order';

const OVER_ALL = 10100; // over an open recipe or product too, where most of what they're about happens

// The rail stays, so that it can slide out for a message and back in after it
const ToastContainer = ({ toasts = [], onRemoveToast }) => (
  <Rail className={`is-over ps-noprint ${toasts.length > 0 ? 'is-out' : ''}`} style={{ zIndex: OVER_ALL }}>
    {toasts.map(({ id, message, type, duration, action }) => <HangingChit key={id} message={message} type={type} duration={duration} action={action} over={OVER_ALL} onClose={() => onRemoveToast(id)} />)}
  </Rail>
);

export default ToastContainer;
