import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import type {
  AudioProcessingStatus,
  SpeechRecognitionHookResult,
  UseSpeechRecognitionOptions,
} from '../types/index.js'
import SpeechRecognition from '../SpeechRecognition.js'
import type { Subscriber } from '../manager/RecognitionManager.js'
import { matchCommands } from '../commands/matchCommands.js'
import { concatTranscripts } from '../utils/transcript.js'

interface TranscriptState {
  interimTranscript: string
  finalTranscript: string
}

type TranscriptAction =
  | { type: 'CLEAR_TRANSCRIPT' }
  | { type: 'APPEND_TRANSCRIPT'; payload: TranscriptState }

const transcriptReducer = (
  state: TranscriptState,
  action: TranscriptAction,
): TranscriptState => {
  switch (action.type) {
    case 'CLEAR_TRANSCRIPT':
      return { interimTranscript: '', finalTranscript: '' }
    case 'APPEND_TRANSCRIPT':
      return {
        interimTranscript: action.payload.interimTranscript,
        finalTranscript: concatTranscripts(
          state.finalTranscript,
          action.payload.finalTranscript,
        ),
      }
    default:
      return state
  }
}

/**
 * Subscribes a component to the shared recogniser.
 *
 * Any number of components may call this; they share one engine and one
 * transcript source, each keeping its own local transcript state. Subscription
 * is symmetric per effect run, so React Strict Mode's double-invoked effects
 * leave exactly one live subscriber and never a second recogniser.
 */
export const useSpeechRecognition = ({
  transcribing = true,
  clearTranscriptOnListen = true,
  commands = [],
}: UseSpeechRecognitionOptions = {}): SpeechRecognitionHookResult => {
  const [recognitionManager] = useState(SpeechRecognition.getRecognitionManager)
  const [browserSupportsSpeechRecognition, setBrowserSupportsSpeechRecognition] =
    useState(SpeechRecognition.browserSupportsSpeechRecognition)
  const [browserSupportsContinuousListening, setBrowserSupportsContinuousListening] =
    useState(SpeechRecognition.browserSupportsContinuousListening)
  const [{ interimTranscript, finalTranscript }, dispatch] = useReducer(
    transcriptReducer,
    { interimTranscript: recognitionManager.interimTranscript, finalTranscript: '' },
  )
  const [listening, setListening] = useState(recognitionManager.listening)
  const [isMicrophoneAvailable, setMicrophoneAvailable] = useState(
    recognitionManager.isMicrophoneAvailable,
  )
  const [audioProcessing, setAudioProcessing] = useState<AudioProcessingStatus>(() =>
    recognitionManager.getAudioProcessingStatus(),
  )

  // Commands live in a ref so redefining them inline every render — the normal
  // way people write them — does not churn the subscription.
  const commandsRef = useRef(commands)
  commandsRef.current = commands

  const dispatchClearTranscript = (): void => {
    dispatch({ type: 'CLEAR_TRANSCRIPT' })
  }

  const resetTranscript = useCallback((): void => {
    recognitionManager.resetTranscript()
    dispatchClearTranscript()
  }, [recognitionManager])

  const handleTranscriptChange = useCallback(
    (newInterimTranscript: string, newFinalTranscript: string): void => {
      if (transcribing) {
        dispatch({
          type: 'APPEND_TRANSCRIPT',
          payload: {
            interimTranscript: newInterimTranscript,
            finalTranscript: newFinalTranscript,
          },
        })
      }
      matchCommands(
        commandsRef.current,
        newInterimTranscript,
        newFinalTranscript,
        resetTranscript,
      )
    },
    [resetTranscript, transcribing],
  )

  const handleClearTranscript = useCallback((): void => {
    if (clearTranscriptOnListen) dispatchClearTranscript()
  }, [clearTranscriptOnListen])

  useEffect(() => {
    const id = String(SpeechRecognition.counter)
    SpeechRecognition.counter += 1
    const callbacks: Subscriber = {
      onListeningChange: setListening,
      onMicrophoneAvailabilityChange: setMicrophoneAvailable,
      onTranscriptChange: handleTranscriptChange,
      onClearTranscript: handleClearTranscript,
      onBrowserSupportsSpeechRecognitionChange: setBrowserSupportsSpeechRecognition,
      onBrowserSupportsContinuousListeningChange: setBrowserSupportsContinuousListening,
      onAudioProcessingChange: setAudioProcessing,
    }
    recognitionManager.subscribe(id, callbacks)
    return () => {
      recognitionManager.unsubscribe(id)
    }
  }, [recognitionManager, handleTranscriptChange, handleClearTranscript])

  return {
    transcript: concatTranscripts(finalTranscript, interimTranscript),
    interimTranscript,
    finalTranscript,
    listening,
    isMicrophoneAvailable,
    resetTranscript,
    browserSupportsSpeechRecognition,
    browserSupportsContinuousListening,
    audioProcessing,
  }
}

export default useSpeechRecognition
