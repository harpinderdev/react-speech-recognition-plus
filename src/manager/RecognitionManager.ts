import type {
  AudioCapabilities,
  AudioConstraintRequest,
  AudioProcessingStatus,
  AudioSettings,
  AudioStreamMode,
  RecognitionProvider,
  SpeechRecognitionConstructor,
  SpeechRecognitionErrorLike,
  SpeechRecognitionEventLike,
  StartListeningOptions,
} from '../types/index.js'
import {
  SpeechRecognitionError,
  normalizeRecognitionError,
} from '../errors/SpeechRecognitionError.js'
import { MicrophoneManager } from '../microphone/MicrophoneManager.js'
import { NO_CAPABILITIES } from '../microphone/capabilities.js'
import {
  hasAnyConstraint,
  pickRequestedConstraints,
} from '../microphone/constraints.js'
import {
  NATIVE_CONSUMES_CONTROLLED_STREAM,
  isNative,
} from '../recognition/NativeRecognition.js'
import {
  attachMediaStream,
  constructorDeclaresControlledAudio,
  isControlledAudioProvider,
} from '../recognition/RecognitionProvider.js'
import { isUsableRecognitionConstructor } from '../recognition/PolyfillRecognition.js'
import { debounceLeading } from '../utils/debounce.js'
import { isAndroid } from '../utils/env.js'
import { concatTranscripts } from '../utils/transcript.js'

export interface Subscriber {
  onListeningChange: (listening: boolean) => void
  onMicrophoneAvailabilityChange: (isMicrophoneAvailable: boolean) => void
  onTranscriptChange: (interimTranscript: string, finalTranscript: string) => void
  onClearTranscript: () => void
  onBrowserSupportsSpeechRecognitionChange: (supported: boolean) => void
  onBrowserSupportsContinuousListeningChange: (supported: boolean) => void
  /** Added by this package. Optional so partial subscribers keep working. */
  onAudioProcessingChange?: ((status: AudioProcessingStatus) => void) | undefined
}

type DisconnectType = 'ABORT' | 'RESET' | 'STOP'

interface AudioPlan {
  requested: AudioConstraintRequest
  mode: AudioStreamMode
  extraConstraints: MediaTrackConstraints | undefined
}

const EMPTY_AUDIO_PLAN: AudioPlan = {
  requested: {},
  mode: 'hold',
  extraConstraints: undefined,
}

/**
 * The single, shared recognition engine.
 *
 * One instance backs every `useSpeechRecognition()` consumer in the app —
 * mounting ten components creates ten subscriptions, not ten recognisers. All
 * transcript state lives here; hooks are pure subscribers.
 *
 * Behaviourally this is react-speech-recognition's manager, extended with an
 * owned {@link MicrophoneManager} and an audio-processing status that
 * distinguishes *supported* from *requested* from *active* from *verified*.
 */
export class RecognitionManager {
  recognition: RecognitionProvider | null = null
  listening = false
  isMicrophoneAvailable = true
  interimTranscript = ''
  finalTranscript = ''

  private constructorRef: SpeechRecognitionConstructor | undefined = undefined
  private pauseAfterDisconnect = false
  private previousResultWasFinalOnly = false
  private subscribers: Record<string, Subscriber> = {}
  private onStopListening: () => void = () => {}

  private readonly microphone = new MicrophoneManager()
  private audioPlan: AudioPlan = EMPTY_AUDIO_PLAN
  private supportedConstraints: AudioCapabilities = { ...NO_CAPABILITIES }
  private activeSettings: AudioSettings = {}
  private verifiedForRecognition = false
  private lastError: SpeechRecognitionError | null = null

  private readonly appendFinalTranscript: (transcript: string) => void

  constructor(SpeechRecognitionCtor?: SpeechRecognitionConstructor | undefined) {
    // Android's recogniser re-emits final results in bursts; the original
    // package debounces on the leading edge to collapse them.
    const append = (transcript: string): void => {
      this.finalTranscript = concatTranscripts(this.finalTranscript, transcript)
    }
    this.appendFinalTranscript = isAndroid() ? debounceLeading(append, 250) : append

    this.resetTranscript = this.resetTranscript.bind(this)
    this.startListening = this.startListening.bind(this)
    this.stopListening = this.stopListening.bind(this)
    this.abortListening = this.abortListening.bind(this)
    this.setSpeechRecognition = this.setSpeechRecognition.bind(this)
    this.disableRecognition = this.disableRecognition.bind(this)

    this.setSpeechRecognition(SpeechRecognitionCtor)
  }

