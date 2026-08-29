import type {
  ControlledAudioRecognitionProvider,
  RecognitionProvider,
  SpeechRecognitionConstructor,
} from '../types/index.js'

/**
 * Detects an engine that accepts a caller-supplied `MediaStream`.
 *
 * Detection is structural (`setMediaStream` is a function) or by the class-level
 * `consumesMediaStream` opt-in. Nothing is inferred from names or heuristics —
 * an engine has to say so.
 */
export const isControlledAudioProvider = (
  provider: RecognitionProvider | null | undefined,
): provider is ControlledAudioRecognitionProvider =>
  provider !== null &&
  provider !== undefined &&
  typeof (provider as ControlledAudioRecognitionProvider).setMediaStream ===
    'function'

export const constructorDeclaresControlledAudio = (
  constructor: SpeechRecognitionConstructor | undefined | null,
): boolean => constructor?.consumesMediaStream === true

/**
 * Hands a stream to a controlled-audio engine and proves it took it.
 *
 * Returns `true` only when the engine accepted the stream *and*, if it exposes
 * `getMediaStream()`, hands back the identical object. Anything less — a
 * missing method, a throw, a different stream — returns `false`, which is what
 * keeps `verifiedForRecognition` from ever being wishful.
 */
export const attachMediaStream = (
  provider: RecognitionProvider | null | undefined,
  stream: MediaStream | null,
): boolean => {
  if (!isControlledAudioProvider(provider)) return false
  try {
    provider.setMediaStream(stream)
  } catch {
    return false
  }
  if (stream === null) return false
  if (typeof provider.getMediaStream === 'function') {
    try {
      return provider.getMediaStream() === stream
    } catch {
      return false
    }
  }
  return true
}
