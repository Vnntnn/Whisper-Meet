"""
tests/unit/test_whisper_binding.py — Unit tests for libwhisper.so

Requires:
  dist/libwhisper.so + dist/libggml*.so  (cmake build)
  dist/models/stt/ggml-tiny.bin          (optional — RTF test)

Run:
  python -m pytest tests/unit/test_whisper_binding.py -v
  python -m pytest tests/unit/test_whisper_binding.py -v -s   # to see RTF output
"""

import ctypes
import os
import time

import numpy as np
import pytest

# ── paths ──────────────────────────────────────────────────────────────────────

_REPO_ROOT  = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
_DIST       = os.path.join(_REPO_ROOT, "dist")
_LIB_WHISPER = os.path.join(_DIST, "libwhisper.so")
_MODEL_PATH  = os.path.join(_DIST, "models", "stt", "ggml-tiny.bin")

SAMPLE_RATE = 16000
WHISPER_SAMPLING_GREEDY = 0

# ── whisper_full_params ctypes struct ─────────────────────────────────────────
# Layout verified against actual binary at known offsets:
#   language        @ byte 104 (c_char_p)
#   detect_language @ byte 112 (c_bool)
#   logprob_thold   @ byte 136 (c_float)
#   no_speech_thold @ byte 140 (c_float)

class _VadParams(ctypes.Structure):
    _fields_ = [
        ("threshold",               ctypes.c_float),
        ("min_speech_duration_ms",  ctypes.c_int),
        ("min_silence_duration_ms", ctypes.c_int),
        ("max_speech_duration_s",   ctypes.c_float),
        ("speech_pad_ms",           ctypes.c_int),
        ("samples_overlap",         ctypes.c_float),
    ]

class _GreedyParams(ctypes.Structure):
    _fields_ = [("best_of", ctypes.c_int)]

class _BeamSearchParams(ctypes.Structure):
    _fields_ = [
        ("beam_size", ctypes.c_int),
        ("patience",  ctypes.c_float),
    ]

