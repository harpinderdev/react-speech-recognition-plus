/**
 * The page under test in the Playwright projects.
 *
 * It exercises the real package against real browser APIs and publishes its
 * state on `window.__harness` so tests can read it without scraping the DOM.
 */
import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import SpeechRecognition, {
  useSpeechRecognition,
  type StartListeningOptions,
} from '../src/index.js'

declare global {
  interface Window {
    __harness: {
      SpeechRecognition: typeof SpeechRecognition
      state: () => unknown
      start: (options?: StartListeningOptions) => Promise<{ ok: boolean; error?: unknown }>
      stop: () => Promise<void>
      abort: () => Promise<void>
      trackSettings: () => Record<string, unknown> | null
      features: () => Record<string, boolean>
    }
  }
}

const App = () => {
  const {
    transcript,
    listening,
    browserSupportsSpeechRecognition,
    browserSupportsContinuousListening,
    isMicrophoneAvailable,
    audioProcessing,
    resetTranscript,
  } = useSpeechRecognition()
  const [error, setError] = useState<string>('')

  window.__harness = {
    SpeechRecognition,
    state: () => ({
      transcript,
      listening,
      browserSupportsSpeechRecognition,
      browserSupportsContinuousListening,
      isMicrophoneAvailable,
      audioProcessing,
      error,
    }),
    start: async (options) => {
      setError('')
      try {
        await SpeechRecognition.startListening(options)
        return { ok: true }
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e)
        setError(message)
        return {
          ok: false,
          error: {
            message,
            code: (e as { code?: string }).code,
            constraint: (e as { constraint?: string }).constraint,
          },
        }
      }
    },
    stop: () => SpeechRecognition.stopListening(),
    abort: () => SpeechRecognition.abortListening(),
    trackSettings: () => {
      const track = SpeechRecognition.getAudioTrack()
      return track ? (track.getSettings() as Record<string, unknown>) : null
    },
    features: () => ({
      speechRecognition:
        'SpeechRecognition' in window || 'webkitSpeechRecognition' in window,
      mediaDevices: !!navigator.mediaDevices,
      getUserMedia: !!navigator.mediaDevices?.getUserMedia,
      getSupportedConstraints: !!navigator.mediaDevices?.getSupportedConstraints,
      secureContext: window.isSecureContext,
    }),
  }

  return (
    <main>
      <h1>react-speech-recognition-plus harness</h1>
      <p data-testid="supported">{String(browserSupportsSpeechRecognition)}</p>
      <p data-testid="continuous">{String(browserSupportsContinuousListening)}</p>
      <p data-testid="listening">{String(listening)}</p>
      <p data-testid="mic-available">{String(isMicrophoneAvailable)}</p>
      <p data-testid="verified">
        {String(audioProcessing.verifiedForRecognition)}
      </p>
      <p data-testid="transcript">{transcript}</p>
      <p data-testid="error">{error}</p>
      <button type="button" onClick={resetTranscript}>
        reset
      </button>
    </main>
  )
}

const container = document.getElementById('root')
if (container) {
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
