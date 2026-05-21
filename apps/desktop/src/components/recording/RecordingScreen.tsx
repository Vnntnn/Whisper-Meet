import React from 'react';
import { MicRing } from './MicRing';
import { StatsRow } from './StatsRow';
import { Waveform } from './Waveform';
import { ChunkStrip } from './ChunkStrip';
import { useRecordingStore } from '../../store/recordingStore';
import { useStatusStore } from '../../store/statusStore';

const TICK_MS = 100;
const AMP_MS = 120;
const CHUNK_MS = 3000;
const BAR_COUNT = 40;

export const RecordingScreen: React.FC = () => {
  const isRecording = useRecordingStore((s) => s.isRecording);
  const durationMs = useRecordingStore((s) => s.durationMs);
  const chunks = useRecordingStore((s) => s.chunks);
  const speechRatio = useRecordingStore((s) => s.speechRatio);
  const amplitudes = useRecordingStore((s) => s.amplitudes);
  const start = useRecordingStore((s) => s.start);
  const stop = useRecordingStore((s) => s.stop);
  const tick = useRecordingStore((s) => s.tick);
  const setAmplitudes = useRecordingStore((s) => s.setAmplitudes);
  const pushChunk = useRecordingStore((s) => s.pushChunk);
  const updateChunk = useRecordingStore((s) => s.updateChunk);
  const setSpeechRatio = useRecordingStore((s) => s.setSpeechRatio);
  const setStatus = useStatusStore((s) => s.setStatus);

  const handleToggle = () => {
    if (isRecording) {
      stop();
      setStatus('idle');
    } else {
      start();
      setStatus('recording');
    }
  };

  React.useEffect(() => {
    if (!isRecording) return;
    const ampTimer = window.setInterval(() => {
      const amps = Array.from({ length: BAR_COUNT }, () => 0.1 + Math.random() * 0.9);
      setAmplitudes(amps);
    }, AMP_MS);
    const tickTimer = window.setInterval(() => tick(TICK_MS), TICK_MS);
    let chunkIndex = 0;
    const chunkTimer = window.setInterval(() => {
      const id = `mock-${Date.now()}-${chunkIndex}`;
      pushChunk({ id, status: 'pending' });
      window.setTimeout(() => updateChunk(id, 'active'), 1000);
      window.setTimeout(() => updateChunk(id, 'done'), 2000);
      chunkIndex++;
      if (chunkIndex === 1) setSpeechRatio(0.64);
    }, CHUNK_MS);
    return () => {
      window.clearInterval(ampTimer);
      window.clearInterval(tickTimer);
      window.clearInterval(chunkTimer);
      setAmplitudes(new Array(BAR_COUNT).fill(0));
    };
  }, [isRecording, setAmplitudes, tick, pushChunk, updateChunk, setSpeechRatio]);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
      }}
    >
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 32,
          padding: '40px 32px 0',
          overflowY: 'auto',
        }}
      >
        <MicRing isRecording={isRecording} onToggle={handleToggle} />
        <StatsRow durationMs={durationMs} chunks={chunks.length} speechRatio={speechRatio} />
        <div style={{ width: '100%', maxWidth: 640 }}>
          <Waveform amplitudes={amplitudes} isRecording={isRecording} />
        </div>
      </div>
      <ChunkStrip chunks={chunks} />
    </div>
  );
};
