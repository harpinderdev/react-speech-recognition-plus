import type {
  AudioConstraintName,
  SpeechRecognitionErrorLike,
} from '../types/index.js'

/**
 * Normalised error codes. The `Media*` codes map 1:1 onto `getUserMedia`
 * `DOMException.name` values; `Recognition*` codes come from the Web Speech
 * `SpeechRecognitionErrorEvent.error` values.
 */
export type SpeechRecognitionErrorCodeName =
  | 'not-allowed'
  | 'not-found'
  | 'not-readable'
  | 'overconstrained'
  | 'security'
  | 'aborted'
  | 'unsupported'
  | 'recognition-error'
  | 'unknown'

const DOM_EXCEPTION_MAP: Record<string, SpeechRecognitionErrorCodeName> = {
  NotAllowedError: 'not-allowed',
  PermissionDeniedError: 'not-allowed',
  NotFoundError: 'not-found',
  DevicesNotFoundError: 'not-found',
  NotReadableError: 'not-readable',
  TrackStartError: 'not-readable',
  OverconstrainedError: 'overconstrained',
  ConstraintNotSatisfiedError: 'overconstrained',
  SecurityError: 'security',
  AbortError: 'aborted',
  TypeError: 'unsupported',
  NotSupportedError: 'unsupported',
}

export interface SpeechRecognitionErrorInit {
  /** Original `DOMException.name`, or the Web Speech error string. */
  name?: string | undefined
  /** The constraint that could not be satisfied, for `overconstrained`. */
  constraint?: AudioConstraintName | string | undefined
  cause?: unknown
}

/**
 * A predictable, package-level error shape. Every failure surfaced by this
 * package — microphone acquisition, constraint negotiation, recognition —
 * arrives as one of these, so callers never have to branch on browser-specific
 * `DOMException` naming.
 */
export class SpeechRecognitionError extends Error {
  override readonly name = 'SpeechRecognitionError'
  /** Normalised, stable code. Branch on this. */
  readonly code: SpeechRecognitionErrorCodeName
  /** The underlying `DOMException.name` / Web Speech error string, if any. */
  readonly originalName: string | undefined
  /** Set for `overconstrained` errors. */
  readonly constraint: string | undefined
  readonly cause: unknown

  constructor(
    code: SpeechRecognitionErrorCodeName,
    message: string,
    init: SpeechRecognitionErrorInit = {},
  ) {
    super(message)
    this.code = code
    this.originalName = init.name
    this.constraint = init.constraint
    this.cause = init.cause
    Object.setPrototypeOf(this, SpeechRecognitionError.prototype)
  }

  /** True when the failure means the microphone is unusable for now. */
  get isMicrophoneUnavailable(): boolean {
    return (
      this.code === 'not-allowed' ||
      this.code === 'not-found' ||
      this.code === 'not-readable' ||
      this.code === 'security'
    )
  }

  toJSON(): { name: string; code: string; message: string; constraint?: string } {
    return {
      name: this.originalName ?? this.name,
      code: this.code,
      message: this.message,
      ...(this.constraint === undefined ? {} : { constraint: this.constraint }),
    }
  }
}

interface OverconstrainedLike {
  name?: unknown
  message?: unknown
  constraint?: unknown
}

/**
 * Converts anything thrown by `getUserMedia` into a {@link SpeechRecognitionError}.
 * Firefox throws a plain `OverconstrainedError` object rather than a
 * `DOMException`, so this deliberately reads structurally.
 */
export const normalizeMediaError = (error: unknown): SpeechRecognitionError => {
  if (error instanceof SpeechRecognitionError) return error

  const raw = error as OverconstrainedLike | null
  const name = typeof raw?.name === 'string' ? raw.name : undefined
  const message =
    typeof raw?.message === 'string' && raw.message.length > 0
      ? raw.message
      : (name ?? 'Unknown microphone error')
  const constraint =
    typeof raw?.constraint === 'string' && raw.constraint.length > 0
      ? raw.constraint
      : undefined
  const code = (name !== undefined && DOM_EXCEPTION_MAP[name]) || 'unknown'

  return new SpeechRecognitionError(code, message, {
    name,
    constraint,
    cause: error,
  })
}

/** Converts a Web Speech `onerror` event into a {@link SpeechRecognitionError}. */
export const normalizeRecognitionError = (
  event: SpeechRecognitionErrorLike,
): SpeechRecognitionError => {
  const errorCode = event.error ?? 'unknown'
  const code: SpeechRecognitionErrorCodeName =
    errorCode === 'not-allowed' || errorCode === 'service-not-allowed'
      ? 'not-allowed'
      : errorCode === 'audio-capture'
        ? 'not-found'
        : errorCode === 'aborted'
          ? 'aborted'
          : 'recognition-error'

  return new SpeechRecognitionError(
    code,
    event.message !== undefined && event.message !== ''
      ? event.message
      : `Speech recognition error: ${errorCode}`,
    { name: errorCode },
  )
}
