# react-demo

Manual verification app for `@harpinderdev/react-speech-recognition-plus`.

```bash
npm install
npm run dev
```

It resolves the package from `../../src`, so edits to the library are picked up
immediately.

## Testing on a real phone

`getUserMedia` requires a secure context. `localhost` counts; a LAN IP does not.
To test on a real iOS/Android device, expose the dev server over HTTPS — for
example with a tunnel:

```bash
npm run dev
npx localtunnel --port 5173   # or ngrok http 5173
```

Then open the HTTPS URL on the device. Report what you see with the
copy-to-clipboard button in `examples/verification-page`.
