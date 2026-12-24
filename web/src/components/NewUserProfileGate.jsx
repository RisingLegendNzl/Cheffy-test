// web/src/components/NewUserProfileGate.jsx
// Shown once, on a new user's first visit. Asks for a name before the app opens.

import React, { useState } from 'react';
import { Cheffy } from '../prep/brand';
import { Tape } from '../prep/pieces';
import { Field } from '../prep/form';
import { Button } from '../prep/Button';

const NewUserProfileGate = ({ formData, onChange, onComplete, saving = false }) => {
    const [error, setError] = useState('');

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!(formData?.name || '').trim()) {
            setError('Please enter your name to continue.');
            return;
        }
        setError('');
        onComplete();
    };

    const handleNameChange = (e) => {
        if (error) setError('');
        onChange(e);
    };

    return (
        <div className="ps-bench ps-gate" role="dialog" aria-modal="true" aria-label="Welcome to Cheffy">
            <div className="ps-card ps-gate-card ps-in">
                <Cheffy size={150} lifting />
                <h1><Tape size={26} turn={-1.4}>Welcome to Cheffy</Tape></h1>
                <p>I'll plan your meals, count the numbers and write your shopping list. What should I call you?</p>
                <form onSubmit={handleSubmit} className="ps-form" noValidate>
                    <Field label="Your name" error={error}>
                        {(box) => <input {...box} type="text" name="name" value={formData?.name || ''} onChange={handleNameChange} placeholder="Enter your name" autoFocus autoComplete="given-name" />}
                    </Field>
                    <Button type="submit" className="is-red is-wide" busy={saving} busyLabel="Setting up…">Let's Get Started</Button>
                </form>
            </div>
        </div>
    );
};

export default NewUserProfileGate;
