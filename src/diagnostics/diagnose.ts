import type {
  AudioProcessingStatus,
  DiagnoseOptions,
  DiagnosticsResult,
} from '../types/index.js'
import { SpeechRecognitionError } from '../errors/SpeechRecognitionError.js'
import { MicrophoneManager } from '../microphone/MicrophoneManager.js'
import { AUDIO_CONSTRAINT_NAMES, getAudioCapabilities } from '../microphone/capabilities.js'
import { getPreferredValue, hasAnyConstraint } from '../microphone/constraints.js'
import {
  hasGetUserMedia,
  hasMediaDevices,
  isSecureContext,
} from '../utils/env.js'

export interface DiagnosticsContext {
  engine: 'native' | 'polyfill' | 'none'
  controlledAudioInput: boolean
  browserSupportsSpeechRecognition: boolean
  browserSupportsContinuousListening: boolean
  currentStatus: AudioProcessingStatus
}

/**
 * Builds an environment report.
 *
 * Permission-free unless `requestMicrophone: true` is passed. Without it,
 * `active` values come only from a stream this package already holds; they are
 * `undefined` rather than guessed.
 *
 * `recognition.controlledAudioInput` is the honest answer to "is the recogniser
 * consuming our constrained stream?" — `false` for native Web Speech in every
 * browser, because no standard API exists to hand it one.
 */
export const runDiagnostics = async (
  options: DiagnoseOptions,
  context: DiagnosticsContext,
): Promise<DiagnosticsResult> => {
  const { requestMicrophone = false, constraints } = options
  const supported = getAudioCapabilities()

  const requested = requestMicrophone
    ? (constraints ?? {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      })
    : context.currentStatus.requested

  let active = context.currentStatus.active
  let microphoneError: DiagnosticsResult['microphoneError'] | undefined

  if (requestMicrophone && hasGetUserMedia() && hasAnyConstraint(requested)) {
    const microphone = new MicrophoneManager()
    try {
      const result = await microphone.acquire({ request: requested, mode: 'probe' })
      active = result.active
    } catch (error) {
      active = {}
      microphoneError =
        error instanceof SpeechRecognitionError
          ? error.toJSON()
          : { name: 'Error', code: 'unknown', message: String(error) }
    } finally {
      microphone.release()
    }
  }

  const audioConstraints = {} as DiagnosticsResult['audioConstraints']
  for (const name of AUDIO_CONSTRAINT_NAMES) {
    const requestedValue = requested[name]
    audioConstraints[name] = {
      supported: supported[name],
      ...(requestedValue === undefined
        ? {}
        : { requested: getPreferredValue(requestedValue) ?? requestedValue }),
      ...(active[name] === undefined ? {} : { active: active[name] }),
    }
  }

  return {
    browser: {
      speechRecognition: context.browserSupportsSpeechRecognition,
      continuousListening: context.browserSupportsContinuousListening,
      mediaDevices: hasMediaDevices(),
      getUserMedia: hasGetUserMedia(),
    },
    audioConstraints,
    recognition: {
      engine: context.engine,
      controlledAudioInput: context.controlledAudioInput,
    },
    secureContext: isSecureContext(),
    ...(microphoneError === undefined ? {} : { microphoneError }),
  }
}
