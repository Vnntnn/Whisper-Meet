import React from 'react';
import { Icon } from '../shared/Icon';

interface WarningBannerProps {
  children: React.ReactNode;
}

export const WarningBanner: React.FC<WarningBannerProps> = ({ children }) => (
  <div
    role="alert"
    style={{
      background: 'rgba(245,166,35,0.08)',
      border: '0.5px solid rgba(245,166,35,0.2)',
      borderRadius: 8,
      padding: '10px 12px',
      fontSize: 12,
      color: 'var(--amber)',
      display: 'flex',
      alignItems: 'flex-start',
      gap: 8,
      lineHeight: 1.5,
    }}
  >
    <Icon name="alert-triangle" size={16} />
    <div>{children}</div>
  </div>
);
