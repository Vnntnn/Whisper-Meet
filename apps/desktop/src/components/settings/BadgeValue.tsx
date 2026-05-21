import React from 'react';

interface BadgeValueProps {
  children: React.ReactNode;
}

export const BadgeValue: React.FC<BadgeValueProps> = ({ children }) => (
  <span className="badge-count">{children}</span>
);
