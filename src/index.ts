import SpeechRecognition from './SpeechRecognition.js'

export { useSpeechRecognition } from './hooks/useSpeechRecognition.js'
export default SpeechRecognition

/* Named export of the default, for `import { SpeechRecognition } from '...'`. */
export { SpeechRecognition }
export { _resetSpeechRecognitionForTests } from './SpeechRecognition.js'

/* Building blocks, for advanced use and for testing custom engines. */
export { RecognitionManager } from './manager/RecognitionManager.js'
export type { Subscriber } from './manager/RecognitionManager.js'
export { MicrophoneManager, stopStream } from './microphone/MicrophoneManager.js'
export type {
  AcquireOptions,
  AcquireResult,
} from './microphone/MicrophoneManager.js'
export {
  AUDIO_CONSTRAINT_NAMES,
  getAudioCapabilities,
} from './microphone/capabilities.js'
export {
  buildAudioConstraints,
  getExactValue,
  getPreferredValue,
  hasAnyConstraint,
  pickRequestedConstraints,
} from './microphone/constraints.js'
export {
  readAudioSettings,
  readTrackCapabilities,
  readTrackConstraints,
} from './microphone/settings.js'
export {
  getNativeSpeechRecognition,
  isNative,
  NATIVE_CONSUMES_CONTROLLED_STREAM,
} from './recognition/NativeRecognition.js'
export {
  attachMediaStream,
  isControlledAudioProvider,
} from './recognition/RecognitionProvider.js'
export {
  describeEngine,
  isUsableRecognitionConstructor,
} from './recognition/PolyfillRecognition.js'
export {
  commandToRegExp,
  compareTwoStringsUsingDiceCoefficient,
  matchCommands,
} from './commands/matchCommands.js'
export {
  SpeechRecognitionError,
  normalizeMediaError,
  normalizeRecognitionError,
} from './errors/SpeechRecognitionError.js'
export type { SpeechRecognitionErrorCodeName } from './errors/SpeechRecognitionError.js'

export type {
  AudioCapabilities,
  AudioConstraintName,
  AudioConstraintRequest,
  AudioConstraintValue,
  AudioProcessingStatus,
  AudioSettings,
  AudioStreamMode,
  Command,
  CommandCallback,
  CommandCallbackContext,
  ControlledAudioRecognitionProvider,
  DiagnoseOptions,
  DiagnosticsConstraintReport,
  DiagnosticsResult,
  RecognitionProvider,
  RecognitionStartOptions,
  SpeechRecognitionAlternativeLike,
  SpeechRecognitionConstructor,
  SpeechRecognitionErrorCode,
  SpeechRecognitionErrorLike,
  SpeechRecognitionEventLike,
  SpeechRecognitionHookResult,
  SpeechRecognitionResultLike,
  SpeechRecognitionResultListLike,
  StartListeningOptions,
  UseSpeechRecognitionOptions,
} from './types/index.js'