  /* ---------------------------------------------------------------------- */
  /* Engine wiring                                                           */
  /* ---------------------------------------------------------------------- */

  setSpeechRecognition(
    SpeechRecognitionCtor: SpeechRecognitionConstructor | undefined | null,
  ): void {
    const usable = isUsableRecognitionConstructor(SpeechRecognitionCtor)
    this.disableRecognition()
    this.constructorRef = usable
      ? (SpeechRecognitionCtor as SpeechRecognitionConstructor)
      : undefined

    if (usable && SpeechRecognitionCtor) {
      this.recognition = new SpeechRecognitionCtor()
      this.recognition.continuous = false
      this.recognition.interimResults = true
      this.recognition.onresult = this.updateTranscript.bind(this)
      this.recognition.onend = this.onRecognitionDisconnect.bind(this)
      this.recognition.onerror = this.onError.bind(this)
    } else {
      this.recognition = null
    }

    this.setVerified(false)
    this.emitBrowserSupportsSpeechRecognitionChange(usable)
  }

  getRecognition(): RecognitionProvider | null {
    return this.recognition
  }

  /** Whether the installed engine has declared it consumes a supplied stream. */
  supportsControlledAudioInput(): boolean {
    if (isNative(this.constructorRef)) return NATIVE_CONSUMES_CONTROLLED_STREAM
    return (
      isControlledAudioProvider(this.recognition) ||
      constructorDeclaresControlledAudio(this.constructorRef)
    )
  }

  /* ---------------------------------------------------------------------- */
  /* Subscriptions                                                           */
  /* ---------------------------------------------------------------------- */

  subscribe(id: string, callbacks: Subscriber): void {
    this.subscribers[id] = callbacks
  }

  unsubscribe(id: string): void {
    delete this.subscribers[id]
  }

  private eachSubscriber(fn: (subscriber: Subscriber) => void): void {
    for (const id of Object.keys(this.subscribers)) {
      const subscriber = this.subscribers[id]
      if (subscriber) fn(subscriber)
    }
  }

  emitListeningChange(listening: boolean): void {
    this.listening = listening
    this.eachSubscriber((s) => s.onListeningChange(listening))
  }

  emitMicrophoneAvailabilityChange(isMicrophoneAvailable: boolean): void {
    this.isMicrophoneAvailable = isMicrophoneAvailable
    this.eachSubscriber((s) =>
      s.onMicrophoneAvailabilityChange(isMicrophoneAvailable),
    )
  }

  emitTranscriptChange(interimTranscript: string, finalTranscript: string): void {
    this.eachSubscriber((s) => s.onTranscriptChange(interimTranscript, finalTranscript))
  }

  emitClearTranscript(): void {
    this.eachSubscriber((s) => s.onClearTranscript())
  }

  emitBrowserSupportsSpeechRecognitionChange(supported: boolean): void {
    this.eachSubscriber((s) => {
      s.onBrowserSupportsSpeechRecognitionChange(supported)
      s.onBrowserSupportsContinuousListeningChange(supported)
    })
  }

  emitAudioProcessingChange(): void {
    const status = this.getAudioProcessingStatus()
    this.eachSubscriber((s) => s.onAudioProcessingChange?.(status))
  }

  /* ---------------------------------------------------------------------- */
  /* Audio status                                                            */
  /* ---------------------------------------------------------------------- */

  getAudioProcessingStatus(): AudioProcessingStatus {
    return {
      supported: { ...this.supportedConstraints },
      requested: { ...this.audioPlan.requested },
      active: { ...this.activeSettings },
      verifiedForRecognition: this.verifiedForRecognition,
    }
  }

  getAudioCapabilities(): AudioCapabilities {
    this.supportedConstraints = this.microphone.getCapabilities()
    return { ...this.supportedConstraints }
  }

  getAudioSettings(): AudioSettings {
    return { ...this.activeSettings }
  }

  getAudioTrack(): MediaStreamTrack | null {
    return this.microphone.getTrack()
  }

  getLastError(): SpeechRecognitionError | null {
    return this.lastError
  }

  private setVerified(verified: boolean): void {
    this.verifiedForRecognition = verified
  }

