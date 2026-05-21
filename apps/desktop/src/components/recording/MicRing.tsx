import React from 'react';
import { Icon } from '../shared/Icon';

interface MicRingProps {
  isRecording: boolean;
  progress?: number;
  onToggle: () => void;
}

const CIRCUMFERENCE = 339;

export const MicRing: React.FC<MicRingProps> = ({ isRecording, progress = 0, onToggle }) => {
  const clamped = Math.max(0, Math.min(1, progress));
  const offset = isRecording ? CIRCUMFERENCE * (1 - clamped) : CIRCUMFERENCE;
  return (
    <div style={{ position: 'relative', width: 120, height: 120 }}>
      <svg
        width="120"
        height="120"
        viewBox="0 0 120 120"
        style={{ position: 'absolute', transform: 'rotate(-90deg)' }}
      >
        <circle cx="60" cy="60" r="54" fill="none" stroke="var(--border-strong)" strokeWidth="2" />
        <circle
          cx="60"
          cy="60"
          r="54"
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 0.4s ease' }}
        />
      </svg>
      <button
        onClick={onToggle}
        aria-label={isRecording ? 'Stop recording' : 'Start recording'}
        style={{
          position: 'absolute',
          inset: 24,
          width: 72,
          height: 72,
          borderRadius: '50%',
          background: isRecording ? 'var(--red)' : 'var(--accent)',
          border: 'none',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#fff',
          animation: isRecording ? 'micPulse 2s ease-in-out infinite' : 'none',
        }}
      >
        <Icon name={isRecording ? 'player-stop' : 'microphone'} size={26} />
      </button>
    </div>
  );
};
