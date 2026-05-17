# CLAUDE.md — apps/desktop/src-tauri/
# Rust backend — Tauri commands and C lib FFI

## Scope

Rust code that bridges TypeScript frontend to C shared libraries.
This is the desktop backend only. Mobile has its own bridge (JNI / ObjC++).

## FFI Safety Rules

```rust
// ALL extern "C" calls must be wrapped in unsafe blocks
// ALL unsafe blocks must have a // SAFETY: comment explaining why it's safe
// Example:

// SAFETY: ctx is non-null (checked by whisper_init_from_file return value check),
// audio slice is valid for the duration of this call, n_samples matches slice len.
unsafe {
    whisper_full(ctx, params, audio.as_ptr(), audio.len() as i32)
}
```

## Error Handling

```rust
// Never use .unwrap() in production code paths
// Use ? operator and propagate errors as Result<T, AmaError>
// All Tauri commands return Result<T, String> (String = user-visible error)

#[tauri::command]
pub async fn transcribe_chunk(audio: Vec<f32>) -> Result<Vec<Segment>, String> {
    do_transcription(audio)
        .map_err(|e| format!("Transcription failed: {e}"))
}
```

## Memory Management

```rust
// All C pointers stored in Arc<Mutex<*mut T>> for thread safety
// ALWAYS implement Drop to call the C free function
impl Drop for WhisperContext {
    fn drop(&mut self) {
        if !self.ctx.is_null() {
            unsafe { whisper_free(self.ctx) }
        }
    }
}
```

## Tauri Command Registration

Every new command MUST be:
1. Declared in `src/commands/mod.rs`
2. Registered in `src/main.rs` `.invoke_handler(tauri::generate_handler![...])`
3. Typed in `apps/desktop/src/lib/tauri-commands.ts`

## build.rs Link Order (Critical)

```rust
// Order matters — deps before dependents
println!("cargo:rustc-link-lib=dylib=ggml-base");
println!("cargo:rustc-link-lib=dylib=ggml-cpu");
println!("cargo:rustc-link-lib=dylib=ggml");
println!("cargo:rustc-link-lib=dylib=whisper");  // depends on ggml
println!("cargo:rustc-link-lib=dylib=llama");    // depends on ggml
println!("cargo:rustc-link-lib=dylib=vad");
println!("cargo:rustc-link-lib=dylib=rnnoise");
```

## Pipeline State (Do Not Break These Transitions)

```
IDLE → RECORDING         : on start_recording command
RECORDING → CHUNK_READY  : every 30s (or when speech_ratio threshold met)
CHUNK_READY → RECORDING  : after whisper transcription complete
RECORDING → SUMMARIZING  : on stop_recording or explicit summarize command
SUMMARIZING → IDLE       : after LLM summary complete and saved
```

Any state transition not in this list is a bug.

## Clippy Compliance

Run before every commit:
```bash
cargo clippy -p ama-tauri -- -D warnings
```
Zero warnings policy. If clippy suggests something that conflicts with C FFI needs, add `#[allow(clippy::...)]` with a comment explaining why.