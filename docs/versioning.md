# Versioning, releases and publishing

## Semantic versioning

This package follows [semver](https://semver.org/) strictly, with these
package-specific rules for what counts as breaking:

**Major**

- removing or renaming any export, hook property or `SpeechRecognition` method;
- changing the meaning of `supported` / `requested` / `active` /
  `verifiedForRecognition`;
- making `verifiedForRecognition` `true` in a case where it was `false`
  (applications may gate features on it);
- adding a new rejection path to `startListening()` for calls that pass **no**
  audio constraints;
- raising the minimum React or Node version.

**Minor**

- new options, methods or exported types;
- new normalised error `code` values;
- new recognised controlled-audio engine conventions.

**Patch**

- bug fixes, docs, internal refactors, dependency-free performance work.

Note that a *newly reported* `active` value from a browser update is not a
version change at all — that data is measured at runtime, never baked in.

## Compatibility promise

The `react-speech-recognition` API surface listed in
[docs/migration.md](migration.md) is covered by the major-version rule above. It
will not be removed or renamed within a major version.

## Release process

```bash
npm run typecheck
npm test
npm run test:e2e
npm run build
npm version <patch|minor|major>
git push --follow-tags
npm publish            # prepublishOnly re-runs typecheck, tests and build
```

`files` in `package.json` limits the tarball to `dist`, `README.md`, `LICENSE`
and `CHANGELOG.md`. Verify with:

```bash
npm pack --dry-run
```

## CI

`.github/workflows/ci.yml` runs typecheck, unit tests and the three Playwright
projects on every push and pull request.

`.github/workflows/release.yml` publishes on a `v*` tag, using npm provenance.
It needs an `NPM_TOKEN` secret with publish rights to the scope.

## Changelog

`CHANGELOG.md` follows [Keep a Changelog](https://keepachangelog.com/). Every
user-visible change gets an entry in `Unreleased` as part of the PR that makes
it.
