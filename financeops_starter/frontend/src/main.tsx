import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import { EMBED } from './embed';

if (EMBED) {
  document.documentElement.classList.add('embed');
  // Pulse passes its theme: dark (its default), light, or system (follow the device).
  const theme = new URLSearchParams(window.location.search).get('theme') ?? 'dark';
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  if (dark) document.documentElement.classList.add('dark');
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
