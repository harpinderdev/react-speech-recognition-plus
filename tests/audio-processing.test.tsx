import { describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import SpeechRecognition, { useSpeechRecognition } from '../src/index.js'
import {
  ControlledAudioMockRecognition,
  DishonestControlledMockRecognition,
  MockMediaStream,
  MockSpeechRecognition,
  flush,
  installAudioContext,
  installNativeRecognition,
  mockMediaDevices,
  removeMediaDevices,
} from './helpers/mocks.js'

describe('audioProcessing status', () => {
  it('requests nothing and verifies nothing by default', async () => {
    mockMediaDevices()
    installNativeRecognition()
    const { result } = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening()
    })

    expect(result.current.audioProcessing.requested).toEqual({})
    expect(result.current.audioProcessing.active).toEqual({})
    expect(result.current.audioProcessing.verifiedForRecognition).toBe(false)
  })

  it('does not touch getUserMedia when no constraints are requested', async () => {
    const devices = mockMediaDevices()
    installNativeRecognition()
    renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening({ continuous: true })
    })

    expect(devices.getUserMedia).not.toHaveBeenCalled()
  })

  it('reports supported, requested and active as separate facts', async () => {
    mockMediaDevices({
      supportedConstraints: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: false,
      },
      settings: { echoCancellation: true, noiseSuppression: false },
    })
    installNativeRecognition()
    const { result } = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening({
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      })
    })

    const { supported, requested, active, verifiedForRecognition } =
      result.current.audioProcessing
    expect(supported).toEqual({
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: false,
    })
    expect(requested).toEqual({
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    })
    expect(active).toEqual({ echoCancellation: true, noiseSuppression: false })
    expect(verifiedForRecognition).toBe(false)
  })

  it('never claims native recognition consumes the constrained stream', async () => {
    mockMediaDevices()
    installNativeRecognition()
    const { result } = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening({
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      })
    })

    expect(result.current.audioProcessing.active).toEqual({
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    })
    // Every constraint is active on our track, and the recogniser still is not
    // proven to be using it. These are different claims.
    expect(result.current.audioProcessing.verifiedForRecognition).toBe(false)
  })

  it('holds the constrained stream while listening and releases it on stop', async () => {
    mockMediaDevices()
    installNativeRecognition()
    renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening({ echoCancellation: true })
    })
    expect(SpeechRecognition.getAudioTrack()).not.toBeNull()
    expect(MockMediaStream.all[0]?.stopped).toBe(false)

    await act(async () => {
      await SpeechRecognition.stopListening()
    })
    expect(SpeechRecognition.getAudioTrack()).toBeNull()
    expect(MockMediaStream.all[0]?.stopped).toBe(true)
  })

  it('releases the stream on abort', async () => {
    mockMediaDevices()
    installNativeRecognition()
    renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening({ noiseSuppression: true })
    })
    await act(async () => {
      await SpeechRecognition.abortListening()
    })

    expect(MockMediaStream.all[0]?.stopped).toBe(true)
  })

  it('releases the stream when a recognition error arrives', async () => {
    mockMediaDevices()
    installNativeRecognition()
    renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening({ echoCancellation: true })
    })
    await act(async () => {
      MockSpeechRecognition.latest().emitError('not-allowed')
      await flush()
    })

    expect(MockMediaStream.all[0]?.stopped).toBe(true)
  })

  it('does not stack streams across restarts', async () => {
    mockMediaDevices()
    installNativeRecognition()
    renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening({ echoCancellation: true })
      await SpeechRecognition.stopListening()
      await SpeechRecognition.startListening({ echoCancellation: true })
    })

    expect(MockMediaStream.all).toHaveLength(2)
    expect(MockMediaStream.all[0]?.stopped).toBe(true)
    expect(MockMediaStream.all[1]?.stopped).toBe(false)
  })

  it('reuses the held stream when a continuous session auto-restarts', async () => {
    const devices = mockMediaDevices()
    installNativeRecognition()
    renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening({
        continuous: true,
        echoCancellation: true,
      })
    })
    const recognition = MockSpeechRecognition.latest()
    await act(async () => {
      recognition.started = false
      recognition.onend?.()
      await flush()
    })

    expect(recognition.startCount).toBe(2)
    expect(devices.getUserMedia).toHaveBeenCalledTimes(1)
    expect(MockMediaStream.all).toHaveLength(1)
    expect(MockMediaStream.all[0]?.stopped).toBe(false)
  })

  it("probe mode reads settings without holding the microphone", async () => {
    mockMediaDevices()
    installNativeRecognition()
    const { result } = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening({
        echoCancellation: true,
        audioStreamMode: 'probe',
      })
    })

    expect(result.current.audioProcessing.active).toEqual({ echoCancellation: true })
    expect(SpeechRecognition.getAudioTrack()).toBeNull()
    expect(MockMediaStream.all[0]?.stopped).toBe(true)
    expect(result.current.listening).toBe(true)
  })

  it('surfaces a denied microphone as a rejected startListening', async () => {
    mockMediaDevices({ reject: new DOMException('denied', 'NotAllowedError') })
    installNativeRecognition()
    const { result } = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await expect(
        SpeechRecognition.startListening({ echoCancellation: true }),
      ).rejects.toMatchObject({ code: 'not-allowed' })
    })

    expect(result.current.isMicrophoneAvailable).toBe(false)
    expect(result.current.listening).toBe(false)
    expect(MockSpeechRecognition.latest().startCount).toBe(0)
  })

  it('surfaces a missing device as `not-found`', async () => {
    mockMediaDevices({ reject: new DOMException('none', 'NotFoundError') })
    installNativeRecognition()
    const { result } = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await expect(
        SpeechRecognition.startListening({ noiseSuppression: true }),
      ).rejects.toMatchObject({ code: 'not-found' })
    })

    expect(result.current.isMicrophoneAvailable).toBe(false)
  })

  it('surfaces an impossible exact constraint as overconstrained', async () => {
    mockMediaDevices({
      supportedConstraints: {
        echoCancellation: true,
        noiseSuppression: false,
        autoGainControl: true,
      },
    })
    installNativeRecognition()
    const { result } = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await expect(
        SpeechRecognition.startListening({ noiseSuppression: { exact: true } }),
      ).rejects.toMatchObject({ code: 'overconstrained' })
    })

    // An overconstrained request is not a permission problem.
    expect(result.current.isMicrophoneAvailable).toBe(true)
    expect(result.current.listening).toBe(false)
  })

  it('fails predictably when getUserMedia is unavailable', async () => {
    removeMediaDevices()
    installNativeRecognition()
    renderHook(() => useSpeechRecognition())

    await act(async () => {
      await expect(
        SpeechRecognition.startListening({ echoCancellation: true }),
      ).rejects.toMatchObject({ code: 'unsupported' })
    })
  })

  it('still starts normally without constraints when getUserMedia is unavailable', async () => {
    removeMediaDevices()
    installNativeRecognition()
    const { result } = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening({ continuous: true })
    })

    expect(result.current.listening).toBe(true)
  })

  it('exposes capabilities and settings from the SpeechRecognition object', async () => {
    mockMediaDevices({
      supportedConstraints: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: false,
      },
      settings: { echoCancellation: true, autoGainControl: false },
    })
    installNativeRecognition()
    renderHook(() => useSpeechRecognition())

    expect(SpeechRecognition.getAudioCapabilities()).toEqual({
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: false,
    })
    expect(SpeechRecognition.getAudioSettings()).toEqual({})

    await act(async () => {
      await SpeechRecognition.startListening({ echoCancellation: true })
    })
    expect(SpeechRecognition.getAudioSettings()).toEqual({
      echoCancellation: true,
      autoGainControl: false,
    })
  })
})

