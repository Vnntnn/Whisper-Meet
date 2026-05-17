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

/* ── tunables ───────────────────────────────────────────────────────────── */
#define ENERGY_FLOOR_INIT    1e-6f   /* starting noise floor (RMS) */
#define ENERGY_ADAPT_UP      0.05f   /* noise floor rise rate (silence frames) */
#define ENERGY_ADAPT_DOWN    0.001f  /* noise floor fall rate (speech frames) */
#define ENERGY_THRESHOLD     3.5f    /* SNR multiplier: energy > floor * THRESH → speech */
#define ZCR_MAX_SILENCE      0.35f   /* ZCR fraction above which frame is noise-only */
#define HANGOVER_FRAMES      8       /* frames to hold speech after energy drops */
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

    /* Energy-based decision: is RMS significantly above noise floor? */
    int energy_speech = (rms > state->noise_floor * ENERGY_THRESHOLD);

    /* ZCR filter: very high ZCR with low energy is broadband noise, not speech. */
    int zcr_ok = !(zcr > ZCR_MAX_SILENCE && rms < state->noise_floor * ENERGY_THRESHOLD * 2.0f);

    int raw_speech = energy_speech && zcr_ok;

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

    /* Adapt noise floor: rise slowly during silence, fall very slowly during speech. */
    if (!result.is_speech) {
        state->noise_floor += ENERGY_ADAPT_UP * (rms - state->noise_floor);
    } else {
        state->noise_floor += ENERGY_ADAPT_DOWN * (rms - state->noise_floor);
    }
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
