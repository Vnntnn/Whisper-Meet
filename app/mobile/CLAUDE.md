# CLAUDE.md — apps/mobile/
# React Native New Architecture — JSI TurboModule bridge

## Scope

Mobile app: React Native frontend + native bridge to C libs.
iOS bridge: Objective-C++ (`AmaCore.mm`)
Android bridge: JNI C++ (`ama_jni.cpp`)

## 🔴 Mobile-Critical Constraints

```
M-RULE-1: SEQUENTIAL MODEL LOADING
  NEVER have libwhisper and libllama loaded simultaneously.
  Always: dlopen(whisper) → transcribe → dlclose(whisper) → dlopen(llama)
  Check available RAM before EVERY dlopen call.

M-RULE-2: RAM CHECK BEFORE MODEL LOAD
  const available = NativeAmaCore.getAvailableRamMb()
  const required  = MODEL_RAM[modelId]
  if (available < required * 1.2) → use fallback model

M-RULE-3: BACKGROUND AUDIO
  iOS: AVAudioSession category = .record, Background Modes = "audio"
  Android: Foreground Service with RECORD_AUDIO permission
  Test: lock screen → audio must continue → unlock → transcript not empty

M-RULE-4: THERMAL MONITORING
  iOS: monitor ProcessInfo.processInfo.thermalState
  Android: monitor ACTION_BATTERY_CHANGED temperature field
  On .serious or .critical: increase chunk_interval from 30s → 60s

M-RULE-5: ANDROID ABI
  Build: arm64-v8a (primary) + armeabi-v7a (legacy)
  Do NOT build x86 for production (emulator only)
  NDK version: r26d exactly (others may break ggml)
```

## TurboModule Spec Changes

When adding a new native method:
1. Add to `src/NativeAmaCore.ts` (TypeScript spec)
2. Run codegen: `pnpm run codegen`
3. Implement in `ios/AmaCore/AmaCore.mm` (iOS)
4. Implement in `android/app/src/main/cpp/ama_jni.cpp` (Android)
5. Both platforms must be implemented before marking task complete

## iOS Audio Session Setup (Copy-Paste Exactly)

```swift
// Required setup before any recording
try AVAudioSession.sharedInstance().setCategory(
    .record,
    mode: .measurement,
    options: [.allowBluetooth, .mixWithOthers]
)
try AVAudioSession.sharedInstance().setActive(true)

// Register interruption handler
NotificationCenter.default.addObserver(
    self,
    selector: #selector(handleInterruption),
    name: AVAudioSession.interruptionNotification,
    object: nil
)
```

## Android Foreground Service (Required for Background Recording)

```kotlin
// AndroidManifest.xml must have:
// <uses-permission android:name="android.permission.RECORD_AUDIO"/>
// <uses-permission android:name="android.permission.FOREGROUND_SERVICE"/>
// <service android:name=".AmaRecordingService" android:foregroundServiceType="microphone"/>

class AmaRecordingService : Service() {
    override fun onCreate() {
        val notification = NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("AMA Recording")
            .setContentText("Meeting is being recorded locally")
            .setSmallIcon(R.drawable.ic_mic)
            .build()
        startForeground(1, notification)
    }
}
```

## C Lib Loading on Mobile

```objc
// iOS: static link via xcframework
// #include "whisper.h" works directly — no dlopen needed

// Android: load via System.loadLibrary in JNI_OnLoad
JNIEXPORT jint JNICALL JNI_OnLoad(JavaVM* vm, void* reserved) {
    // libs loaded by Android ClassLoader from jniLibs/
    return JNI_VERSION_1_6;
}
```

## JNI Array Passing (Critical Pattern)

```cpp
// For audio data: use GetFloatArrayElements + ReleaseFloatArrayElements
jfloat* samples = env->GetFloatArrayElements(jAudioArray, nullptr);
int n = env->GetArrayLength(jAudioArray);
// ... call C lib ...
env->ReleaseFloatArrayElements(jAudioArray, samples, JNI_ABORT); // JNI_ABORT = don't copy back
```

## Metro / Build Commands

```bash
# Start Metro bundler
pnpm --filter mobile start

# iOS (physical device)
pnpm --filter mobile run ios --device

# Android (physical device)
pnpm --filter mobile run android --device

# Rebuild native modules after C lib changes
cd android && ./gradlew clean && ./gradlew assembleDebug
cd ios && pod install && xcodebuild -scheme ama clean build
```