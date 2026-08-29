import { describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import SpeechRecognition, { useSpeechRecognition } from '../src/index.js'
import {
  ControlledAudioMockRecognition,
  MockSpeechRecognition,
  installAudioContext,
  installNativeRecognition,
  mockMediaDevices,
  removeMediaDevices,
  removeNativeRecognition,
} from './helpers/mocks.js'

class PolyfillRecognition extends MockSpeechRecognition {}

describe('polyfills', () => {
  it('reports support once a polyfill is applied in a capable browser', () => {
    removeNativeRecognition()
    mockMediaDevices()
    installAudioContext()
    const { result } = renderHook(() => useSpeechRecognition())
    expect(result.current.browserSupportsSpeechRecognition).toBe(false)

    act(() => {
      SpeechRecognition.applyPolyfill(PolyfillRecognition as never)
    })

    expect(result.current.browserSupportsSpeechRecognition).toBe(true)
    expect(result.current.browserSupportsContinuousListening).toBe(true)
    expect(SpeechRecognition.getRecognition()).toBeInstanceOf(PolyfillRecognition)
  })

  it('refuses a polyfill when the browser cannot host one', () => {
    removeNativeRecognition()
    removeMediaDevices()
    const { result } = renderHook(() => useSpeechRecognition())

    act(() => {
      SpeechRecognition.applyPolyfill(PolyfillRecognition as never)
    })

    expect(result.current.browserSupportsSpeechRecognition).toBe(false)
    expect(SpeechRecognition.getRecognition()).toBeNull()
  })

  it('routes listening through the polyfill', async () => {
    removeNativeRecognition()
    mockMediaDevices()
    installAudioContext()
    const { result } = renderHook(() => useSpeechRecognition())

    act(() => {
      SpeechRecognition.applyPolyfill(PolyfillRecognition as never)
    })
    await act(async () => {
      await SpeechRecognition.startListening({ continuous: true, language: 'de-DE' })
    })
    act(() => {
      MockSpeechRecognition.latest().sayFinal('guten tag')
    })

    expect(result.current.listening).toBe(true)
    expect(result.current.transcript).toBe('guten tag')
    expect(MockSpeechRecognition.latest().lang).toBe('de-DE')
  })

  it('removePolyfill restores the native recogniser', () => {
    installNativeRecognition()
    mockMediaDevices()
    installAudioContext()
    const { result } = renderHook(() => useSpeechRecognition())

    act(() => {
      SpeechRecognition.applyPolyfill(PolyfillRecognition as never)
    })
    expect(SpeechRecognition.getRecognition()).toBeInstanceOf(PolyfillRecognition)

    act(() => {
      SpeechRecognition.removePolyfill()
    })

    expect(SpeechRecognition.getRecognition()).toBeInstanceOf(MockSpeechRecognition)
    expect(SpeechRecognition.getRecognition()).not.toBeInstanceOf(PolyfillRecognition)
    expect(result.current.browserSupportsSpeechRecognition).toBe(true)
  })

  it('reports no support after removing a polyfill in a browser without native support', () => {
    removeNativeRecognition()
    mockMediaDevices()
    installAudioContext()
    const { result } = renderHook(() => useSpeechRecognition())

    act(() => {
      SpeechRecognition.applyPolyfill(PolyfillRecognition as never)
      SpeechRecognition.removePolyfill()
    })

    expect(result.current.browserSupportsSpeechRecognition).toBe(false)
    expect(SpeechRecognition.getRecognition()).toBeNull()
  })

  it('stops an in-flight session when the engine is swapped', async () => {
    installNativeRecognition()
    mockMediaDevices()
    installAudioContext()
    const { result } = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening({ echoCancellation: true })
    })
    const native = MockSpeechRecognition.latest()

    await act(async () => {
      SpeechRecognition.applyPolyfill(PolyfillRecognition as never)
    })

    expect(native.stopCount).toBe(1)
    expect(result.current.listening).toBe(false)
    expect(SpeechRecognition.getAudioTrack()).toBeNull()
  })

  it('applyPolyfill works before any hook has mounted', () => {
    removeNativeRecognition()
    mockMediaDevices()
    installAudioContext()

    SpeechRecognition.applyPolyfill(PolyfillRecognition as never)
    const { result } = renderHook(() => useSpeechRecognition())

    expect(result.current.browserSupportsSpeechRecognition).toBe(true)
  })

  it('recognises a declared controlled-audio engine', () => {
    removeNativeRecognition()
    mockMediaDevices()
    installAudioContext()

    SpeechRecognition.applyPolyfill(ControlledAudioMockRecognition as never)
    const manager = SpeechRecognition.getRecognitionManager()

    expect(manager.supportsControlledAudioInput()).toBe(true)
  })

  it('never claims controlled audio input for the native engine', () => {
    installNativeRecognition()
    const manager = SpeechRecognition.getRecognitionManager()
    expect(manager.supportsControlledAudioInput()).toBe(false)
  })
})
