import { useCallback, useEffect, useState } from 'react'
import SpeechRecognition, {
  useSpeechRecognition,
  type DiagnosticsResult,
  type StartListeningOptions,
} from '@harpinderdev/react-speech-recognition-plus'

const LANGUAGES = [
  ['en-US', 'English (US)'],
  ['en-GB', 'English (UK)'],
  ['es-ES', 'Spanish (Spain)'],
  ['fr-FR', 'French'],
  ['de-DE', 'German'],
  ['hi-IN', 'Hindi'],
  ['ja-JP', 'Japanese'],
  ['pt-BR', 'Portuguese (Brazil)'],
] as const

type ConstraintToggle = 'unset' | 'true' | 'false' | 'ideal' | 'exact'

const toggleToValue = (
  toggle: ConstraintToggle,
): boolean | ConstrainBoolean | undefined => {
  switch (toggle) {
    case 'unset':
      return undefined
    case 'true':
      return true
    case 'false':
      return false
    case 'ideal':
      return { ideal: true }
    case 'exact':
      return { exact: true }
  }
}

const Tri = ({ value }: { value: boolean | undefined }) => {
  if (value === undefined) return <span className="unknown">not reported</span>
  return <span className={value ? 'yes' : 'no'}>{value ? 'yes' : 'no'}</span>
}

