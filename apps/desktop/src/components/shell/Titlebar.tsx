import React from 'react';
import { ThemeToggle } from '../shared/ThemeToggle';

const dotColors = ['#ff5f57', '#febc2e', '#28c840'];

export const Titlebar: React.FC = () => (
  <header
    style={{
      gridArea: 'titlebar',
      height: 40,
      display: 'grid',
      gridTemplateColumns: '1fr auto 1fr',
      alignItems: 'center',
      padding: '0 12px',
      background: 'var(--bg-base)',
      borderBottom: '0.5px solid var(--border)',
      userSelect: 'none',
    }}
  >
    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
      {dotColors.map((c, i) => (
        <span
          key={i}
          aria-hidden="true"
          style={{
            width: 11,
            height: 11,
            borderRadius: '50%',
            background: c,
            display: 'inline-block',
          }}
        />
      ))}
    </div>
    <div
      style={{
        fontSize: 12,
        fontWeight: 500,
        color: 'var(--text-secondary)',
        letterSpacing: '0.04em',
      }}
    >
      AI Meeting Assistant
    </div>
    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
      <ThemeToggle />
    </div>
  </header>
);
