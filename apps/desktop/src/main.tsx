import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/global.css';
import './styles/components.css';
import { useThemeStore } from './store/themeStore';
import { App } from './App';

useThemeStore.getState().apply();

const container = document.getElementById('root');
if (!container) throw new Error('#root element not found');
createRoot(container).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
