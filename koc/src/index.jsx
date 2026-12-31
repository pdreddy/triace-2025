import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import './styles/01-base.css';
import './styles/02-core.css';
import './styles/03-rescue.css';
import './styles/04-auth.css';
import './styles/05-schedule-standings.css';
import './styles/06-rankings.css';
import './styles/07-pprc.css';
import App from './App';

function isKnownExternalBrowserNoise(value = {}) {
  const message = String(value.message || value.reason?.message || value.reason || value.error?.message || '');
  const source = String(value.filename || value.source || '');
  const stack = String(value.error?.stack || value.reason?.stack || '');
  const isExtensionSource = source.startsWith('chrome-extension://') || stack.includes('chrome-extension://') || source.includes('contentScript.js') || stack.includes('contentScript.js');
  const isMessengerTimeout = message.includes('Window Messenger Timeout') && message.includes('urlChanged');
  const isExtensionAnalyticsNoise = message.includes('DefaultConnector') || message.includes('AnalyticsListener') || message.includes('IsInPageViewTrackingList');
  return isExtensionSource && (isMessengerTimeout || isExtensionAnalyticsNoise);
}

function installExternalErrorFilter() {
  window.addEventListener('error', (event) => {
    if (!isKnownExternalBrowserNoise(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  window.addEventListener('unhandledrejection', (event) => {
    if (!isKnownExternalBrowserNoise(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
}

installExternalErrorFilter();

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <BrowserRouter basename="/koc" future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <App />
  </BrowserRouter>
);

// Register service worker for PWA
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/koc/sw.js', { scope: '/koc/' }).catch(() => {});
  });
}
