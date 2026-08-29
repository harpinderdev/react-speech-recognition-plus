Build a production-ready TypeScript npm package that is a near drop-in replacement for react-speech-recognition, while adding explicit support for microphone audio constraints:
* echoCancellation
* noiseSuppression
* autoGainControl
The package should preserve the public API and behavior of react-speech-recognition as closely as practical so an existing React app can replace:
import SpeechRecognition, {
  useSpeechRecognition
} from 'react-speech-recognition';
with:
import SpeechRecognition, {
  useSpeechRecognition
} from '@our-scope/react-speech-recognition';
without changing normal application logic.
Core compatibility requirements
Implement equivalents of these existing APIs:
useSpeechRecognition({
  transcribing,
  clearTranscriptOnListen,
  commands,
});
The hook must expose at minimum:
{
  transcript,
  interimTranscript,
  finalTranscript,
  resetTranscript,
  listening,
  browserSupportsSpeechRecognition,
  browserSupportsContinuousListening,
  isMicrophoneAvailable
}
The default SpeechRecognition export must expose:
SpeechRecognition.startListening()
SpeechRecognition.stopListening()
SpeechRecognition.abortListening()
SpeechRecognition.getRecognition()
SpeechRecognition.applyPolyfill()
SpeechRecognition.removePolyfill()
Preserve support for:
* continuous recognition
* language selection
* interim results
* final results
* transcript reset
* command matching
* wildcard commands
* regex commands
* matchInterim
* transcribing
* clearTranscriptOnListen
* multiple React components using the same recognition manager
* custom/polyfilled speech recognition implementations
New audio-processing support
Extend startListening() with these options:
SpeechRecognition.startListening({
  continuous: true,
  language: 'en-US',
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
});
Type them using browser media constraint types where possible:
interface StartListeningOptions {
  continuous?: boolean;
  language?: string;
  echoCancellation?: boolean | ConstrainBoolean;
  noiseSuppression?: boolean | ConstrainBoolean;
  autoGainControl?: boolean | ConstrainBoolean;
}
Support values such as:
echoCancellation: true
and:
echoCancellation: { ideal: true }
and:
echoCancellation: { exact: true }
Do not force these options to true by default. If they are omitted, preserve behavior as close as possible to the original react-speech-recognition package.
Critical technical rule
Do not falsely claim that these microphone constraints are applied to native browser SpeechRecognition.
Native Web Speech SpeechRecognition generally controls its own microphone input and does not provide a standard API for passing an arbitrary MediaStream.
Therefore the package must distinguish between:
1. browser supports the media constraint;
2. a captured MediaStreamTrack reports the setting as active;
3. the speech recognition engine is confirmed to be consuming that exact track.
Never treat those three states as the same thing.
Create a support model similar to:
interface AudioProcessingStatus {
  supported: {
    echoCancellation: boolean;
    noiseSuppression: boolean;
    autoGainControl: boolean;
  };
  requested: {
    echoCancellation?: boolean | ConstrainBoolean;
    noiseSuppression?: boolean | ConstrainBoolean;
    autoGainControl?: boolean | ConstrainBoolean;
  };
  active: {
    echoCancellation?: boolean;
    noiseSuppression?: boolean;
    autoGainControl?: boolean;
  };
  verifiedForRecognition: boolean;
}
Expose this from the hook:
const {
  transcript,
  listening,
  audioProcessing,
} = useSpeechRecognition();
Microphone manager
Create a dedicated MicrophoneManager.
It should use:
navigator.mediaDevices.getSupportedConstraints()
to determine browser capability.
It should request microphone access with:
navigator.mediaDevices.getUserMedia({
  audio: {
    echoCancellation,
    noiseSuppression,
    autoGainControl,
  },
  video: false,
});
After acquiring a stream, inspect:
const track = stream.getAudioTracks()[0];
const settings = track.getSettings();
Use getSettings() to report the actual selected values when available.
Handle missing properties safely.
The manager must correctly clean up tracks:
stream.getTracks().forEach(track => track.stop());
Avoid microphone leaks when:
* recognition stops;
* recognition aborts;
* components unmount;
* listening restarts;
* an error occurs.
Native recognition mode
Implement a native recognition adapter around:
window.SpeechRecognition
or:
window.webkitSpeechRecognition
depending on browser availability.
Native mode must preserve the normal behavior of react-speech-recognition.
However, if the package captures a constrained MediaStream separately but cannot prove native recognition consumes that stream, expose:
verifiedForRecognition: false
Do not document native AEC/NS/AGC as guaranteed in this mode.
Controlled audio / polyfill architecture
Design the package so a custom speech recognition engine can consume the package-controlled MediaStream.
Create an abstraction such as:
interface RecognitionProvider {
  start(options?: RecognitionStartOptions): Promise<void> | void;
  stop(): Promise<void> | void;
  abort(): Promise<void> | void;
  continuous: boolean;
  lang: string;
  interimResults: boolean;
  onresult?: (event: SpeechRecognitionEventLike) => void;
  onend?: () => void;
  onerror?: (event: SpeechRecognitionErrorLike) => void;
}
If the active provider explicitly consumes the MicrophoneManager stream, then:
verifiedForRecognition: true
may be returned.
Keep applyPolyfill() and removePolyfill() compatible with the original package as much as possible.
New diagnostic APIs
Add:
SpeechRecognition.getAudioCapabilities()
Example return value:
{
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true
}
Add:
SpeechRecognition.getAudioSettings()
Example:
{
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: false
}
Add:
await SpeechRecognition.diagnose()
Example result:
{
  browser: {
    speechRecognition: true,
    continuousListening: true,
    mediaDevices: true,
    getUserMedia: true,
  },
  audioConstraints: {
    echoCancellation: {
      supported: true,
      requested: true,
      active: true,
    },
    noiseSuppression: {
      supported: true,
      requested: true,
      active: true,
    },
    autoGainControl: {
      supported: true,
      requested: true,
      active: false,
    },
  },
  recognition: {
    engine: 'native',
    controlledAudioInput: false,
  },
  secureContext: true,
}
The diagnostic API must never request microphone permission unless clearly documented or explicitly requested through an option such as:
SpeechRecognition.diagnose({
  requestMicrophone: true
});
Basic capability checks should be permission-free.
Browser capability handling
Handle at minimum:
* Chrome desktop
* Chrome Android
* Chromium Edge
* Firefox desktop
* Firefox Android
* Safari macOS
* Safari iOS
* Samsung Internet
Do not hardcode browser support only from user-agent detection.
Use feature detection first:
navigator.mediaDevices
navigator.mediaDevices.getUserMedia
navigator.mediaDevices.getSupportedConstraints()
window.SpeechRecognition
window.webkitSpeechRecognition
window.isSecureContext
Browser tables may exist in documentation, but runtime behavior must use feature detection.
The package must gracefully support cases where:
* echoCancellation exists;
* noiseSuppression does not exist;
* autoGainControl does not exist;
* SpeechRecognition is unavailable;
* getUserMedia is unavailable;
* page is not a secure context;
* microphone permission is denied.
Error handling
Create typed errors or normalized error objects for cases including:
NotAllowedError
NotFoundError
NotReadableError
OverconstrainedError
SecurityError
AbortError
For an impossible exact constraint:
echoCancellation: { exact: true }
allow the underlying OverconstrainedError behavior to be surfaced in a predictable package-level format.
Do not silently downgrade { exact: true }.
For simple true or { ideal: true }, unsupported features should fail gracefully according to normal media constraint behavior.
Command API compatibility
Preserve command support.
Support structures similar to:
const commands = [
  {
    command: 'open *',
    callback: (site) => {},
  },
  {
    command: /search for (.*)/i,
    callback: (query) => {},
  },
];
Preserve options such as:
matchInterim
isFuzzyMatch
fuzzyMatchingThreshold
bestMatchOnly
where supported by the original package.
Create tests verifying command callback arguments and transcript behavior.
Global recognition manager
The original package behaves like a shared/global speech recognition manager.
Preserve this behavior.
Multiple calls to:
useSpeechRecognition()
must not create independent browser recognizers unless intentionally configured.
Use a singleton-style RecognitionManager with subscriptions.
The hook should subscribe/unsubscribe cleanly.
React Strict Mode must not create duplicated listeners or recognizers.
Suggested source structure
Use a structure similar to:
src/
  index.ts
  SpeechRecognition.ts
  manager/
    RecognitionManager.ts
  hooks/
    useSpeechRecognition.ts
  recognition/
    NativeRecognition.ts
    RecognitionProvider.ts
    PolyfillRecognition.ts
  microphone/
    MicrophoneManager.ts
    constraints.ts
    capabilities.ts
    settings.ts
  commands/
    matchCommands.ts
  diagnostics/
    diagnose.ts
  errors/
    SpeechRecognitionError.ts
  types/
    index.ts
