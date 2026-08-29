import { afterEach } from 'vitest'

/**
 * Loaded for every environment, including the `node` environment used by the
 * SSR tests — so the DOM-only helpers are imported lazily.
 */
afterEach(async () => {
  if (typeof window === 'undefined') return
  const [{ cleanup }, { resetMockEnvironment }] = await Promise.all([
    import('@testing-library/react'),
    import('./helpers/mocks.js'),
  ])
  cleanup()
  resetMockEnvironment()
})
