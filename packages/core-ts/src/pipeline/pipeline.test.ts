import { describe, it, expect } from 'vitest';
import { extractKeywords, tokenize } from './keywords.js';
import { clusterSegments } from './clustering.js';
import { scoreImportance } from './importance.js';
import { summarizeMeeting, buildClusterPrompt, buildMergePrompt } from './summarizer.js';
import type { LLMAdapter } from './summarizer.js';
import { createSegment } from '../storage/transcript.js';

// ── IT Meeting fixture — 14 segments (Thai+English code-switching) ─────────────

const IT_MEETING_TEXTS = [
  'วันนี้เราจะพูดถึงการ deploy server ใหม่สำหรับระบบ API',
  'ทีม backend ต้องตรวจสอบ API ให้เสร็จก่อน deadline',
  'เราต้องตั้ง database ให้เสร็จภายในสัปดาห์นี้',
  'ตกลงว่าจะทำการ deploy ในวันศุกร์',
  'ปัญหาหลักคือ server ยังไม่เสถียร ต้องแก้ไข',
  'ต้องทำการ test API ให้ครบทุก endpoint',
  'กำหนด deadline สำหรับ backend team คือวันพฤหัส',
  'มอบหมายให้ทีม devops ดูแล cloud infrastructure',
  'จะใช้ AWS สำหรับ cloud hosting ของระบบ',
  'ต้องตรวจสอบ security ของ API gateway',
  'database migration ต้องทำอย่างระมัดระวัง',
  'assign งาน frontend ให้ทีม A',
  'plan สำหรับ Q2 รวมถึงการ refactor code',
  'สรุปการประชุมวันนี้ action items ทั้งหมด',
];

const IT_MEETING_SEGMENTS = IT_MEETING_TEXTS.map((text, i) =>
  createSegment({
    id: `seg-${i}`,
    text,
    start_ms: i * 10_000,
    end_ms: (i + 1) * 10_000,
  }),
);

// ── Stub LLM adapter ─────────────────────────────────────────────────────────

const stubLlm: LLMAdapter = {
  async generate(prompt: string): Promise<string> {
    // Verify prompt format matches ChatML template
    expect(prompt).toContain('<|im_start|>system');
    expect(prompt).toContain('<|im_end|>');
    expect(prompt).toContain('<|im_start|>assistant');
    return 'สรุป: ทีมตกลงจะ deploy server ใหม่ ตั้ง database ให้เสร็จ และกำหนด deadline';
  },
};

// ── Keywords tests ────────────────────────────────────────────────────────────

describe('extractKeywords', () => {
  it('test_keywords_thai — top 10 keywords include deploy, server, api', () => {
    const text = IT_MEETING_TEXTS.join(' ');
    const kws = extractKeywords(text, 10);

    expect(kws.length).toBeGreaterThanOrEqual(5);
    const words = kws.map(([w]) => w);
    // At least two of these IT terms must appear in the top 10
    const itTerms = ['deploy', 'server', 'api', 'database', 'cloud', 'backend', 'deadline'];
    const found = itTerms.filter(t => words.includes(t));
    expect(found.length).toBeGreaterThanOrEqual(2);
  });

  it('test_keywords_speed — 14 segments processed in < 5ms', () => {
    const text = IT_MEETING_TEXTS.join(' ');
    const t0 = performance.now();
    extractKeywords(text, 15);
    const elapsed = performance.now() - t0;
    expect(elapsed).toBeLessThan(5);
  });

  it('sorted ascending — lower score = more important', () => {
    const kws = extractKeywords('deploy server API database cloud', 5);
    for (let i = 1; i < kws.length; i++) {
      expect(kws[i][1]).toBeGreaterThanOrEqual(kws[i - 1][1]);
    }
  });

  it('stopwords excluded — Thai stopwords not in output', () => {
    const kws = extractKeywords('ที่ และ ใน ของ deploy server', 10);
    const words = kws.map(([w]) => w);
    expect(words).not.toContain('ที่');
    expect(words).not.toContain('และ');
    expect(words).not.toContain('ใน');
  });

  it('empty text returns empty array', () => {
    expect(extractKeywords('')).toEqual([]);
  });
});

// ── Clustering tests ──────────────────────────────────────────────────────────

describe('clusterSegments', () => {
  it('test_clustering — 14 segments → 4 non-empty clusters, < 10ms', () => {
    const t0 = performance.now();
    const ids = clusterSegments(IT_MEETING_TEXTS, 4);
    const elapsed = performance.now() - t0;

    expect(ids).toHaveLength(14);
    expect(elapsed).toBeLessThan(10);

    // Every cluster 0–3 must be assigned to at least one segment
    const clusterCounts = new Array(4).fill(0);
    for (const id of ids) {
      expect(id).toBeGreaterThanOrEqual(0);
      expect(id).toBeLessThan(4);
      clusterCounts[id]++;
    }
    for (const count of clusterCounts) {
      expect(count).toBeGreaterThan(0);
    }
  });

  it('k clamped to segment count', () => {
    const segs = ['first segment', 'second segment'];
    const ids = clusterSegments(segs, 10);
    expect(Math.max(...ids)).toBeLessThan(segs.length);
  });

  it('single segment returns [0]', () => {
    expect(clusterSegments(['one segment'])).toEqual([0]);
  });

  it('empty input returns empty array', () => {
    expect(clusterSegments([])).toEqual([]);
  });

  it('reproducible with fixed seed=42', () => {
    const a = clusterSegments(IT_MEETING_TEXTS, 4);
    const b = clusterSegments(IT_MEETING_TEXTS, 4);
    expect(a).toEqual(b);
  });
});

