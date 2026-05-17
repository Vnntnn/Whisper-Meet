// RecordingControl.tsx — Start / Stop / Summarize controls with state indicators.

import React from 'react';
import { useMeetingStore } from '../store/meetingStore.js';
import { usePipeline } from '../hooks/usePipeline.js';

const STATE_LABEL: Record<string, string> = {
  idle: 'พร้อมบันทึก',
  recording: 'กำลังบันทึก…',
  processing: 'กำลังประมวลผล…',
  summarizing: 'กำลังสรุป…',
};

export function RecordingControl(): React.ReactElement {
  const recordingState = useMeetingStore(s => s.recordingState);
  const segments = useMeetingStore(s => s.segments);
  const { startRecording, stopRecording, generateSummary, loadModel, unloadModel } =
    usePipeline();

  const isIdle = recordingState === 'idle';
  const isRecording = recordingState === 'recording';
  const isBusy = recordingState === 'processing' || recordingState === 'summarizing';

  const handleStart = async () => {
    await loadModel('whisper-tiny');
    await startRecording();
  };

  const handleStop = async () => {
    await stopRecording();
  };

  const handleSummarize = async () => {
    // RULE-M1: unload Whisper before loading LLM
    await unloadModel('whisper-tiny');
    await loadModel('qwen2.5-0.5b-q4');
    const prompt = segments.map(s => s.text).join('\n');
    await generateSummary(prompt, 400);
    await unloadModel('qwen2.5-0.5b-q4');
  };

  return (
    <div style={styles.container}>
      <span style={styles.stateLabel}>{STATE_LABEL[recordingState]}</span>

      {/* Recording state indicator dot */}
      <span
        style={{
          ...styles.dot,
          backgroundColor: isRecording ? '#ef4444' : '#9ca3af',
          animation: isRecording ? 'pulse 1.2s infinite' : 'none',
        }}
      />

      {isIdle && (
        <button style={styles.primaryBtn} onClick={handleStart}>
          ▶ เริ่มบันทึก
        </button>
      )}

      {isRecording && (
        <button style={styles.stopBtn} onClick={handleStop}>
          ■ หยุดบันทึก
        </button>
      )}

      {isIdle && segments.length > 0 && (
        <button style={styles.secondaryBtn} onClick={handleSummarize}>
          ✦ สรุปการประชุม
        </button>
      )}

      {isBusy && (
        <span style={styles.spinner} role="status" aria-label="กำลังประมวลผล">
          ⏳
        </span>
      )}
    </div>
  );
}

const styles = {
  container: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    padding: '12px 16px',
    background: '#1f2937',
    borderRadius: '8px',
  },
  stateLabel: {
    color: '#e5e7eb',
    fontSize: '14px',
    minWidth: '140px',
  },
  dot: {
    width: '10px',
    height: '10px',
    borderRadius: '50%',
    flexShrink: 0,
  },
  primaryBtn: {
    background: '#2563eb',
    color: '#fff',
    border: 'none',
    borderRadius: '6px',
    padding: '8px 16px',
    cursor: 'pointer',
    fontSize: '14px',
  },
  stopBtn: {
    background: '#ef4444',
    color: '#fff',
    border: 'none',
    borderRadius: '6px',
    padding: '8px 16px',
    cursor: 'pointer',
    fontSize: '14px',
  },
  secondaryBtn: {
    background: '#7c3aed',
    color: '#fff',
    border: 'none',
    borderRadius: '6px',
    padding: '8px 16px',
    cursor: 'pointer',
    fontSize: '14px',
  },
  spinner: {
    fontSize: '18px',
  },
} satisfies Record<string, React.CSSProperties>;
