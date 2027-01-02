import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import { i18nReady } from './i18n';
import * as serviceWorkerRegistration from './serviceWorkerRegistration';

const root = ReactDOM.createRoot(document.getElementById('root'));
// Render once the chosen language is loaded (English is already bundled).
const show = () => root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
i18nReady.then(show, show);

// Register service worker for PWA
serviceWorkerRegistration.register();