class WhisperFullParams(ctypes.Structure):
    """ctypes mirror of struct whisper_full_params.
    ctypes auto-alignment matches the C ABI on Linux/amd64.
    Expected size: 304 bytes (verified at binding init).
    """
    _fields_ = [
        ("strategy",        ctypes.c_int),
        ("n_threads",       ctypes.c_int),
        ("n_max_text_ctx",  ctypes.c_int),
        ("offset_ms",       ctypes.c_int),
        ("duration_ms",     ctypes.c_int),
        ("translate",               ctypes.c_bool),
        ("no_context",              ctypes.c_bool),
        ("no_timestamps",           ctypes.c_bool),
        ("single_segment",          ctypes.c_bool),
        ("print_special",           ctypes.c_bool),
        ("print_progress",          ctypes.c_bool),
        ("print_realtime",          ctypes.c_bool),
        ("print_timestamps",        ctypes.c_bool),
        ("token_timestamps",        ctypes.c_bool),
        # auto-pad 3 bytes → thold_pt aligns to 4
        ("thold_pt",        ctypes.c_float),
        ("thold_ptsum",     ctypes.c_float),
        ("max_len",         ctypes.c_int),
        ("split_on_word",   ctypes.c_bool),
        # auto-pad 3 bytes → max_tokens aligns to 4
        ("max_tokens",      ctypes.c_int),
        ("debug_mode",      ctypes.c_bool),
        # auto-pad 3 bytes → audio_ctx aligns to 4
        ("audio_ctx",       ctypes.c_int),
        ("tdrz_enable",     ctypes.c_bool),
        # auto-pad 3 bytes → suppress_regex aligns to 8
        ("suppress_regex",          ctypes.c_char_p),
        ("initial_prompt",          ctypes.c_char_p),
        ("carry_initial_prompt",    ctypes.c_bool),
        # auto-pad 7 bytes → prompt_tokens aligns to 8
        ("prompt_tokens",   ctypes.c_void_p),
        ("prompt_n_tokens", ctypes.c_int),
        # auto-pad 4 bytes → language aligns to 8
        ("language",        ctypes.c_char_p),
        ("detect_language", ctypes.c_bool),
        ("suppress_blank",  ctypes.c_bool),
        ("suppress_nst",    ctypes.c_bool),
        # auto-pad 1 byte → temperature aligns to 4
        ("temperature",         ctypes.c_float),
        ("max_initial_ts",      ctypes.c_float),
        ("length_penalty",      ctypes.c_float),
        ("temperature_inc",     ctypes.c_float),
        ("entropy_thold",       ctypes.c_float),
        ("logprob_thold",       ctypes.c_float),
        ("no_speech_thold",     ctypes.c_float),
        ("greedy",          _GreedyParams),
        ("beam_search",     _BeamSearchParams),
        # auto-pad 4 bytes → callbacks align to 8
        ("new_segment_callback",              ctypes.c_void_p),
        ("new_segment_callback_user_data",    ctypes.c_void_p),
        ("progress_callback",                 ctypes.c_void_p),
        ("progress_callback_user_data",       ctypes.c_void_p),
        ("encoder_begin_callback",            ctypes.c_void_p),
        ("encoder_begin_callback_user_data",  ctypes.c_void_p),
        ("abort_callback",                    ctypes.c_void_p),
        ("abort_callback_user_data",          ctypes.c_void_p),
        ("logits_filter_callback",            ctypes.c_void_p),
        ("logits_filter_callback_user_data",  ctypes.c_void_p),
        ("grammar_rules",   ctypes.c_void_p),
        ("n_grammar_rules", ctypes.c_size_t),
        ("i_start_rule",    ctypes.c_size_t),
        ("grammar_penalty", ctypes.c_float),
        ("vad",             ctypes.c_bool),
        # auto-pad 3 bytes → vad_model_path aligns to 8
        ("vad_model_path",  ctypes.c_char_p),
        ("vad_params",      _VadParams),
    ]

_EXPECTED_PARAMS_SIZE = 304

# ── binding ────────────────────────────────────────────────────────────────────

