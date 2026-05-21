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

// Tech terms get a YAKE bonus (lower score = more important).
export const TECH_TERMS_EN = new Set([
  'deploy', 'server', 'api', 'database', 'cache', 'redis',
  'docker', 'kubernetes', 'pipeline', 'staging', 'production',
  'branch', 'merge', 'commit', 'pull', 'request', 'ci', 'cd',
  'sla', 'latency', 'throughput', 'endpoint', 'microservice',
  'aws', 'cloud', 'backend', 'frontend', 'devops', 'security',
  'migration', 'refactor', 'deadline', 'test',
]);

// Thai action verbs get a YAKE bonus.
export const ACTION_VERBS_TH = new Set([
  'ตกลง', 'จะทำ', 'ต้องทำ', 'มอบหมาย', 'กำหนด',
  'จะส่ง', 'จะแก้', 'จะเพิ่ม', 'จะตรวจสอบ', 'รับผิดชอบ',
  'ดูแล', 'จัดการ',
]);

const TECH_BONUS = 0.6;   // multiplier < 1 lowers score → boosts ranking
const ACTION_BONUS = 0.7;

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
 * YAKE-style keyword scoring with Thai-specific bonuses.
 * Exported for tests + reuse.
 */
export function scoreKeyword(
  word: string,
  freq: number,
  total: number,
  firstPosFraction: number,
): number {
  const relFreq = freq / total;
  const posWeight = 1.0 / (1.0 + firstPosFraction);
  let base = (1.0 - relFreq) / posWeight;

  if (TECH_TERMS_EN.has(word)) {
    base *= TECH_BONUS;
  } else if (ACTION_VERBS_TH.has(word)) {
    base *= ACTION_BONUS;
  }
  return base;
}

/**
 * Extract bigrams that involve at least one English token.
 * Captures cross-language compounds like "deploy server" / "API gateway" /
 * "ตั้ง database". Single-language Thai bigrams are excluded — too noisy
 * without proper Thai segmentation.
 */
export function extractBigrams(words: string[]): string[] {
  const bigrams: string[] = [];
  const enFirst = /^[a-z]/;
  for (let i = 0; i < words.length - 1; i++) {
    const a = words[i];
    const b = words[i + 1];
    if (enFirst.test(a) || enFirst.test(b)) {
      bigrams.push(`${a} ${b}`);
    }
  }
  return bigrams;
}

/**
 * Extract top-N keywords using YAKE scoring + tech/action bonuses.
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

  // Cache first-position lookup (O(N) total instead of O(N²))
  const firstPos = new Map<string, number>();
  for (let i = 0; i < filtered.length; i++) {
    const w = filtered[i];
    if (!firstPos.has(w)) firstPos.set(w, i);
  }

  const total = filtered.length;
  const scores = new Map<string, number>();
  for (const [word, freq] of tf) {
    const fpFraction = (firstPos.get(word) ?? 0) / total;
    scores.set(word, scoreKeyword(word, freq, total, fpFraction));
  }

  return [...scores.entries()]
    .sort((a, b) => a[1] - b[1])
    .slice(0, topN);
}
