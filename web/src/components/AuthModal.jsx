// web/src/components/AuthModal.jsx
import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Cheffy } from '../prep/brand';
import { Field } from '../prep/form';
import { Sheet } from '../prep/Sheet';
import { Button } from '../prep/Button';

/**
 * Authentication Modal Component
 * Handles both sign up and sign in with 7-day free trial.
 * `onSignUp` and `onSignIn` give back a message when they don't work, shown above the button.
 */
const AuthModal = ({ isOpen, onClose, onSignUp, onSignIn, loading = false }) => {
  const [mode, setMode] = useState('signup');
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    agreeToTerms: false
  });
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});

  if (!isOpen) return null;

  const validateForm = () => {
    const newErrors = {};

    if (mode === 'signup' && !formData.name.trim()) {
      newErrors.name = 'Name is required';
    }

    if (!formData.email.trim()) {
      newErrors.email = 'Email is required';
    } else if (!/\S+@\S+\.\S+/.test(formData.email)) {
      newErrors.email = 'Email is invalid';
    }

    if (!formData.password) {
      newErrors.password = 'Password is required';
    } else if (formData.password.length < 6) {
      newErrors.password = 'Password must be at least 6 characters';
    }

    if (mode === 'signup' && !formData.agreeToTerms) {
      newErrors.agreeToTerms = 'You must agree to the terms';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateForm()) return;

    const { name, email, password } = formData;
    const problem = mode === 'signup' ? await onSignUp({ name, email, password }) : await onSignIn({ email, password });
    if (problem) setErrors({ form: problem });
  };

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }));
    if (errors[name] || errors.form) {
      setErrors(prev => ({ ...prev, [name]: '', form: '' }));
    }
  };

  const toggleMode = () => {
    setMode(mode === 'signup' ? 'signin' : 'signup');
    setErrors({});
    setFormData({
      name: '',
      email: formData.email,
      password: '',
      agreeToTerms: false
    });
  };

  const isSignUp = mode === 'signup';

  return (
    <Sheet label={isSignUp ? 'Start your free trial' : 'Sign in'} onClose={onClose} title={<h2 className="ps-sheet-title">{isSignUp ? 'Start Your Free Trial' : 'Welcome Back'}</h2>}>
      <form onSubmit={handleSubmit} className="ps-form ps-auth" noValidate>
        <div className="ps-auth-hello">
          <Cheffy size={104} lifting={loading} />
          <p>{isSignUp ? '7 days free. No credit card required.' : 'Sign in to get back to your meals.'}</p>
        </div>

        {isSignUp && (
          <Field label="Name" error={errors.name}>
            {(box) => <input {...box} name="name" type="text" value={formData.name} onChange={handleInputChange} placeholder="Your name" autoComplete="given-name" disabled={loading} />}
          </Field>
        )}

        <Field label="Email" error={errors.email}>
          {(box) => <input {...box} name="email" type="email" value={formData.email} onChange={handleInputChange} placeholder="you@example.com" autoComplete="email" disabled={loading} />}
        </Field>

        <Field label="Password" error={errors.password}>
          {(box) => (
            <span className="ps-with-btn">
              <input {...box} name="password" type={showPassword ? 'text' : 'password'} value={formData.password} onChange={handleInputChange} placeholder={isSignUp ? 'At least 6 characters' : 'Your password'} autoComplete={isSignUp ? 'new-password' : 'current-password'} disabled={loading} />
              <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Hide password' : 'Show password'} disabled={loading}>
                {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
              </button>
            </span>
          )}
        </Field>

        {isSignUp && (
          <div>
            <label className="ps-agree">
              <input type="checkbox" name="agreeToTerms" checked={formData.agreeToTerms} onChange={handleInputChange} disabled={loading} aria-invalid={errors.agreeToTerms ? true : undefined} />
              <span>I agree to the <a href="#terms">Terms of Service</a> and <a href="#privacy">Privacy Policy</a></span>
            </label>
            {errors.agreeToTerms && <p className="ps-field-error" role="alert">{errors.agreeToTerms}</p>}
          </div>
        )}

        {errors.form && <p className="ps-note is-bad" role="alert">{errors.form}</p>}

        <Button type="submit" className="is-red is-wide" busy={loading} busyLabel={isSignUp ? 'Creating account…' : 'Signing in…'}>{isSignUp ? 'Start Free Trial' : 'Sign In'}</Button>

        <p className="ps-auth-swap">
          {isSignUp ? 'Already have an account?' : "Don't have an account?"}{' '}
          <button type="button" className="ps-link-btn" onClick={toggleMode} disabled={loading}>{isSignUp ? 'Sign In' : 'Sign Up'}</button>
        </p>
      </form>
    </Sheet>
  );
};

export default AuthModal;