describe('controlled-audio providers', () => {
  const applyControlledPolyfill = (ctor: unknown) => {
    mockMediaDevices()
    installAudioContext()
    SpeechRecognition.applyPolyfill(ctor as never)
  }

  it('verifies recognition input when the engine takes the exact stream', async () => {
    applyControlledPolyfill(ControlledAudioMockRecognition)
    const { result } = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening({
        echoCancellation: true,
        noiseSuppression: true,
      })
    })

    const recognition = MockSpeechRecognition.latest() as ControlledAudioMockRecognition
    const heldStream = recognition.getMediaStream()
    expect(heldStream).not.toBeNull()
    expect(recognition.lastStartOptions?.mediaStream).toBe(heldStream)
    expect(SpeechRecognition.getAudioTrack()).toBe(
      (heldStream as unknown as MockMediaStream).getAudioTracks()[0],
    )
    expect(result.current.audioProcessing.verifiedForRecognition).toBe(true)
  })

  it('refuses to verify an engine that does not keep the stream', async () => {
    applyControlledPolyfill(DishonestControlledMockRecognition)
    const { result } = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening({ echoCancellation: true })
    })

    expect(result.current.audioProcessing.verifiedForRecognition).toBe(false)
  })

  it('detaches the stream and drops verification on stop', async () => {
    applyControlledPolyfill(ControlledAudioMockRecognition)
    const { result } = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening({ echoCancellation: true })
    })
    expect(result.current.audioProcessing.verifiedForRecognition).toBe(true)

    await act(async () => {
      await SpeechRecognition.stopListening()
    })

    const recognition = MockSpeechRecognition.latest() as ControlledAudioMockRecognition
    expect(recognition.getMediaStream()).toBeNull()
    expect(result.current.audioProcessing.verifiedForRecognition).toBe(false)
    expect(MockMediaStream.all[0]?.stopped).toBe(true)
  })

  it('does not verify when no constraints were requested', async () => {
    applyControlledPolyfill(ControlledAudioMockRecognition)
    const { result } = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening()
    })

    expect(result.current.audioProcessing.verifiedForRecognition).toBe(false)
  })
})
