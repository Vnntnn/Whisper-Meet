import React from 'react';
import { Chunk, ChunkStatus } from '../../store/recordingStore';

const pillStyle = (status: ChunkStatus): React.CSSProperties => {
  const base: React.CSSProperties = {
    fontSize: 10,
    padding: '2px 8px',
    borderRadius: 20,
    flexShrink: 0,
    whiteSpace: 'nowrap',
  };
  switch (status) {
    case 'done':
      return {
        ...base,
        background: 'var(--teal-dim)',
        color: 'var(--teal)',
        border: '0.5px solid rgba(29,201,158,0.25)',
      };
    case 'active':
      return {
        ...base,
        background: 'var(--accent-dim)',
        color: 'var(--accent)',
        border: '0.5px solid rgba(108,99,255,0.3)',
      };
    case 'pending':
      return {
        ...base,
        background: 'var(--bg-surface-2)',
        color: 'var(--text-secondary)',
        border: '0.5px solid var(--border)',
      };
  }
};

interface ChunkStripProps {
  chunks: Chunk[];
}

export const ChunkStrip: React.FC<ChunkStripProps> = ({ chunks }) => (
  <div
    style={{
      borderTop: '0.5px solid var(--border)',
      padding: 10,
      display: 'flex',
      flexDirection: 'column',
      gap: 6,
    }}
  >
    <span style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Chunks</span>
    <div style={{ display: 'flex', gap: 6, overflowX: 'auto' }}>
      {chunks.length === 0 ? (
        <span style={{ fontSize: 10, color: 'var(--text-hint)' }}>No chunks yet</span>
      ) : (
        chunks.map((c, i) => (
          <span key={c.id} style={pillStyle(c.status)}>
            #{i + 1}
          </span>
        ))
      )}
    </div>
  </div>
);
