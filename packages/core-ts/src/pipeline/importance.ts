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
