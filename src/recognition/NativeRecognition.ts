import type { SpeechRecognitionConstructor } from '../types/index.js'
import { hasWindow } from '../utils/env.js'

interface VendorWindow {
  SpeechRecognition?: unknown
  webkitSpeechRecognition?: unknown
  mozSpeechRecognition?: unknown
  msSpeechRecognition?: unknown
  oSpeechRecognition?: unknown
}

/**
 * Resolves the browser's native recogniser constructor.
 *
 * Read lazily on every call rather than captured at module load: tests swap it,
 * and SSR bundles must be able to import this module with no `window` at all.
 */
export const getNativeSpeechRecognition = ():
  | SpeechRecognitionConstructor
  | undefined => {
  if (!hasWindow()) return undefined
  const w = window as unknown as VendorWindow
  const candidate =
    w.SpeechRecognition ??
    w.webkitSpeechRecognition ??
    w.mozSpeechRecognition ??
    w.msSpeechRecognition ??
    w.oSpeechRecognition
  return typeof candidate === 'function'
    ? (candidate as SpeechRecognitionConstructor)
    : undefined
}

/** Whether a constructor is the browser's own recogniser. */
export const isNative = (
  constructor: SpeechRecognitionConstructor | undefined | null,
): boolean =>
  constructor !== undefined &&
  constructor !== null &&
  constructor === getNativeSpeechRecognition()

/**
 * Native Web Speech recognition captures audio itself. There is no standard way
 * to hand it a `MediaStream`, so a constrained stream this package opens is a
 * *separate* capture that the recogniser is not known to use.
 *
 * This constant exists so the claim lives in exactly one place, and is `false`.
 */
export const NATIVE_CONSUMES_CONTROLLED_STREAM = false