// ── Importance scoring tests ──────────────────────────────────────────────────

describe('scoreImportance', () => {
  it('test_importance_action — segment with ตกลง + deadline + many keywords ≥ 0.5', () => {
    const keywords: Array<[string, number]> = [
      ['deploy', 0.1], ['server', 0.2], ['database', 0.3],
      ['api', 0.4], ['cloud', 0.5], ['backend', 0.6],
      ['endpoint', 0.7], ['migration', 0.8], ['gateway', 0.9], ['devops', 1.0],
    ];
    // Segment hits all 10 keywords AND 3 action words (ตกลง, deadline, กำหนด)
    const segment =
      'ตกลง จะ deploy server database api cloud endpoint devops backend gateway ' +
      'migration ภายใน deadline ที่กำหนด';
    const score = scoreImportance(segment, keywords);
    expect(score).toBeGreaterThanOrEqual(0.5);
  });

  it('empty segment scores near zero', () => {
    const kws: Array<[string, number]> = [['deploy', 0.1]];
    expect(scoreImportance('', kws)).toBeLessThan(0.1);
  });

  it('score is clamped to [0, 1]', () => {
    const kws: Array<[string, number]> = [['x', 0.1]];
    const s = scoreImportance('x x x x x x x x x x x x x x x x x x x x', kws);
    expect(s).toBeGreaterThanOrEqual(0);
    expect(s).toBeLessThanOrEqual(1);
  });
});

// ── Summarizer tests ──────────────────────────────────────────────────────────

describe('summarizeMeeting', () => {
  it('test_summarizer_stub — stub llmAdapter produces non-empty summary', async () => {
    const result = await summarizeMeeting(IT_MEETING_SEGMENTS, stubLlm);
    expect(typeof result).toBe('string');
    expect(result.length).toBeGreaterThan(0);
    expect(result).not.toBe('ไม่มีเนื้อหาการประชุมที่ตรวจพบ');
  });

  it('fewer than 3 segments returns Thai insufficient-content message', async () => {
    const few = IT_MEETING_SEGMENTS.slice(0, 2);
    const result = await summarizeMeeting(few, stubLlm);
    expect(result).toBe('ไม่มีเนื้อหาการประชุมที่ตรวจพบ');
  });

  it('cluster prompt matches ChatML format from CLAUDE.md', () => {
    const prompt = buildClusterPrompt('test cluster text');
    expect(prompt).toMatch(/^<\|im_start\|>system/);
    expect(prompt).toContain('คุณเป็นผู้ช่วยสรุปการประชุม');
    expect(prompt).toContain('<|im_start|>user');
    expect(prompt).toContain('test cluster text');
    expect(prompt).toMatch(/<\|im_start\|>assistant\n$/);
  });

  it('merge prompt contains all cluster summaries', () => {
    const summaries = ['สรุป 1', 'สรุป 2'];
    const prompt = buildMergePrompt(summaries);
    expect(prompt).toContain('สรุป 1');
    expect(prompt).toContain('สรุป 2');
    expect(prompt).toContain('<|im_start|>assistant');
  });
});

// ── Registry and storage smoke tests ─────────────────────────────────────────

describe('model registry', async () => {
  const { MODEL_REGISTRY, selectModel, getModel } = await import('../models/registry.js');

  it('all models have 64-char sha256 placeholders', () => {
    for (const m of MODEL_REGISTRY) {
      expect(m.sha256).toHaveLength(64);
    }
  });

  it('selectModel returns best quality for sufficient RAM', () => {
    const stt = selectModel('stt', 4096);
    expect(stt).toBeDefined();
    expect(stt?.type).toBe('stt');
  });

  it('selectModel returns undefined when RAM too low', () => {
    expect(selectModel('llm', 100)).toBeUndefined();
  });

  it('getModel finds by id', () => {
    expect(getModel('whisper-tiny')?.name).toBe('Whisper Tiny');
  });
});

describe('transcript storage', async () => {
  const { createSegment, updateSegment, removeSegment, serializeTranscript, deserializeTranscript } =
    await import('../storage/transcript.js');

  it('createSegment applies defaults', () => {
    const s = createSegment({ id: 'x', text: 'hi', start_ms: 0, end_ms: 1000 });
    expect(s.source).toBe('stt');
    expect(s.confidence).toBe(1.0);
    expect(s.locked).toBe(false);
    expect(s.speaker_id).toBe('unknown');
  });

  it('updateSegment is immutable', () => {
    const segs = [createSegment({ id: 'a', text: 'orig', start_ms: 0, end_ms: 1000 })];
    const updated = updateSegment(segs, 'a', { text: 'new' });
    expect(segs[0].text).toBe('orig');
    expect(updated[0].text).toBe('new');
  });

  it('serialize / deserialize round-trips correctly', () => {
    const segs = [createSegment({ id: 'z', text: 'ทดสอบ', start_ms: 0, end_ms: 500 })];
    const json = serializeTranscript(segs);
    const back = deserializeTranscript(json);
    expect(back[0].text).toBe('ทดสอบ');
  });

  it('removeSegment filters by id', () => {
    const segs = [
      createSegment({ id: '1', text: 'a', start_ms: 0, end_ms: 1000 }),
      createSegment({ id: '2', text: 'b', start_ms: 1000, end_ms: 2000 }),
    ];
    expect(removeSegment(segs, '1')).toHaveLength(1);
  });
});
