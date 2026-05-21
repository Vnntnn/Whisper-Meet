import React from 'react';
import { SegmentBubble } from './SegmentBubble';
import { AvatarVariant } from './SpeakerAvatar';
import {
  useMeetingStore,
  selectSortedSegments,
  TranscriptSegment,
  Speaker,
} from '../../store/meetingStore';

const VARIANTS: AvatarVariant[] = ['a', 'b', 'c', 'd', 'e'];

const variantForSpeaker = (speakerId: string, speakers: Speaker[]): AvatarVariant => {
  const idx = speakers.findIndex((sp) => sp.id === speakerId);
  return VARIANTS[(idx >= 0 ? idx : 0) % VARIANTS.length];
};

const initialsFromName = (name: string): string => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2);
  return parts[0][0] + parts[1][0];
};

const formatTimestamp = (ms: number): string => {
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
};

const ACTION_PATTERN = /\b(TODO|action item|จะต้อง|ต้องทำ)\b/i;
const isActionText = (text: string): boolean => ACTION_PATTERN.test(text);

export const TranscriptScreen: React.FC = () => {
  const segments = useMeetingStore(selectSortedSegments);
  const speakers = useMeetingStore((s) => s.speakers);
  const commitUserEdit = useMeetingStore((s) => s.commitUserEdit);
  const lockSegment = useMeetingStore((s) => s.lockSegment);

  if (segments.length === 0) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          height: '100%',
          color: 'var(--text-secondary)',
          fontSize: 13,
          padding: 32,
          textAlign: 'center',
        }}
      >
        No transcript yet. Start recording to see segments appear here.
      </div>
    );
  }

  return (
    <div
      style={{
        height: '100%',
        overflowY: 'auto',
        padding: '24px 32px',
      }}
    >
      {segments.map((seg: TranscriptSegment) => {
        const speaker = speakers.find((sp) => sp.id === seg.speaker_id);
        const speakerName = speaker?.name ?? `Speaker ${seg.speaker_id}`;
        return (
          <SegmentBubble
            key={seg.id}
            id={seg.id}
            speakerInitials={initialsFromName(speakerName)}
            speakerVariant={variantForSpeaker(seg.speaker_id, speakers)}
            speakerName={speakerName}
            timestamp={formatTimestamp(seg.start_ms)}
            text={seg.text}
            confidence={seg.confidence}
            isActionItem={isActionText(seg.text)}
            onCommitEdit={commitUserEdit}
            onFocus={lockSegment}
          />
        );
      })}
    </div>
  );
};
