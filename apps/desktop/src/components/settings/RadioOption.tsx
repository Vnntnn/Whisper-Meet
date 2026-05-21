import React from 'react';

interface RadioOptionProps {
  selected: boolean;
  label: string;
  detail?: string;
  recommended?: boolean;
  onSelect: () => void;
}

export const RadioOption: React.FC<RadioOptionProps> = ({
  selected,
  label,
  detail,
  recommended,
  onSelect,
}) => (
  <button
    type="button"
    role="radio"
    aria-checked={selected}
    onClick={onSelect}
    className={selected ? 'radio-option selected' : 'radio-option'}
  >
    <span className="radio-dot" aria-hidden="true" />
    <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
      <span className="radio-label">{label}</span>
      {detail && <span className="radio-detail">{detail}</span>}
    </span>
    {recommended && (
      <span
        className="radio-tag"
        style={{
          fontSize: 10,
          padding: '2px 7px',
          borderRadius: 20,
          background: 'var(--accent-dim)',
          color: 'var(--accent)',
          border: '0.5px solid rgba(108,99,255,0.25)',
          whiteSpace: 'nowrap',
        }}
      >
        recommended
      </span>
    )}
  </button>
);
