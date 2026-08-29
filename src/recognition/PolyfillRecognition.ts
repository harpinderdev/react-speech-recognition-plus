import type { SpeechRecognitionConstructor } from '../types/index.js'
import { browserSupportsPolyfills } from '../utils/env.js'
import { isNative } from './NativeRecognition.js'

/**
 * Whether a constructor can actually be used here.
 *
 * Mirrors react-speech-recognition: the native recogniser is usable as-is, and a
 * polyfill additionally needs `getUserMedia` plus an `AudioContext`, since every
 * practical polyfill streams captured audio to a remote service.
 */
export const isUsableRecognitionConstructor = (
  constructor: SpeechRecognitionConstructor | undefined | null,
): boolean => {
  if (!constructor) return false
  return isNative(constructor) || browserSupportsPolyfills()
}

/** Which engine kind is currently installed, for diagnostics. */
export const describeEngine = (
  constructor: SpeechRecognitionConstructor | undefined | null,
): 'native' | 'polyfill' | 'none' => {
  if (!constructor) return 'none'
  return isNative(constructor) ? 'native' : 'polyfill'
}
