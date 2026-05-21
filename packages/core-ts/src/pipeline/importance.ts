// importance.ts — Segment importance scoring for meeting summarization pre-filter.

import { tokenize } from './keywords.js';

const ACTION_WORDS = new Set([
  // Thai action words
  'ตกลง', 'จะทำ', 'ต้องทำ', 'มอบหมาย', 'กำหนด',
  // English action words
  'deadline', 'action', 'todo', 'must', 'assign', 'commit', 'plan',
]);

// Total distinct action words (10) matches BLUEPRINT §9.3 divisor
const ACTION_DIVISOR = 10;

/**
 * Score segment importance on a 0.0–1.0 scale.
 * Formula: kwHit×0.5 + actionHit×0.3 + lengthScore×0.2
 *
 * @param segment  Raw segment text (Thai+English).
 * @param keywords Keyword array from extractKeywords() — [word, score] pairs.
 */
export function scoreImportance(
  segment: string,
  keywords: Array<[string, number]>,
): number {
  const words = new Set(tokenize(segment));
  const kwSet = new Set(keywords.map(([w]) => w));

  const kwHit = [...words].filter(w => kwSet.has(w)).length / Math.max(kwSet.size, 1);
  const actionHit = [...words].filter(w => ACTION_WORDS.has(w)).length / ACTION_DIVISOR;
  const lengthScore = Math.min(segment.length / 200, 1.0);

  return Math.min(1.0, kwHit * 0.5 + actionHit * 0.3 + lengthScore * 0.2);
}

// ── V2: speaker-rarity + question penalty (opt-spec §2.4) ────────────────────

const QUESTION_SUFFIXES = ['?', 'ไหม', 'ไหมครับ', 'ไหมคะ', 'หรือไม่'];

function endsWithQuestion(s: string): boolean {
  const trimmed = s.trim();
  return QUESTION_SUFFIXES.some(suffix => trimmed.endsWith(suffix));
}

/**
 * Score segment importance with speaker context.
 *
 * Rarity bonus: speakers contributing < 15% of segments get +0.15 — they
 * tend to make the decisive statements in IT meetings.
 *
 * Question penalty: −0.1 for sentences ending with ? / ไหม — questions
 * rarely encode action items.
 */
export function scoreImportanceV2(
  segment: string,
  keywords: Set<string>,
  speakerSegmentCount: Map<string, number>,
  totalSegments: number,
  speakerId: string,
): number {
  const words = new Set(tokenize(segment));
  const kwHit = [...words].filter(w => keywords.has(w)).length / Math.max(keywords.size, 1);
  const actionHit = [...words].filter(w => ACTION_WORDS.has(w)).length / ACTION_DIVISOR;
  const lengthScore = Math.min(segment.length / 200, 1.0);

  const speakerRatio = totalSegments > 0
    ? (speakerSegmentCount.get(speakerId) ?? 0) / totalSegments
    : 0;
  const rarityBonus = speakerRatio > 0 && speakerRatio < 0.15 ? 0.15 : 0;

  const qPenalty = endsWithQuestion(segment) ? -0.1 : 0;

  return Math.max(
    0,
    Math.min(1, kwHit * 0.45 + actionHit * 0.3 + lengthScore * 0.15 + rarityBonus + qPenalty),
  );
}
