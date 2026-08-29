import { describe, expect, it } from 'vitest'
import { MicrophoneManager, SpeechRecognitionError } from '../src/index.js'
import {
  MockMediaStream,
  mockMediaDevices,
  mockSecureContext,
  removeMediaDevices,
} from './helpers/mocks.js'

const domException = (name: string, message = name): DOMException =>
  new DOMException(message, name)

describe('MicrophoneManager', () => {
  it('reports constraint support from getSupportedConstraints', () => {
    mockMediaDevices({
      supportedConstraints: {
        echoCancellation: true,
        noiseSuppression: false,
        autoGainControl: false,
      },
    })

    expect(new MicrophoneManager().getCapabilities()).toEqual({
      echoCancellation: true,
      noiseSuppression: false,
      autoGainControl: false,
    })
  })

  it('reports no support when mediaDevices is absent', () => {
    removeMediaDevices()
    expect(new MicrophoneManager().getCapabilities()).toEqual({
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    })
  })

  it('reports no support when getSupportedConstraints is absent', () => {
    mockMediaDevices({ withoutSupportedConstraints: true })
    expect(new MicrophoneManager().getCapabilities()).toEqual({
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    })
  })

  it('requests only the constraints that were asked for', async () => {
    const devices = mockMediaDevices()
    await new MicrophoneManager().acquire({
      request: { noiseSuppression: true },
    })

    expect(devices.getUserMedia).toHaveBeenCalledWith({
      audio: { noiseSuppression: true },
      video: false,
    })
  })

  it('passes ConstrainBoolean objects through untouched', async () => {
    const devices = mockMediaDevices()
    await new MicrophoneManager().acquire({
      request: {
        echoCancellation: { ideal: true },
        autoGainControl: { exact: false },
      },
    })

    expect(devices.getUserMedia).toHaveBeenCalledWith({
      audio: {
        echoCancellation: { ideal: true },
        autoGainControl: { exact: false },
      },
      video: false,
    })
  })

  it('merges caller-supplied extra constraints beneath the managed ones', async () => {
    const devices = mockMediaDevices()
    await new MicrophoneManager().acquire({
      request: { echoCancellation: true },
      extraConstraints: { channelCount: 1, echoCancellation: false },
    })

    expect(devices.getUserMedia).toHaveBeenCalledWith({
      audio: { channelCount: 1, echoCancellation: true },
      video: false,
    })
  })

  it('reads the negotiated settings back from the track', async () => {
    mockMediaDevices({
      settings: { echoCancellation: true, noiseSuppression: false },
    })
    const result = await new MicrophoneManager().acquire({
      request: { echoCancellation: true, noiseSuppression: true },
    })

    expect(result.active).toEqual({ echoCancellation: true, noiseSuppression: false })
  })

  it('reports an unreported setting as undefined, never false', async () => {
    mockMediaDevices({ settings: { echoCancellation: true } })
    const result = await new MicrophoneManager().acquire({
      request: { echoCancellation: true, autoGainControl: true },
    })

    expect(result.active.echoCancellation).toBe(true)
    expect('autoGainControl' in result.active).toBe(false)
    expect(result.active.autoGainControl).toBeUndefined()
  })

  it('tolerates a track with no getSettings at all', async () => {
    mockMediaDevices()
    const devices = navigator.mediaDevices as unknown as {
      getUserMedia: () => Promise<unknown>
    }
    devices.getUserMedia = async () => ({
      getTracks: () => [{ stop: () => {} }],
      getAudioTracks: () => [{ stop: () => {} }],
    })

    const result = await new MicrophoneManager().acquire({
      request: { echoCancellation: true },
    })
    expect(result.active).toEqual({})
  })

  it("holds the stream in 'hold' mode", async () => {
    mockMediaDevices()
    const manager = new MicrophoneManager()
    const result = await manager.acquire({ request: { echoCancellation: true } })

    expect(result.stream).not.toBeNull()
    expect(manager.isHoldingStream()).toBe(true)
    expect(manager.getTrack()).not.toBeNull()
  })

  it("releases immediately in 'probe' mode but still reports settings", async () => {
    mockMediaDevices()
    const manager = new MicrophoneManager()
    const result = await manager.acquire({
      request: { echoCancellation: true },
      mode: 'probe',
    })

    expect(result.stream).toBeNull()
    expect(result.active).toEqual({ echoCancellation: true })
    expect(manager.isHoldingStream()).toBe(false)
    expect(MockMediaStream.all[0]?.stopped).toBe(true)
  })

  it('stops every track on release', async () => {
    mockMediaDevices()
    const manager = new MicrophoneManager()
    await manager.acquire({ request: { echoCancellation: true } })
    manager.release()

    expect(MockMediaStream.all[0]?.stopped).toBe(true)
    expect(manager.isHoldingStream()).toBe(false)
    expect(manager.getActiveSettings()).toEqual({})
  })

  it('is safe to release repeatedly and when idle', async () => {
    mockMediaDevices()
    const manager = new MicrophoneManager()
    expect(() => manager.release()).not.toThrow()
    await manager.acquire({ request: { echoCancellation: true } })
    manager.release()
    expect(() => manager.release()).not.toThrow()
  })

  it('never stacks streams when acquiring twice', async () => {
    mockMediaDevices()
    const manager = new MicrophoneManager()
    await manager.acquire({ request: { echoCancellation: true } })
    await manager.acquire({ request: { echoCancellation: true } })

    expect(MockMediaStream.all).toHaveLength(2)
    expect(MockMediaStream.all[0]?.stopped).toBe(true)
    expect(MockMediaStream.all[1]?.stopped).toBe(false)
    manager.release()
    expect(MockMediaStream.all[1]?.stopped).toBe(true)
  })

  it('stops a stream that arrives after release (rapid start/stop)', async () => {
    mockMediaDevices()
    const manager = new MicrophoneManager()
    const pending = manager.acquire({ request: { echoCancellation: true } })
    manager.release()
    const result = await pending

    expect(result.stream).toBeNull()
    expect(MockMediaStream.all[0]?.stopped).toBe(true)
    expect(manager.isHoldingStream()).toBe(false)
  })

  it.each([
    ['NotAllowedError', 'not-allowed'],
    ['NotFoundError', 'not-found'],
    ['NotReadableError', 'not-readable'],
    ['OverconstrainedError', 'overconstrained'],
    ['SecurityError', 'security'],
    ['AbortError', 'aborted'],
  ])('normalises %s into code %s', async (name, code) => {
    mockMediaDevices({ reject: domException(name) })

    await expect(
      new MicrophoneManager().acquire({ request: { echoCancellation: true } }),
    ).rejects.toMatchObject({ code, originalName: name })
  })

  it("normalises Firefox's plain OverconstrainedError object", async () => {
    mockMediaDevices({
      reject: {
        name: 'OverconstrainedError',
        constraint: 'echoCancellation',
        message: 'Constraint not satisfied',
      },
    })

    const error = (await new MicrophoneManager()
      .acquire({ request: { echoCancellation: { exact: true } } })
      .then(
        () => null,
        (e: unknown) => e,
      )) as SpeechRecognitionError

    expect(error).toBeInstanceOf(SpeechRecognitionError)
    expect(error.code).toBe('overconstrained')
    expect(error.constraint).toBe('echoCancellation')
  })

  it('holds no microphone after a failed acquisition', async () => {
    mockMediaDevices({ reject: domException('NotAllowedError') })
    const manager = new MicrophoneManager()

    await expect(
      manager.acquire({ request: { echoCancellation: true } }),
    ).rejects.toThrow(SpeechRecognitionError)
    expect(manager.isHoldingStream()).toBe(false)
  })

  it('fails with `unsupported` when getUserMedia is missing', async () => {
    mockMediaDevices({ withoutGetUserMedia: true })

    await expect(
      new MicrophoneManager().acquire({ request: { echoCancellation: true } }),
    ).rejects.toMatchObject({ code: 'unsupported' })
  })

  it('blames the insecure context when getUserMedia is missing outside HTTPS', async () => {
    removeMediaDevices()
    mockSecureContext(false)

    const error = (await new MicrophoneManager()
      .acquire({ request: { echoCancellation: true } })
      .then(
        () => null,
        (e: unknown) => e,
      )) as SpeechRecognitionError

    expect(error.code).toBe('unsupported')
    expect(error.originalName).toBe('SecurityError')
    expect(error.message).toMatch(/secure context/i)
  })
})