  /* ---------------------------------------------------------------------- */
  /* Transcript                                                              */
  /* ---------------------------------------------------------------------- */

  private updateTranscript(event: SpeechRecognitionEventLike): void {
    const { results } = event
    const currentIndex =
      event.resultIndex === undefined ? results.length - 1 : event.resultIndex
    this.interimTranscript = ''
    this.finalTranscript = ''

    for (let i = currentIndex; i < results.length; ++i) {
      const result = results[i]
      const alternative = result?.[0]
      if (!result || !alternative) continue
      // Android reports zero-confidence duplicates of final results; skip them.
      if (result.isFinal && (!isAndroid() || alternative.confidence > 0)) {
        this.appendFinalTranscript(alternative.transcript)
      } else {
        this.interimTranscript = concatTranscripts(
          this.interimTranscript,
          alternative.transcript,
        )
      }
    }

    let isDuplicateResult = false
    if (this.interimTranscript === '' && this.finalTranscript !== '') {
      if (this.previousResultWasFinalOnly) isDuplicateResult = true
      this.previousResultWasFinalOnly = true
    } else {
      this.previousResultWasFinalOnly = false
    }

    if (!isDuplicateResult) {
      this.emitTranscriptChange(this.interimTranscript, this.finalTranscript)
    }
  }

  resetTranscript(): void {
    this.disconnect('RESET')
  }

  /* ---------------------------------------------------------------------- */
  /* Lifecycle                                                               */
  /* ---------------------------------------------------------------------- */

  private disconnect(disconnectType: DisconnectType): void {
    if (!this.recognition || !this.listening) return
    switch (disconnectType) {
      case 'ABORT':
        this.pauseAfterDisconnect = true
        this.abort()
        break
      case 'RESET':
        this.pauseAfterDisconnect = false
        this.abort()
        break
      case 'STOP':
      default:
        this.pauseAfterDisconnect = true
        this.stop()
    }
  }

  disableRecognition(): void {
    if (!this.recognition) return
    this.recognition.onresult = () => {}
    this.recognition.onend = () => {}
    this.recognition.onerror = () => {}
    if (this.listening) {
      void this.stopListening()
    } else {
      this.releaseMicrophone()
    }
  }

  private onError(event: SpeechRecognitionErrorLike): void {
    const error = normalizeRecognitionError(event)
    this.lastError = error
    if (event?.error === 'not-allowed') {
      this.emitMicrophoneAvailabilityChange(false)
      this.disableRecognition()
      return
    }
    // Any error can leave the engine stopped; never keep the microphone open on
    // a path that will not produce results.
    if (!this.recognition?.continuous) this.releaseMicrophone()
  }

  private onRecognitionDisconnect(): void {
    this.onStopListening()
    this.listening = false
    if (this.pauseAfterDisconnect) {
      this.releaseMicrophone()
      this.emitListeningChange(false)
    } else if (this.recognition) {
      if (this.recognition.continuous) {
        // Chrome ends a continuous session after silence; restart it, keeping
        // the already-constrained stream rather than re-prompting the device.
        void this.startListening({ continuous: true }, { reuseAudio: true })
      } else {
        this.releaseMicrophone()
        this.emitListeningChange(false)
      }
    } else {
      this.releaseMicrophone()
    }
    this.pauseAfterDisconnect = false
  }

  /**
   * Starts listening.
   *
   * With no audio constraints this is exactly the original package's behaviour,
   * including its swallowing of redundant-start `DOMException`s.
   *
   * When audio constraints *are* requested, a constrained stream is acquired
   * first and any failure is rethrown as a {@link SpeechRecognitionError} — the
   * predictable surface for `OverconstrainedError` and friends.
   */
  async startListening(
    options: StartListeningOptions = {},
    internal: { reuseAudio?: boolean } = {},
  ): Promise<void> {
    if (!this.recognition) return
    const { continuous = false, language } = options

    if (!internal.reuseAudio) {
      this.audioPlan = {
        requested: pickRequestedConstraints(options),
        mode: options.audioStreamMode ?? 'hold',
        extraConstraints: options.audioConstraints,
      }
      this.supportedConstraints = this.microphone.getCapabilities()
    }

    const isContinuousChanged = continuous !== this.recognition.continuous
    const isLanguageChanged =
      language !== undefined && language !== '' && language !== this.recognition.lang
    if (isContinuousChanged || isLanguageChanged) {
      if (this.listening) await this.stopListening()
      if (isContinuousChanged) this.recognition.continuous = continuous
      if (isLanguageChanged && language !== undefined) this.recognition.lang = language
    }

    if (this.listening) return

    if (!this.recognition.continuous) {
      this.resetTranscript()
      this.emitClearTranscript()
    }

    if (!internal.reuseAudio) await this.prepareAudio()

    try {
      await this.start()
      this.emitListeningChange(true)
    } catch (error) {
      this.releaseMicrophone()
      // DOMExceptions indicate a redundant microphone start - safe to swallow.
      if (!(typeof DOMException !== 'undefined' && error instanceof DOMException)) {
        this.emitMicrophoneAvailabilityChange(false)
      }
    }
  }

