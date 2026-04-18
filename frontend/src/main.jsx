import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './index.css';
import { registerSW } from 'virtual:pwa-register';

// Tag body with native platform so CSS can apply status-bar / nav-bar safe insets
// that env(safe-area-inset-*) does not reliably supply on Android WebView.
const platform = window.Capacitor?.getPlatform?.() || 'web';
document.body.classList.add(`platform-${platform}`);
if (platform !== 'web') document.body.classList.add('platform-native');

// Register service worker; when a new version is available, show a prompt
// (handled by the UpdatePrompt component via the onNeedRefresh callback)
window.__swUpdateFn = registerSW({
  onNeedRefresh() {
    // Dispatch a custom event that UpdatePrompt listens for
    window.dispatchEvent(new Event('sw-update-available'));
  },
  onOfflineReady() {
    console.log('NovaPickle is ready to work offline');
  },
});

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