Keep modules small and independently testable.
TypeScript requirements
Use strict TypeScript.
Enable:
{
  "strict": true,
  "noUncheckedIndexedAccess": true,
  "exactOptionalPropertyTypes": true
}
Avoid any unless absolutely unavoidable around browser-prefixed Web Speech APIs.
Create internal declarations for APIs not fully represented by TypeScript DOM definitions.
Export useful public types.
Build requirements
Create the package using a modern package setup.
Support:
ESM
CommonJS if practical
TypeScript declarations
tree-shaking
React 18+
React 19+
React must be a peer dependency.
Do not bundle React into the package.
Example peer dependency:
{
  "peerDependencies": {
    "react": ">=18"
  }
}
Use a build tool such as tsup or another lightweight TypeScript library bundler.
Testing
Use Vitest for unit tests.
Use Playwright for browser integration tests.
Create extensive tests for:
* initial hook state;
* native recognition unsupported;
* startListening;
* stopListening;
* abortListening;
* continuous true;
* continuous false;
* language selection;
* interim transcript;
* final transcript;
* resetTranscript;
* commands;
* wildcard commands;
* regex commands;
* fuzzy commands if supported;
* multiple hook consumers;
* mount/unmount;
* React Strict Mode;
* polyfill application;
* polyfill removal;
* microphone permission denied;
* no microphone device;
* unsupported media constraints;
* all constraints disabled;
* all constraints enabled;
* only echo cancellation;
* only noise suppression;
* only auto gain control;
* { ideal: true };
* { exact: true };
* overconstrained errors;
* track cleanup;
* recognition errors;
* repeated starts;
* rapid start/stop/start;
* tab visibility changes where applicable;
* SSR import;
* Next.js-style server execution with no window.
Browser integration testing
Create Playwright projects for:
Chromium
Firefox
WebKit
Do not assume WebKit Playwright behavior is identical to real iOS Safari. Document this limitation.
Where microphone hardware behavior cannot be tested reliably in CI, mock navigator.mediaDevices at unit-test level and additionally provide a manual real-device compatibility page.
Manual test application
Create:
examples/react-demo
The demo must show:
Browser SpeechRecognition support
Continuous recognition support
Microphone availability
Echo cancellation:
  supported
  requested
  active
