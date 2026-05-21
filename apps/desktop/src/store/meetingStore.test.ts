/**
 * Tests for meetingStore — invariant: user-edited segments are immutable to STT updates.
 *
 * Run with any TS-aware runner, e.g.:
 *   npx tsx apps/desktop/src/store/meetingStore.test.ts
 *
 * Sprint 1 ships no test runner in apps/desktop/package.json (only `tsc --noEmit`).
 * Wiring a runner is outside Sprint 1 scope (modifies package.json).
 */

import { useMeetingStore, TranscriptSegment } from './meetingStore';

export interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
}

function assertEq<T>(actual: T, expected: T, msg: string): void {
  if (actual !== expected) {
    throw new Error(
      `${msg}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
    );
  }
}

function resetStore(): void {
  useMeetingStore.setState({
    segments: [],
    speakers: [],
    summary: '',
    originalTexts: {},
    recordingState: 'idle',
    lastUserEditedId: null,
  });
}

function makeSegment(overrides: Partial<TranscriptSegment> = {}): TranscriptSegment {
  return {
    id: 'seg-1',
    text: 'original stt text',
    speaker_id: 'sp1',
    start_ms: 0,
    end_ms: 1000,
    source: 'stt',
    confidence: 0.9,
    locked: false,
    ...overrides,
  };
}

function test_user_edit_survives_stt_update(): void {
  resetStore();
  const store = useMeetingStore.getState();
  store.sttUpdateSegment(makeSegment());
  store.commitUserEdit('seg-1', 'user-fixed text');

  assertEq(
    useMeetingStore.getState().segments[0].text,
    'user-fixed text',
    'commit applied'
  );
  assertEq(
    useMeetingStore.getState().segments[0].source,
    'user_edited',
    'source flipped to user_edited'
  );

  store.sttUpdateSegment(
    makeSegment({ text: 'stt re-transcribed', confidence: 0.95 })
  );

  assertEq(
    useMeetingStore.getState().segments[0].text,
    'user-fixed text',
    'STT must NOT overwrite user_edited segment'
  );
  assertEq(
    useMeetingStore.getState().segments[0].source,
    'user_edited',
    'source stays user_edited after STT update'
  );
}

function test_undo_restores_original_stt(): void {
  resetStore();
  const store = useMeetingStore.getState();
  store.sttUpdateSegment(makeSegment({ id: 'seg-2', text: 'stt original' }));
  store.commitUserEdit('seg-2', 'changed by user');
  store.undoSegmentEdit('seg-2');

  assertEq(
    useMeetingStore.getState().segments[0].text,
    'stt original',
    'undo restored original STT text'
  );
  assertEq(
    useMeetingStore.getState().segments[0].source,
    'stt',
    'source reverted to stt'
  );
}

function test_stt_can_update_unedited_segment(): void {
  resetStore();
  const store = useMeetingStore.getState();
  store.sttUpdateSegment(makeSegment({ id: 'seg-3', text: 'partial' }));
  store.sttUpdateSegment(
    makeSegment({ id: 'seg-3', text: 'more complete transcription', confidence: 0.95 })
  );

  assertEq(
    useMeetingStore.getState().segments[0].text,
    'more complete transcription',
    'STT can re-transcribe segments that were never edited'
  );
}

function test_last_user_edited_tracking(): void {
  resetStore();
  const store = useMeetingStore.getState();
  store.sttUpdateSegment(makeSegment({ id: 'a' }));
  store.sttUpdateSegment(makeSegment({ id: 'b' }));

  store.commitUserEdit('a', 'edit a');
  assertEq(useMeetingStore.getState().lastUserEditedId, 'a', 'tracks first edit');

  store.commitUserEdit('b', 'edit b');
  assertEq(useMeetingStore.getState().lastUserEditedId, 'b', 'tracks most recent edit');

  store.undoSegmentEdit('b');
  assertEq(
    useMeetingStore.getState().lastUserEditedId,
    null,
    'cleared when undone matches lastUserEditedId'
  );
}

const tests: Array<{ name: string; fn: () => void }> = [
  {
    name: 'user-edited segments survive subsequent STT updates',
    fn: test_user_edit_survives_stt_update,
  },
  {
    name: 'undoSegmentEdit reverts to original STT text',
    fn: test_undo_restores_original_stt,
  },
  {
    name: 'STT updates apply normally to unedited segments',
    fn: test_stt_can_update_unedited_segment,
  },
  {
    name: 'lastUserEditedId tracks edits and clears on undo',
    fn: test_last_user_edited_tracking,
  },
];

export function runMeetingStoreTests(): TestResult[] {
  return tests.map(({ name, fn }) => {
    try {
      fn();
      return { name, passed: true };
    } catch (e) {
      return { name, passed: false, error: (e as Error).message };
    }
  });
}
