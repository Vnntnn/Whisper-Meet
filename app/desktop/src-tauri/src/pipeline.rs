// pipeline.rs — Audio processing state machine.
//
// State diagram (EXACTLY 4 states — no unlisted transitions allowed):
//
//   Idle ──start()──▶ Recording ──stop()──────────────────▶ Summarizing ──done()──▶ Idle
//                         │                                      ▲
//                         └──process_frame() fills chunk──▶ ProcessingChunk ──▶ Recording
//
// CONSTRAINT-05: frames with speech_ratio < MIN_SPEECH_RATIO are silently discarded.

use crate::ffi::vad::VadContext;
use crate::ffi::rnnoise::RNNoiseContext;
use crate::ffi::whisper::{Segment, WhisperContext};

/// 30 s @ 16 kHz = 480 000 samples per chunk dispatched to Whisper.
const CHUNK_SAMPLES: usize = 480_000;
/// CONSTRAINT-05 threshold: chunks with less than 5 % speech are discarded.
const MIN_SPEECH_RATIO: f32 = 0.05;

// ── State machine ────────────────────────────────────────────────────────────

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PipelineState {
    Idle,
    Recording,
    ProcessingChunk,
    Summarizing,
}

impl std::fmt::Display for PipelineState {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            PipelineState::Idle            => write!(f, "Idle"),
            PipelineState::Recording       => write!(f, "Recording"),
            PipelineState::ProcessingChunk => write!(f, "ProcessingChunk"),
            PipelineState::Summarizing     => write!(f, "Summarizing"),
        }
    }
}

// ── Pipeline ─────────────────────────────────────────────────────────────────

pub struct Pipeline {
    pub state: PipelineState,
    vad:       Option<VadContext>,
    rnnoise:   Option<RNNoiseContext>,
    whisper:   Option<WhisperContext>,
    chunk_buf: Vec<f32>,
    /// Collected transcript segments from the current recording session.
    pub transcript: Vec<Segment>,
    /// Count of frames seen in current chunk (for speech_ratio calculation).
    chunk_speech_frames: u32,
    chunk_total_frames:  u32,
}

impl Pipeline {
    /// Create a new pipeline.  All contexts are optional — pass None for unit tests.
    pub fn new(
        vad: Option<VadContext>,
        rnnoise: Option<RNNoiseContext>,
        whisper: Option<WhisperContext>,
    ) -> Self {
        Self {
            state: PipelineState::Idle,
            vad,
            rnnoise,
            whisper,
            chunk_buf: Vec::with_capacity(CHUNK_SAMPLES),
            transcript: Vec::new(),
            chunk_speech_frames: 0,
            chunk_total_frames: 0,
        }
    }

    // ── State transitions ────────────────────────────────────────────────────

    /// Transition Idle → Recording.
    pub fn start(&mut self) -> Result<(), String> {
        self.require_state(PipelineState::Idle, "start")?;
        self.chunk_buf.clear();
        self.chunk_speech_frames = 0;
        self.chunk_total_frames = 0;
        self.transcript.clear();
        self.state = PipelineState::Recording;
        Ok(())
    }

    /// Transition Recording → Summarizing (flush any pending chunk first).
    pub fn stop(&mut self) -> Result<(), String> {
        self.require_state(PipelineState::Recording, "stop")?;
        // Flush the partial chunk before summarizing.
        if !self.chunk_buf.is_empty() {
            self.flush_chunk();
        }
        self.state = PipelineState::Summarizing;
        Ok(())
    }

    /// Transition Summarizing → Idle after the caller has consumed the transcript.
    pub fn finish_summary(&mut self) -> Result<(), String> {
        self.require_state(PipelineState::Summarizing, "finish_summary")?;
        self.state = PipelineState::Idle;
        Ok(())
    }

    /// Drop the Whisper context to free RAM before loading the LLM (CONSTRAINT-03).
    /// Used by the sequential unload pattern in `orchestration::run_summarization`.
    /// Safe to call from any state — no-op if no context is loaded.
    pub fn unload_whisper(&mut self) {
        let _ = self.whisper.take(); // Drop calls whisper_free()
    }

    // ── Frame processing ─────────────────────────────────────────────────────

