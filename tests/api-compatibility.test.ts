/**
 * Compatibility checklist: every export of react-speech-recognition@4 mapped
 * onto this package. See docs/migration.md for the prose version.
 */
import { describe, expect, it } from 'vitest'
import SpeechRecognition, { useSpeechRecognition } from '../src/index.js'
import * as packageExports from '../src/index.js'

describe('API compatibility with react-speech-recognition', () => {
  it('default-exports the SpeechRecognition object', () => {
    expect(SpeechRecognition).toBeTypeOf('object')
  })

  it('exports useSpeechRecognition as a named export', () => {
    expect(useSpeechRecognition).toBeTypeOf('function')
  })

  it.each([
    'applyPolyfill',
    'removePolyfill',
    'getRecognitionManager',
    'getRecognition',
    'startListening',
    'stopListening',
    'abortListening',
    'browserSupportsSpeechRecognition',
    'browserSupportsContinuousListening',
  ])('preserves SpeechRecognition.%s()', (method) => {
    expect(SpeechRecognition[method as keyof typeof SpeechRecognition]).toBeTypeOf(
      'function',
    )
  })

  it('preserves the public subscription counter', () => {
    expect(SpeechRecognition.counter).toBeTypeOf('number')
  })

  it.each([
    'getAudioCapabilities',
    'getAudioSettings',
    'getAudioProcessingStatus',
    'getAudioTrack',
    'getLastError',
    'diagnose',
  ])('adds SpeechRecognition.%s()', (method) => {
    expect(SpeechRecognition[method as keyof typeof SpeechRecognition]).toBeTypeOf(
      'function',
    )
  })

  it('exposes the building blocks used by the docs', () => {
    expect(packageExports.RecognitionManager).toBeTypeOf('function')
    expect(packageExports.MicrophoneManager).toBeTypeOf('function')
    expect(packageExports.SpeechRecognitionError).toBeTypeOf('function')
    expect(packageExports.matchCommands).toBeTypeOf('function')
    expect(packageExports.getAudioCapabilities).toBeTypeOf('function')
  })

  it('reports the native limitation as a constant, not a guess', () => {
    expect(packageExports.NATIVE_CONSUMES_CONTROLLED_STREAM).toBe(false)
  })
})
