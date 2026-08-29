import { describe, expect, it } from 'vitest'
import SpeechRecognition from '../src/index.js'
import {
  ControlledAudioMockRecognition,
  installAudioContext,
  installNativeRecognition,
  mockMediaDevices,
  mockSecureContext,
  removeMediaDevices,
  removeNativeRecognition,
} from './helpers/mocks.js'

describe('SpeechRecognition.diagnose()', () => {
  it('never touches the microphone by default', async () => {
    const devices = mockMediaDevices()
    installNativeRecognition()

    const report = await SpeechRecognition.diagnose()

    expect(devices.getUserMedia).not.toHaveBeenCalled()
    expect(report.browser).toEqual({
      speechRecognition: true,
      continuousListening: true,
      mediaDevices: true,
      getUserMedia: true,
    })
    expect(report.recognition).toEqual({
      engine: 'native',
      controlledAudioInput: false,
    })
    expect(report.secureContext).toBe(true)
  })

  it('reports constraint support without any active values', async () => {
    mockMediaDevices({
      supportedConstraints: {
        echoCancellation: true,
        noiseSuppression: false,
        autoGainControl: true,
      },
    })
    installNativeRecognition()

    const report = await SpeechRecognition.diagnose()

    expect(report.audioConstraints.echoCancellation.supported).toBe(true)
    expect(report.audioConstraints.noiseSuppression.supported).toBe(false)
    expect(report.audioConstraints.echoCancellation.active).toBeUndefined()
    expect(report.audioConstraints.echoCancellation.requested).toBeUndefined()
  })

  it('opens the microphone only when explicitly asked', async () => {
    const devices = mockMediaDevices({
      settings: { echoCancellation: true, noiseSuppression: true, autoGainControl: false },
    })
    installNativeRecognition()

    const report = await SpeechRecognition.diagnose({ requestMicrophone: true })

    expect(devices.getUserMedia).toHaveBeenCalledTimes(1)
    expect(report.audioConstraints).toEqual({
      echoCancellation: { supported: true, requested: true, active: true },
      noiseSuppression: { supported: true, requested: true, active: true },
      autoGainControl: { supported: true, requested: true, active: false },
    })
  })

  it('releases the probe stream immediately', async () => {
    const devices = mockMediaDevices()
    installNativeRecognition()

    await SpeechRecognition.diagnose({ requestMicrophone: true })

    expect(devices.streams[0]?.stopped).toBe(true)
    expect(SpeechRecognition.getAudioTrack()).toBeNull()
  })

  it('honours custom probe constraints', async () => {
    const devices = mockMediaDevices()
    installNativeRecognition()

    await SpeechRecognition.diagnose({
      requestMicrophone: true,
      constraints: { noiseSuppression: { ideal: true } },
    })

    expect(devices.getUserMedia).toHaveBeenCalledWith({
      audio: { noiseSuppression: { ideal: true } },
      video: false,
    })
  })

  it('reports a permission denial instead of throwing', async () => {
    mockMediaDevices({ reject: new DOMException('denied', 'NotAllowedError') })
    installNativeRecognition()

    const report = await SpeechRecognition.diagnose({ requestMicrophone: true })

    expect(report.microphoneError).toEqual({
      name: 'NotAllowedError',
      code: 'not-allowed',
      message: 'denied',
    })
    expect(report.audioConstraints.echoCancellation.active).toBeUndefined()
  })

  it('describes a browser with no speech recognition at all', async () => {
    removeNativeRecognition()
    removeMediaDevices()
    mockSecureContext(false)

    const report = await SpeechRecognition.diagnose()

    expect(report.browser).toEqual({
      speechRecognition: false,
      continuousListening: false,
      mediaDevices: false,
      getUserMedia: false,
    })
    expect(report.recognition.engine).toBe('none')
    expect(report.secureContext).toBe(false)
    expect(report.audioConstraints.echoCancellation.supported).toBe(false)
  })

  it('reports a controlled-audio polyfill as such', async () => {
    removeNativeRecognition()
    mockMediaDevices()
    installAudioContext()
    SpeechRecognition.applyPolyfill(ControlledAudioMockRecognition as never)

    const report = await SpeechRecognition.diagnose()

    expect(report.recognition).toEqual({
      engine: 'polyfill',
      controlledAudioInput: true,
    })
  })
})