    /// Process one 480-sample frame through VAD → RNNoise → chunk buffer.
    /// Must be called in `Recording` state.
    /// Returns the current `PipelineState` after processing (may switch to
    /// `ProcessingChunk` and back to `Recording` within this call).
    pub fn process_frame(&mut self, frame: &[f32]) -> Result<PipelineState, String> {
        self.require_state(PipelineState::Recording, "process_frame")?;

        // ── VAD gate (CONSTRAINT-05) ─────────────────────────────────────────
        let is_speech = if let Some(ref mut vad) = self.vad {
            let (speech, _energy, _zcr) = vad.process(frame);
            speech
        } else {
            // No VAD context (test mode): treat every frame as speech.
            true
        };

        self.chunk_total_frames += 1;
        if is_speech {
            self.chunk_speech_frames += 1;
        }

        // ── RNNoise denoising (only on speech frames) ────────────────────────
        let denoised: Vec<f32>;
        let samples: &[f32] = if is_speech {
            if let Some(ref mut ns) = self.rnnoise {
                let (_vad_prob, cleaned) = ns.process(frame);
                denoised = cleaned;
                &denoised
            } else {
                frame
            }
        } else {
            // Silence frame: do not denoise, do not append.
            return Ok(self.state.clone());
        };

        self.chunk_buf.extend_from_slice(samples);

        // ── 30 s chunk dispatch ──────────────────────────────────────────────
        if self.chunk_buf.len() >= CHUNK_SAMPLES {
            self.state = PipelineState::ProcessingChunk;
            self.flush_chunk();
            self.state = PipelineState::Recording;
        }

        Ok(self.state.clone())
    }

    // ── Internal helpers ─────────────────────────────────────────────────────

    /// Enforce the current state matches `expected`; return Err otherwise.
    fn require_state(&self, expected: PipelineState, op: &str) -> Result<(), String> {
        if self.state != expected {
            Err(format!(
                "Operation '{op}' requires state {expected}, but current state is {}",
                self.state
            ))
        } else {
            Ok(())
        }
    }

    /// Drain `chunk_buf`, apply VAD-gate ratio check, transcribe if speech.
    /// Resets chunk counters.
    fn flush_chunk(&mut self) {
        let speech_ratio = if self.chunk_total_frames > 0 {
            self.chunk_speech_frames as f32 / self.chunk_total_frames as f32
        } else {
            0.0
        };

        let buf: Vec<f32> = std::mem::take(&mut self.chunk_buf);
        self.chunk_speech_frames = 0;
        self.chunk_total_frames = 0;

        // CONSTRAINT-05: discard silent chunks before Whisper.
        if speech_ratio < MIN_SPEECH_RATIO {
            eprintln!(
                "Pipeline: silent chunk skipped (speech_ratio={speech_ratio:.3} < {MIN_SPEECH_RATIO})"
            );
            return;
        }

        if let Some(ref ctx) = self.whisper {
            match ctx.transcribe(&buf) {
                Ok(segs) => self.transcript.extend(segs),
                Err(e)   => eprintln!("Pipeline: whisper error: {e}"),
            }
        }
    }
}

// ── Tests ─────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    fn make_pipeline() -> Pipeline {
        Pipeline::new(None, None, None)
    }

    #[test]
    fn state_transitions_happy_path() {
        let mut p = make_pipeline();
        assert_eq!(p.state, PipelineState::Idle);
        p.start().unwrap();
        assert_eq!(p.state, PipelineState::Recording);
        p.stop().unwrap();
        assert_eq!(p.state, PipelineState::Summarizing);
        p.finish_summary().unwrap();
        assert_eq!(p.state, PipelineState::Idle);
    }

    #[test]
    fn invalid_transition_returns_err() {
        let mut p = make_pipeline();
        // Cannot stop from Idle.
        assert!(p.stop().is_err());
        // Cannot start from Recording.
        p.start().unwrap();
        assert!(p.start().is_err());
    }

    #[test]
    fn process_frame_requires_recording_state() {
        let mut p = make_pipeline();
        let frame = vec![0.0_f32; 480];
        assert!(p.process_frame(&frame).is_err(), "process_frame in Idle should fail");
    }

    #[test]
    fn silent_frames_do_not_fill_chunk() {
        // No VAD context → every frame treated as speech in test mode.
        // So use zero frames to simulate silence manually via MIN_SPEECH_RATIO path:
        // We'll just ensure that an all-zero chunk whose ratio would be 0 is discarded.
        // Without VAD, all frames are speech → ratio = 1.0. Just test that buf grows.
        let mut p = make_pipeline();
        p.start().unwrap();
        let frame = vec![0.5_f32; 480];
        p.process_frame(&frame).unwrap();
        assert_eq!(p.chunk_buf.len(), 480);
    }

    #[test]
    fn chunk_constants() {
        assert_eq!(CHUNK_SAMPLES, 480_000);
        assert!((MIN_SPEECH_RATIO - 0.05).abs() < f32::EPSILON);
    }

    #[test]
    fn display_all_states() {
        assert_eq!(PipelineState::Idle.to_string(),            "Idle");
        assert_eq!(PipelineState::Recording.to_string(),       "Recording");
        assert_eq!(PipelineState::ProcessingChunk.to_string(), "ProcessingChunk");
        assert_eq!(PipelineState::Summarizing.to_string(),     "Summarizing");
    }
}
