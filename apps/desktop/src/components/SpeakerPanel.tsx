// SpeakerPanel.tsx — Speaker list with inline rename.
// Renaming persists via Zustand persist middleware (survives refresh).

import React, { useState, useRef, useCallback, useEffect } from 'react';
import { useMeetingStore, type Speaker } from '../store/meetingStore.js';

interface SpeakerCardProps {
  speaker: Speaker;
  onRename: (id: string, name: string) => void;
  segmentCount: number;
}

function SpeakerCard({ speaker, onRename, segmentCount }: SpeakerCardProps): React.ReactElement {
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(speaker.name);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  const commit = useCallback(() => {
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== speaker.name) {
      onRename(speaker.id, trimmed);
    } else {
      setDraftName(speaker.name); // revert on empty / unchanged
    }
    setEditing(false);
  }, [draftName, onRename, speaker.id, speaker.name]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') commit();
    if (e.key === 'Escape') { setDraftName(speaker.name); setEditing(false); }
  };

  return (
    <div style={styles.card}>
      {/* Color badge / avatar */}
      <button
        style={{ ...styles.badge, backgroundColor: speaker.color }}
        onClick={() => setEditing(true)}
        aria-label={`เปลี่ยนชื่อ ${speaker.name}`}
        title="คลิกเพื่อเปลี่ยนชื่อ"
      >
        {speaker.name.charAt(0).toUpperCase()}
      </button>

      {editing ? (
        <input
          ref={inputRef}
          value={draftName}
          onChange={e => setDraftName(e.target.value)}
          onBlur={commit}
          onKeyDown={handleKeyDown}
          style={styles.nameInput}
          maxLength={40}
          aria-label="ชื่อผู้พูด"
        />
      ) : (
        <button
          style={styles.nameBtn}
          onClick={() => setEditing(true)}
          aria-label={`เปลี่ยนชื่อ ${speaker.name}`}
        >
          {speaker.name}
        </button>
      )}

      <span style={styles.segCount}>
        {segmentCount} ประโยค
      </span>
    </div>
  );
}

export function SpeakerPanel(): React.ReactElement {
  const speakers = useMeetingStore(s => s.speakers);
  const segments = useMeetingStore(s => s.segments);
  const renameSpeaker = useMeetingStore(s => s.renameSpeaker);

  const countForSpeaker = (id: string) =>
    segments.filter(seg => seg.speaker_id === id).length;

  if (speakers.length === 0) {
    return (
      <div style={styles.empty}>
        ยังไม่มีผู้พูด — ผู้พูดจะปรากฏเมื่อบันทึกเสียง
      </div>
    );
  }

  return (
    <div style={styles.container}>
      <h3 style={styles.heading}>ผู้พูด</h3>
      <div style={styles.list}>
        {speakers.map(sp => (
          <SpeakerCard
            key={sp.id}
            speaker={sp}
            onRename={renameSpeaker}
            segmentCount={countForSpeaker(sp.id)}
          />
        ))}
      </div>
    </div>
  );
}

const styles = {
  container: {
    padding: '12px',
    background: '#1f2937',
    borderRadius: '8px',
  },
  heading: {
    color: '#e5e7eb',
    fontSize: '14px',
    fontWeight: 600,
    marginBottom: '8px',
    margin: '0 0 8px 0',
  },
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
  },
  card: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    padding: '8px',
    background: '#111827',
    borderRadius: '6px',
  },
  badge: {
    width: '32px',
    height: '32px',
    borderRadius: '50%',
    border: 'none',
    color: '#fff',
    fontSize: '14px',
    fontWeight: 700,
    cursor: 'pointer',
    flexShrink: 0,
  },
  nameBtn: {
    background: 'none',
    border: 'none',
    color: '#f3f4f6',
    fontSize: '14px',
    cursor: 'pointer',
    padding: '2px 4px',
    borderRadius: '4px',
    textAlign: 'left' as const,
    flex: 1,
  },
  nameInput: {
    background: '#374151',
    border: '1px solid #4b5563',
    borderRadius: '4px',
    color: '#f3f4f6',
    fontSize: '14px',
    padding: '2px 6px',
    flex: 1,
  },
  segCount: {
    color: '#6b7280',
    fontSize: '12px',
    whiteSpace: 'nowrap' as const,
  },
  empty: {
    color: '#6b7280',
    padding: '16px',
    fontSize: '13px',
    textAlign: 'center' as const,
  },
} satisfies Record<string, React.CSSProperties>;