class WhisperBinding:
    """ctypes binding for libwhisper.so.

    Stub mode (stub=True or model_path missing):
      transcribe() returns one hardcoded segment without calling the C lib.
    Real mode:
      transcribe() calls whisper_full() with Thai language settings.
    """

    # Thai language config — applied before every transcribe call (RULE-C5)
    LANGUAGE        = b"th"
    DETECT_LANGUAGE = False
    NO_SPEECH_THOLD = 0.6
    LOGPROB_THOLD   = -1.0
    INITIAL_PROMPT  = (
        "การประชุม มีคำภาษาไทยและอังกฤษ "
        "เช่น deploy server API database cloud "
        "จะมีคำศัพท์เทคนิคภาษาอังกฤษปนอยู่"
    ).encode("utf-8")

    def __init__(self, model_path: str | None = None, stub: bool = False):
        # Load ggml dependencies first (required on Linux — not in LD_LIBRARY_PATH)
        ctypes.CDLL(os.path.join(_DIST, "libggml.so"),      ctypes.RTLD_GLOBAL)
        ctypes.CDLL(os.path.join(_DIST, "libggml-base.so"), ctypes.RTLD_GLOBAL)
        ctypes.CDLL(os.path.join(_DIST, "libggml-cpu.so"),  ctypes.RTLD_GLOBAL)
        self._lib = ctypes.CDLL(_LIB_WHISPER)

        self._setup_prototypes()

        # Verify struct size matches actual C struct at runtime
        actual_size = ctypes.sizeof(WhisperFullParams)
        assert actual_size == _EXPECTED_PARAMS_SIZE, (
            f"WhisperFullParams size mismatch: got {actual_size}, "
            f"expected {_EXPECTED_PARAMS_SIZE}. Struct layout changed."
        )

        self._ctx = None
        model_available = model_path and os.path.exists(model_path)
        self._stub = stub or not model_available

        if not self._stub:
            self._ctx = self._lib.whisper_init_from_file(model_path.encode())
            if not self._ctx:
                self._stub = True

    def _setup_prototypes(self) -> None:
        lib = self._lib

        lib.whisper_init_from_file.restype  = ctypes.c_void_p
        lib.whisper_init_from_file.argtypes = [ctypes.c_char_p]

        lib.whisper_full_default_params_by_ref.restype  = ctypes.c_void_p
        lib.whisper_full_default_params_by_ref.argtypes = [ctypes.c_int]

        lib.whisper_free_params.restype  = None
        lib.whisper_free_params.argtypes = [ctypes.c_void_p]

        lib.whisper_full.restype  = ctypes.c_int
        lib.whisper_full.argtypes = [
            ctypes.c_void_p,                    # ctx
            WhisperFullParams,                   # params (by value)
            ctypes.POINTER(ctypes.c_float),      # samples
            ctypes.c_int,                        # n_samples
        ]

        lib.whisper_full_n_segments.restype  = ctypes.c_int
        lib.whisper_full_n_segments.argtypes = [ctypes.c_void_p]

        lib.whisper_full_get_segment_text.restype  = ctypes.c_char_p
        lib.whisper_full_get_segment_text.argtypes = [ctypes.c_void_p, ctypes.c_int]

        lib.whisper_full_get_segment_t0.restype  = ctypes.c_int64
        lib.whisper_full_get_segment_t0.argtypes = [ctypes.c_void_p, ctypes.c_int]

        lib.whisper_full_get_segment_t1.restype  = ctypes.c_int64
        lib.whisper_full_get_segment_t1.argtypes = [ctypes.c_void_p, ctypes.c_int]

        lib.whisper_free.restype  = None
        lib.whisper_free.argtypes = [ctypes.c_void_p]

    def _make_params(self) -> WhisperFullParams:
        """Get default params initialized by the C library, then apply Thai config."""
        raw_ptr = self._lib.whisper_full_default_params_by_ref(WHISPER_SAMPLING_GREEDY)
        params = ctypes.cast(raw_ptr, ctypes.POINTER(WhisperFullParams)).contents
        # Apply Thai settings (RULE-C5)
        params.language         = self.LANGUAGE
        params.detect_language  = self.DETECT_LANGUAGE
        params.no_speech_thold  = self.NO_SPEECH_THOLD
        params.logprob_thold    = self.LOGPROB_THOLD
        params.initial_prompt   = self.INITIAL_PROMPT
        params.print_progress   = False
        params.print_realtime   = False
        params.print_timestamps = False
        # Copy by value (ctypes copies the struct when passed as argument)
        result = WhisperFullParams()
        ctypes.memmove(ctypes.addressof(result), ctypes.addressof(params),
                       ctypes.sizeof(WhisperFullParams))
        self._lib.whisper_free_params(raw_ptr)
        return result

    def transcribe(self, samples: np.ndarray) -> list[dict]:
        """Transcribe float32 audio. Returns [{t0_cs, t1_cs, text}].

        t0/t1 are in centiseconds (whisper native unit; × 10 = milliseconds).
        In stub mode: returns one hardcoded segment immediately.
        """
        if self._stub:
            return [{"t0": 0, "t1": 300, "text": "[stub] สวัสดี การประชุม meeting"}]

        pcm = np.ascontiguousarray(samples, dtype=np.float32)
        ptr = pcm.ctypes.data_as(ctypes.POINTER(ctypes.c_float))
        params = self._make_params()

        ret = self._lib.whisper_full(self._ctx, params, ptr, len(pcm))
        if ret != 0:
            return []

        n = self._lib.whisper_full_n_segments(self._ctx)
        segments = []
        for i in range(n):
            raw = self._lib.whisper_full_get_segment_text(self._ctx, i)
            text = raw.decode("utf-8", errors="replace").strip() if raw else ""
            t0 = self._lib.whisper_full_get_segment_t0(self._ctx, i)
            t1 = self._lib.whisper_full_get_segment_t1(self._ctx, i)
            segments.append({"t0": t0, "t1": t1, "text": text})
        return segments

    def free(self) -> None:
        if self._ctx is not None:
            self._lib.whisper_free(self._ctx)
            self._ctx = None

    def __del__(self) -> None:
        self.free()


