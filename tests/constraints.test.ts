import { describe, expect, it } from 'vitest'
import {
  MicrophoneManager,
  buildAudioConstraints,
  getExactValue,
  getPreferredValue,
  hasAnyConstraint,
  pickRequestedConstraints,
} from '../src/index.js'
import { mockMediaDevices } from './helpers/mocks.js'

const ALL_SUPPORTED = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
}

describe('constraint helpers', () => {
  it('picks up only explicitly requested constraints', () => {
    expect(
      pickRequestedConstraints({ echoCancellation: true, continuous: true } as never),
    ).toEqual({ echoCancellation: true })
  })

  it('treats an omitted constraint as absent, not false', () => {
    const requested = pickRequestedConstraints({})
    expect(requested).toEqual({})
    expect(hasAnyConstraint(requested)).toBe(false)
  })

  it('keeps an explicit false', () => {
    expect(pickRequestedConstraints({ noiseSuppression: false })).toEqual({
      noiseSuppression: false,
    })
  })

  it.each([
    [true, undefined, true],
    [false, undefined, false],
    [{ ideal: true }, undefined, true],
    [{ exact: true }, true, true],
    [{ exact: false }, false, false],
    [{}, undefined, undefined],
  ])('reads %o as exact=%o preferred=%o', (value, exact, preferred) => {
    expect(getExactValue(value as never)).toBe(exact)
    expect(getPreferredValue(value as never)).toBe(preferred)
  })

  it('builds constraints containing only requested keys', () => {
    expect(buildAudioConstraints({ autoGainControl: { ideal: false } })).toEqual({
      autoGainControl: { ideal: false },
    })
  })
})

describe('constraint negotiation', () => {
  it('honours all three constraints when all are enabled', async () => {
    const devices = mockMediaDevices()
    const result = await new MicrophoneManager().acquire({
      request: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    })

    expect(devices.getUserMedia).toHaveBeenCalledWith({
      audio: ALL_SUPPORTED,
      video: false,
    })
    expect(result.active).toEqual(ALL_SUPPORTED)
  })

  it('honours all three constraints when all are disabled', async () => {
    const devices = mockMediaDevices()
    const result = await new MicrophoneManager().acquire({
      request: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    })

    expect(devices.getUserMedia).toHaveBeenCalledWith({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
      video: false,
    })
    expect(result.active).toEqual({
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    })
  })

  it.each(['echoCancellation', 'noiseSuppression', 'autoGainControl'] as const)(
    'can request %s on its own',
    async (name) => {
      const devices = mockMediaDevices()
      const result = await new MicrophoneManager().acquire({
        request: { [name]: true },
      })

      expect(devices.getUserMedia).toHaveBeenCalledWith({
        audio: { [name]: true },
        video: false,
      })
      expect(result.active).toEqual({ [name]: true })
    },
  )

  it('degrades gracefully when a constraint is unsupported and merely ideal', async () => {
    mockMediaDevices({
      supportedConstraints: {
        echoCancellation: true,
        noiseSuppression: false,
        autoGainControl: false,
      },
    })

    const result = await new MicrophoneManager().acquire({
      request: {
        echoCancellation: true,
        noiseSuppression: { ideal: true },
        autoGainControl: true,
      },
    })

    expect(result.capabilities).toEqual({
      echoCancellation: true,
      noiseSuppression: false,
      autoGainControl: false,
    })
    expect(result.active).toEqual({ echoCancellation: true })
  })

  it('rejects an exact constraint the browser does not support', async () => {
    const devices = mockMediaDevices({
      supportedConstraints: {
        echoCancellation: true,
        noiseSuppression: false,
        autoGainControl: true,
      },
    })

    await expect(
      new MicrophoneManager().acquire({
        request: { noiseSuppression: { exact: true } },
      }),
    ).rejects.toMatchObject({
      code: 'overconstrained',
      constraint: 'noiseSuppression',
    })
    // The microphone is never touched for a request that cannot be honoured.
    expect(devices.getUserMedia).not.toHaveBeenCalled()
  })

  it('rejects when the track contradicts an exact constraint', async () => {
    mockMediaDevices({ settings: { echoCancellation: false } })

    await expect(
      new MicrophoneManager().acquire({
        request: { echoCancellation: { exact: true } },
      }),
    ).rejects.toMatchObject({
      code: 'overconstrained',
      constraint: 'echoCancellation',
    })
  })

  it('releases the stream when an exact constraint is violated', async () => {
    const devices = mockMediaDevices({ settings: { echoCancellation: false } })
    await new MicrophoneManager()
      .acquire({ request: { echoCancellation: { exact: true } } })
      .catch(() => undefined)

    const stream = devices.streams[0]
    expect(stream?.stopped).toBe(true)
  })

  it('accepts an exact constraint the track does not report on', async () => {
    // Absence of a setting is "unknown", not a violation.
    mockMediaDevices({ settings: {} })
    const result = await new MicrophoneManager().acquire({
      request: { echoCancellation: { exact: true } },
    })

    expect(result.stream).not.toBeNull()
    expect(result.active.echoCancellation).toBeUndefined()
  })

  it('never downgrades exact to ideal in the outgoing request', async () => {
    const devices = mockMediaDevices()
    await new MicrophoneManager().acquire({
      request: { echoCancellation: { exact: true } },
    })

    const call = devices.getUserMedia.mock.calls[0]?.[0] as MediaStreamConstraints
    expect(call.audio).toEqual({ echoCancellation: { exact: true } })
  })
})
