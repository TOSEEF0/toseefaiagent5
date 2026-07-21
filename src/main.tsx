import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Suppress benign Vite/HMR WebSocket connection errors and unhandled rejections
if (typeof window !== 'undefined') {
  const isBenignError = (message: string): boolean => {
    const msg = (message || '').toLowerCase();
    return (
      msg.includes('websocket') ||
      msg.includes('vite') ||
      msg.includes('hmr') ||
      msg.includes('web socket') ||
      msg.includes('closed without opened')
    );
  };

  // Intercept uncaught window errors
  window.addEventListener('error', (event) => {
    if (event.message && isBenignError(event.message)) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);

  // Intercept unhandled promise rejections
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const msg = reason instanceof Error ? reason.message : String(reason);
    if (isBenignError(msg)) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);

  // Intercept console.error output
  const originalConsoleError = console.error;
  console.error = function (...args) {
    const firstArg = args[0];
    if (typeof firstArg === 'string' && isBenignError(firstArg)) {
      return;
    }
    if (firstArg instanceof Error && isBenignError(firstArg.message)) {
      return;
    }
    originalConsoleError.apply(console, args);
  };
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
