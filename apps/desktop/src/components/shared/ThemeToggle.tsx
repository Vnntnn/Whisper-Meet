import React from 'react';
import { useThemeStore } from '../../store/themeStore';
import { Icon } from './Icon';

export const ThemeToggle: React.FC = () => {
  const theme = useThemeStore((s) => s.theme);
  const toggle = useThemeStore((s) => s.toggle);
  const isDark = theme === 'dark';
  return (
    <button
      onClick={toggle}
      aria-label={`Switch to ${isDark ? 'light' : 'dark'} theme`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        background: 'var(--bg-surface-2)',
        border: '0.5px solid var(--border)',
        borderRadius: 20,
        padding: '3px 10px',
        color: 'var(--text-secondary)',
        fontSize: 11,
        fontWeight: 500,
        transition: 'background 0.15s, color 0.15s',
      }}
    >
      <Icon name={isDark ? 'moon' : 'sun'} size={12} />
      <span>{isDark ? 'Dark' : 'Light'}</span>
    </button>
  );
};
