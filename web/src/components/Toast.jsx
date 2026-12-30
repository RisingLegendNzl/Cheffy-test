// web/src/components/Toast.jsx
// What Cheffy has to say, on the rail under the banner. They're kept too: see MessagesSheet.jsx.
import React from 'react';
import { HangingChit, Rail } from '../prep/order';

const OVER_ALL = 10100; // over an open recipe or product too, where most of what they're about happens

const ToastContainer = ({ toasts, onRemoveToast }) => (toasts?.length > 0 ? (
  <Rail className="is-over ps-noprint" style={{ zIndex: OVER_ALL }}>
    {toasts.map(({ id, message, type, duration, action }) => <HangingChit key={id} message={message} type={type} duration={duration} action={action} onClose={() => onRemoveToast(id)} />)}
  </Rail>
) : null);

export default ToastContainer;
