import React from 'react';

interface WaveformProps {
  amplitudes: number[];
  isRecording: boolean;
}

const BAR_MIN = 4;
const BAR_MAX = 40;
const BAR_COUNT = 40;

export const Waveform: React.FC<WaveformProps> = ({ amplitudes, isRecording }) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      height: 48,
      gap: 3,
      width: '100%',
    }}
    aria-hidden="true"
  >
    {Array.from({ length: BAR_COUNT }).map((_, i) => {
      const amp = amplitudes[i] ?? 0;
      const height = isRecording ? BAR_MIN + amp * (BAR_MAX - BAR_MIN) : BAR_MIN;
      const opacity = isRecording && height > 20 ? 0.9 : 0.25;
      return (
        <div
          key={i}
          style={{
            flex: 1,
            height,
            background: 'var(--accent)',
            borderRadius: 2,
            opacity,
          }}
        />
      );
    })}
  </div>
);
