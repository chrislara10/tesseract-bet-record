import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';

// Remove credentials persisted by older clients, even when the scanner never opens.
try {
  window.localStorage.removeItem('bettracker.gemini_api_key');
} catch {
  // Private browsing can deny access.
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
