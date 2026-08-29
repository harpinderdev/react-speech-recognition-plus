import { describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import SpeechRecognition, { useSpeechRecognition } from '../src/index.js'
import type { Command } from '../src/index.js'
import { MockSpeechRecognition, installNativeRecognition } from './helpers/mocks.js'

const speak = async (
  commands: Command[],
  phrase: string,
  { interim = false }: { interim?: boolean } = {},
) => {
  installNativeRecognition()
  const hook = renderHook(() => useSpeechRecognition({ commands }))
  await act(async () => {
    await SpeechRecognition.startListening()
  })
  act(() => {
    if (interim) {
      MockSpeechRecognition.latest().say([{ transcript: phrase }])
    } else {
      MockSpeechRecognition.latest().sayFinal(phrase)
    }
  })
  return hook
}

describe('commands', () => {
  it('matches an exact phrase and passes the context object', async () => {
    const callback = vi.fn()
    await speak([{ command: 'hello world', callback }], 'hello world')

    expect(callback).toHaveBeenCalledTimes(1)
    const context = callback.mock.calls[0]?.[0]
    expect(context).toMatchObject({ command: 'hello world' })
    expect(context.resetTranscript).toBeTypeOf('function')
  })

  it('is case-insensitive', async () => {
    const callback = vi.fn()
    await speak([{ command: 'hello world', callback }], 'Hello World')
    expect(callback).toHaveBeenCalledTimes(1)
  })

  it('captures a wildcard parameter', async () => {
    const callback = vi.fn()
    await speak([{ command: 'open *', callback }], 'open github')

    expect(callback).toHaveBeenCalledTimes(1)
    expect(callback.mock.calls[0]?.[0]).toBe('github')
  })

  it('captures multiple wildcards in order', async () => {
    const callback = vi.fn()
    await speak(
      [{ command: 'move * to *', callback }],
      'move the blue box to the shelf',
    )

    expect(callback.mock.calls[0]?.[0]).toBe('the blue box')
    expect(callback.mock.calls[0]?.[1]).toBe('the shelf')
  })

  it('captures a named :parameter', async () => {
    const callback = vi.fn()
    await speak([{ command: 'set volume to :level', callback }], 'set volume to nine')
    expect(callback.mock.calls[0]?.[0]).toBe('nine')
  })

  it('supports optional (parenthesised) segments', async () => {
    const callback = vi.fn()
    await speak([{ command: 'turn (the) lights on', callback }], 'turn lights on')
    expect(callback).toHaveBeenCalledTimes(1)
  })

  it('captures regex groups', async () => {
    const callback = vi.fn()
    await speak(
      [{ command: /search for (.*)/i, callback }],
      'search for typescript generics',
    )

    expect(callback.mock.calls[0]?.[0]).toBe('typescript generics')
    expect(callback.mock.calls[0]?.[1]).toMatchObject({ command: /search for (.*)/i })
  })

  it('accepts an array of subcommands', async () => {
    const callback = vi.fn()
    await speak([{ command: ['hi', 'hello', 'hey'], callback }], 'hey')
    expect(callback).toHaveBeenCalledTimes(1)
  })

  it('ignores interim results unless matchInterim is set', async () => {
    const callback = vi.fn()
    await speak([{ command: 'hello world', callback }], 'hello world', {
      interim: true,
    })
    expect(callback).not.toHaveBeenCalled()
  })

  it('matches interim results when matchInterim is set', async () => {
    const callback = vi.fn()
    await speak(
      [{ command: 'hello world', callback, matchInterim: true }],
      'hello world',
      { interim: true },
    )
    expect(callback).toHaveBeenCalledTimes(1)
  })

  it('does not fire when nothing matches', async () => {
    const callback = vi.fn()
    await speak([{ command: 'hello world', callback }], 'goodbye world')
    expect(callback).not.toHaveBeenCalled()
  })

  it('fuzzy-matches above the threshold with similarity metadata', async () => {
    const callback = vi.fn()
    await speak(
      [
        {
          command: 'hello world',
          callback,
          isFuzzyMatch: true,
          fuzzyMatchingThreshold: 0.6,
        },
      ],
      'hello word',
    )

    expect(callback).toHaveBeenCalledTimes(1)
    const [commandWithoutSpecials, input, howSimilar] = callback.mock.calls[0] ?? []
    expect(commandWithoutSpecials).toBe('hello world')
    expect(input).toBe('hello word')
    expect(howSimilar).toBeGreaterThan(0.6)
  })

  it('does not fuzzy-match below the threshold', async () => {
    const callback = vi.fn()
    await speak(
      [
        {
          command: 'hello world',
          callback,
          isFuzzyMatch: true,
          fuzzyMatchingThreshold: 0.9,
        },
      ],
      'completely different',
    )
    expect(callback).not.toHaveBeenCalled()
  })

  it('fires once for the best subcommand when bestMatchOnly is set', async () => {
    const callback = vi.fn()
    await speak(
      [
        {
          command: ['I would like to order', 'I want to order'],
          callback,
          isFuzzyMatch: true,
          fuzzyMatchingThreshold: 0.2,
          bestMatchOnly: true,
        },
      ],
      'I want to order',
    )

    expect(callback).toHaveBeenCalledTimes(1)
    expect(callback.mock.calls[0]?.[0]).toBe('I want to order')
  })

  it('fires for every fuzzy subcommand without bestMatchOnly', async () => {
    const callback = vi.fn()
    await speak(
      [
        {
          command: ['I would like to order', 'I want to order'],
          callback,
          isFuzzyMatch: true,
          fuzzyMatchingThreshold: 0.2,
        },
      ],
      'I want to order',
    )
    expect(callback).toHaveBeenCalledTimes(2)
  })

  it('runs every matching command in the list', async () => {
    const first = vi.fn()
    const second = vi.fn()
    await speak(
      [
        { command: 'reset *', callback: first },
        { command: /reset (.*)/i, callback: second },
      ],
      'reset everything',
    )

    expect(first).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('picks up commands redefined between renders', async () => {
    installNativeRecognition()
    const first = vi.fn()
    const second = vi.fn()
    const { rerender } = renderHook(
      ({ callback }: { callback: () => void }) =>
        useSpeechRecognition({ commands: [{ command: 'go', callback }] }),
      { initialProps: { callback: first } },
    )

    await act(async () => {
      await SpeechRecognition.startListening()
    })
    rerender({ callback: second })
    act(() => {
      MockSpeechRecognition.latest().sayFinal('go')
    })

    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('exposes a working resetTranscript in the callback context', async () => {
    installNativeRecognition()
    let contextReset: (() => void) | undefined
    const { result } = renderHook(() =>
      useSpeechRecognition({
        commands: [
          {
            command: 'clear',
            callback: ((context: { resetTranscript: () => void }) => {
              contextReset = context.resetTranscript
            }) as never,
          },
        ],
      }),
    )

    await act(async () => {
      await SpeechRecognition.startListening()
    })
    act(() => {
      MockSpeechRecognition.latest().sayFinal('clear')
    })
    expect(result.current.transcript).toBe('clear')

    await act(async () => {
      contextReset?.()
    })
    expect(result.current.transcript).toBe('')
  })
})
