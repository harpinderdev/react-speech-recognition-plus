# Architecture

```
src/
  index.ts                    public surface
  SpeechRecognition.ts        default export; owns the singleton + support flags
  manager/
    RecognitionManager.ts     the shared engine: state, subscriptions, lifecycle
  hooks/
    useSpeechRecognition.ts   React subscriber; owns no engine state
  recognition/
    NativeRecognition.ts      resolves window.SpeechRecognition; the native limit
    RecognitionProvider.ts    controlled-audio detection and the proof step
    PolyfillRecognition.ts    engine usability + engine kind
  microphone/
    MicrophoneManager.ts      owns every MediaStream; guarantees cleanup
    capabilities.ts           getSupportedConstraints() (permission-free)
    constraints.ts            request building + exact-constraint enforcement
    settings.ts               safe getSettings/getCapabilities/getConstraints
  commands/
    matchCommands.ts          Backbone-style matching + Dice coefficient
  diagnostics/
    diagnose.ts               environment report
  errors/
    SpeechRecognitionError.ts normalised error type + mappers
  types/
    index.ts                  structural Web Speech types and public types
  utils/
    env.ts                    all feature detection, all SSR-safe
    transcript.ts, debounce.ts
```

## Layering

Each module knows only about the layer beneath it:

```
hook ──▶ SpeechRecognition ──▶ RecognitionManager ──┬─▶ MicrophoneManager ──▶ constraints/settings/capabilities
                                                    └─▶ recognition/* (native | polyfill | controlled)
```

`utils/env.ts` is the only place that touches `window` or `navigator` directly,
which is what makes SSR safety a single-file property rather than a convention.

## Why a singleton manager

`react-speech-recognition` treats the recogniser as global, and applications
depend on that: a control panel starts listening, a transcript view elsewhere
receives the results. The manager is therefore module-level state with a
subscriber map, and the hook is a thin subscriber that adds no engine state of
its own.

Consequences that shaped the design:

- Mounting N components creates N subscriptions and **one** recogniser.
- Strict Mode's double-invoked effects subscribe then unsubscribe symmetrically,
  so nothing is duplicated and no second engine appears.
- Unmounting the last consumer does **not** stop listening — teardown is the
  application's call, via `stopListening()`. This matches the original.

## Why the microphone is a separate object

`MicrophoneManager` does exactly four things: detect support, request a stream,
read what the device negotiated, and guarantee tracks are stopped. It knows
nothing about recognition, which is what keeps `verifiedForRecognition` honest —
the object that opens the stream is structurally incapable of claiming the
recogniser uses it.

Cleanup is enforced on every exit path: stop, abort, error, engine swap,
constraint violation, and an in-flight `getUserMedia` that resolves after a
release (guarded by a generation counter, which is what makes rapid
start/stop/start safe).

## The four-fact audio model

```
supported              browser knows the constraint name
requested              what the caller asked for, verbatim
active                 what getSettings() reported on our track
verifiedForRecognition the engine is proven to consume that exact track
```

`verifiedForRecognition` is computed in exactly one place, `attachMediaStream()`,
and requires all of:

1. the engine exposes `setMediaStream` (or declares `consumesMediaStream`);
2. the call did not throw;
3. a non-null stream was handed over;
4. if the engine exposes `getMediaStream()`, it returns the **identical** object.

Native recognisers fail step 1, so native mode is `false` by construction, not
by policy — `NATIVE_CONSUMES_CONTROLLED_STREAM` exists so the claim lives in one
constant that a reader can grep for.

## Start sequence

```
startListening(options)
  ├─ record requested constraints (omitted stays omitted)
  ├─ apply continuous/lang changes, stopping first if needed
  ├─ clear transcript when not continuous
  ├─ prepareAudio()          ← only when a constraint was requested
  │    ├─ reject impossible `exact` before touching the mic
  │    ├─ getUserMedia, read getSettings()
  │    ├─ reject when an `exact` request is contradicted; release the stream
  │    └─ attachMediaStream() → verifiedForRecognition
  └─ recognition.start()      ← passed the stream only for controlled engines
```

A continuous session that the engine ends by itself is restarted with
`reuseAudio`, so the already-constrained stream is kept rather than re-acquired.

## Error flow

Every browser failure is normalised at its boundary — `normalizeMediaError` for
`getUserMedia`, `normalizeRecognitionError` for `onerror` — so nothing above the
microphone layer branches on `DOMException` naming, and Firefox's plain
`OverconstrainedError` object is handled the same as Chrome's `DOMException`.

## Testing strategy

- **Vitest / jsdom** for everything deterministic: hook behaviour, commands,
  constraint negotiation, cleanup, Strict Mode, polyfills, diagnostics.
- **Vitest / node** for the SSR contract, in a real `window`-less environment.
- **Playwright** across Chromium, Firefox and WebKit for real browser APIs,
  written to assert *consistency with what the browser reports* and to skip
  cleanly where an API is absent.
- **Manual** apps for real hardware, since CI has no microphone and Playwright's
  WebKit is not Safari.
