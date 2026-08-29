import type {
  AudioCapabilities,
  AudioConstraintName,
  AudioConstraintRequest,
  AudioConstraintValue,
  StartListeningOptions,
} from '../types/index.js'
import { SpeechRecognitionError } from '../errors/SpeechRecognitionError.js'
import { AUDIO_CONSTRAINT_NAMES } from './capabilities.js'

/**
 * Extracts only the audio constraints the caller actually specified.
 *
 * Omitted constraints stay omitted — they are never defaulted to `true`, so a
 * `startListening()` call with no audio options behaves exactly like the
 * original react-speech-recognition.
 */
export const pickRequestedConstraints = (
  options: Pick<
    StartListeningOptions,
    'echoCancellation' | 'noiseSuppression' | 'autoGainControl'
  >,
): AudioConstraintRequest => {
  const requested: AudioConstraintRequest = {}
  for (const name of AUDIO_CONSTRAINT_NAMES) {
    const value = options[name]
    if (value !== undefined) requested[name] = value
  }
  return requested
}

export const hasAnyConstraint = (request: AudioConstraintRequest): boolean =>
  AUDIO_CONSTRAINT_NAMES.some((name) => request[name] !== undefined)

/** Reads the `exact` member of a constraint, if it was expressed that way. */
export const getExactValue = (
  value: AudioConstraintValue | undefined,
): boolean | undefined => {
  if (value === undefined || typeof value === 'boolean') return undefined
  return typeof value.exact === 'boolean' ? value.exact : undefined
}

/** The value the caller is hoping for, whether given as shorthand/ideal/exact. */
export const getPreferredValue = (
  value: AudioConstraintValue | undefined,
): boolean | undefined => {
  if (value === undefined) return undefined
  if (typeof value === 'boolean') return value
  if (typeof value.exact === 'boolean') return value.exact
  if (typeof value.ideal === 'boolean') return value.ideal
  return undefined
}

/**
 * Rejects `{ exact: … }` constraints the browser does not implement.
 *
 * Per the Media Capture spec an *unrecognised* constraint name is ignored
 * outright, including its `exact` member — so a browser without
 * `noiseSuppression` would silently hand back an unprocessed track and report
 * success. That is precisely the silent downgrade this package promises not to
 * do, so an unsupported `exact` constraint is turned into the same
 * `overconstrained` failure a supported-but-unsatisfiable one would produce.
 *
 * `true` and `{ ideal: … }` are best-effort by definition and pass through
 * untouched.
 */
export const assertExactConstraintsSupported = (
  request: AudioConstraintRequest,
  capabilities: AudioCapabilities,
): void => {
  for (const name of AUDIO_CONSTRAINT_NAMES) {
    if (getExactValue(request[name]) === undefined) continue
    if (capabilities[name]) continue
    throw new SpeechRecognitionError(
      'overconstrained',
      `The constraint "${name}" was requested with \`exact\` but this browser does not support it. ` +
        'Use `true` or `{ ideal: ... }` if a best-effort request is acceptable.',
      { name: 'OverconstrainedError', constraint: name },
    )
  }
}

/**
 * Verifies the acquired track honoured every `exact` constraint.
 *
 * Some browsers accept an `exact` constraint they cannot satisfy and quietly
 * return a track with a different setting. When `getSettings()` disagrees with
 * an `exact` request, that is surfaced as `overconstrained` rather than
 * accepted.
 *
 * A setting the track does not report at all is *not* treated as a violation:
 * absence is unknown, not false. It is reported as `active: undefined`.
 */
export const assertExactConstraintsSatisfied = (
  request: AudioConstraintRequest,
  active: Partial<Record<AudioConstraintName, boolean | undefined>>,
): void => {
  for (const name of AUDIO_CONSTRAINT_NAMES) {
    const exact = getExactValue(request[name])
    if (exact === undefined) continue
    const actual = active[name]
    if (actual === undefined || actual === exact) continue
    throw new SpeechRecognitionError(
      'overconstrained',
      `The constraint "${name}" was requested with \`exact: ${String(exact)}\` but the ` +
        `acquired audio track reports \`${String(actual)}\`.`,
      { name: 'OverconstrainedError', constraint: name },
    )
  }
}

/**
 * Builds the `MediaTrackConstraints` for `getUserMedia`.
 *
 * Only requested constraints are included. Extra caller-supplied constraints
 * are merged underneath, so the three managed names always win.
 */
export const buildAudioConstraints = (
  request: AudioConstraintRequest,
  extra?: MediaTrackConstraints | undefined,
): MediaTrackConstraints => {
  const constraints: MediaTrackConstraints = { ...extra }
  for (const name of AUDIO_CONSTRAINT_NAMES) {
    const value = request[name]
    if (value !== undefined) constraints[name] = value
  }
  return constraints
}
