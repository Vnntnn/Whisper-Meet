import React from 'react';
import { SpeakerAvatar, AvatarVariant } from './SpeakerAvatar';
import { ActionTag } from './ActionTag';

interface SegmentBubbleProps {
  id: string;
  speakerInitials: string;
  speakerVariant: AvatarVariant;
  speakerName: string;
  timestamp: string;
  text: string;
  confidence: number;
  isActionItem: boolean;
  onCommitEdit: (id: string, text: string) => void;
  onFocus?: (id: string) => void;
}

export const SegmentBubble: React.FC<SegmentBubbleProps> = ({
  id,
  speakerInitials,
  speakerVariant,
  speakerName,
  timestamp,
  text,
  confidence,
  isActionItem,
  onCommitEdit,
  onFocus,
}) => {
  const lowConf = confidence < 0.7;

  const handleBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    const next = (e.currentTarget.textContent ?? '').trim();
    if (next.length > 0 && next !== text) {
      onCommitEdit(id, next);
    }
  };

  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', marginBottom: 14 }}>
      <SpeakerAvatar initials={speakerInitials} variant={speakerVariant} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 4 }}>
          <span style={{ fontSize: 11, fontWeight: 500, color: 'var(--text-primary)' }}>
            {speakerName}
          </span>
          <span style={{ fontSize: 10, color: 'var(--text-secondary)' }}>{timestamp}</span>
          {lowConf && (
            <span
              style={{
                fontSize: 9,
                padding: '1px 5px',
                borderRadius: 3,
                background: 'rgba(245,166,35,0.12)',
                color: 'var(--amber)',
                border: '0.5px solid rgba(245,166,35,0.25)',
              }}
            >
              low confidence
            </span>
          )}
        </div>

        <div
          contentEditable
          suppressContentEditableWarning
          spellCheck={false}
          role="textbox"
          aria-label={`Edit transcript segment from ${speakerName} at ${timestamp}`}
          className={lowConf ? 'seg-text low-conf' : 'seg-text'}
          onFocus={() => onFocus?.(id)}
          onBlur={handleBlur}
        >
          {text}
        </div>

        {isActionItem && <ActionTag />}
      </div>
    </div>
  );
};
