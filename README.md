# @harpinderdev/react-speech-recognition-plus

A near drop-in replacement for [`react-speech-recognition`](https://github.com/JamesBrill/react-speech-recognition)
that adds first-class, **honestly reported** microphone audio constraints:
`echoCancellation`, `noiseSuppression` and `autoGainControl`.

- Same hook, same `SpeechRecognition` object, same commands, same polyfill API.
- Written in strict TypeScript, ships ESM + CJS + types, zero runtime dependencies.
- Requests real `getUserMedia` audio constraints, and tells you exactly how far
  that got — including when the answer is "not as far as you'd like".

> **The honesty rule.** Native Web Speech recognisers open their own microphone
> and expose no standard way to hand them a `MediaStream`. So this package never
> claims your constraints reached the recogniser. It reports four separate
> facts — *supported*, *requested*, *active*, *verifiedForRecognition* — and in
> native mode the last one is `false`. Always. See
> [docs/browser-compatibility.md](docs/browser-compatibility.md).

## Installation

```bash
npm install @harpinderdev/react-speech-recognition-plus
```

React 18 or 19 is a peer dependency and is never bundled.

## Drop-in migration

Before:

```js
import SpeechRecognition, { useSpeechRecognition } from 'react-speech-recognition'
```

After:

```js
import SpeechRecognition, {
  useSpeechRecognition,
} from '@harpinderdev/react-speech-recognition-plus'
```

That is the whole migration for normal usage. Full details and the API-by-API
checklist: [docs/migration.md](docs/migration.md).

## Normal usage

```jsx
import SpeechRecognition, {
  useSpeechRecognition,
} from '@harpinderdev/react-speech-recognition-plus'

const Dictaphone = () => {
  const { transcript, listening, browserSupportsSpeechRecognition, resetTranscript } =
    useSpeechRecognition()

  if (!browserSupportsSpeechRecognition) {
    return <span>Your browser does not support speech recognition.</span>
  }

  const start = () =>
    SpeechRecognition.startListening({ continuous: true, language: 'en-US' })

  return (
    <div>
      <p>Listening: {listening ? 'on' : 'off'}</p>
      <button onClick={start}>Start</button>
      <button onClick={SpeechRecognition.stopListening}>Stop</button>
      <button onClick={resetTranscript}>Reset</button>
      <p>{transcript}</p>
    </div>
  )
}
```

With no audio options, behaviour is identical to `react-speech-recognition`:
no `getUserMedia` call, no extra permission prompt, nothing new.

## Audio processing usage

```js
const start = () =>
  SpeechRecognition.startListening({
    continuous: true,
    language: 'en-US',
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  })
```

Each constraint accepts a boolean or a full `ConstrainBoolean`:

```js
echoCancellation: true            // shorthand, best effort
echoCancellation: { ideal: true } // best effort, explicitly
echoCancellation: { exact: true } // must be honoured, or the call fails
```

Omitting a constraint leaves it omitted. Nothing is defaulted to `true`.

## Checking the actual state

```jsx
const { audioProcessing } = useSpeechRecognition()
```

```ts
{
  supported: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  requested: { echoCancellation: true, noiseSuppression: { ideal: true } },
  active:    { echoCancellation: true, noiseSuppression: false },
  verifiedForRecognition: false,
}
```

These four fields mean four different things, and conflating them is the bug
this package exists to prevent:

| Field | Question it answers | Source |
| --- | --- | --- |
| `supported` | Does this browser recognise the constraint name? | `navigator.mediaDevices.getSupportedConstraints()` |
| `requested` | What did *you* ask for on the last `startListening()`? | your options, verbatim |
| `active` | What did the device actually negotiate on our track? | `MediaStreamTrack.getSettings()` |
| `verifiedForRecognition` | Is the recogniser **proven** to be consuming that exact track? | the engine, or `false` |

Details worth internalising:

- **`supported: true` does not mean the constraint works.** It means the browser
  knows the word. The device may ignore it.
- **`active` uses `undefined`, not `false`, for "the browser didn't say".** A
  missing key in `getSettings()` is unknown, not disabled.
- **`verifiedForRecognition` is `false` for native Web Speech in every browser.**
  It can only be `true` when a polyfill takes the package's stream via
  `setMediaStream()` and hands the identical object back. Even a perfect
  `active` row does not make it `true` — the recogniser's input is a different
  question from your track's settings.

## Diagnostics

```js
SpeechRecognition.getAudioCapabilities()
// { echoCancellation: true, noiseSuppression: true, autoGainControl: true }

SpeechRecognition.getAudioSettings()
// { echoCancellation: true, noiseSuppression: true, autoGainControl: false }

await SpeechRecognition.diagnose()
```

```json
{
  "browser": {
    "speechRecognition": true,
    "continuousListening": true,
    "mediaDevices": true,
    "getUserMedia": true
  },
  "audioConstraints": {
    "echoCancellation": { "supported": true, "requested": true, "active": true },
    "noiseSuppression": { "supported": true, "requested": true, "active": true },
    "autoGainControl": { "supported": true, "requested": true, "active": false }
  },
  "recognition": { "engine": "native", "controlledAudioInput": false },
  "secureContext": true
}
```

`diagnose()` **never prompts for microphone permission** unless you ask:

```js
await SpeechRecognition.diagnose({ requestMicrophone: true })
```

which opens a stream, reads its settings and releases it immediately.

## Errors

Anything that fails during a constrained start rejects with a
`SpeechRecognitionError` carrying a stable `code`:

```js
try {
  await SpeechRecognition.startListening({ echoCancellation: { exact: true } })
} catch (error) {
  error.code // 'not-allowed' | 'not-found' | 'not-readable' | 'overconstrained'
             // | 'security' | 'aborted' | 'unsupported' | 'recognition-error' | 'unknown'
  error.originalName // e.g. 'OverconstrainedError'
  error.constraint   // e.g. 'echoCancellation'
}
```

`startListening()` **without** audio constraints never rejects, exactly as in
`react-speech-recognition`.

`{ exact: true }` is never silently downgraded. If the browser does not expose
the constraint, the call fails with `overconstrained` *before* the microphone is
touched — because the Media Capture spec has UAs ignore unknown constraint names
outright, `exact` member included, which would otherwise hand you an unprocessed
track and call it success.

## Microphone lifecycle

The library owns every stream it opens, and stops all tracks when recognition
stops, aborts, errors, restarts, or swaps engines. You never call `getUserMedia`,
construct a recogniser, or clean up tracks yourself.

By default a requested stream is **held** for the duration of listening, so
`getSettings()` reflects a live track. To read the negotiated settings without
holding the microphone:

```js
SpeechRecognition.startListening({ echoCancellation: true, audioStreamMode: 'probe' })
```

## Controlled-audio engines

A polyfill can opt into verified constraints by accepting the package's stream:

```ts
class MyRecognition {
  static consumesMediaStream = true
  private stream: MediaStream | null = null

  setMediaStream(stream: MediaStream | null) { this.stream = stream }
  getMediaStream() { return this.stream }   // the proof step

  start(options?: { mediaStream?: MediaStream }) { /* transcribe options.mediaStream */ }
  stop() {}
  abort() {}
  continuous = false
  lang = 'en-US'
  interimResults = true
  onresult?: (event: SpeechRecognitionEventLike) => void
  onend?: () => void
  onerror?: (event: SpeechRecognitionErrorLike) => void
}

SpeechRecognition.applyPolyfill(MyRecognition)
```

`verifiedForRecognition` becomes `true` only when `getMediaStream()` returns the
identical object the package handed over.

## Commands

Unchanged from `react-speech-recognition`, including wildcards, named
parameters, regex, subcommand arrays, `matchInterim`, `isFuzzyMatch`,
`fuzzyMatchingThreshold` and `bestMatchOnly`:

```js
const commands = [
  { command: 'open *', callback: (site) => open(site) },
  { command: /search for (.*)/i, callback: (query) => search(query) },
  {
    command: ['eat', 'sleep', 'leave'],
    callback: (command, { resetTranscript }) => resetTranscript(),
    isFuzzyMatch: true,
    fuzzyMatchingThreshold: 0.2,
    bestMatchOnly: true,
  },
]

useSpeechRecognition({ commands })
```

## SSR

Importing and rendering on the server is inert: no `window` access at module
load, `browserSupportsSpeechRecognition` is `false`, and lifecycle methods are
no-ops. Next.js server components and SSG builds work without a `'use client'`
wrapper around the import (the component using the hook still needs one).

## Documentation

- [Public API reference](docs/api.md)
- [Migration from react-speech-recognition](docs/migration.md)
- [Architecture](docs/architecture.md)
- [Browser compatibility and limitations](docs/browser-compatibility.md)
- [Versioning and publishing](docs/versioning.md)

## Manual verification

- `examples/react-demo` — full React app showing supported/requested/active,
  verification state, raw `track.getSettings()`, diagnostics and every control.
- `examples/verification-page` — one dependency-free HTML file to run on real
  devices, with a copy-to-clipboard compatibility report.

## Development

```bash
npm install
npm test              # Vitest unit + integration tests (jsdom + node/SSR)
npm run test:e2e      # Playwright: chromium, firefox, webkit
npm run typecheck
npm run build
```

## Licence

MIT. The command-matching code is derived from `react-speech-recognition` (MIT,
James Brill), which in turn adapts Backbone.Router (MIT, Jeremy Ashkenas), and
the Dice-coefficient implementation from `string-similarity` (ISC, Akash Kurdekar).
