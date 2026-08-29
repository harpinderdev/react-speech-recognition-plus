/**
 * Runtime feature detection. Every check is SSR-safe: importing this module on
 * a server (no `window`, no `navigator`) must never throw.
 *
 * These are functions rather than constants because jsdom-based tests — and
 * real pages that request permission mid-session — change the answers at
 * runtime.
 */

export const hasWindow = (): boolean => typeof window !== 'undefined'

export const hasNavigator = (): boolean =>
  typeof navigator !== 'undefined' && navigator !== null

export const isSecureContext = (): boolean => {
  if (!hasWindow()) return false
  // `isSecureContext` is itself not universal; absence is not proof of insecurity.
  return window.isSecureContext !== false
}

export const hasMediaDevices = (): boolean =>
  hasNavigator() && navigator.mediaDevices !== undefined

export const hasGetUserMedia = (): boolean =>
  hasMediaDevices() && typeof navigator.mediaDevices.getUserMedia === 'function'

export const hasGetSupportedConstraints = (): boolean =>
  hasMediaDevices() &&
  typeof navigator.mediaDevices.getSupportedConstraints === 'function'

/** True for Android UAs. Used only for the transcript quirks documented below. */
export const isAndroid = (): boolean =>
  /(android)/i.test(hasNavigator() ? navigator.userAgent : '')

/**
 * Whether the environment can host an audio polyfill (needs getUserMedia and
 * an AudioContext). Mirrors react-speech-recognition's `browserSupportsPolyfills`.
 */
export const browserSupportsPolyfills = (): boolean => {
  if (!hasWindow() || !hasGetUserMedia()) return false
  const w = window as unknown as {
    AudioContext?: unknown
    webkitAudioContext?: unknown
  }
  return w.AudioContext !== undefined || w.webkitAudioContext !== undefined
}
