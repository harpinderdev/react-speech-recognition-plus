import { vi } from 'vitest'
import { _resetSpeechRecognitionForTests } from '../../src/index.js'
import type {
  RecognitionStartOptions,
  SpeechRecognitionEventLike,
} from '../../src/types/index.js'

/* -------------------------------------------------------------------------- */
/* Recognition doubles                                                         */
/* -------------------------------------------------------------------------- */

export interface SpokenPhrase {
  transcript: string
  isFinal?: boolean
  confidence?: number
}

/**
 * Stands in for `window.SpeechRecognition`.
 *
 * `onend` always fires asynchronously, as real engines do — the manager relies
 * on that ordering to resolve its stop/abort promises.
 */
export class MockSpeechRecognition {
  static instances: MockSpeechRecognition[] = []
  static latest(): MockSpeechRecognition {
    const instance =
      MockSpeechRecognition.instances[MockSpeechRecognition.instances.length - 1]
    if (!instance) throw new Error('No MockSpeechRecognition was constructed')
    return instance
  }

  continuous = false
  interimResults = false
  lang = ''
  started = false
  startCount = 0
  abortCount = 0
  stopCount = 0
  lastStartOptions: RecognitionStartOptions | undefined = undefined
  startError: unknown = null

  onresult: ((event: SpeechRecognitionEventLike) => void) | null | undefined = null
  onend: (() => void) | null | undefined = null
  onerror:
    | ((event: { error: string; message?: string }) => void)
    | null
    | undefined = null

  constructor() {
    MockSpeechRecognition.instances.push(this)
  }

  start(options?: RecognitionStartOptions): void {
    if (this.startError) throw this.startError
    this.lastStartOptions = options
    this.startCount += 1
    this.started = true
  }

  stop(): void {
    this.stopCount += 1
    this.end()
  }

  abort(): void {
    this.abortCount += 1
    this.end()
  }

  private end(): void {
    if (!this.started) return
    this.started = false
    queueMicrotask(() => this.onend?.())
  }

  /** Emits a result event, as the browser would. */
  say(phrases: SpokenPhrase[], resultIndex = 0): void {
    const results = phrases.map((phrase) => ({
      isFinal: phrase.isFinal ?? false,
      length: 1,
      0: {
        transcript: phrase.transcript,
        confidence: phrase.confidence ?? 0.9,
      },
    }))
    const list = Object.assign(Object.create(null) as object, results, {
      length: results.length,
    }) as unknown as SpeechRecognitionEventLike['results']
    this.onresult?.({ resultIndex, results: list })
  }

  /** Convenience: a single final phrase. */
  sayFinal(transcript: string): void {
    this.say([{ transcript, isFinal: true }])
  }

  emitError(error: string, message?: string): void {
    this.onerror?.(message === undefined ? { error } : { error, message })
  }
}

/** A polyfill that genuinely consumes a caller-supplied MediaStream. */
export class ControlledAudioMockRecognition extends MockSpeechRecognition {
  static readonly consumesMediaStream = true
  private mediaStream: MediaStream | null = null

  setMediaStream(stream: MediaStream | null): void {
    this.mediaStream = stream
  }

  getMediaStream(): MediaStream | null {
    return this.mediaStream
  }
}

/** A polyfill that accepts a stream but silently keeps a different one. */
export class DishonestControlledMockRecognition extends MockSpeechRecognition {
  setMediaStream(_stream: MediaStream | null): void {
    // deliberately ignored
  }
  getMediaStream(): MediaStream | null {
    return null
  }
}

/* -------------------------------------------------------------------------- */
/* Media doubles                                                               */
/* -------------------------------------------------------------------------- */

export class MockMediaStreamTrack {
  kind = 'audio'
  readyState: 'live' | 'ended' = 'live'
  stopCount = 0

  constructor(private readonly settings: Record<string, unknown>) {}

  getSettings(): Record<string, unknown> {
    return { ...this.settings }
  }

  getConstraints(): Record<string, unknown> {
    return {}
  }

  stop(): void {
    this.stopCount += 1
    this.readyState = 'ended'
  }
}

export class MockMediaStream {
  static all: MockMediaStream[] = []
  constructor(private readonly tracks: MockMediaStreamTrack[]) {
    MockMediaStream.all.push(this)
  }
  getTracks(): MockMediaStreamTrack[] {
    return this.tracks
  }
  getAudioTracks(): MockMediaStreamTrack[] {
    return this.tracks
  }
  get stopped(): boolean {
    return this.tracks.every((track) => track.stopCount > 0)
  }
}

