# Migration from `react-speech-recognition`

## The short version

```diff
-import SpeechRecognition, { useSpeechRecognition } from 'react-speech-recognition'
+import SpeechRecognition, {
+  useSpeechRecognition,
+} from '@harpinderdev/react-speech-recognition-plus'
```

Nothing else changes for normal usage. No API was removed or renamed.

## Compatibility checklist

Mapped against `react-speech-recognition@4.0.1`.

### Module exports

| Original | Here | Notes |
| --- | --- | --- |
| `default` (`SpeechRecognition`) | ✅ same | Superset; also re-exported as a named `SpeechRecognition` |
| `useSpeechRecognition` | ✅ same | Also available as a default export of its own module path internally |

### `useSpeechRecognition(options)`

| Option | Here | Notes |
| --- | --- | --- |
| `transcribing` | ✅ same | Default `true`; commands still match when `false` |
| `clearTranscriptOnListen` | ✅ same | Default `true` |
| `commands` | ✅ same | Same matching semantics, same callback arity |

### Hook result

| Property | Here | Notes |
| --- | --- | --- |
| `transcript` | ✅ same | `final` + `interim`, trimmed and joined |
| `interimTranscript` | ✅ same | |
| `finalTranscript` | ✅ same | |
| `resetTranscript` | ✅ same | |
| `listening` | ✅ same | |
| `browserSupportsSpeechRecognition` | ✅ same | |
| `browserSupportsContinuousListening` | ✅ same | `false` on Android, as before |
| `isMicrophoneAvailable` | ✅ same | Also set `false` when a constrained `getUserMedia` is denied |
| `audioProcessing` | ➕ new | See the README |

### `SpeechRecognition` object

| Member | Here | Notes |
| --- | --- | --- |
| `startListening({ continuous, language })` | ✅ same | Plus the audio-constraint options |
| `stopListening()` | ✅ same | Also releases any stream the package holds |
| `abortListening()` | ✅ same | Also releases any stream the package holds |
| `getRecognition()` | ✅ same | |
| `getRecognitionManager()` | ✅ same | |
| `applyPolyfill(Ctor)` | ✅ same | Plus optional controlled-audio support |
| `removePolyfill()` | ✅ same | |
| `browserSupportsSpeechRecognition()` | ✅ same | |
| `browserSupportsContinuousListening()` | ✅ same | |
| `counter` | ✅ same | Subscription id source |
| `getAudioCapabilities()` | ➕ new | |
| `getAudioSettings()` | ➕ new | |
| `getAudioProcessingStatus()` | ➕ new | |
| `getAudioTrack()` | ➕ new | |
| `getLastError()` | ➕ new | |
| `diagnose(options?)` | ➕ new | Permission-free by default |

Nothing in the original was removed or renamed.

## Intentional behavioural differences

All three are opt-in or strictly-safer; none affect code written against the
original package.

1. **`startListening()` can reject.** Only when you pass audio constraints and
   the microphone cannot be acquired under them. Without audio constraints it
   never rejects, matching the original's error-swallowing exactly.

2. **`stopListening()` / `abortListening()` resolve when nothing is listening.**
   The original awaits an `onend` that will never fire in that case, hanging the
   promise forever. Here the wait is skipped when there was no active session.

3. **Zero runtime dependencies.** `lodash.debounce` is replaced by an internal
   equivalent; the Android final-transcript debounce behaves the same.

4. **`react >= 18`** rather than `>= 16.8`. The hook itself is 16.8-compatible,
   but React 18 is the oldest version tested here and Strict-Mode double-effects
   are part of the test suite.

## Things you should still not do

The library owns all of this; doing it yourself will fight it:

- calling `getUserMedia` for recognition audio;
- constructing a `SpeechRecognition` instance;
- managing microphone streams or stopping tracks;
- managing transcript state.

## If you were working around the original's limitations

A common pattern was to open a constrained stream yourself before starting
recognition, in the hope the recogniser would pick up the processed audio. You
can now express that intent directly:

```js
SpeechRecognition.startListening({
  continuous: true,
  echoCancellation: true,
  noiseSuppression: true,
})
```

…with the important difference that the package will tell you the truth about
what happened: `audioProcessing.active` shows what the track negotiated, and
`verifiedForRecognition: false` records that the native recogniser is still not
proven to be listening to it.
