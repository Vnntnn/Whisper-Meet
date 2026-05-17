// summarizer.ts — LLM orchestration: keywords → clustering → importance → summarize.
// Uses dependency injection for the LLM call — no platform-specific imports.

import { extractKeywords } from './keywords.js';
import { clusterSegments } from './clustering.js';
import { scoreImportance } from './importance.js';
import type { TranscriptSegment } from '../storage/transcript.js';

// ── LLM adapter interface (injected by caller) ────────────────────────────────

export interface LLMAdapter {
  generate(prompt: string, maxTokens: number): Promise<string>;
}

// ── ChatML prompt builders (must match CLAUDE.md template exactly) ────────────

const SYSTEM_PROMPT =
  'คุณเป็นผู้ช่วยสรุปการประชุม สรุปเป็นภาษาไทย\n' +
  'รักษาคำศัพท์เทคนิคภาษาอังกฤษไว้ตามเดิม เช่น deploy, server, API, database\n' +
  'ตอบสั้นกระชับ ไม่เกิน 3-4 ประโยค';

export function buildClusterPrompt(clusterText: string): string {
  return (
    `<|im_start|>system\n${SYSTEM_PROMPT}<|im_end|>\n` +
    `<|im_start|>user\n${clusterText}<|im_end|>\n` +
    `<|im_start|>assistant\n`
  );
}

export function buildMergePrompt(clusterSummaries: string[]): string {
  const combined = clusterSummaries.join('\n\n');
  return (
    `<|im_start|>system\n${SYSTEM_PROMPT}<|im_end|>\n` +
    `<|im_start|>user\n${combined}<|im_end|>\n` +
    `<|im_start|>assistant\n`
  );
}

// ── Importance filter ─────────────────────────────────────────────────────────

const IMPORTANCE_THRESHOLD = 0.1;

function filterByImportance(
  segments: TranscriptSegment[],
  clusterIds: number[],
  keywords: Array<[string, number]>,
): Array<{ seg: TranscriptSegment; clusterId: number }> {
  return segments
    .map((seg, i) => ({ seg, clusterId: clusterIds[i], score: scoreImportance(seg.text, keywords) }))
    .filter(({ score }) => score >= IMPORTANCE_THRESHOLD)
    .map(({ seg, clusterId }) => ({ seg, clusterId }));
}

function groupByCluster(
  items: Array<{ seg: TranscriptSegment; clusterId: number }>,
): Map<number, TranscriptSegment[]> {
  const groups = new Map<number, TranscriptSegment[]>();
  for (const { seg, clusterId } of items) {
    if (!groups.has(clusterId)) groups.set(clusterId, []);
    groups.get(clusterId)!.push(seg);
  }
  return groups;
}

// ── Main entry point ──────────────────────────────────────────────────────────

/**
 * Summarize a meeting transcript using sequential LLM calls (CONSTRAINT-03 compliant).
 * The caller injects `llmAdapter` — Tauri calls generate_summary command, RN calls TurboModule.
 *
 * Pipeline:
 *   1. extractKeywords(all text)
 *   2. clusterSegments(k=4)
 *   3. filterByImportance(threshold=0.1)
 *   4. for each cluster: llmAdapter.generate(clusterPrompt, 200 tokens)
 *   5. llmAdapter.generate(mergePrompt, 400 tokens)
 */
export async function summarizeMeeting(
  segments: TranscriptSegment[],
  llmAdapter: LLMAdapter,
): Promise<string> {
  if (segments.length < 3) {
    return 'ไม่มีเนื้อหาการประชุมที่ตรวจพบ';
  }

  const allText = segments.map(s => s.text).join(' ');
  const keywords = extractKeywords(allText, 15);

  const k = Math.min(4, segments.length);
  const clusterIds = clusterSegments(segments.map(s => s.text), k);

  const important = filterByImportance(segments, clusterIds, keywords);
  const byCluster = groupByCluster(important);

  if (byCluster.size === 0) {
    return 'ไม่มีเนื้อหาการประชุมที่ตรวจพบ';
  }

  const clusterSummaries: string[] = [];
  for (const [, clusterSegs] of byCluster) {
    const clusterText = clusterSegs.map(s => s.text).join('\n');
    const prompt = buildClusterPrompt(clusterText);
    const summary = await llmAdapter.generate(prompt, 200);
    clusterSummaries.push(summary);
  }

  if (clusterSummaries.length === 1) {
    return clusterSummaries[0];
  }

  const mergePrompt = buildMergePrompt(clusterSummaries);
  return llmAdapter.generate(mergePrompt, 400);
}

export type { TranscriptSegment };
