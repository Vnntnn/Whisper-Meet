import React from 'react';

interface ToggleProps {
  on: boolean;
  onChange: (next: boolean) => void;
  label: string;
}

export const Toggle: React.FC<ToggleProps> = ({ on, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    aria-label={label}
    className={on ? 'toggle on' : 'toggle'}
    onClick={() => onChange(!on)}
  />
);
