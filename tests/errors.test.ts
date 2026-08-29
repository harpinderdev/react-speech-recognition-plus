import { describe, expect, it } from 'vitest'
import {
  SpeechRecognitionError,
  normalizeMediaError,
  normalizeRecognitionError,
} from '../src/index.js'

describe('SpeechRecognitionError', () => {
  it('is an Error with a stable code', () => {
    const error = new SpeechRecognitionError('not-allowed', 'denied')

    expect(error).toBeInstanceOf(Error)
    expect(error).toBeInstanceOf(SpeechRecognitionError)
    expect(error.name).toBe('SpeechRecognitionError')
    expect(error.code).toBe('not-allowed')
    expect(error.message).toBe('denied')
  })

  it('flags the codes that mean the microphone is unusable', () => {
    const unusable = ['not-allowed', 'not-found', 'not-readable', 'security'] as const
    const usable = ['overconstrained', 'aborted', 'unsupported', 'unknown'] as const

    for (const code of unusable) {
      expect(new SpeechRecognitionError(code, '').isMicrophoneUnavailable).toBe(true)
    }
    for (const code of usable) {
      expect(new SpeechRecognitionError(code, '').isMicrophoneUnavailable).toBe(false)
    }
  })

  it('serialises to a stable JSON shape', () => {
    const error = new SpeechRecognitionError('overconstrained', 'nope', {
      name: 'OverconstrainedError',
      constraint: 'echoCancellation',
    })

    expect(error.toJSON()).toEqual({
      name: 'OverconstrainedError',
      code: 'overconstrained',
      message: 'nope',
      constraint: 'echoCancellation',
    })
  })

  it.each([
    ['NotAllowedError', 'not-allowed'],
    ['PermissionDeniedError', 'not-allowed'],
    ['NotFoundError', 'not-found'],
    ['DevicesNotFoundError', 'not-found'],
    ['NotReadableError', 'not-readable'],
    ['TrackStartError', 'not-readable'],
    ['OverconstrainedError', 'overconstrained'],
    ['ConstraintNotSatisfiedError', 'overconstrained'],
    ['SecurityError', 'security'],
    ['AbortError', 'aborted'],
    ['TypeError', 'unsupported'],
    ['WeirdVendorError', 'unknown'],
  ])('maps DOMException %s to %s', (name, code) => {
    const normalized = normalizeMediaError(new DOMException('boom', name))
    expect(normalized.code).toBe(code)
    expect(normalized.originalName).toBe(name)
    expect(normalized.cause).toBeInstanceOf(DOMException)
  })

  it('passes an existing SpeechRecognitionError through unchanged', () => {
    const original = new SpeechRecognitionError('aborted', 'stop')
    expect(normalizeMediaError(original)).toBe(original)
  })

  it('handles a thrown non-error', () => {
    const normalized = normalizeMediaError('something odd')
    expect(normalized.code).toBe('unknown')
    expect(normalized.message).toBe('Unknown microphone error')
  })

  it.each([
    ['not-allowed', 'not-allowed'],
    ['service-not-allowed', 'not-allowed'],
    ['audio-capture', 'not-found'],
    ['aborted', 'aborted'],
    ['network', 'recognition-error'],
    ['no-speech', 'recognition-error'],
  ])('maps recognition error %s to %s', (webSpeechCode, code) => {
    const normalized = normalizeRecognitionError({ error: webSpeechCode })
    expect(normalized.code).toBe(code)
    expect(normalized.originalName).toBe(webSpeechCode)
  })

  it('keeps the engine message when there is one', () => {
    expect(
      normalizeRecognitionError({ error: 'network', message: 'offline' }).message,
    ).toBe('offline')
  })
})
