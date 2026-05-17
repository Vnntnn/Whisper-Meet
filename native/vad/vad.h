#ifndef VAD_H
#define VAD_H

#ifdef __cplusplus
extern "C" {
#endif

typedef struct VadState VadState;

typedef struct {
    int   is_speech;
    float energy;
    float zcr;
    float noise_floor;
} VadResult;

/* Create a new VAD state. Returns NULL on allocation failure. */
VadState *vad_create(void);

/* Process one frame of 16kHz mono float32 audio.
   samples: pointer to frame data, n_samples: frame length (typically 480)
   Returns VadResult with is_speech set to 1 if speech detected. */
VadResult vad_process(VadState *state, const float *samples, int n_samples);

/* Destroy a VAD state created by vad_create(). */
void vad_destroy(VadState *state);

/* Reset internal state (noise floor, hangover, speech ratio). */
void vad_reset(VadState *state);

/* Return ratio of speech frames / total frames since last reset (0.0 – 1.0). */
float vad_speech_ratio(VadState *state);

/* Return current adaptive noise floor estimate (RMS energy). */
float vad_noise_floor(VadState *state);

#ifdef __cplusplus
}
#endif

#endif /* VAD_H */
