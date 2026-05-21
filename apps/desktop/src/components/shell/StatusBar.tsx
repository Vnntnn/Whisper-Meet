import React from 'react';
import { useStatusStore, PipelineStatus } from '../../store/statusStore';

interface StateMeta {
  color: string;
  label: string;
  blink: boolean;
}

const stateMeta: Record<PipelineStatus, StateMeta> = {
  idle: { color: 'var(--text-hint)', label: 'Idle', blink: false },
  recording: { color: 'var(--red)', label: 'Recording', blink: true },
  processing: { color: 'var(--amber)', label: 'Processing', blink: false },
  summarizing: { color: 'var(--accent)', label: 'Summarizing', blink: false },
};

export const StatusBar: React.FC = () => {
  const status = useStatusStore((s) => s.status);
  const meta = stateMeta[status];
  return (
    <footer
      role="status"
      aria-live="polite"
      style={{
        gridArea: 'statusbar',
        height: 30,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 14px',
        background: 'var(--bg-base)',
        borderTop: '0.5px solid var(--border)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span
          aria-hidden="true"
          style={{
            width: 6,
            height: 6,
            borderRadius: '50%',
            background: meta.color,
            animation: meta.blink ? 'blink 1.4s ease-in-out infinite' : 'none',
            display: 'inline-block',
          }}
        />
        <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{meta.label}</span>
      </div>
      <div
        style={{
          background: 'var(--bg-surface-2)',
          border: '0.5px solid var(--border)',
          padding: '2px 8px',
          fontSize: 10,
          color: 'var(--text-secondary)',
          borderRadius: 4,
        }}
      >
        local · 100% on-device
      </div>
    </footer>
  );
};
