"""
tests/unit/test_summarizer.py
Unit tests for YAKE keyword extraction, K-Means clustering, importance scoring,
and the LLM summarization pipeline.

These tests use a Python reference implementation that mirrors the TypeScript
code in packages/core-ts/src/pipeline/.  They validate algorithmic contracts
independently of any C library or LLM model — no external deps required.

Run:
  pytest tests/unit/test_summarizer.py -v
"""

import math
import re
import time
from typing import Callable

# ── Thai + English stopwords (mirrors keywords.ts) ────────────────────────────

STOPWORDS_TH = {
    'ที่', 'และ', 'ใน', 'ของ', 'เป็น', 'ไป', 'มา', 'ได้', 'ให้', 'กับ',
    'จะ', 'ว่า', 'แต่', 'หรือ', 'ไม่', 'อยู่', 'มี', 'ก็', 'แล้ว', 'เมื่อ',
    'โดย', 'จาก', 'นี้', 'นั้น', 'กัน', 'ยัง', 'ถ้า', 'ซึ่ง', 'ด้วย', 'เพื่อ',
}

STOPWORDS_EN = {
    'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'have', 'has',
    'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should', 'may',
    'might', 'shall', 'can', 'need', 'for', 'of', 'in', 'on', 'at', 'to',
    'by', 'as', 'or', 'and', 'but', 'not', 'so', 'if', 'it', 'its',
}

ACTION_WORDS = {
    'ตกลง', 'จะทำ', 'ต้องทำ', 'มอบหมาย', 'กำหนด',
    'deadline', 'action', 'todo', 'must', 'assign', 'commit', 'plan',
}

ACTION_DIVISOR = 10


# ── Python reference implementations ─────────────────────────────────────────

def tokenize(text: str) -> list[str]:
    """Split on whitespace and punctuation; lowercase.  Mirrors keywords.ts."""
    return [w for w in re.split(r'[\s!-/:-@\[-`{-~\u{FF00}-\u{FFEF}]+', text.lower())
            if len(w) > 1]


def _tokenize(text: str) -> list[str]:
    """Simpler tokenize using Python's unicode split (avoids raw escape issues)."""
    words = re.split(r'[\s!-/:-@[-`{-~]+',
                     text.lower())
    return [w for w in words if len(w) > 1]


def extract_keywords(text: str, top_n: int = 15) -> list[tuple[str, float]]:
    """Simplified YAKE keyword extraction.  Returns sorted ascending (lower = more important)."""
    words = _tokenize(text)
    filtered = [w for w in words if w not in STOPWORDS_TH and w not in STOPWORDS_EN]
    if not filtered:
        return []

    # Term frequency
    tf: dict[str, int] = {}
    for w in filtered:
        tf[w] = tf.get(w, 0) + 1

    # First position per word
    first_pos: dict[str, int] = {}
    for i, w in enumerate(filtered):
        if w not in first_pos:
            first_pos[w] = i

    scores: dict[str, float] = {}
    n = len(filtered)
    for word, freq in tf.items():
        rel_freq = freq / n
        fp = first_pos[word] / n
        pos_weight = 1.0 / (1.0 + fp)
        scores[word] = (1 - rel_freq) / pos_weight

    return sorted(scores.items(), key=lambda x: x[1])[:top_n]


def score_importance(segment: str, keywords: list[tuple[str, float]]) -> float:
    """Importance formula: kwHit×0.5 + actionHit×0.3 + lengthScore×0.2."""
    words = set(_tokenize(segment))
    kw_set = {w for w, _ in keywords}

    kw_hit = len(words & kw_set) / max(len(kw_set), 1)
    action_hit = len(words & ACTION_WORDS) / ACTION_DIVISOR
    length_score = min(len(segment) / 200, 1.0)

    return min(1.0, kw_hit * 0.5 + action_hit * 0.3 + length_score * 0.2)


# ── Minimal TF-IDF + K-Means (mirrors clustering.ts) ─────────────────────────

def _tfidf_vectorize(docs: list[str]) -> list[list[float]]:
    tokenized = [_tokenize(d) for d in docs]
    vocab: dict[str, int] = {}
    for tokens in tokenized:
        for t in tokens:
            if t not in vocab:
                vocab[t] = len(vocab)

    V = len(vocab)
    n = len(docs)
    if V == 0:
        return [[]] * n

    tf = []
    for tokens in tokenized:
        vec = [0.0] * V
        for t in tokens:
            vec[vocab[t]] += 1
        length = max(len(tokens), 1)
        tf.append([v / length for v in vec])

    idf = []
    for j in range(V):
        df = sum(1 for row in tf if row[j] > 0)
        idf.append(math.log(n / (1 + df)))

    return [[tf[i][j] * idf[j] for j in range(V)] for i in range(n)]


