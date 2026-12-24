// web/src/components/Toast.jsx
import React, { useEffect } from 'react';

const OVER_ALL = 10100; // over an open recipe or product too, where most of what they're about happens
import { Icon } from '../prep/pieces';

/**
 * Toast notification component for user feedback
 * Shows success, error, warning, or info messages
 * Auto-dismisses after a set duration
 */
const Toast = ({ message, type = 'info', duration = 3000, action, onClose }) => {
  useEffect(() => {
    if (duration && duration > 0) {
      const timer = setTimeout(() => {
        onClose && onClose();
      }, duration);

      return () => clearTimeout(timer);
    }
  }, [duration, onClose]);

  return (
    <div className={`ps-toast is-${type}`} role={type === 'error' ? 'alert' : 'status'}>
      <p>{message}</p>
      {action && <button type="button" className="ps-toast-act" onClick={() => { onClose && onClose(); action.run(); }}>{action.label}</button>}
      <button type="button" onClick={onClose} aria-label="Close"><Icon name="close" size={18} strokeWidth={2.8} /></button>
    </div>
  );
};

/**
 * Toast Container component to manage multiple toasts
 * Place this once in your App.jsx
 */
export const ToastContainer = ({ toasts, onRemoveToast, isAboveLogs = false }) => {
  if (!toasts || toasts.length === 0) return null;

  return (
    <div
      className={`ps-toasts ${isAboveLogs ? 'is-above-logs' : ''}`}
      style={{ zIndex: OVER_ALL }}
    >
      {toasts.map((toast) => (
        <Toast
          key={toast.id}
          message={toast.message}
          type={toast.type}
          duration={toast.duration}
          action={toast.action}
          onClose={() => onRemoveToast(toast.id)}
        />
      ))}
    </div>
  );
};

// FIX: Default export changed to ToastContainer.
// MainApp imports via `import ToastContainer from './Toast'` (default import),
// so the default export MUST be ToastContainer for toasts to render properly.
// The individual Toast component remains available as a named export if needed.
export { Toast };
export default ToastContainer;