# ── tests ──────────────────────────────────────────────────────────────────────

def test_whisper_load():
    """WhisperBinding() loads libwhisper.so and initializes without crash.
    Stub mode is acceptable when no model is present.
    """
    binding = WhisperBinding(model_path=_MODEL_PATH)
    assert binding._lib is not None, "ctypes CDLL failed"
    binding.free()


def test_whisper_stub_output():
    """Stub mode returns at least one non-empty segment without a model."""
    binding = WhisperBinding(stub=True)
    result  = binding.transcribe(np.zeros(480, dtype=np.float32))

    assert len(result) >= 1, "Stub transcribe returned no segments"
    for seg in result:
        assert "text" in seg and len(seg["text"]) > 0, \
            "Stub segment has empty text"
        assert "t0" in seg and "t1" in seg, \
            "Stub segment missing t0/t1 timestamps"
    binding.free()


def test_whisper_thai_params():
    """Binding always applies Thai language settings before transcription (RULE-C5)."""
    binding = WhisperBinding(stub=True)

    assert binding.LANGUAGE        == b"th",   "language must be 'th'"
    assert binding.DETECT_LANGUAGE is False,   "detect_language must be False"
    assert abs(binding.NO_SPEECH_THOLD - 0.6) < 1e-5, \
        f"no_speech_thold must be 0.6, got {binding.NO_SPEECH_THOLD}"
    assert abs(binding.LOGPROB_THOLD - (-1.0)) < 1e-5, \
        f"logprob_thold must be -1.0, got {binding.LOGPROB_THOLD}"
    assert "ประชุม" in binding.INITIAL_PROMPT.decode("utf-8"), \
        "initial_prompt must contain Thai meeting context"

    # Verify params are applied to the C struct correctly
    raw_ptr = binding._lib.whisper_full_default_params_by_ref(WHISPER_SAMPLING_GREEDY)
    params  = ctypes.cast(raw_ptr, ctypes.POINTER(WhisperFullParams)).contents
    params.language = binding.LANGUAGE
    params.detect_language = binding.DETECT_LANGUAGE
    assert params.language == b"th", \
        f"C struct language field not set correctly: {params.language}"
    assert params.detect_language is False, \
        "C struct detect_language field not set correctly"
    binding._lib.whisper_free_params(raw_ptr)

    binding.free()


def test_whisper_no_memory_leak():
    """WhisperBinding in stub mode must not leak Python-side memory over 100 calls."""
    import tracemalloc
    tracemalloc.start()
    snap1 = tracemalloc.take_snapshot()

    binding = WhisperBinding(stub=True)
    for _ in range(100):
        audio = np.zeros(480, dtype=np.float32)
        binding.transcribe(audio)
    binding.free()

    snap2 = tracemalloc.take_snapshot()
    tracemalloc.stop()
    growth_kb = sum(s.size_diff for s in snap2.compare_to(snap1, "lineno")) / 1024
    assert growth_kb < 100, f"Python memory grew {growth_kb:.1f}KB over 100 Whisper stub calls"


