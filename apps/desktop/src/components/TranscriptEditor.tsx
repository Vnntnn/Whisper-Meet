// TranscriptEditor.tsx — Inline-editable transcript with STT-guard and Undo.
//
// KEY INVARIANTS (verified by meetingStore):
//   1. Segments displayed sorted ascending by start_ms.
//   2. Words with confidence < 0.7 → yellow underline on the entire segment text.
//   3. Click segment text → contentEditable focused, segment.locked = true.
//   4. On blur → commitUserEdit (source='user_edited', locked=false).
//   5. Cmd/Ctrl+Z inside an active edit → undoSegmentEdit (revert to STT text).
//   6. sttUpdateSegment skips source='user_edited' — enforced in the store.

import React, { useRef, useEffect, useCallback } from 'react';
import { useMeetingStore, selectSortedSegments, type TranscriptSegment } from '../store/meetingStore.js';

// ── Timestamp helper ──────────────────────────────────────────────────────────

function formatMs(ms: number): string {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

// ── Single editable segment row ───────────────────────────────────────────────

interface SegmentRowProps {
  seg: TranscriptSegment;
  speakerName: string;
  speakerColor: string;
  onFocus: (id: string) => void;
  onBlur: (id: string, text: string) => void;
  onUndo: (id: string) => void;
}

function SegmentRow({ seg, speakerName, speakerColor, onFocus, onBlur, onUndo }: SegmentRowProps): React.ReactElement {
  const ref = useRef<HTMLSpanElement>(null);

  // Sync store text into the DOM when not locked (e.g. STT update while not focused).
  useEffect(() => {
    if (!seg.locked && ref.current && ref.current.textContent !== seg.text) {
      ref.current.textContent = seg.text;
    }
  }, [seg.text, seg.locked]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLSpanElement>) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'z') {
        e.preventDefault();
        onUndo(seg.id);
        // Reflect undo immediately in the DOM span
        if (ref.current) ref.current.textContent = ref.current.textContent ?? '';
      }
    },
    [onUndo, seg.id],
  );

  const lowConfidence = seg.confidence < 0.7;
  const isUserEdited = seg.source === 'user_edited';

  return (
    <div style={styles.row}>
      {/* Timestamp */}
      <span style={styles.timestamp}>{formatMs(seg.start_ms)}</span>

      {/* Speaker badge */}
      <span style={{ ...styles.badge, backgroundColor: speakerColor }}>
        {speakerName}
      </span>

      {/* Segment text — contentEditable */}
      <span
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-label={`segment ${seg.id}`}
        style={{
          ...styles.text,
          // Yellow underline for low-confidence segments (entire text block)
          textDecoration: lowConfidence ? 'underline' : 'none',
          textDecorationColor: lowConfidence ? '#fbbf24' : 'transparent',
          textDecorationStyle: 'wavy',
          // Subtle italic for user-edited segments
          fontStyle: isUserEdited ? 'italic' : 'normal',
          outline: seg.locked ? '1px solid #3b82f6' : 'none',
          borderRadius: '3px',
        }}
        onFocus={() => onFocus(seg.id)}
        onBlur={(e) => onBlur(seg.id, e.currentTarget.textContent ?? '')}
        onKeyDown={handleKeyDown}
      >
        {seg.text}
      </span>

      {/* Markers */}
      {isUserEdited && (
        <span style={styles.editedMark} title="แก้ไขโดยผู้ใช้">✏️</span>
      )}
      {lowConfidence && (
        <span style={styles.lowConfMark} title={`ความเชื่อมั่น ${(seg.confidence * 100).toFixed(0)}%`}>
          ⚠
        </span>
      )}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export function TranscriptEditor(): React.ReactElement {
  const store = useMeetingStore();
  const sorted = selectSortedSegments(store);
  const speakers = store.speakers;

  const getSpeaker = (id: string) =>
    speakers.find(sp => sp.id === id) ?? { name: id === 'unknown' ? '?' : id, color: '#6b7280' };

  const handleFocus = useCallback(
    (id: string) => store.lockSegment(id),
    [store],
  );

  const handleBlur = useCallback(
    (id: string, text: string) => store.commitUserEdit(id, text),
    [store],
  );

  const handleUndo = useCallback(
    (id: string) => store.undoSegmentEdit(id),
    [store],
  );

  if (sorted.length === 0) {
    return (
      <div style={styles.empty}>
        ยังไม่มีข้อความ — เริ่มบันทึกเพื่อแสดงคำบรรยาย
      </div>
    );
  }

  return (
    <div style={styles.container} role="region" aria-label="คำบรรยาย">
      {sorted.map(seg => {
        const sp = getSpeaker(seg.speaker_id);
        return (
          <SegmentRow
            key={seg.id}
            seg={seg}
            speakerName={sp.name}
            speakerColor={sp.color}
            onFocus={handleFocus}
            onBlur={handleBlur}
            onUndo={handleUndo}
          />
        );
      })}
    </div>
  );
}

const styles = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    padding: '12px',
    background: '#111827',
    borderRadius: '8px',
    overflowY: 'auto',
    maxHeight: '60vh',
  },
  row: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '8px',
    padding: '6px 8px',
    borderRadius: '4px',
    background: '#1f2937',
  },
  timestamp: {
    color: '#6b7280',
    fontSize: '12px',
    minWidth: '42px',
    fontFamily: 'monospace',
    paddingTop: '2px',
  },
  badge: {
    color: '#fff',
    fontSize: '11px',
    padding: '2px 6px',
    borderRadius: '12px',
    whiteSpace: 'nowrap' as const,
    flexShrink: 0,
  },
  text: {
    flex: 1,
    color: '#f3f4f6',
    fontSize: '14px',
    lineHeight: '1.6',
    padding: '2px 4px',
    cursor: 'text',
    wordBreak: 'break-word' as const,
  },
  editedMark: {
    fontSize: '12px',
    flexShrink: 0,
  },
  lowConfMark: {
    color: '#fbbf24',
    fontSize: '12px',
    flexShrink: 0,
  },
  empty: {
    color: '#6b7280',
    textAlign: 'center' as const,
    padding: '32px',
    fontSize: '14px',
  },
} satisfies Record<string, React.CSSProperties>;
