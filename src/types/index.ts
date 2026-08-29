/**
 * Public and internal type definitions.
 *
 * The DOM lib's Web Speech typings are incomplete and inconsistent across
 * TypeScript versions (and absent entirely in some `lib` configurations), so
 * this package declares structural equivalents rather than depending on them.
 * Everything here is structural, which keeps native objects, polyfills and
 * test doubles interchangeable.
 */

/* -------------------------------------------------------------------------- */
/* Web Speech API (structural)                                                 */
/* -------------------------------------------------------------------------- */

export interface SpeechRecognitionAlternativeLike {
  readonly transcript: string
  readonly confidence: number
}

export interface SpeechRecognitionResultLike {
  readonly isFinal: boolean
  readonly length: number
  readonly [index: number]: SpeechRecognitionAlternativeLike | undefined
}

export interface SpeechRecognitionResultListLike {
  readonly length: number
  readonly [index: number]: SpeechRecognitionResultLike | undefined
}

export interface SpeechRecognitionEventLike {
  readonly resultIndex?: number | undefined
  readonly results: SpeechRecognitionResultListLike
}

/**
 * Error codes defined by the Web Speech API. Kept as a union of known values
 * plus `string` so unknown vendor codes survive round-tripping.
 */
export type SpeechRecognitionErrorCode =
  | 'no-speech'
  | 'aborted'
  | 'audio-capture'
  | 'network'
  | 'not-allowed'
  | 'service-not-allowed'
  | 'bad-grammar'
  | 'language-not-supported'
  | (string & {})

export interface SpeechRecognitionErrorLike {
  readonly error: SpeechRecognitionErrorCode
  readonly message?: string | undefined
}

/**
 * Options a `RecognitionProvider.start()` implementation may receive. Native
 * recognisers ignore this; controlled-audio providers use `mediaStream`.
 */
export interface RecognitionStartOptions {
  /** The package-controlled, constrained input stream, when one was acquired. */
  mediaStream?: MediaStream | undefined
}

/**
 * The contract every recognition engine must satisfy. `window.SpeechRecognition`
 * instances satisfy it structurally, and so should any polyfill.
 */
export interface RecognitionProvider {
  start(options?: RecognitionStartOptions): Promise<void> | void
  stop(): Promise<void> | void
  abort(): Promise<void> | void
  continuous: boolean
  lang: string
  interimResults: boolean
  onresult?: ((event: SpeechRecognitionEventLike) => void) | null | undefined
  onend?: (() => void) | null | undefined
  onerror?: ((event: SpeechRecognitionErrorLike) => void) | null | undefined
}

/**
 * Optional extension implemented by engines that consume a caller-supplied
 * `MediaStream`. Implementing `setMediaStream` is what allows this package to
 * report {@link AudioProcessingStatus.verifiedForRecognition} as `true`.
 */
export interface ControlledAudioRecognitionProvider extends RecognitionProvider {
  /** Receives the package-controlled stream, or `null` when it is released. */
  setMediaStream(stream: MediaStream | null): void
  /** Optional read-back used to *prove* the engine kept the exact stream. */
  getMediaStream?(): MediaStream | null | undefined
}

/** Constructor shape for a recogniser class (native or polyfill). */
export interface SpeechRecognitionConstructor {
  new (): RecognitionProvider
  /**
   * Opt-in marker for polyfills that consume a caller-supplied MediaStream.
   * Instances exposing `setMediaStream` are detected automatically; this static
   * flag exists for engines that wire the stream up some other way and want to
   * declare it explicitly.
   */
  readonly consumesMediaStream?: boolean
}

/* -------------------------------------------------------------------------- */
/* Audio constraints                                                           */
/* -------------------------------------------------------------------------- */

/** The three audio-processing constraints this package manages. */
export type AudioConstraintName =
  | 'echoCancellation'
  | 'noiseSuppression'
  | 'autoGainControl'

/** A requested constraint value: shorthand, or a full `ConstrainBoolean`. */
export type AudioConstraintValue = boolean | ConstrainBoolean

export type AudioConstraintRequest = {
  [K in AudioConstraintName]?: AudioConstraintValue
}

/** Which constraints `getSupportedConstraints()` reports for this browser. */
export type AudioCapabilities = {
  [K in AudioConstraintName]: boolean
}

/** What `MediaStreamTrack.getSettings()` reported, where it reported anything. */
export type AudioSettings = {
  [K in AudioConstraintName]?: boolean
}

