import type {
  AudioCapabilities,
  AudioConstraintRequest,
  AudioSettings,
  AudioStreamMode,
} from '../types/index.js'
import {
  SpeechRecognitionError,
  normalizeMediaError,
} from '../errors/SpeechRecognitionError.js'
import { hasGetUserMedia, isSecureContext } from '../utils/env.js'
import { getAudioCapabilities } from './capabilities.js'
import {
  assertExactConstraintsSatisfied,
  assertExactConstraintsSupported,
  buildAudioConstraints,
} from './constraints.js'
import { readAudioSettings } from './settings.js'

export interface AcquireOptions {
  request: AudioConstraintRequest
  /** `'hold'` keeps the stream open; `'probe'` releases it immediately. */
  mode?: AudioStreamMode
  extraConstraints?: MediaTrackConstraints | undefined
}

export interface AcquireResult {
  /** The live stream, or `null` when the mode was `'probe'`. */
  stream: MediaStream | null
  /** What `getSettings()` reported for the managed constraints. */
  active: AudioSettings
  /** What `getSupportedConstraints()` reported. */
  capabilities: AudioCapabilities
}

/**
 * Owns every `MediaStream` this package opens.
 *
 * Responsibilities, and nothing else:
 *  - detect constraint support (permission-free);
 *  - request a constrained stream;
 *  - report the settings the device actually negotiated;
 *  - guarantee tracks are stopped exactly once, on every exit path.
 *
 * It makes no claim about *who consumes* the stream. That judgement belongs to
 * the recognition layer, which is what keeps `verifiedForRecognition` honest.
 */
export class MicrophoneManager {
  private stream: MediaStream | null = null
  private activeSettings: AudioSettings = {}
  /**
   * Incremented on every acquire and release. An in-flight `getUserMedia` whose
   * generation is stale releases its own stream instead of installing it, which
   * is what makes rapid start/stop/start safe.
   */
  private generation = 0

  /** Permission-free capability probe. */
  getCapabilities(): AudioCapabilities {
    return getAudioCapabilities()
  }

  /** The most recent `getSettings()` reading. Empty when nothing is held. */
  getActiveSettings(): AudioSettings {
    return { ...this.activeSettings }
  }

  getStream(): MediaStream | null {
    return this.stream
  }

  /** The first audio track of the held stream, if any. */
  getTrack(): MediaStreamTrack | null {
    const tracks = this.stream?.getAudioTracks()
    return tracks && tracks.length > 0 ? (tracks[0] ?? null) : null
  }

  isHoldingStream(): boolean {
    return this.stream !== null
  }

  /**
   * Requests a microphone stream with the given constraints.
   *
   * Throws a {@link SpeechRecognitionError} — never a raw `DOMException` — for
   * every failure mode, including unsupported/unsatisfied `exact` constraints.
   * On any throw, nothing is left holding the microphone.
   */
  async acquire(options: AcquireOptions): Promise<AcquireResult> {
    const { request, mode = 'hold', extraConstraints } = options
    const capabilities = this.getCapabilities()

    if (!hasGetUserMedia()) {
      throw new SpeechRecognitionError(
        'unsupported',
        isSecureContext()
          ? 'navigator.mediaDevices.getUserMedia is not available in this browser.'
          : 'navigator.mediaDevices.getUserMedia is unavailable, which is expected outside a secure context (HTTPS or localhost).',
        { name: isSecureContext() ? 'NotSupportedError' : 'SecurityError' },
      )
    }

    // Reject impossible `exact` requests before touching the microphone, so an
    // unsupported constraint cannot be silently ignored by the UA.
    assertExactConstraintsSupported(request, capabilities)

    // Release anything previously held: restarting must not stack streams.
    this.release()
    const generation = ++this.generation

    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: buildAudioConstraints(request, extraConstraints),
        video: false,
      })
    } catch (error) {
      throw normalizeMediaError(error)
    }

    // A stop() that landed while getUserMedia was in flight wins; this stream is
    // already unwanted, so it must not leak.
    if (generation !== this.generation) {
      stopStream(stream)
      return { stream: null, active: {}, capabilities }
    }

    const track = stream.getAudioTracks()[0]
    const active = readAudioSettings(track)

    try {
      assertExactConstraintsSatisfied(request, active)
    } catch (error) {
      stopStream(stream)
      throw error
    }

    if (mode === 'probe') {
      stopStream(stream)
      this.activeSettings = active
      return { stream: null, active, capabilities }
    }

    this.stream = stream
    this.activeSettings = active
    return { stream, active, capabilities }
  }

  /**
   * Stops every track and drops the stream. Idempotent, never throws, and safe
   * to call from unmount, error handlers and stop/abort paths alike.
   */
  release(): void {
    this.generation += 1
    const stream = this.stream
    this.stream = null
    this.activeSettings = {}
    if (stream) stopStream(stream)
  }
}

/** Stops all tracks on a stream, tolerating engines that throw from `stop()`. */
export const stopStream = (stream: MediaStream | null | undefined): void => {
  if (!stream || typeof stream.getTracks !== 'function') return
  for (const track of stream.getTracks()) {
    try {
      track.stop()
    } catch {
      // A track that is already ended may throw; the goal is reached either way.
    }
  }
}
