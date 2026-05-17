// audio.rs — CPAL audio capture: 16 kHz mono, 480-sample frames.
// Enable feature "audio-capture" to compile the real CPAL path.
// Without the feature this module compiles cleanly but every call returns Err.

/// 16 kHz stereo/mono sample rate required by Whisper and VAD.
pub const SAMPLE_RATE: u32 = 16_000;
/// Mono channel only.
pub const CHANNELS: u16 = 1;
/// 30 ms frame = 480 samples at 16 kHz.  Matches RNNoise frame size.
pub const FRAME_SIZE: usize = 480;

// ── Real CPAL implementation (feature = "audio-capture") ────────────────────

#[cfg(feature = "audio-capture")]
mod inner {
    use super::{SAMPLE_RATE, CHANNELS, FRAME_SIZE};
    use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
    use cpal::{SampleFormat, StreamConfig};
    use std::sync::mpsc;

    /// Owns the live CPAL input stream.  Stops capture on Drop.
    pub struct AudioCapture {
        _stream: cpal::Stream,
    }

    impl AudioCapture {
        /// Start capturing from the default input device.
        /// Each 480-sample f32 frame is sent over `tx`.
        pub fn start(tx: mpsc::SyncSender<Vec<f32>>) -> Result<Self, String> {
            let host = cpal::default_host();
            let device = host
                .default_input_device()
                .ok_or("No audio input device found")?;

            let config = StreamConfig {
                channels: CHANNELS,
                sample_rate: cpal::SampleRate(SAMPLE_RATE),
                buffer_size: cpal::BufferSize::Fixed(FRAME_SIZE as u32),
            };

            // Check device supports f32 at 16 kHz mono.
            let supported = device
                .supported_input_configs()
                .map_err(|e| format!("Cannot query input configs: {e}"))?
                .any(|c| {
                    c.channels() == CHANNELS
                        && c.sample_format() == SampleFormat::F32
                        && c.min_sample_rate().0 <= SAMPLE_RATE
                        && c.max_sample_rate().0 >= SAMPLE_RATE
                });
            if !supported {
                return Err("Device does not support 16 kHz mono f32 input".to_string());
            }

            let mut carry: Vec<f32> = Vec::new();
            let stream = device
                .build_input_stream(
                    &config,
                    move |data: &[f32], _: &cpal::InputCallbackInfo| {
                        carry.extend_from_slice(data);
                        while carry.len() >= FRAME_SIZE {
                            let frame: Vec<f32> = carry.drain(..FRAME_SIZE).collect();
                            // Drop frames if the consumer is slow — never block the audio thread.
                            let _ = tx.try_send(frame);
                        }
                    },
                    |err| eprintln!("Audio stream error: {err}"),
                    None,
                )
                .map_err(|e| format!("Failed to build input stream: {e}"))?;

            stream.play().map_err(|e| format!("Failed to start stream: {e}"))?;
            Ok(Self { _stream: stream })
        }
    }
}

// ── Stub (no audio-capture feature) ─────────────────────────────────────────

#[cfg(not(feature = "audio-capture"))]
mod inner {
    use std::sync::mpsc;

    /// Stub AudioCapture: always returns Err so callers handle the disabled case.
    pub struct AudioCapture;

    impl AudioCapture {
        pub fn start(_tx: mpsc::SyncSender<Vec<f32>>) -> Result<Self, String> {
            Err("audio-capture feature not enabled — rebuild with --features audio-capture".to_string())
        }
    }
}

pub use inner::AudioCapture;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn constants_are_correct() {
        assert_eq!(SAMPLE_RATE, 16_000);
        assert_eq!(CHANNELS, 1);
        assert_eq!(FRAME_SIZE, 480);
    }

    #[test]
    fn frame_is_30ms() {
        let duration_ms = (FRAME_SIZE as f64 / SAMPLE_RATE as f64) * 1000.0;
        assert!((duration_ms - 30.0).abs() < 0.01, "frame duration should be 30 ms, got {duration_ms}");
    }

    #[test]
    #[cfg(not(feature = "audio-capture"))]
    fn stub_returns_err() {
        let (tx, _rx) = std::sync::mpsc::sync_channel(1);
        assert!(AudioCapture::start(tx).is_err());
    }
}
