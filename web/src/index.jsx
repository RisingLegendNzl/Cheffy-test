// web/src/index.jsx
import './theme-variables.css';
import './animations.css';
import './prep/prep.css';
import './prep/cook.css';
import './prep/order.css';
import './prep/motion.css';
import './tailwind.css';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import { ThemeProvider } from './contexts/ThemeContext';

const rootElement = document.getElementById('root');
const root = ReactDOM.createRoot(rootElement);

// ThemeProvider wraps the entire app so every component can
// access theme state via the useTheme() hook.
root.render(
    <ThemeProvider>
        <App />
    </ThemeProvider>
);
