import React from 'react';

interface SelectOption<T> {
  value: T;
  label: string;
}

interface SelectInputProps<T extends string | number> {
  value: T;
  options: Array<SelectOption<T>>;
  onChange: (value: T) => void;
  label: string;
}

export function SelectInput<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: SelectInputProps<T>): React.ReactElement {
  return (
    <select
      aria-label={label}
      value={String(value)}
      onChange={(e) => {
        const raw = e.target.value;
        const found = options.find((o) => String(o.value) === raw);
        if (found) onChange(found.value);
      }}
      style={{
        background: 'var(--bg-surface)',
        border: '0.5px solid var(--border)',
        borderRadius: 8,
        padding: '10px 12px',
        fontSize: 13,
        color: 'var(--text-primary)',
        cursor: 'pointer',
        width: '100%',
        appearance: 'none',
      }}
    >
      {options.map((opt) => (
        <option key={String(opt.value)} value={String(opt.value)}>
          {opt.label}
        </option>
      ))}
    </select>
  );
}
