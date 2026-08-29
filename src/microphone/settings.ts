import type { AudioSettings } from '../types/index.js'
import { AUDIO_CONSTRAINT_NAMES } from './capabilities.js'

/**
 * Reads the managed constraints out of `MediaStreamTrack.getSettings()`.
 *
 * `getSettings` is missing entirely on some engines, and even where present it
 * commonly omits individual audio-processing keys. A key that is absent or
 * non-boolean is reported as `undefined` — meaning "the browser did not tell
 * us" — never as `false`.
 */
export const readAudioSettings = (
  track: MediaStreamTrack | undefined | null,
): AudioSettings => {
  const settings: AudioSettings = {}
  if (!track || typeof track.getSettings !== 'function') return settings

  let raw: Record<string, unknown>
  try {
    raw = track.getSettings() as unknown as Record<string, unknown>
  } catch {
    return settings
  }
  if (raw === null || typeof raw !== 'object') return settings

  for (const name of AUDIO_CONSTRAINT_NAMES) {
    const value = raw[name]
    if (typeof value === 'boolean') settings[name] = value
  }
  return settings
}

/** Safe wrapper around the non-universal `track.getCapabilities()`. */
export const readTrackCapabilities = (
  track: MediaStreamTrack | undefined | null,
): Record<string, unknown> | undefined => {
  const candidate = track as
    | (MediaStreamTrack & { getCapabilities?: () => unknown })
    | undefined
    | null
  if (!candidate || typeof candidate.getCapabilities !== 'function') return undefined
  try {
    const capabilities = candidate.getCapabilities()
    return capabilities === null || typeof capabilities !== 'object'
      ? undefined
      : (capabilities as Record<string, unknown>)
  } catch {
    return undefined
  }
}

/** Safe wrapper around `track.getConstraints()`. */
export const readTrackConstraints = (
  track: MediaStreamTrack | undefined | null,
): Record<string, unknown> | undefined => {
  if (!track || typeof track.getConstraints !== 'function') return undefined
  try {
    const constraints = track.getConstraints() as unknown
    return constraints === null || typeof constraints !== 'object'
      ? undefined
      : (constraints as Record<string, unknown>)
  } catch {
    return undefined
  }
}
