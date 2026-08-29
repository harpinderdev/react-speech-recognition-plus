import { describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import SpeechRecognition, { useSpeechRecognition } from '../src/index.js'
import {
  MockMediaStream,
  MockSpeechRecognition,
  flush,
  installNativeRecognition,
  mockMediaDevices,
} from './helpers/mocks.js'

describe('lifecycle and cleanup', () => {
  it('keeps listening when one of several consumers unmounts', async () => {
    installNativeRecognition()
    const kept = renderHook(() => useSpeechRecognition())
    const dropped = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening({ continuous: true })
    })
    dropped.unmount()

    expect(kept.result.current.listening).toBe(true)
    expect(MockSpeechRecognition.latest().started).toBe(true)
  })

  it('leaves the shared engine running when the last consumer unmounts', async () => {
    // Matches react-speech-recognition: the manager is global, so teardown is
    // the application's call via stopListening().
    installNativeRecognition()
    const { unmount } = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening({ continuous: true })
    })
    unmount()

    expect(SpeechRecognition.getRecognitionManager().listening).toBe(true)
  })

  it('releases the microphone when the app stops listening after unmount', async () => {
    mockMediaDevices()
    installNativeRecognition()
    const { unmount } = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening({
        continuous: true,
        echoCancellation: true,
      })
    })
    unmount()
    await SpeechRecognition.stopListening()

    expect(MockMediaStream.all[0]?.stopped).toBe(true)
  })

  it('restarts a continuous session when the tab is hidden and the engine ends it', async () => {
    // Chrome ends recognition on tab hide; the manager treats it like any other
    // unexpected `onend` and restarts, reusing the already-constrained stream.
    mockMediaDevices()
    installNativeRecognition()
    const { result } = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening({
        continuous: true,
        noiseSuppression: true,
      })
    })

    const recognition = MockSpeechRecognition.latest()
    await act(async () => {
      Object.defineProperty(document, 'visibilityState', {
        value: 'hidden',
        configurable: true,
      })
      document.dispatchEvent(new Event('visibilitychange'))
      recognition.started = false
      recognition.onend?.()
      await flush()
    })

    expect(recognition.startCount).toBe(2)
    expect(result.current.listening).toBe(true)
    expect(MockMediaStream.all).toHaveLength(1)
  })

  it('does not restart a non-continuous session when the engine ends', async () => {
    installNativeRecognition()
    const { result } = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening()
    })
    const recognition = MockSpeechRecognition.latest()
    await act(async () => {
      recognition.started = false
      recognition.onend?.()
      await flush()
    })

    expect(recognition.startCount).toBe(1)
    expect(result.current.listening).toBe(false)
  })

  it('releases the microphone when a non-continuous session ends on its own', async () => {
    mockMediaDevices()
    installNativeRecognition()
    renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening({ echoCancellation: true })
    })
    const recognition = MockSpeechRecognition.latest()
    await act(async () => {
      recognition.started = false
      recognition.onend?.()
      await flush()
    })

    expect(MockMediaStream.all[0]?.stopped).toBe(true)
    expect(SpeechRecognition.getAudioTrack()).toBeNull()
  })

  it('re-renders every consumer when the audio status changes', async () => {
    mockMediaDevices()
    installNativeRecognition()
    const first = renderHook(() => useSpeechRecognition())
    const second = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening({ autoGainControl: true })
    })

    for (const hook of [first, second]) {
      expect(hook.result.current.audioProcessing.requested).toEqual({
        autoGainControl: true,
      })
      expect(hook.result.current.audioProcessing.active).toEqual({
        autoGainControl: true,
      })
    }
  })
})
