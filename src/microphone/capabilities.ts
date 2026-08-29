import type { AudioCapabilities, AudioConstraintName } from '../types/index.js'
import { hasGetSupportedConstraints } from '../utils/env.js'

export const AUDIO_CONSTRAINT_NAMES: readonly AudioConstraintName[] = [
  'echoCancellation',
  'noiseSuppression',
  'autoGainControl',
] as const

export const NO_CAPABILITIES: AudioCapabilities = Object.freeze({
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
})

/**
 * Feature-detects the three managed constraints via
 * `navigator.mediaDevices.getSupportedConstraints()`.
 *
 * Permission-free: this never touches the microphone. It reports what the
 * *browser* understands, which is independent of whether any device can
 * actually honour it — `getSettings()` after acquisition is the authority on
 * that.
 */
export const getAudioCapabilities = (): AudioCapabilities => {
  if (!hasGetSupportedConstraints()) return { ...NO_CAPABILITIES }

  let supported: MediaTrackSupportedConstraints
  try {
    supported = navigator.mediaDevices.getSupportedConstraints()
  } catch {
    return { ...NO_CAPABILITIES }
  }

  const record = supported as unknown as Record<string, unknown>
  return {
    echoCancellation: record['echoCancellation'] === true,
    noiseSuppression: record['noiseSuppression'] === true,
    autoGainControl: record['autoGainControl'] === true,
  }
}