Noise suppression:
  supported
  requested
  active
Auto gain control:
  supported
  requested
  active
Recognition input verified:
  true/false
Include toggles for:
echoCancellation
noiseSuppression
autoGainControl
continuous
Include language selection.
Include:
Start Listening
Stop Listening
Abort Listening
Reset Transcript
Display:
Interim transcript
Final transcript
Combined transcript
Errors
Diagnostics
Also display the raw result of:
track.getSettings()
for debugging.
Compatibility verification
Create a document:
docs/browser-compatibility.md
Include separate tables for:
Media constraint support
Browser
echoCancellation
noiseSuppression
autoGainControl
Native Web Speech support
Browser
SpeechRecognition
Continuous recognition
Known limitations
Clearly state that microphone-processing support and SpeechRecognition support are independent capabilities.
Do not say:
“Chrome supports noise suppression in SpeechRecognition”
unless that exact connection has been verified.
Instead distinguish:
Chrome exposes the getUserMedia noiseSuppression constraint.
from:
Native SpeechRecognition is verified to consume the constrained MediaStream.
These are different claims.
Real browser verification page
Build a standalone test page that developers can open in a real browser.
The page should print:
navigator.userAgent
window.isSecureContext
navigator.mediaDevices?.getSupportedConstraints()
track.getCapabilities?.()
track.getConstraints()
track.getSettings()
after microphone access.
Provide a copy-to-clipboard button for generating a compatibility report.
Example:
{
  "browser": "...",
  "secureContext": true,
  "supportedConstraints": {},
  "trackCapabilities": {},
  "trackConstraints": {},
  "trackSettings": {},
  "recognitionAvailable": true
}
This allows us to test real Chrome, Safari, iOS Safari, Android Chrome, Firefox, Edge, and Samsung Internet.
Documentation
Write a comprehensive README.
Include:
Installation
npm install @our-scope/react-speech-recognition
Drop-in migration
Before:
import SpeechRecognition, {
  useSpeechRecognition
} from 'react-speech-recognition';
After:
import SpeechRecognition, {
  useSpeechRecognition
} from '@our-scope/react-speech-recognition';
Normal usage
const {
  transcript,
  listening,
  browserSupportsSpeechRecognition,
} = useSpeechRecognition();
const start = () =>
  SpeechRecognition.startListening({
    continuous: true,
    language: 'en-US',
  });
