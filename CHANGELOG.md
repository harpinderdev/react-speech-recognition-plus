# Changelog

All notable changes to this project are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project follows
[semantic versioning](https://semver.org/) — see [docs/versioning.md](docs/versioning.md).

## [Unreleased]

## [1.0.0] - 2026-08-29

First release. A near drop-in replacement for `react-speech-recognition@4` with
explicit microphone audio-constraint support.

### Added

- **Audio constraints on `startListening()`**: `echoCancellation`,
  `noiseSuppression` and `autoGainControl`, each accepting `boolean` or a full
  `ConstrainBoolean` (`{ ideal }` / `{ exact }`). Omitted constraints stay
  omitted — nothing defaults to `true`.
- **`audioProcessing` on the hook**, reporting four independent facts:
  `supported`, `requested`, `active` and `verifiedForRecognition`.
- **`MicrophoneManager`**, which owns every `MediaStream` the package opens and
  guarantees tracks are stopped on stop, abort, error, engine swap, constraint
  violation and late-resolving acquisitions.
- **Controlled-audio provider architecture**: a polyfill implementing
  `setMediaStream()` (and optionally `getMediaStream()`) can be *proven* to
  consume the constrained stream, which is the only way
  `verifiedForRecognition` becomes `true`.
- **Diagnostics**: `getAudioCapabilities()`, `getAudioSettings()`,
  `getAudioProcessingStatus()`, `getAudioTrack()`, `getLastError()` and
  `diagnose()` — permission-free unless `{ requestMicrophone: true }`.
- **Normalised errors**: `SpeechRecognitionError` with stable `code` values for
  `NotAllowedError`, `NotFoundError`, `NotReadableError`, `OverconstrainedError`,
  `SecurityError`, `AbortError` and Web Speech error events.
- **`audioStreamMode: 'hold' | 'probe'`** to choose between holding the
  constrained stream while listening and releasing it after reading its settings.
- **`audioConstraints`** escape hatch for other `getUserMedia` audio constraints.
- Strict TypeScript throughout (`strict`, `noUncheckedIndexedAccess`,
  `exactOptionalPropertyTypes`), ESM + CJS + declarations, tree-shakeable.
- Manual verification apps: `examples/react-demo` and
  `examples/verification-page`.
- Documentation: API reference, migration guide, architecture, browser
  compatibility, versioning.

### Compatibility

- Preserves the full `react-speech-recognition@4` surface: `useSpeechRecognition`
  with `transcribing` / `clearTranscriptOnListen` / `commands`, all hook result
  properties, and `startListening` / `stopListening` / `abortListening` /
  `getRecognition` / `getRecognitionManager` / `applyPolyfill` /
  `removePolyfill` / `browserSupportsSpeechRecognition` /
  `browserSupportsContinuousListening` / `counter`. Nothing removed or renamed.
- Command matching is byte-for-byte compatible, including wildcards, named
  parameters, regex, subcommand arrays, `matchInterim`, `isFuzzyMatch`,
  `fuzzyMatchingThreshold` and `bestMatchOnly`.

### Changed relative to `react-speech-recognition`

- `startListening()` rejects with a `SpeechRecognitionError` **only** when audio
  constraints were requested and the microphone could not be acquired under
  them. Calls without audio constraints never reject, as before.
- `stopListening()` / `abortListening()` resolve immediately when nothing is
  listening, instead of awaiting an `onend` that will never arrive.
- Zero runtime dependencies: `lodash.debounce` replaced by an internal
  equivalent.
- Minimum React version is 18.

### Explicitly not claimed

Native `SpeechRecognition` controls its own microphone and offers no standard
way to accept a `MediaStream`. In native mode `verifiedForRecognition` is
`false` in every browser, and no documentation here states or implies that
native recognition consumes the constrained stream.

[Unreleased]: https://github.com/harpinderdev/react-speech-recognition-plus/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/harpinderdev/react-speech-recognition-plus/releases/tag/v1.0.0
