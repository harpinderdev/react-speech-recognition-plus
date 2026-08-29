import { expect, test, type Page } from '@playwright/test'

/**
 * Cross-browser integration tests.
 *
 * These assert *consistency between what the browser reports and what the
 * package reports*, rather than hard-coding per-browser expectations. A browser
 * without `getUserMedia`, or without Web Speech, is a supported configuration —
 * the tests skip the parts that cannot apply and still check the rest.
 *
 * Playwright's WebKit is not Safari and is definitely not iOS Safari; see
 * docs/browser-compatibility.md. Real-device verification uses
 * examples/verification-page.
 */

interface HarnessFeatures {
  speechRecognition: boolean
  mediaDevices: boolean
  getUserMedia: boolean
  getSupportedConstraints: boolean
  secureContext: boolean
}

const features = (page: Page): Promise<HarnessFeatures> =>
  page.evaluate(() => window.__harness.features() as unknown as HarnessFeatures)

const capabilities = (page: Page) =>
  page.evaluate(() => window.__harness.SpeechRecognition.getAudioCapabilities())

test.beforeEach(async ({ page }) => {
  await page.goto('/harness.html')
  await page.waitForFunction(() => Boolean(window.__harness))
})

test('renders and exposes the package on the page', async ({ page }) => {
  await expect(page.getByTestId('listening')).toHaveText('false')
  await expect(page.getByTestId('transcript')).toHaveText('')
})

test('browserSupportsSpeechRecognition matches the actual global', async ({
  page,
}) => {
  const { speechRecognition } = await features(page)
  await expect(page.getByTestId('supported')).toHaveText(String(speechRecognition))
})

test('audio capabilities match getSupportedConstraints exactly', async ({ page }) => {
  const { getSupportedConstraints } = await features(page)
  const reported = await capabilities(page)

  if (!getSupportedConstraints) {
    expect(reported).toEqual({
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    })
    return
  }

  const native = await page.evaluate(() => {
    const supported = navigator.mediaDevices.getSupportedConstraints() as Record<
      string,
      unknown
    >
    return {
      echoCancellation: supported.echoCancellation === true,
      noiseSuppression: supported.noiseSuppression === true,
      autoGainControl: supported.autoGainControl === true,
    }
  })
  expect(reported).toEqual(native)
})

test('diagnose() does not prompt for the microphone', async ({ page }) => {
  const report = await page.evaluate(async () => {
    let promptCount = 0
    const original = navigator.mediaDevices?.getUserMedia
    if (navigator.mediaDevices && original) {
      navigator.mediaDevices.getUserMedia = ((constraints: MediaStreamConstraints) => {
        promptCount += 1
        return original.call(navigator.mediaDevices, constraints)
      }) as typeof original
    }
    const result = await window.__harness.SpeechRecognition.diagnose()
    if (navigator.mediaDevices && original) {
      navigator.mediaDevices.getUserMedia = original
    }
    return { result, promptCount }
  })

  expect(report.promptCount).toBe(0)
  expect(report.result.recognition.controlledAudioInput).toBe(false)
  expect(typeof report.result.secureContext).toBe('boolean')
})

test('diagnose() reports the same engine the page actually has', async ({ page }) => {
  const { speechRecognition } = await features(page)
  const report = await page.evaluate(() =>
    window.__harness.SpeechRecognition.diagnose(),
  )

  expect(report.recognition.engine).toBe(speechRecognition ? 'native' : 'none')
  expect(report.browser.speechRecognition).toBe(speechRecognition)
})

test('startListening with no constraints never opens getUserMedia', async ({
  page,
}) => {
  const { speechRecognition } = await features(page)
  test.skip(!speechRecognition, 'No Web Speech API in this browser')

  const calls = await page.evaluate(async () => {
    let count = 0
    const original = navigator.mediaDevices?.getUserMedia
    if (navigator.mediaDevices && original) {
      navigator.mediaDevices.getUserMedia = ((c: MediaStreamConstraints) => {
        count += 1
        return original.call(navigator.mediaDevices, c)
      }) as typeof original
    }
    await window.__harness.start({ continuous: true })
    await window.__harness.stop()
    if (navigator.mediaDevices && original) {
      navigator.mediaDevices.getUserMedia = original
    }
    return count
  })

  expect(calls).toBe(0)
})

