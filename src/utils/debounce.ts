/**
 * Minimal leading-edge debounce. Replaces the original package's
 * `lodash.debounce` dependency so this package ships with zero runtime deps.
 */
export const debounceLeading = <A extends unknown[]>(
  fn: (...args: A) => void,
  wait: number,
): ((...args: A) => void) => {
  let timer: ReturnType<typeof setTimeout> | null = null
  return (...args: A): void => {
    const isLeadingCall = timer === null
    if (timer !== null) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
    }, wait)
    if (isLeadingCall) fn(...args)
  }
}