Audio processing usage
const start = () =>
  SpeechRecognition.startListening({
    continuous: true,
    language: 'en-US',
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  });
Checking actual state
const {
  audioProcessing
} = useSpeechRecognition();
Explain:
supported
requested
active
verifiedForRecognition
in detail.
Backward compatibility rule
Existing usage that works with react-speech-recognition should continue working wherever technically possible.
Do not require application developers to:
* manually call getUserMedia;
* manually create a SpeechRecognition instance;
* manually manage microphone streams;
* manually manage transcript state;
* manually clean up microphone tracks.
The library must handle that internally.
Important implementation principle
Do not implement fake support.
If native browser recognition cannot consume a custom constrained MediaStream, explicitly expose that limitation.
The package’s value should come from:
1. API compatibility;
2. proper media constraint management;
3. accurate runtime capability detection;
4. transparent verification;
5. support for controlled-stream recognition providers;
6. comprehensive browser diagnostics;
7. strong automated and manual testing.
Deliverables
Produce the complete repository, including:
package.json
tsconfig.json
build configuration
Vitest configuration
Playwright configuration
src/
tests/
examples/react-demo/
docs/browser-compatibility.md
README.md
LICENSE
CHANGELOG.md
Also provide:
* public API documentation;
* migration guide from react-speech-recognition;
* architecture documentation;
* browser limitations;
* CI configuration;
* npm publishing configuration;
* semantic versioning strategy.
Final acceptance criteria
The implementation is complete only when:
1. Existing react-speech-recognition usage can migrate primarily by changing the import package name.
2. Existing hook properties remain compatible.
3. Existing lifecycle methods remain compatible.
4. Commands continue working.
5. Polyfills continue working.
6. The three new constraints can be requested.
7. Constraint support can be detected.
8. Actual microphone track settings can be inspected.
9. The package never falsely reports that native SpeechRecognition is consuming a constrained stream.
10. All microphone tracks are cleaned up correctly.
11. SSR imports do not crash.
12. Unit tests pass.
13. Playwright tests pass where browser APIs can be automated.
14. A real-device browser test page exists.
15. Browser compatibility documentation clearly distinguishes media capture capabilities from Web Speech recognition capabilities.
Before coding, inspect the latest public API and source behavior of react-speech-recognition and create a compatibility checklist mapping every exported API from the original package to the new implementation.
Do not remove or rename an original API unless there is a documented technical reason.
Implement in incremental phases:
Phase 1:
API compatibility and tests.
Phase 2:
MicrophoneManager and constraint support.
Phase 3:
Audio status/diagnostics.
Phase 4:
Polyfill and controlled-stream provider architecture.
Phase 5:
Cross-browser Playwright and real-device test application.
Phase 6:
Documentation, migration guide, package build and publish readiness.
After each phase, run the complete test suite and fix regressions before continuing.