/**
 * The three *independent* facts about audio processing. Collapsing them is the
 * mistake this package exists to avoid:
 *
 * - `supported`  – the browser exposes the constraint at all.
 * - `requested`  – what the caller asked for.
 * - `active`     – what the acquired `MediaStreamTrack` actually reports.
 * - `verifiedForRecognition` – whether the recognition engine is *proven* to be
 *   consuming that exact track. `false` for native Web Speech, always.
 */
export interface AudioProcessingStatus {
  supported: AudioCapabilities
  requested: AudioConstraintRequest
  active: AudioSettings
  verifiedForRecognition: boolean
}

/* -------------------------------------------------------------------------- */
/* Listening options                                                           */
/* -------------------------------------------------------------------------- */

/** How the package treats a constrained stream it acquires. */
export type AudioStreamMode =
  /** Hold the stream open for the duration of listening (default). */
  | 'hold'
  /** Acquire, read `getSettings()`, release immediately. */
  | 'probe'

export interface StartListeningOptions {
  continuous?: boolean
  language?: string
  echoCancellation?: boolean | ConstrainBoolean
  noiseSuppression?: boolean | ConstrainBoolean
  autoGainControl?: boolean | ConstrainBoolean
  /**
   * What to do with the constrained stream once acquired. Defaults to `'hold'`.
   * Only relevant when at least one audio constraint is requested.
   */
  audioStreamMode?: AudioStreamMode
  /**
   * Additional raw audio constraints merged into the `getUserMedia` request
   * (`deviceId`, `sampleRate`, `channelCount`, …). Escape hatch; the three
   * managed constraints above win on conflict.
   */
  audioConstraints?: MediaTrackConstraints
}

/* -------------------------------------------------------------------------- */
/* Commands                                                                    */
/* -------------------------------------------------------------------------- */

export interface CommandCallbackContext {
  command: string | RegExp
  resetTranscript: () => void
}

/**
 * Command callbacks are variadic: wildcard/named parameters are spread first
 * and the context object arrives last. Fuzzy matches instead receive
 * `(commandWithoutSpecials, input, howSimilar, context)`.
 */
export type CommandCallback = (...args: never[]) => void

export interface Command {
  command: string | RegExp | Array<string | RegExp>
  callback: CommandCallback
  matchInterim?: boolean
  isFuzzyMatch?: boolean
  fuzzyMatchingThreshold?: number
  bestMatchOnly?: boolean
}

/* -------------------------------------------------------------------------- */
/* Hook                                                                        */
/* -------------------------------------------------------------------------- */

export interface UseSpeechRecognitionOptions {
  transcribing?: boolean
  clearTranscriptOnListen?: boolean
  commands?: readonly Command[]
}

export interface SpeechRecognitionHookResult {
  transcript: string
  interimTranscript: string
  finalTranscript: string
  listening: boolean
  isMicrophoneAvailable: boolean
  resetTranscript: () => void
  browserSupportsSpeechRecognition: boolean
  browserSupportsContinuousListening: boolean
  /** Added by this package; see {@link AudioProcessingStatus}. */
  audioProcessing: AudioProcessingStatus
}

/* -------------------------------------------------------------------------- */
/* Diagnostics                                                                 */
/* -------------------------------------------------------------------------- */

export interface DiagnoseOptions {
  /**
   * When `true`, `diagnose()` calls `getUserMedia` and may prompt for
   * microphone permission. Defaults to `false`: basic capability checks are
   * always permission-free.
   */
  requestMicrophone?: boolean
  /** Constraints to request when `requestMicrophone` is `true`. */
  constraints?: AudioConstraintRequest
}

export interface DiagnosticsConstraintReport {
  supported: boolean
  requested?: boolean | ConstrainBoolean | undefined
  active?: boolean | undefined
}

export interface DiagnosticsResult {
  browser: {
    speechRecognition: boolean
    continuousListening: boolean
    mediaDevices: boolean
    getUserMedia: boolean
  }
  audioConstraints: {
    [K in AudioConstraintName]: DiagnosticsConstraintReport
  }
  recognition: {
    engine: 'native' | 'polyfill' | 'none'
    controlledAudioInput: boolean
  }
  secureContext: boolean
  /** Present only when a microphone request was made and failed. */
  microphoneError?: {
    name: string
    code: string
    message: string
  }
}
