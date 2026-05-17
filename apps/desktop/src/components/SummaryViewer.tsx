// SummaryViewer.tsx — Displays the LLM-generated meeting summary.

import React from 'react';
import { useMeetingStore } from '../store/meetingStore.js';

export function SummaryViewer(): React.ReactElement {
  const summary = useMeetingStore(s => s.summary);
  const recordingState = useMeetingStore(s => s.recordingState);
  const isSummarizing = recordingState === 'summarizing';

  if (isSummarizing) {
    return (
      <div style={styles.container}>
        <div style={styles.spinner}>
          <span style={styles.spinnerIcon}>⏳</span>
          <span style={styles.spinnerText}>กำลังสรุปการประชุม…</span>
        </div>
      </div>
    );
  }

  if (!summary) {
    return (
      <div style={styles.container}>
        <p style={styles.placeholder}>
          กดปุ่ม "สรุปการประชุม" เพื่อสร้างสรุปอัตโนมัติ
        </p>
      </div>
    );
  }

  // Render each paragraph as its own block (simple markdown-like formatting).
  const paragraphs = summary.split(/\n+/).filter(p => p.trim().length > 0);

  return (
    <div style={styles.container}>
      <h3 style={styles.heading}>สรุปการประชุม</h3>
      <div style={styles.content}>
        {paragraphs.map((para, i) => (
          <p key={i} style={styles.paragraph}>
            {para}
          </p>
        ))}
      </div>
      <button
        style={styles.copyBtn}
        onClick={() => navigator.clipboard.writeText(summary).catch(() => undefined)}
        title="คัดลอกสรุป"
      >
        📋 คัดลอก
      </button>
    </div>
  );
}

const styles = {
  container: {
    padding: '16px',
    background: '#1f2937',
    borderRadius: '8px',
    minHeight: '80px',
  },
  heading: {
    color: '#a78bfa',
    fontSize: '15px',
    fontWeight: 600,
    margin: '0 0 12px 0',
  },
  content: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
  paragraph: {
    color: '#e5e7eb',
    fontSize: '14px',
    lineHeight: '1.7',
    margin: 0,
  },
  placeholder: {
    color: '#6b7280',
    fontSize: '13px',
    textAlign: 'center' as const,
    margin: '16px 0',
  },
  spinner: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '10px',
    padding: '24px',
  },
  spinnerIcon: {
    fontSize: '20px',
  },
  spinnerText: {
    color: '#9ca3af',
    fontSize: '14px',
  },
  copyBtn: {
    marginTop: '12px',
    background: 'none',
    border: '1px solid #374151',
    borderRadius: '6px',
    color: '#9ca3af',
    padding: '6px 12px',
    cursor: 'pointer',
    fontSize: '13px',
  },
} satisfies Record<string, React.CSSProperties>;
