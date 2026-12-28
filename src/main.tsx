import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ToastProvider } from './context/ToastContext';
import './styles/theme.css';
import './styles/app.css';
import './styles/phase1-features.css';
import './styles/phase2-features.css';
import './styles/phase3-features.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <App />
    </ToastProvider>
  </StrictMode>
);