  /**
   * Acquires the constrained stream, if any was requested, and decides whether
   * the engine can be *proven* to consume it.
   */
  private async prepareAudio(): Promise<void> {
    const { requested, mode, extraConstraints } = this.audioPlan
    if (!hasAnyConstraint(requested)) {
      // Nothing requested: behave exactly like react-speech-recognition and let
      // the engine open the microphone however it normally would.
      this.activeSettings = {}
      this.setVerified(false)
      this.emitAudioProcessingChange()
      return
    }

    let stream: MediaStream | null = null
    try {
      const result = await this.microphone.acquire({
        request: requested,
        mode,
        ...(extraConstraints === undefined ? {} : { extraConstraints }),
      })
      stream = result.stream
      this.activeSettings = result.active
      this.supportedConstraints = result.capabilities
      this.lastError = null
    } catch (error) {
      const normalized =
        error instanceof SpeechRecognitionError
          ? error
          : new SpeechRecognitionError('unknown', String(error), { cause: error })
      this.lastError = normalized
      this.activeSettings = {}
      this.setVerified(false)
      if (normalized.isMicrophoneUnavailable) {
        this.emitMicrophoneAvailabilityChange(false)
      }
      this.emitAudioProcessingChange()
      throw normalized
    }

    // The stream only counts as verified if the engine took this exact object.
    const verified = attachMediaStream(this.recognition, stream)
    this.setVerified(verified)
    if (this.isMicrophoneAvailable === false) {
      this.emitMicrophoneAvailabilityChange(true)
    }
    this.emitAudioProcessingChange()
  }

  async abortListening(): Promise<void> {
    await this.disconnectAndWait('ABORT')
  }

  async stopListening(): Promise<void> {
    await this.disconnectAndWait('STOP')
  }

  /**
   * Tears down a session and resolves once the engine has actually ended.
   *
   * When nothing was listening there is no `onend` coming, so the wait is
   * skipped rather than hanging forever on a promise nobody will resolve.
   */
  private async disconnectAndWait(disconnectType: DisconnectType): Promise<void> {
    const wasListening = this.recognition !== null && this.listening
    this.disconnect(disconnectType)
    this.releaseMicrophone()
    this.emitListeningChange(false)
    if (!wasListening) return
    await new Promise<void>((resolve) => {
      this.onStopListening = resolve
    })
  }

  private async start(): Promise<void> {
    if (!this.recognition || this.listening) return
    const stream = this.microphone.getStream()
    if (stream !== null && isControlledAudioProvider(this.recognition)) {
      await this.recognition.start({ mediaStream: stream })
    } else {
      await this.recognition.start()
    }
    this.listening = true
  }

  private stop(): void {
    if (this.recognition && this.listening) {
      this.recognition.stop()
      this.listening = false
    }
  }

  private abort(): void {
    if (this.recognition && this.listening) {
      this.recognition.abort()
      this.listening = false
    }
  }

  /** Stops and drops every track this package opened. Always safe to call. */
  releaseMicrophone(): void {
    const wasHolding = this.microphone.isHoldingStream()
    if (wasHolding && isControlledAudioProvider(this.recognition)) {
      try {
        this.recognition.setMediaStream(null)
      } catch {
        // An engine that refuses the detach must not block track cleanup.
      }
    }
    this.microphone.release()
    this.activeSettings = {}
    if (this.verifiedForRecognition) this.setVerified(false)
    if (wasHolding) this.emitAudioProcessingChange()
  }
}
