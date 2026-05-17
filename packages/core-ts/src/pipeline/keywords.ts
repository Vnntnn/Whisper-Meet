// keywords.ts — Simplified YAKE keyword extraction for Thai+English meeting text.
// No external dependencies. Runs in < 5ms for 14-segment transcripts.

const STOPWORDS_TH = new Set([
  'ที่', 'และ', 'ใน', 'ของ', 'เป็น', 'ไป', 'มา', 'ได้', 'ให้', 'กับ',
  'จะ', 'ว่า', 'แต่', 'หรือ', 'ไม่', 'อยู่', 'มี', 'ก็', 'แล้ว', 'เมื่อ',
  'โดย', 'จาก', 'นี้', 'นั้น', 'กัน', 'ยัง', 'ถ้า', 'ซึ่ง', 'ด้วย', 'เพื่อ',
]);

const STOPWORDS_EN = new Set([
  'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'have', 'has',
  'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should', 'may',
  'might', 'shall', 'can', 'need', 'for', 'of', 'in', 'on', 'at', 'to',
  'by', 'as', 'or', 'and', 'but', 'not', 'so', 'if', 'it', 'its',
]);

/**
 * Tokenize Thai+English mixed text.
 * Splits on whitespace and punctuation; lowercases everything.
 */
export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[\s!-/:-@[-`{-~＀-￯]+/)
    .filter(w => w.length > 1);
}

/**
 * Extract top-N keywords using simplified YAKE scoring.
 * Returns Array<[keyword, score]> sorted ascending — lower score = more important.
 * No external imports — safe for both Tauri and React Native contexts.
 */
export function extractKeywords(text: string, topN = 15): Array<[string, number]> {
  const words = tokenize(text);
  const filtered = words.filter(
    w => !STOPWORDS_TH.has(w) && !STOPWORDS_EN.has(w),
  );

  if (filtered.length === 0) return [];

  // Term frequency
  const tf = new Map<string, number>();
  for (const w of filtered) tf.set(w, (tf.get(w) ?? 0) + 1);

  // Cache first-position lookup for O(N) total instead of O(N²)
  const firstPos = new Map<string, number>();
  for (let i = 0; i < filtered.length; i++) {
    const w = filtered[i];
    if (!firstPos.has(w)) firstPos.set(w, i);
  }

  const scores = new Map<string, number>();
  for (const [word, freq] of tf) {
    const relFreq = freq / filtered.length;
    const fp = (firstPos.get(word) ?? 0) / filtered.length;
    const posWeight = 1.0 / (1.0 + fp);
    scores.set(word, (1 - relFreq) / posWeight);
  }

  return [...scores.entries()]
    .sort((a, b) => a[1] - b[1])
    .slice(0, topN);
}
