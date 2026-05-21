import React from 'react';

interface StatsRowProps {
  durationMs: number;
  chunks: number;
  speechRatio: number | null;
}

const formatDuration = (ms: number): string => {
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};

const Divider: React.FC = () => (
  <span
    aria-hidden="true"
    style={{ width: '0.5px', height: 32, background: 'var(--border-strong)' }}
  />
);

const Stat: React.FC<{ value: string; label: string }> = ({ value, label }) => (
  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
    <span
      style={{
        fontSize: 22,
        fontVariantNumeric: 'tabular-nums',
        letterSpacing: '-0.02em',
        color: 'var(--text-primary)',
      }}
    >
      {value}
    </span>
    <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{label}</span>
  </div>
);

export const StatsRow: React.FC<StatsRowProps> = ({ durationMs, chunks, speechRatio }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 32 }}>
    <Stat value={formatDuration(durationMs)} label="Duration" />
    <Divider />
    <Stat value={String(chunks)} label="Chunks" />
    <Divider />
    <Stat
      value={speechRatio == null ? '—' : `${Math.round(speechRatio * 100)}%`}
      label="Speech ratio"
    />
  </div>
);