test('a constrained request produces a live, inspectable track', async ({ page }) => {
  const { getUserMedia, speechRecognition } = await features(page)
  test.skip(!getUserMedia, 'No getUserMedia in this browser')
  test.skip(!speechRecognition, 'No Web Speech API in this browser')

  const outcome = await page.evaluate(() =>
    window.__harness.start({
      continuous: true,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    }),
  )
  test.skip(!outcome.ok, `Microphone unavailable in this environment: ${JSON.stringify(outcome.error)}`)

  const settings = await page.evaluate(() => window.__harness.trackSettings())
  expect(settings).not.toBeNull()

  // Whatever the device negotiated, the package must report the same values.
  const active = await page.evaluate(
    () => window.__harness.SpeechRecognition.getAudioSettings() as Record<string, boolean>,
  )
  for (const key of ['echoCancellation', 'noiseSuppression', 'autoGainControl']) {
    const raw = (settings as Record<string, unknown>)[key]
    if (typeof raw === 'boolean') expect(active[key]).toBe(raw)
    else expect(key in active).toBe(false)
  }

  await page.evaluate(() => window.__harness.stop())
})

test('native recognition is never reported as verified', async ({ page }) => {
  const { getUserMedia, speechRecognition } = await features(page)
  test.skip(!getUserMedia || !speechRecognition, 'Needs both APIs')

  const outcome = await page.evaluate(() =>
    window.__harness.start({ continuous: true, echoCancellation: true }),
  )
  test.skip(!outcome.ok, 'Microphone unavailable in this environment')

  await expect(page.getByTestId('verified')).toHaveText('false')
  await page.evaluate(() => window.__harness.stop())
})

test('stopping releases every track the package opened', async ({ page }) => {
  const { getUserMedia, speechRecognition } = await features(page)
  test.skip(!getUserMedia || !speechRecognition, 'Needs both APIs')

  const outcome = await page.evaluate(() =>
    window.__harness.start({ continuous: true, echoCancellation: true }),
  )
  test.skip(!outcome.ok, 'Microphone unavailable in this environment')

  const readyState = await page.evaluate(async () => {
    const track = window.__harness.SpeechRecognition.getAudioTrack()
    await window.__harness.stop()
    return {
      after: track?.readyState ?? 'missing',
      held: window.__harness.SpeechRecognition.getAudioTrack(),
    }
  })

  expect(readyState.after).toBe('ended')
  expect(readyState.held).toBeNull()
})

test('an unsupported exact constraint fails as overconstrained', async ({ page }) => {
  const supported = await capabilities(page)
  const unsupported = (
    ['echoCancellation', 'noiseSuppression', 'autoGainControl'] as const
  ).find((name) => !supported[name])
  test.skip(
    unsupported === undefined,
    'This browser supports all three constraints, so there is nothing to overconstrain',
  )

  const outcome = await page.evaluate(
    (name) => window.__harness.start({ [name]: { exact: true } }),
    unsupported as string,
  )

  expect(outcome.ok).toBe(false)
  expect((outcome.error as { code: string }).code).toBe('overconstrained')
})

test('start/stop/start in quick succession leaves a consistent state', async ({
  page,
}) => {
  const { speechRecognition } = await features(page)
  test.skip(!speechRecognition, 'No Web Speech API in this browser')

  await page.evaluate(async () => {
    await window.__harness.start({ continuous: true })
    await window.__harness.stop()
    await window.__harness.start({ continuous: true })
    await window.__harness.abort()
  })

  await expect(page.getByTestId('listening')).toHaveText('false')
  const held = await page.evaluate(() =>
    window.__harness.SpeechRecognition.getAudioTrack(),
  )
  expect(held).toBeNull()
})
