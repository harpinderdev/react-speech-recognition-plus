# Browser compatibility

> **The single most important thing on this page:** microphone-processing
> support and Web Speech recognition support are **independent capabilities**.
> A browser can expose `noiseSuppression` to `getUserMedia` and have no
> `SpeechRecognition` at all — and a browser with `SpeechRecognition` gives you
> no way to check, let alone control, what audio processing its recogniser
> applies.
>
> These are two different claims:
>
> 1. *"Chrome exposes the `getUserMedia` `noiseSuppression` constraint."* —
>    verifiable, and true at the time of writing.
> 2. *"Native `SpeechRecognition` is verified to consume the constrained
>    `MediaStream`."* — **not verifiable in any browser today.** This package
>    reports it as `verifiedForRecognition: false`, always, in native mode.
>
> Nothing in this document should be read as claim 2.

The tables below are documentation only. The package itself never consults them:
every decision it makes comes from runtime feature detection
(`navigator.mediaDevices`, `getSupportedConstraints()`, `getUserMedia`,
`window.SpeechRecognition` / `window.webkitSpeechRecognition`,
`window.isSecureContext`) and from `track.getSettings()` on the stream it
actually acquired. Use `examples/verification-page` to check any specific
device rather than trusting a table.

## Table 1 — Media constraint support (`getUserMedia`)

What `navigator.mediaDevices.getSupportedConstraints()` reports. "Exposed" means
the browser recognises the constraint name; it does **not** guarantee the
hardware or OS honours it, which is what `track.getSettings()` tells you
afterwards.

| Browser | `echoCancellation` | `noiseSuppression` | `autoGainControl` |
| --- | --- | --- | --- |
| Chrome (desktop) | Exposed | Exposed | Exposed |
| Chrome (Android) | Exposed | Exposed | Exposed |
| Edge (Chromium) | Exposed | Exposed | Exposed |
| Firefox (desktop) | Exposed | Exposed | Exposed |
| Firefox (Android) | Exposed | Exposed | Exposed |
| Safari (macOS) | Exposed | Varies by version | Varies by version |
| Safari (iOS) | Exposed | Varies by version | Varies by version |
| Samsung Internet | Exposed | Exposed | Exposed |

Notes:

- Safari historically shipped `echoCancellation` well before the other two, and
  reporting differs between iOS versions. Treat the "varies" rows as *check at
  runtime*, which is exactly what `SpeechRecognition.getAudioCapabilities()`
  does.
- All of this requires a **secure context**. On plain HTTP over a LAN address
  `navigator.mediaDevices` is simply absent, in every browser above.
- Even where a constraint is exposed and requested, `getSettings()` may omit it.
  This package reports an omitted key as `undefined` ("not reported"), never as
  `false`.

## Table 2 — Native Web Speech support

| Browser | `SpeechRecognition` | Continuous recognition |
| --- | --- | --- |
| Chrome (desktop) | Yes (`webkitSpeechRecognition`) | Yes |
| Chrome (Android) | Yes (`webkitSpeechRecognition`) | Unreliable — reported as unsupported |
| Edge (Chromium) | Yes | Yes |
| Firefox (desktop) | No by default | n/a |
| Firefox (Android) | No | n/a |
| Safari (macOS) | Yes (`webkitSpeechRecognition`) | Partial — sessions end on their own |
| Safari (iOS) | Yes (`webkitSpeechRecognition`) | Partial — sessions end on their own |
| Samsung Internet | Yes (`webkitSpeechRecognition`) | Treated as Android |

Notes:

- Chrome and Edge send audio to a **remote** speech service. Safari does too for
  most locales. That is another reason a locally-constrained `MediaStream` has
  no proven relationship to what the recogniser transcribes.
- On Android, `browserSupportsContinuousListening` is `false`. This mirrors
  react-speech-recognition, which found continuous mode unreliable there. It is
  the one place this package uses user-agent detection, and it only downgrades a
  claim — it never enables anything.
- Where the engine ends a session by itself (silence timeouts, tab hidden,
  Safari's session limits), the manager restarts it when `continuous` is set,
  reusing the already-acquired constrained stream rather than re-prompting.
- Firefox has no shipping `SpeechRecognition`. Use `applyPolyfill()` with a
  cloud recogniser there — and see below, because that is the *only*
  configuration where `verifiedForRecognition` can be `true`.

## Table 3 — Where audio constraints can actually be verified

| Engine | Package can acquire a constrained stream | Engine proven to consume it |
| --- | --- | --- |
| Native `SpeechRecognition` | Yes | **No** — no standard API exists |
| Polyfill implementing `setMediaStream()` | Yes | Yes, when it hands the same stream back |
| Polyfill without `setMediaStream()` | Yes | No |

In native mode the constrained stream is a **second, separate capture**. The
package holds it (so `getSettings()` reflects a live track and the OS is aware
of the request) but makes no claim about the recogniser's own input. If holding
a second stream is undesirable, pass `audioStreamMode: 'probe'` to read the
negotiated settings and release the track immediately.

## Known limitations

- **`verifiedForRecognition` is `false` in native mode on every browser.** By
  design. See above.
- **`getSettings()` is advisory.** Some browsers report the constraint they
  accepted rather than what the audio pipeline is doing, and some omit the keys
  entirely.
- **`{ exact: true }` on an unsupported constraint** is rejected by this package
  with an `overconstrained` error before touching the microphone. Per spec a UA
  ignores unrecognised constraint names outright — including their `exact`
  member — which would otherwise be a silent downgrade.
- **iOS Safari** requires the start to happen in a user gesture, and background
  or backgrounded-tab recognition is heavily restricted.
- **Permissions Policy**: inside a cross-origin iframe, microphone access needs
  `allow="microphone"`.

## Testing limitations

- Playwright's **WebKit is not Safari**. It is a WebKit build with different
  media plumbing and no Web Speech service, and it is **not** iOS Safari in any
  sense. A green WebKit run says the package degrades correctly on an engine
  without these APIs — nothing about real Safari.
- CI has no microphone hardware. Chromium runs with a fake device
  (`--use-fake-device-for-media-stream`) and Firefox with
  `media.navigator.streams.fake`; neither exercises real AEC/NS/AGC.
- Therefore the browser integration tests assert *consistency* — that what the
  package reports matches what the browser reports — rather than hard-coding
  per-browser expectations, and they skip cleanly where an API is absent.
- Real hardware behaviour is covered by `examples/react-demo` and
  `examples/verification-page`, run manually on real devices.
