/**
 * @vitest-environment node
 *
 * Server-side rendering: importing and rendering the package with no `window`,
 * `navigator` or `document` must be completely inert.
 */
import { describe, expect, it } from 'vitest'

describe('SSR / Next.js server execution', () => {
  it('has no window in this environment', () => {
    expect(typeof window).toBe('undefined')
  })

  it('imports without throwing', async () => {
    const module = await import('../src/index.js')
    expect(module.default).toBeTypeOf('object')
    expect(module.useSpeechRecognition).toBeTypeOf('function')
  })

  it('reports no browser support on the server', async () => {
    const { default: SpeechRecognition } = await import('../src/index.js')

    expect(SpeechRecognition.browserSupportsSpeechRecognition()).toBe(false)
    expect(SpeechRecognition.browserSupportsContinuousListening()).toBe(false)
    expect(SpeechRecognition.getRecognition()).toBeNull()
  })

  it('reports no audio capabilities on the server', async () => {
    const { default: SpeechRecognition } = await import('../src/index.js')

    expect(SpeechRecognition.getAudioCapabilities()).toEqual({
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    })
    expect(SpeechRecognition.getAudioSettings()).toEqual({})
    expect(SpeechRecognition.getAudioTrack()).toBeNull()
  })

  it('lifecycle methods are no-ops rather than crashes', async () => {
    const { default: SpeechRecognition } = await import('../src/index.js')

    await expect(
      SpeechRecognition.startListening({ continuous: true }),
    ).resolves.toBeUndefined()
    await expect(SpeechRecognition.stopListening()).resolves.toBeUndefined()
    await expect(SpeechRecognition.abortListening()).resolves.toBeUndefined()
  })

  it('diagnose() works on the server and reports nothing available', async () => {
    const { default: SpeechRecognition } = await import('../src/index.js')

    const report = await SpeechRecognition.diagnose()
    expect(report.browser.speechRecognition).toBe(false)
    expect(report.browser.getUserMedia).toBe(false)
    expect(report.secureContext).toBe(false)
    expect(report.recognition.engine).toBe('none')
  })

  it('renders a component that uses the hook to HTML', async () => {
    const { renderToString } = await import('react-dom/server')
    const { createElement } = await import('react')
    const { useSpeechRecognition } = await import('../src/index.js')

    const Component = () => {
      const { transcript, listening, browserSupportsSpeechRecognition } =
        useSpeechRecognition()
      return createElement(
        'div',
        null,
        `${String(browserSupportsSpeechRecognition)}|${String(listening)}|${transcript}`,
      )
    }

    expect(renderToString(createElement(Component))).toBe(
      '<div>false|false|</div>',
    )
  })
})