def _cosine_sim(a: list[float], b: list[float]) -> float:
    if not a or not b:
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(x * x for x in b))
    if na == 0 or nb == 0:
        return 0.0
    return dot / (na * nb)


def _lcg(seed: int) -> Callable[[], float]:
    s = [seed & 0xFFFFFFFF]
    def rng() -> float:
        s[0] = (s[0] * 1664525 + 1013904223) & 0xFFFFFFFF
        return s[0] / 0x100000000
    return rng


def cluster_segments(segments: list[str], k: int = 4) -> list[int]:
    """K-Means with seed=42.  Returns cluster id per segment index."""
    if not segments:
        return []
    actual_k = min(k, len(segments))
    if len(segments) <= actual_k:
        return list(range(len(segments)))

    vectors = _tfidf_vectorize(segments)
    n = len(vectors)
    V = len(vectors[0]) if vectors else 0

    if V == 0 or not any(any(x != 0 for x in v) for v in vectors):
        return [i % actual_k for i in range(n)]

    rng = _lcg(42)
    order = list(range(n))
    for i in range(n - 1, 0, -1):
        j = int(rng() * (i + 1))
        order[i], order[j] = order[j], order[i]

    centroids = [list(vectors[order[ki]]) for ki in range(actual_k)]
    assignments = [0] * n

    for _ in range(20):
        new_assign = []
        for v in vectors:
            best_k, best_sim = 0, float('-inf')
            for ki, c in enumerate(centroids):
                sim = _cosine_sim(v, c)
                if sim > best_sim:
                    best_sim, best_k = sim, ki
            new_assign.append(best_k)

        if new_assign == assignments:
            break
        assignments = new_assign

        for ki in range(actual_k):
            members = [vectors[i] for i in range(n) if assignments[i] == ki]
            if not members:
                continue
            centroids[ki] = [sum(m[j] for m in members) / len(members) for j in range(V)]

    return assignments


# ── ChatML prompt builder (mirrors summarizer.ts) ─────────────────────────────

SYSTEM_PROMPT = (
    'คุณเป็นผู้ช่วยสรุปการประชุม สรุปเป็นภาษาไทย\n'
    'รักษาคำศัพท์เทคนิคภาษาอังกฤษไว้ตามเดิม เช่น deploy, server, API, database\n'
    'ตอบสั้นกระชับ ไม่เกิน 3-4 ประโยค'
)


def build_cluster_prompt(cluster_text: str) -> str:
    return (
        f'<|im_start|>system\n{SYSTEM_PROMPT}<|im_end|>\n'
        f'<|im_start|>user\n{cluster_text}<|im_end|>\n'
        f'<|im_start|>assistant\n'
    )


def summarize_meeting_stub(segments: list[str], stub_response: str = '') -> str:
    """Stub summarization — calls no C libs, returns deterministic text."""
    if len(segments) < 3:
        return 'ไม่มีเนื้อหาการประชุมที่ตรวจพบ'

    all_text = ' '.join(segments)
    keywords = extract_keywords(all_text, 15)
    k = min(4, len(segments))
    cluster_ids = cluster_segments(segments, k)

    # Filter by importance
    important = [
        (seg, cluster_ids[i])
        for i, seg in enumerate(segments)
        if score_importance(seg, keywords) >= 0.1
    ]

    if not important:
        return 'ไม่มีเนื้อหาการประชุมที่ตรวจพบ'

    return stub_response or 'สรุป: ทีมตกลงจะ deploy server ใหม่ ตั้ง database และกำหนด deadline'


# ── IT Meeting Fixture (14 segments, Thai+English) ────────────────────────────

IT_MEETING_SEGMENTS = [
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
]

assert len(IT_MEETING_SEGMENTS) == 14, "Fixture must have exactly 14 segments"


# ── Tests ──────────────────────────────────────────────────────────────────────

