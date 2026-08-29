# API reference

Everything is exported from the package root.

## `useSpeechRecognition(options?)`

```ts
useSpeechRecognition(options?: {
  transcribing?: boolean          // default true
  clearTranscriptOnListen?: boolean // default true
  commands?: readonly Command[]     // default []
}): SpeechRecognitionHookResult
```

Returns:

```ts
interface SpeechRecognitionHookResult {
  transcript: string
  interimTranscript: string
  finalTranscript: string
  listening: boolean
  isMicrophoneAvailable: boolean
  resetTranscript: () => void
  browserSupportsSpeechRecognition: boolean
  browserSupportsContinuousListening: boolean
  audioProcessing: AudioProcessingStatus
}
```

Any number of components may call the hook. They share one recogniser and one
transcript source; each keeps its own local transcript state, so
`resetTranscript()` in one component does not clear another's view.

## `SpeechRecognition`

### `startListening(options?)`

```ts
interface StartListeningOptions {
  continuous?: boolean               // default false
  language?: string
  echoCancellation?: boolean | ConstrainBoolean
  noiseSuppression?: boolean | ConstrainBoolean
  autoGainControl?: boolean | ConstrainBoolean
  audioStreamMode?: 'hold' | 'probe' // default 'hold'
  audioConstraints?: MediaTrackConstraints
}
```

Rejects with a `SpeechRecognitionError` only when audio constraints were
requested and the microphone could not be acquired under them.

`audioConstraints` is an escape hatch for other `getUserMedia` audio constraints
(`deviceId`, `channelCount`, `sampleRate`, …). The three managed constraints
always take precedence over the same keys given there.

### `stopListening()` / `abortListening()`

Both stop the session, release every track the package holds, and resolve once
the engine has ended (immediately if it was not running).

### `getRecognition()` / `getRecognitionManager()`

The underlying recogniser instance and the shared manager.

### `applyPolyfill(Ctor)` / `removePolyfill()`

Swap the engine. Applying a polyfill stops any active session, releases the
microphone and re-reports browser support to every subscriber. A polyfill is
only accepted when the environment can host one (`getUserMedia` plus an
`AudioContext`), matching the original package.

### `browserSupportsSpeechRecognition()` / `browserSupportsContinuousListening()`

Feature-detected. The continuous check additionally returns `false` on Android.

### `getAudioCapabilities(): AudioCapabilities`

```ts
{ echoCancellation: boolean; noiseSuppression: boolean; autoGainControl: boolean }
```

From `getSupportedConstraints()`. Permission-free. Says only that the browser
recognises the constraint name.

### `getAudioSettings(): AudioSettings`

```ts
{ echoCancellation?: boolean; noiseSuppression?: boolean; autoGainControl?: boolean }
```

From `track.getSettings()` on the held stream. Empty when nothing is held. A key
the browser does not report is **absent**, never `false`.

### `getAudioProcessingStatus(): AudioProcessingStatus`

The same object the hook exposes as `audioProcessing`.

```ts
interface AudioProcessingStatus {
  supported: AudioCapabilities
  requested: AudioConstraintRequest
  active: AudioSettings
  verifiedForRecognition: boolean
}
```

### `getAudioTrack(): MediaStreamTrack | null`

The live track, for debugging (`track.getSettings()`, `track.getCapabilities()`).
`null` unless the package is currently holding a constrained stream.

### `getLastError(): SpeechRecognitionError | null`

The most recent normalised error, from either the microphone or the recogniser.

### `diagnose(options?): Promise<DiagnosticsResult>`

```ts
interface DiagnoseOptions {
  requestMicrophone?: boolean          // default false — no permission prompt
  constraints?: AudioConstraintRequest // what to request when the above is true
}
```

With `requestMicrophone: true` it acquires a stream in `probe` mode, reads
`getSettings()`, and releases it. A failure is reported in
`result.microphoneError` rather than thrown.

## `SpeechRecognitionError`

```ts
class SpeechRecognitionError extends Error {
  code:
    | 'not-allowed' | 'not-found' | 'not-readable' | 'overconstrained'
    | 'security' | 'aborted' | 'unsupported' | 'recognition-error' | 'unknown'
  originalName?: string      // 'NotAllowedError', 'no-speech', …
  constraint?: string        // for 'overconstrained'
  cause?: unknown
  isMicrophoneUnavailable: boolean
  toJSON(): { name: string; code: string; message: string; constraint?: string }
}
```

Mapping from `getUserMedia`:

| `DOMException.name` | `code` |
| --- | --- |
| `NotAllowedError`, `PermissionDeniedError` | `not-allowed` |
| `NotFoundError`, `DevicesNotFoundError` | `not-found` |
| `NotReadableError`, `TrackStartError` | `not-readable` |
| `OverconstrainedError`, `ConstraintNotSatisfiedError` | `overconstrained` |
| `SecurityError` | `security` |
| `AbortError` | `aborted` |
| `TypeError`, `NotSupportedError` | `unsupported` |
| anything else | `unknown` |

From Web Speech `onerror`: `not-allowed`/`service-not-allowed` → `not-allowed`,
`audio-capture` → `not-found`, `aborted` → `aborted`, everything else →
`recognition-error`.

## `Command`

```ts
interface Command {
  command: string | RegExp | Array<string | RegExp>
  callback: (...args: never[]) => void
  matchInterim?: boolean            // default false
  isFuzzyMatch?: boolean            // default false
  fuzzyMatchingThreshold?: number   // default 0.8
  bestMatchOnly?: boolean           // default false
}
```

Callback arity:

- exact / wildcard (`*`) / named (`:param`) / regex →
  `(...captureGroups, { command, resetTranscript })`
- fuzzy → `(commandWithoutSpecials, input, howSimilar, { command, resetTranscript })`

## `RecognitionProvider`

The contract every engine satisfies; native instances satisfy it structurally.

```ts
interface RecognitionProvider {
  start(options?: { mediaStream?: MediaStream }): Promise<void> | void
  stop(): Promise<void> | void
  abort(): Promise<void> | void
  continuous: boolean
  lang: string
  interimResults: boolean
  onresult?: (event: SpeechRecognitionEventLike) => void
  onend?: () => void
  onerror?: (event: SpeechRecognitionErrorLike) => void
}

interface ControlledAudioRecognitionProvider extends RecognitionProvider {
  setMediaStream(stream: MediaStream | null): void
  getMediaStream?(): MediaStream | null | undefined
}
```

## Lower-level exports

For custom engines and tests: `RecognitionManager`, `MicrophoneManager`,
`stopStream`, `getAudioCapabilities`, `AUDIO_CONSTRAINT_NAMES`,
`buildAudioConstraints`, `pickRequestedConstraints`, `hasAnyConstraint`,
`getExactValue`, `getPreferredValue`, `readAudioSettings`,
`readTrackCapabilities`, `readTrackConstraints`, `getNativeSpeechRecognition`,
`isNative`, `NATIVE_CONSUMES_CONTROLLED_STREAM`, `attachMediaStream`,
`isControlledAudioProvider`, `describeEngine`,
`isUsableRecognitionConstructor`, `commandToRegExp`, `matchCommands`,
`compareTwoStringsUsingDiceCoefficient`, `normalizeMediaError`,
`normalizeRecognitionError`.