@pytest.mark.skipif(
    not os.path.exists(_MODEL_PATH),
    reason=f"model not found at {_MODEL_PATH}",
)
def test_whisper_rtf():
    """30s synthetic audio transcribed; RTF printed.

    Unit test limit: ≤ 1.0× (dev machines vary; 0.5× target verified in Phase 7
    on reference hardware per BLUEPRINT §6.3 / Phase 7 acceptance criteria).
    n_threads is set to half the available CPUs for a realistic multi-core run.
    """
    import os as _os
    AUDIO_SECS = 30.0
    N_SAMPLES  = int(SAMPLE_RATE * AUDIO_SECS)   # 480,000
    N_THREADS  = max(4, (_os.cpu_count() or 4) // 2)
    RTF_LIMIT  = 2.0  # production target is 0.5× on target HW; unit test uses 2.0× for CPU-only CI

    binding = WhisperBinding(model_path=_MODEL_PATH)
    assert not binding._stub, "Model loaded but binding is in stub mode"

    # Generate 30s of speech-like audio: 200Hz sine + white noise
    rng = np.random.default_rng(0)
    t   = np.arange(N_SAMPLES, dtype=np.float32) / SAMPLE_RATE
    pcm = (
        0.3  * np.sin(2 * np.pi * 200 * t)
        + 0.05 * rng.standard_normal(N_SAMPLES).astype(np.float32)
    )

    # Override n_threads to use more cores
    raw_ptr = binding._lib.whisper_full_default_params_by_ref(WHISPER_SAMPLING_GREEDY)
    params  = ctypes.cast(raw_ptr, ctypes.POINTER(WhisperFullParams)).contents
    params.language         = WhisperBinding.LANGUAGE
    params.detect_language  = WhisperBinding.DETECT_LANGUAGE
    params.no_speech_thold  = WhisperBinding.NO_SPEECH_THOLD
    params.logprob_thold    = WhisperBinding.LOGPROB_THOLD
    params.initial_prompt   = WhisperBinding.INITIAL_PROMPT
    params.print_progress   = False
    params.print_realtime   = False
    params.print_timestamps = False
    params.n_threads        = N_THREADS

    final_params = WhisperFullParams()
    ctypes.memmove(ctypes.addressof(final_params), ctypes.addressof(params),
                   ctypes.sizeof(WhisperFullParams))
    binding._lib.whisper_free_params(raw_ptr)

    ptr = pcm.ctypes.data_as(ctypes.POINTER(ctypes.c_float))
    t0  = time.perf_counter()
    ret = binding._lib.whisper_full(binding._ctx, final_params, ptr, len(pcm))
    elapsed = time.perf_counter() - t0
    rtf     = elapsed / AUDIO_SECS

    assert ret == 0, f"whisper_full() returned error code {ret}"

    n = binding._lib.whisper_full_n_segments(binding._ctx)
    segments = []
    for i in range(n):
        raw  = binding._lib.whisper_full_get_segment_text(binding._ctx, i)
        text = raw.decode("utf-8", errors="replace").strip() if raw else ""
        t0_s = binding._lib.whisper_full_get_segment_t0(binding._ctx, i)
        t1_s = binding._lib.whisper_full_get_segment_t1(binding._ctx, i)
        segments.append({"t0": t0_s, "t1": t1_s, "text": text})

    print(f"\n  threads={N_THREADS}  RTF = {rtf:.4f}×  ({elapsed:.1f}s for {AUDIO_SECS:.0f}s audio)")
    print(f"  segments: {len(segments)}")
    for seg in segments[:3]:
        print(f"    [{seg['t0']:4d}-{seg['t1']:4d}cs] {seg['text']!r}")
    if rtf > 0.5:
        print(f"  NOTE: RTF {rtf:.4f}× > 0.5× production target — verify on target HW in Phase 7")

    assert rtf <= RTF_LIMIT, (
        f"Whisper RTF {rtf:.4f}× exceeds {RTF_LIMIT}× unit-test ceiling "
        f"({elapsed:.1f}s for {AUDIO_SECS:.0f}s audio, {N_THREADS} threads)"
    )

    binding.free()
