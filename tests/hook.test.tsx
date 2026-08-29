import { describe, expect, it, vi } from 'vitest'
import { StrictMode } from 'react'
import { act, render, renderHook, screen } from '@testing-library/react'
import SpeechRecognition, { useSpeechRecognition } from '../src/index.js'
import {
  MockSpeechRecognition,
  flush,
  installNativeRecognition,
  removeNativeRecognition,
} from './helpers/mocks.js'

describe('useSpeechRecognition', () => {
  it('starts from an empty, non-listening state', () => {
    installNativeRecognition()
    const { result } = renderHook(() => useSpeechRecognition())

    expect(result.current.transcript).toBe('')
    expect(result.current.interimTranscript).toBe('')
    expect(result.current.finalTranscript).toBe('')
    expect(result.current.listening).toBe(false)
    expect(result.current.isMicrophoneAvailable).toBe(true)
    expect(result.current.browserSupportsSpeechRecognition).toBe(true)
    expect(result.current.browserSupportsContinuousListening).toBe(true)
  })

  it('reports no support when the browser has no SpeechRecognition', () => {
    removeNativeRecognition()
    const { result } = renderHook(() => useSpeechRecognition())

    expect(result.current.browserSupportsSpeechRecognition).toBe(false)
    expect(result.current.browserSupportsContinuousListening).toBe(false)
    expect(SpeechRecognition.getRecognition()).toBeNull()
  })

  it('reports no continuous support on Android', () => {
    Object.defineProperty(navigator, 'userAgent', {
      value: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)',
      configurable: true,
    })
    installNativeRecognition()
    const { result } = renderHook(() => useSpeechRecognition())

    expect(result.current.browserSupportsSpeechRecognition).toBe(true)
    expect(result.current.browserSupportsContinuousListening).toBe(false)
  })

  it('startListening flips listening to true', async () => {
    installNativeRecognition()
    const { result } = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening()
    })

    expect(result.current.listening).toBe(true)
    expect(MockSpeechRecognition.latest().startCount).toBe(1)
  })

  it('stopListening flips listening back to false', async () => {
    installNativeRecognition()
    const { result } = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening()
    })
    await act(async () => {
      await SpeechRecognition.stopListening()
    })

    expect(result.current.listening).toBe(false)
    expect(MockSpeechRecognition.latest().stopCount).toBe(1)
  })

  it('abortListening aborts the recogniser', async () => {
    installNativeRecognition()
    const { result } = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening()
    })
    await act(async () => {
      await SpeechRecognition.abortListening()
    })

    expect(result.current.listening).toBe(false)
    expect(MockSpeechRecognition.latest().abortCount).toBe(1)
  })

  it('passes continuous and language through to the recogniser', async () => {
    installNativeRecognition()
    renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening({ continuous: true, language: 'fr-FR' })
    })

    const recognition = MockSpeechRecognition.latest()
    expect(recognition.continuous).toBe(true)
    expect(recognition.lang).toBe('fr-FR')
  })

  it('defaults continuous to false, matching react-speech-recognition', async () => {
    installNativeRecognition()
    renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening()
    })

    expect(MockSpeechRecognition.latest().continuous).toBe(false)
  })

  it('restarts automatically when a continuous session ends', async () => {
    installNativeRecognition()
    renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening({ continuous: true })
    })
    const recognition = MockSpeechRecognition.latest()
    await act(async () => {
      recognition.started = false
      recognition.onend?.()
      await flush()
    })

    expect(recognition.startCount).toBe(2)
  })

  it('accumulates interim then final transcripts', async () => {
    installNativeRecognition()
    const { result } = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening()
    })
    act(() => {
      MockSpeechRecognition.latest().say([{ transcript: 'hello wor' }])
    })

    expect(result.current.interimTranscript).toBe('hello wor')
    expect(result.current.finalTranscript).toBe('')
    expect(result.current.transcript).toBe('hello wor')

    act(() => {
      MockSpeechRecognition.latest().sayFinal('hello world')
    })

    expect(result.current.interimTranscript).toBe('')
    expect(result.current.finalTranscript).toBe('hello world')
    expect(result.current.transcript).toBe('hello world')
  })

  it('does not transcribe when transcribing is false, but still matches commands', async () => {
    installNativeRecognition()
    const callback = vi.fn()
    const { result } = renderHook(() =>
      useSpeechRecognition({
        transcribing: false,
        commands: [{ command: 'hello world', callback }],
      }),
    )

    await act(async () => {
      await SpeechRecognition.startListening()
    })
    act(() => {
      MockSpeechRecognition.latest().sayFinal('hello world')
    })

    expect(result.current.transcript).toBe('')
    expect(callback).toHaveBeenCalledTimes(1)
  })

  it('resetTranscript clears local state', async () => {
    installNativeRecognition()
    const { result } = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening()
    })
    act(() => {
      MockSpeechRecognition.latest().sayFinal('some words')
    })
    expect(result.current.transcript).toBe('some words')

    await act(async () => {
      result.current.resetTranscript()
      await flush()
    })
    expect(result.current.transcript).toBe('')
  })

  it('clears the transcript on a new non-continuous session by default', async () => {
    installNativeRecognition()
    const { result } = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening()
    })
    act(() => {
      MockSpeechRecognition.latest().sayFinal('first')
    })
    await act(async () => {
      await SpeechRecognition.stopListening()
    })
    await act(async () => {
      await SpeechRecognition.startListening()
    })

    expect(result.current.transcript).toBe('')
  })

  it('keeps the transcript across sessions when clearTranscriptOnListen is false', async () => {
    installNativeRecognition()
    const { result } = renderHook(() =>
      useSpeechRecognition({ clearTranscriptOnListen: false }),
    )

    await act(async () => {
      await SpeechRecognition.startListening()
    })
    act(() => {
      MockSpeechRecognition.latest().sayFinal('first')
    })
    await act(async () => {
      await SpeechRecognition.stopListening()
    })
    await act(async () => {
      await SpeechRecognition.startListening()
    })

    expect(result.current.transcript).toBe('first')
  })

  it('marks the microphone unavailable on a not-allowed error', async () => {
    installNativeRecognition()
    const { result } = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening()
    })
    act(() => {
      MockSpeechRecognition.latest().emitError('not-allowed')
    })

    expect(result.current.isMicrophoneAvailable).toBe(false)
  })

  it('records other recognition errors without disabling the microphone', async () => {
    installNativeRecognition()
    const { result } = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening()
    })
    act(() => {
      MockSpeechRecognition.latest().emitError('network', 'offline')
    })

    expect(result.current.isMicrophoneAvailable).toBe(true)
    expect(SpeechRecognition.getLastError()?.code).toBe('recognition-error')
  })

  it('shares one recogniser across many consumers', async () => {
    installNativeRecognition()

    const Consumer = ({ label }: { label: string }) => {
      const { transcript, listening } = useSpeechRecognition()
      return (
        <div>
          <span data-testid={`${label}-transcript`}>{transcript}</span>
          <span data-testid={`${label}-listening`}>{String(listening)}</span>
        </div>
      )
    }

    render(
      <>
        <Consumer label="a" />
        <Consumer label="b" />
        <Consumer label="c" />
      </>,
    )

    await act(async () => {
      await SpeechRecognition.startListening()
    })
    act(() => {
      MockSpeechRecognition.latest().sayFinal('shared words')
    })

    expect(MockSpeechRecognition.instances).toHaveLength(1)
    for (const label of ['a', 'b', 'c']) {
      expect(screen.getByTestId(`${label}-transcript`).textContent).toBe(
        'shared words',
      )
      expect(screen.getByTestId(`${label}-listening`).textContent).toBe('true')
    }
  })

  it('unsubscribes on unmount without touching other consumers', async () => {
    installNativeRecognition()
    const kept = renderHook(() => useSpeechRecognition())
    const dropped = renderHook(() => useSpeechRecognition())

    dropped.unmount()

    await act(async () => {
      await SpeechRecognition.startListening()
    })
    act(() => {
      MockSpeechRecognition.latest().sayFinal('still here')
    })

    expect(kept.result.current.transcript).toBe('still here')
  })

  it('creates exactly one recogniser under React Strict Mode', async () => {
    installNativeRecognition()
    renderHook(() => useSpeechRecognition(), { wrapper: StrictMode })

    await act(async () => {
      await SpeechRecognition.startListening()
    })

    expect(MockSpeechRecognition.instances).toHaveLength(1)
    expect(MockSpeechRecognition.latest().startCount).toBe(1)
  })

  it('delivers each transcript once under Strict Mode double-effects', async () => {
    installNativeRecognition()
    const onTranscript = vi.fn()
    const Consumer = () => {
      useSpeechRecognition({
        commands: [{ command: 'ping', callback: onTranscript }],
      })
      return null
    }
    render(
      <StrictMode>
        <Consumer />
      </StrictMode>,
    )

    await act(async () => {
      await SpeechRecognition.startListening()
    })
    act(() => {
      MockSpeechRecognition.latest().sayFinal('ping')
    })

    expect(onTranscript).toHaveBeenCalledTimes(1)
  })

  it('tolerates repeated starts', async () => {
    installNativeRecognition()
    const { result } = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening()
      await SpeechRecognition.startListening()
      await SpeechRecognition.startListening()
    })

    expect(result.current.listening).toBe(true)
    expect(MockSpeechRecognition.latest().startCount).toBe(1)
  })

  it('survives rapid start/stop/start', async () => {
    installNativeRecognition()
    const { result } = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening()
      await SpeechRecognition.stopListening()
      await SpeechRecognition.startListening()
    })

    expect(result.current.listening).toBe(true)
    expect(MockSpeechRecognition.latest().startCount).toBe(2)
  })

  it('swallows a redundant-start DOMException, as the original does', async () => {
    installNativeRecognition()
    const { result } = renderHook(() => useSpeechRecognition())
    renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening()
    })
    await act(async () => {
      await SpeechRecognition.stopListening()
    })

    MockSpeechRecognition.latest().startError = new DOMException(
      'already started',
      'InvalidStateError',
    )
    await act(async () => {
      await SpeechRecognition.startListening()
    })

    expect(result.current.isMicrophoneAvailable).toBe(true)
    expect(result.current.listening).toBe(false)
  })

  it('marks the microphone unavailable when start throws a non-DOMException', async () => {
    installNativeRecognition()
    const { result } = renderHook(() => useSpeechRecognition())
    MockSpeechRecognition.latest().startError = new Error('no device')

    await act(async () => {
      await SpeechRecognition.startListening()
    })

    expect(result.current.isMicrophoneAvailable).toBe(false)
  })

  it('is a no-op when no recogniser is available', async () => {
    removeNativeRecognition()
    const { result } = renderHook(() => useSpeechRecognition())

    await act(async () => {
      await SpeechRecognition.startListening({ continuous: true })
      await SpeechRecognition.stopListening()
      await SpeechRecognition.abortListening()
    })

    expect(result.current.listening).toBe(false)
  })
})
