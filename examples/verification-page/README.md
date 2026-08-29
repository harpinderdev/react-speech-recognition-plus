# Real-device verification page

A single, dependency-free HTML file. Open it on any device to record what that
browser really supports, then paste the generated JSON into a bug report or into
`docs/browser-compatibility.md`.

```bash
npx serve examples/verification-page
# or, for a phone:
npx localtunnel --port 3000
```

`getUserMedia` requires HTTPS or `localhost`. Over plain HTTP on a LAN address
the page will correctly report `getUserMedia: false` — that is the browser's
security model, not a bug.

The report contains:

```json
{
  "browser": "...",
  "secureContext": true,
  "supportedConstraints": {},
  "trackCapabilities": {},
  "trackConstraints": {},
  "trackSettings": {},
  "recognitionAvailable": true
}
```

`recognitionAvailable` and the constraint fields are independent facts. Neither
shows that the recogniser consumes the constrained track — no browser exposes an
API that would let you check that.
