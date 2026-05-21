// action_detector.ts — Heuristic action-item detector (opt-spec §4.3).
//
// Pre-tags segments before they hit the LLM so the cluster prompt can hint
// "action_items: …". Heuristics are cheap (<1ms per segment) and language-aware
// for the Thai+English IT meeting context. False positives are acceptable —
// the LLM filters in the final summarization step.

import { tokenize } from './keywords.js';

export interface ActionSignal {
  hasAssignee: boolean;
  hasDeadline: boolean;
  hasCommitVerb: boolean;
  /** Combined heuristic score in 0.0–1.0. */
  score: number;
}

const COMMIT_VERBS_TH = new Set([
  'จะทำ', 'ต้องทำ', 'รับผิดชอบ', 'ดูแล', 'จัดการ',
  'จะส่ง', 'จะแก้', 'จะเพิ่ม', 'จะตรวจสอบ', 'มอบหมาย',
  'ตกลง', 'กำหนด',
]);

const DEADLINE_PATTERNS: RegExp[] = [
  /วันจันทร์|วันอังคาร|วันพุธ|วันพฤหัสบดี|วันพฤหัส|วันศุกร์|วันเสาร์|วันอาทิตย์/,
  /สัปดาห์หน้า|เดือนหน้า|พรุ่งนี้|ภายใน\s*\d+/,
  /deadline|by\s+\w+day|end of (?:week|month|quarter)/i,
];

const ASSIGNEE_PATTERN = /(?:นาย|นาง|นางสาว|คุณ|ทีม|ผม|เรา)/;
const COMMIT_VERBS_EN = /\b(?:will|must|should|need\s+to|have\s+to)\b/i;

export function detectAction(segment: string): ActionSignal {
  const words = tokenize(segment);

  const hasCommitVerb =
    words.some((w) => COMMIT_VERBS_TH.has(w)) || COMMIT_VERBS_EN.test(segment);
  const hasDeadline = DEADLINE_PATTERNS.some((p) => p.test(segment));
  const hasAssignee = ASSIGNEE_PATTERN.test(segment);

  const score =
    (hasCommitVerb ? 0.5 : 0) + (hasDeadline ? 0.3 : 0) + (hasAssignee ? 0.2 : 0);

  return { hasAssignee, hasDeadline, hasCommitVerb, score };
}

/**
 * Filter a batch of segments to those that look like action items.
 * Threshold tuned so single-signal segments don't qualify alone.
 */
export function filterActionSegments(
  segments: string[],
  threshold = 0.5,
): Array<{ index: number; segment: string; signal: ActionSignal }> {
  return segments
    .map((segment, index) => ({ index, segment, signal: detectAction(segment) }))
    .filter((x) => x.signal.score >= threshold);
}
