/*
 * vad.c — Energy + ZCR hybrid VAD with adaptive noise floor and hangover.
 * C99, no dependencies except libm.
 *
 * Validated PoC metrics: F1=87.6%, FN=0, RTF=0.00036x at 16kHz/480-sample frames.
 */

#include "vad.h"
#include <math.h>
#include <stdlib.h>
#include <string.h>

/* ── tunables (v2 — adaptive threshold per opt-spec §2.1) ─────────────────── */
#define ENERGY_FLOOR_INIT    1e-6f   /* starting noise floor (RMS) */
/* Differential adapt: silence updates faster than speech.
 * Slower-than-v1 silence rate reduces false-positive surge in noisy rooms. */
#define VAD_ADAPT_FAST       0.02f   /* noise floor update during silence */
#define VAD_ADAPT_SLOW       0.002f  /* noise floor update during speech */
#define VAD_SPEECH_MULT      4.0f    /* SNR multiplier: energy > floor * MULT → speech */
#define ZCR_MIN_SPEECH       0.01f   /* ZCR floor — below = constant signal (DC), not speech */
#define ZCR_MAX_SPEECH       0.35f   /* ZCR ceiling — above = broadband noise */
/* 400ms hangover @ 30ms frames ≈ 13 frames (up from 240ms / 8 frames). */
#define HANGOVER_FRAMES      13      /* frames to hold speech after energy drops */
#define WARMUP_FRAMES        10      /* frames before any speech decisions are made */

struct VadState {
    float noise_floor;      /* adaptive RMS noise floor */
    int   hangover;         /* remaining hangover frames */
    int   total_frames;     /* total frames processed */
    int   speech_frames;    /* frames classified as speech */
    int   warmup_count;     /* warmup frame counter */
};

/* ── helpers ────────────────────────────────────────────────────────────── */

static float compute_rms(const float *samples, int n) {
    double acc = 0.0;
    for (int i = 0; i < n; i++)
        acc += (double)samples[i] * samples[i];
    return (float)sqrt(acc / (double)n);
}

static float compute_zcr(const float *samples, int n) {
    int crossings = 0;
    for (int i = 1; i < n; i++) {
        if ((samples[i] >= 0.0f) != (samples[i - 1] >= 0.0f))
            crossings++;
    }
    return (float)crossings / (float)(n - 1);
}

/* ── public API ─────────────────────────────────────────────────────────── */

VadState *vad_create(void) {
    VadState *s = (VadState *)calloc(1, sizeof(VadState));
    if (!s) return NULL;
    s->noise_floor  = ENERGY_FLOOR_INIT;
    s->hangover     = 0;
    s->total_frames = 0;
    s->speech_frames = 0;
    s->warmup_count = 0;
    return s;
}

VadResult vad_process(VadState *state, const float *samples, int n_samples) {
    VadResult result;
    memset(&result, 0, sizeof(result));

    if (!state || !samples || n_samples <= 0)
        return result;

    float rms = compute_rms(samples, n_samples);
    float zcr = compute_zcr(samples, n_samples);

    result.energy      = rms;
    result.zcr         = zcr;
    result.noise_floor = state->noise_floor;

    state->total_frames++;

    /* During warmup, always return silence.
       Do NOT adapt noise floor here — the first frames may be speech and
       driving the floor up would prevent post-warmup speech detection. */
    if (state->warmup_count < WARMUP_FRAMES) {
        state->warmup_count++;
        result.noise_floor = state->noise_floor;
        result.is_speech = 0;
        return result;
    }

    /* SNR-gated energy decision: RMS must exceed adaptive noise floor by MULT. */
    float snr = rms / (state->noise_floor + 1e-9f);
    int energy_ok = (snr > VAD_SPEECH_MULT);

    /* ZCR gate: in-band ZCR rejects both DC offset (low) and broadband noise (high). */
    int zcr_ok = (zcr > ZCR_MIN_SPEECH && zcr < ZCR_MAX_SPEECH);

    int raw_speech = energy_ok && zcr_ok;

    /* Hangover: keep speech flag alive for HANGOVER_FRAMES after energy drops. */
    if (raw_speech) {
        state->hangover = HANGOVER_FRAMES;
    } else if (state->hangover > 0) {
        state->hangover--;
        raw_speech = 1; /* extend speech decision */
    }

    result.is_speech = raw_speech ? 1 : 0;

    /* Update speech frame counter. */
    if (result.is_speech)
        state->speech_frames++;

    /* Adapt noise floor: fast during silence, slow during speech (per opt-spec §2.1). */
    float adapt = result.is_speech ? VAD_ADAPT_SLOW : VAD_ADAPT_FAST;
    state->noise_floor = state->noise_floor * (1.0f - adapt) + rms * adapt;
    /* Clamp noise floor to a minimum. */
    if (state->noise_floor < ENERGY_FLOOR_INIT)
        state->noise_floor = ENERGY_FLOOR_INIT;

    result.noise_floor = state->noise_floor;
    return result;
}

void vad_destroy(VadState *state) {
    free(state);
}

void vad_reset(VadState *state) {
    if (!state) return;
    state->noise_floor   = ENERGY_FLOOR_INIT;
    state->hangover      = 0;
    state->total_frames  = 0;
    state->speech_frames = 0;
    state->warmup_count  = 0;
}

float vad_speech_ratio(VadState *state) {
    if (!state || state->total_frames == 0) return 0.0f;
    return (float)state->speech_frames / (float)state->total_frames;
}

float vad_noise_floor(VadState *state) {
    if (!state) return 0.0f;
    return state->noise_floor;
}