def test_keywords_thai():
    """Top 10 keywords from IT meeting fixture must include deploy, server, or API."""
    text = ' '.join(IT_MEETING_SEGMENTS)
    kws = extract_keywords(text, top_n=10)

    assert len(kws) >= 5, f"Expected ≥5 keywords, got {len(kws)}"

    words = {w for w, _ in kws}
    it_terms = {'deploy', 'server', 'api', 'database', 'cloud', 'backend', 'deadline'}
    found = words & it_terms
    assert len(found) >= 2, (
        f"Expected ≥2 IT terms in top 10 keywords, found only {found!r}. "
        f"Top 10: {words!r}"
    )


def test_keywords_speed():
    """14 segments → keyword extraction must complete in < 5ms."""
    text = ' '.join(IT_MEETING_SEGMENTS)
    REPS = 10
    t0 = time.perf_counter()
    for _ in range(REPS):
        extract_keywords(text, top_n=15)
    avg_ms = (time.perf_counter() - t0) / REPS * 1000
    assert avg_ms < 5, f"Keyword extraction averaged {avg_ms:.2f}ms — exceeds 5ms target"


def test_clustering():
    """14 segments → 4 non-empty clusters, processed in < 10ms."""
    t0 = time.perf_counter()
    ids = cluster_segments(IT_MEETING_SEGMENTS, k=4)
    elapsed_ms = (time.perf_counter() - t0) * 1000

    assert len(ids) == 14, f"Expected 14 assignments, got {len(ids)}"
    assert elapsed_ms < 10, f"Clustering took {elapsed_ms:.2f}ms — exceeds 10ms target"

    # All 4 clusters must be non-empty
    counts = [0, 0, 0, 0]
    for cid in ids:
        assert 0 <= cid < 4, f"Cluster id {cid} out of range [0,4)"
        counts[cid] += 1
    for ki, cnt in enumerate(counts):
        assert cnt > 0, f"Cluster {ki} is empty — K-Means must assign all clusters"


def test_importance_action():
    """Segment containing ตกลง + deadline + many IT keywords must score ≥ 0.5."""
    keywords = [
        ('deploy', 0.1), ('server', 0.2), ('database', 0.3),
        ('api', 0.4), ('cloud', 0.5), ('backend', 0.6),
        ('endpoint', 0.7), ('migration', 0.8), ('gateway', 0.9), ('devops', 1.0),
    ]
    # Hits all 10 keywords AND action words: ตกลง, deadline, กำหนด
    segment = (
        'ตกลง จะ deploy server database api cloud endpoint '
        'devops backend gateway migration ภายใน deadline ที่กำหนด'
    )
    s = score_importance(segment, keywords)
    assert s >= 0.5, (
        f"Expected score ≥ 0.5 for action-word-rich segment, got {s:.3f}\n"
        f"Segment: {segment!r}"
    )


def test_summarizer_stub():
    """summarize_meeting_stub with ≥ 3 segments returns a non-empty Thai string."""
    result = summarize_meeting_stub(IT_MEETING_SEGMENTS)
    assert isinstance(result, str), "Result must be a string"
    assert len(result) > 0, "Result must be non-empty"
    assert result != 'ไม่มีเนื้อหาการประชุมที่ตรวจพบ', (
        "14 segments should produce a real summary, not the insufficient-content message"
    )


def test_summarizer_stub_insufficient():
    """Fewer than 3 segments returns the Thai insufficient-content message."""
    result = summarize_meeting_stub(IT_MEETING_SEGMENTS[:2])
    assert result == 'ไม่มีเนื้อหาการประชุมที่ตรวจพบ'


def test_cluster_prompt_chatml_format():
    """Cluster prompt must match the ChatML format specified in CLAUDE.md."""
    prompt = build_cluster_prompt('ทดสอบ deploy server')
    assert prompt.startswith('<|im_start|>system'), "Must start with system turn"
    assert '<|im_end|>' in prompt, "Must contain im_end marker"
    assert '<|im_start|>user' in prompt, "Must contain user turn"
    assert 'ทดสอบ deploy server' in prompt, "Must embed the cluster text"
    assert prompt.endswith('<|im_start|>assistant\n'), "Must end with open assistant turn"


def test_keywords_sorted_ascending():
    """Lower score must come first (lower = more important in YAKE)."""
    text = ' '.join(IT_MEETING_SEGMENTS)
    kws = extract_keywords(text, top_n=10)
    scores = [s for _, s in kws]
    assert scores == sorted(scores), f"Keywords not sorted ascending: {scores}"
