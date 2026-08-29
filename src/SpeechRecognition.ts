import type {
  AudioCapabilities,
  AudioProcessingStatus,
  AudioSettings,
  DiagnoseOptions,
  DiagnosticsResult,
  RecognitionProvider,
  SpeechRecognitionConstructor,
  StartListeningOptions,
} from './types/index.js'
import { RecognitionManager } from './manager/RecognitionManager.js'
import { getNativeSpeechRecognition } from './recognition/NativeRecognition.js'
import { describeEngine } from './recognition/PolyfillRecognition.js'
import { browserSupportsPolyfills, isAndroid } from './utils/env.js'
import { runDiagnostics } from './diagnostics/diagnose.js'
import type { SpeechRecognitionError } from './errors/SpeechRecognitionError.js'

let recognitionManager: RecognitionManager | undefined
let installedConstructor: SpeechRecognitionConstructor | undefined
let _browserSupportsSpeechRecognition = false
let _browserSupportsContinuousListening = false
let initialised = false

/**
 * Native support flags are computed lazily rather than at module load, so
 * importing this package on a server (Next.js RSC, SSG, tests) is inert.
 */
const ensureInitialised = (): void => {
  if (initialised) return
  initialised = true
  const native = getNativeSpeechRecognition()
  _browserSupportsSpeechRecognition = !!native
  _browserSupportsContinuousListening = !!native && !isAndroid()
}

const getRecognitionManager = (): RecognitionManager => {
  ensureInitialised()
  if (!recognitionManager) {
    installedConstructor = getNativeSpeechRecognition()
    recognitionManager = new RecognitionManager(installedConstructor)
  }
  return recognitionManager
}

/**
 * The default export: an API-compatible superset of react-speech-recognition's
 * `SpeechRecognition` object.
 *
 * Everything routes through one shared {@link RecognitionManager}, so calling
 * `startListening()` from anywhere drives the same engine every mounted hook is
 * subscribed to.
 */
const SpeechRecognition = {
  /** Subscription id source. Public for parity with the original package. */
  counter: 0,

  applyPolyfill: (PolyfillSpeechRecognition: SpeechRecognitionConstructor): void => {
    ensureInitialised()
    installedConstructor = PolyfillSpeechRecognition
    if (recognitionManager) {
      recognitionManager.setSpeechRecognition(PolyfillSpeechRecognition)
    } else {
      recognitionManager = new RecognitionManager(PolyfillSpeechRecognition)
    }
    const supported = !!PolyfillSpeechRecognition && browserSupportsPolyfills()
    _browserSupportsSpeechRecognition = supported
    _browserSupportsContinuousListening = supported
  },

  removePolyfill: (): void => {
    ensureInitialised()
    const native = getNativeSpeechRecognition()
    installedConstructor = native
    if (recognitionManager) {
      recognitionManager.setSpeechRecognition(native)
    } else {
      recognitionManager = new RecognitionManager(native)
    }
    _browserSupportsSpeechRecognition = !!native
    _browserSupportsContinuousListening = !!native && !isAndroid()
  },

  getRecognitionManager,

  getRecognition: (): RecognitionProvider | null =>
    getRecognitionManager().getRecognition(),

  /**
   * Starts listening.
   *
   * Rejects with a {@link SpeechRecognitionError} when audio constraints were
   * requested and the microphone could not be acquired under them (permission,
   * missing device, `OverconstrainedError`, …). With no audio constraints it
   * never rejects, matching react-speech-recognition.
   */
  startListening: async (options: StartListeningOptions = {}): Promise<void> => {
    await getRecognitionManager().startListening(options)
  },

  stopListening: async (): Promise<void> => {
    await getRecognitionManager().stopListening()
  },

  abortListening: async (): Promise<void> => {
    await getRecognitionManager().abortListening()
  },

  browserSupportsSpeechRecognition: (): boolean => {
    ensureInitialised()
    return _browserSupportsSpeechRecognition
  },

  browserSupportsContinuousListening: (): boolean => {
    ensureInitialised()
    return _browserSupportsContinuousListening
  },

  /* ------------------------------------------------------------------ */
  /* Additions                                                           */
  /* ------------------------------------------------------------------ */

  /**
   * Which audio constraints this browser understands, from
   * `getSupportedConstraints()`. Never prompts for permission, and says nothing
   * about whether a device can honour them.
   */
  getAudioCapabilities: (): AudioCapabilities =>
    getRecognitionManager().getAudioCapabilities(),

  /**
   * What the currently-held audio track reports via `getSettings()`. Empty when
   * this package is not holding a stream. A constraint the browser does not
   * report comes back `undefined`, not `false`.
   */
  getAudioSettings: (): AudioSettings => getRecognitionManager().getAudioSettings(),

  /** Full four-way audio status; the same object the hook exposes. */
  getAudioProcessingStatus: (): AudioProcessingStatus =>
    getRecognitionManager().getAudioProcessingStatus(),

  /** The live audio track this package holds, for debugging. */
  getAudioTrack: (): MediaStreamTrack | null =>
    getRecognitionManager().getAudioTrack(),

  /** The most recent normalised error, if any. */
  getLastError: (): SpeechRecognitionError | null =>
    getRecognitionManager().getLastError(),

  /**
   * Environment report. Permission-free by default; pass
   * `{ requestMicrophone: true }` to additionally open a stream and read back
   * real track settings.
   */
  diagnose: async (options: DiagnoseOptions = {}): Promise<DiagnosticsResult> => {
    ensureInitialised()
    const manager = getRecognitionManager()
    return runDiagnostics(options, {
      engine: describeEngine(installedConstructor),
      controlledAudioInput: manager.supportsControlledAudioInput(),
      browserSupportsSpeechRecognition: _browserSupportsSpeechRecognition,
      browserSupportsContinuousListening: _browserSupportsContinuousListening,
      currentStatus: manager.getAudioProcessingStatus(),
    })
  },
}

/** Test-only: drops the shared manager so each test starts from a clean slate. */
export const _resetSpeechRecognitionForTests = (): void => {
  recognitionManager?.releaseMicrophone()
  recognitionManager = undefined
  installedConstructor = undefined
  initialised = false
  _browserSupportsSpeechRecognition = false
  _browserSupportsContinuousListening = false
  SpeechRecognition.counter = 0
}

export default SpeechRecognition