export interface MediaDevicesMockOptions {
  /** What `getSupportedConstraints()` reports. */
  supportedConstraints?: Record<string, boolean>
  /**
   * What the granted track reports from `getSettings()`. Values are resolved
   * from the request when omitted, imitating a device that honours everything.
   */
  settings?: Record<string, unknown>
  /** Force `getUserMedia` to reject with this. */
  reject?: unknown
  /** Omit `getUserMedia` entirely. */
  withoutGetUserMedia?: boolean
  /** Omit `getSupportedConstraints` entirely. */
  withoutSupportedConstraints?: boolean
}

export interface MediaDevicesMock {
  getUserMedia: ReturnType<typeof vi.fn>
  streams: MockMediaStream[]
}

const resolveRequested = (value: unknown): boolean | undefined => {
  if (typeof value === 'boolean') return value
  if (value !== null && typeof value === 'object') {
    const record = value as { exact?: unknown; ideal?: unknown }
    if (typeof record.exact === 'boolean') return record.exact
    if (typeof record.ideal === 'boolean') return record.ideal
  }
  return undefined
}

/** Installs a `navigator.mediaDevices` double and returns handles to it. */
export const mockMediaDevices = (
  options: MediaDevicesMockOptions = {},
): MediaDevicesMock => {
  const {
    supportedConstraints = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
    settings,
    reject,
    withoutGetUserMedia = false,
    withoutSupportedConstraints = false,
  } = options

  const streams: MockMediaStream[] = []

  const getUserMedia = vi.fn(async (constraints: MediaStreamConstraints) => {
    if (reject) throw reject
    const audio = constraints.audio
    const requested =
      audio !== null && typeof audio === 'object'
        ? (audio as Record<string, unknown>)
        : {}
    const resolved: Record<string, unknown> = settings ?? {}
    if (!settings) {
      for (const key of ['echoCancellation', 'noiseSuppression', 'autoGainControl']) {
        if (!(key in requested)) continue
        if (supportedConstraints[key] !== true) continue
        const value = resolveRequested(requested[key])
        if (value !== undefined) resolved[key] = value
      }
    }
    const stream = new MockMediaStream([new MockMediaStreamTrack(resolved)])
    streams.push(stream)
    return stream as unknown as MediaStream
  })

  const mediaDevices: Record<string, unknown> = {}
  if (!withoutGetUserMedia) mediaDevices['getUserMedia'] = getUserMedia
  if (!withoutSupportedConstraints) {
    mediaDevices['getSupportedConstraints'] = () => ({ ...supportedConstraints })
  }

  Object.defineProperty(navigator, 'mediaDevices', {
    value: mediaDevices,
    configurable: true,
    writable: true,
  })

  return { getUserMedia, streams }
}

/** Removes `navigator.mediaDevices` altogether. */
export const removeMediaDevices = (): void => {
  Object.defineProperty(navigator, 'mediaDevices', {
    value: undefined,
    configurable: true,
    writable: true,
  })
}

export const mockSecureContext = (value: boolean): void => {
  Object.defineProperty(window, 'isSecureContext', {
    value,
    configurable: true,
    writable: true,
  })
}

export const mockUserAgent = (userAgent: string): void => {
  Object.defineProperty(navigator, 'userAgent', {
    value: userAgent,
    configurable: true,
    writable: true,
  })
}

/* -------------------------------------------------------------------------- */
/* Environment control                                                         */
/* -------------------------------------------------------------------------- */

const originalUserAgent = navigator.userAgent

/** Installs a native recogniser on `window` and resets the shared manager. */
export const installNativeRecognition = (
  ctor: unknown = MockSpeechRecognition,
): void => {
  Object.defineProperty(window, 'SpeechRecognition', {
    value: ctor,
    configurable: true,
    writable: true,
  })
  _resetSpeechRecognitionForTests()
}

export const removeNativeRecognition = (): void => {
  for (const key of ['SpeechRecognition', 'webkitSpeechRecognition']) {
    Object.defineProperty(window, key, {
      value: undefined,
      configurable: true,
      writable: true,
    })
  }
  _resetSpeechRecognitionForTests()
}

/** Gives polyfills something to detect, as a real browser would. */
export const installAudioContext = (): void => {
  Object.defineProperty(window, 'AudioContext', {
    value: class {},
    configurable: true,
    writable: true,
  })
}

export const resetMockEnvironment = (): void => {
  MockSpeechRecognition.instances = []
  MockMediaStream.all = []
  mockUserAgent(originalUserAgent)
  removeNativeRecognition()
  removeMediaDevices()
  mockSecureContext(true)
  _resetSpeechRecognitionForTests()
}

/** Lets queued microtasks (`onend`, promise chains) settle. */
export const flush = async (): Promise<void> => {
  await Promise.resolve()
  await Promise.resolve()
  await new Promise((resolve) => setTimeout(resolve, 0))
}