export const App = () => {
  const {
    transcript,
    interimTranscript,
    finalTranscript,
    listening,
    isMicrophoneAvailable,
    resetTranscript,
    browserSupportsSpeechRecognition,
    browserSupportsContinuousListening,
    audioProcessing,
  } = useSpeechRecognition()

  const [continuous, setContinuous] = useState(true)
  const [language, setLanguage] = useState<string>('en-US')
  const [echoCancellation, setEchoCancellation] = useState<ConstraintToggle>('true')
  const [noiseSuppression, setNoiseSuppression] = useState<ConstraintToggle>('true')
  const [autoGainControl, setAutoGainControl] = useState<ConstraintToggle>('true')
  const [error, setError] = useState<string>('')
  const [diagnostics, setDiagnostics] = useState<DiagnosticsResult | null>(null)
  const [trackSettings, setTrackSettings] = useState<MediaTrackSettings | null>(null)

  // Poll the live track so `getSettings()` stays visible while listening.
  useEffect(() => {
    const read = () => {
      const track = SpeechRecognition.getAudioTrack()
      setTrackSettings(track ? track.getSettings() : null)
    }
    read()
    const timer = setInterval(read, 1000)
    return () => clearInterval(timer)
  }, [listening])

  const start = useCallback(async () => {
    setError('')
    const options: StartListeningOptions = { continuous, language }
    const echo = toggleToValue(echoCancellation)
    const noise = toggleToValue(noiseSuppression)
    const gain = toggleToValue(autoGainControl)
    if (echo !== undefined) options.echoCancellation = echo
    if (noise !== undefined) options.noiseSuppression = noise
    if (gain !== undefined) options.autoGainControl = gain

    try {
      await SpeechRecognition.startListening(options)
    } catch (e) {
      const err = e as { code?: string; constraint?: string; message?: string }
      const where = err.constraint ? ` (${err.constraint})` : ''
      setError(`${err.code ?? 'error'}${where}: ${err.message ?? String(e)}`)
    }
  }, [autoGainControl, continuous, echoCancellation, language, noiseSuppression])

  const runDiagnostics = useCallback(async (requestMicrophone: boolean) => {
    setDiagnostics(await SpeechRecognition.diagnose({ requestMicrophone }))
  }, [])

  return (
    <main>
      <h1>react-speech-recognition-plus</h1>
      <p className="lede">
        Manual verification page. Everything below is measured at runtime — no
        user-agent sniffing, and no claim that native recognition uses the
        constrained stream.
      </p>

      <section>
        <h2>Environment</h2>
        <dl className="grid">
          <dt>Browser SpeechRecognition support</dt>
          <dd>
            <Tri value={browserSupportsSpeechRecognition} />
          </dd>
          <dt>Continuous recognition support</dt>
          <dd>
            <Tri value={browserSupportsContinuousListening} />
          </dd>
          <dt>Microphone available</dt>
          <dd>
            <Tri value={isMicrophoneAvailable} />
          </dd>
          <dt>Secure context</dt>
          <dd>
            <Tri value={window.isSecureContext} />
          </dd>
        </dl>
      </section>

      <section>
        <h2>Audio processing</h2>
        <table>
          <thead>
            <tr>
              <th>Constraint</th>
              <th>Supported</th>
              <th>Requested</th>
              <th>Active</th>
            </tr>
          </thead>
          <tbody>
            {(
              ['echoCancellation', 'noiseSuppression', 'autoGainControl'] as const
            ).map((name) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td>
                  <Tri value={audioProcessing.supported[name]} />
                </td>
                <td>
                  {audioProcessing.requested[name] === undefined ? (
                    <span className="unknown">not requested</span>
                  ) : (
                    <code>{JSON.stringify(audioProcessing.requested[name])}</code>
                  )}
                </td>
                <td>
                  <Tri value={audioProcessing.active[name]} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="verified">
          Recognition input verified:{' '}
          <Tri value={audioProcessing.verifiedForRecognition} />
        </p>
        <p className="note">
          <strong>false</strong> is expected with native Web Speech. The browser's
          recogniser opens its own microphone and offers no standard way to hand it
          a <code>MediaStream</code>, so the constraints above are proven only for
          the track this page holds — not for the audio the recogniser hears.
        </p>
      </section>

      <section>
        <h2>Controls</h2>
        <div className="controls">
          <label>
            <input
              type="checkbox"
              checked={continuous}
              onChange={(event) => setContinuous(event.target.checked)}
            />
            continuous
          </label>
          <label>
            language
            <select
              value={language}
              onChange={(event) => setLanguage(event.target.value)}
            >
              {LANGUAGES.map(([code, label]) => (
                <option key={code} value={code}>
                  {label} ({code})
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="controls">
          {(
            [
              ['echoCancellation', echoCancellation, setEchoCancellation],
              ['noiseSuppression', noiseSuppression, setNoiseSuppression],
              ['autoGainControl', autoGainControl, setAutoGainControl],
            ] as const
          ).map(([name, value, setValue]) => (
            <label key={name}>
              {name}
              <select
                value={value}
                onChange={(event) => setValue(event.target.value as ConstraintToggle)}
              >
                <option value="unset">omit</option>
                <option value="true">true</option>
                <option value="false">false</option>
                <option value="ideal">{'{ ideal: true }'}</option>
                <option value="exact">{'{ exact: true }'}</option>
              </select>
            </label>
          ))}
        </div>

        <div className="buttons">
          <button type="button" onClick={start} disabled={listening}>
            Start Listening
          </button>
          <button type="button" onClick={() => void SpeechRecognition.stopListening()}>
            Stop Listening
          </button>
          <button
            type="button"
            onClick={() => void SpeechRecognition.abortListening()}
          >
            Abort Listening
          </button>
          <button type="button" onClick={resetTranscript}>
            Reset Transcript
          </button>
        </div>
        <p>
          Listening: <Tri value={listening} />
        </p>
      </section>

      <section>
        <h2>Transcript</h2>
        <dl className="grid">
          <dt>Interim</dt>
          <dd className="transcript">{interimTranscript || <em>—</em>}</dd>
          <dt>Final</dt>
          <dd className="transcript">{finalTranscript || <em>—</em>}</dd>
          <dt>Combined</dt>
          <dd className="transcript">{transcript || <em>—</em>}</dd>
        </dl>
      </section>

      <section>
        <h2>Errors</h2>
        {error ? <pre className="error">{error}</pre> : <p className="unknown">none</p>}
      </section>

      <section>
        <h2>track.getSettings()</h2>
        <p className="note">
          The raw settings of the track this page holds. <code>null</code> when no
          constrained stream is open — including whenever no audio constraint was
          requested.
        </p>
        <pre>{JSON.stringify(trackSettings, null, 2) ?? 'null'}</pre>
      </section>

      <section>
        <h2>Diagnostics</h2>
        <div className="buttons">
          <button type="button" onClick={() => void runDiagnostics(false)}>
            diagnose() — no permission prompt
          </button>
          <button type="button" onClick={() => void runDiagnostics(true)}>
            diagnose({'{ requestMicrophone: true }'})
          </button>
        </div>
        <pre>{diagnostics ? JSON.stringify(diagnostics, null, 2) : '—'}</pre>
      </section>
    </main>
  )
}
