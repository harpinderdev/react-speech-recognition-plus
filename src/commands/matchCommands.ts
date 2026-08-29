import type { Command, CommandCallbackContext } from '../types/index.js'

/*
 * The command-matching code is a modified version of Backbone.Router by Jeremy
 * Ashkenas (MIT), as used by react-speech-recognition. The matching semantics
 * are kept byte-for-byte compatible so existing command sets behave identically.
 */
const optionalParam = /\s*\((.*?)\)\s*/g
const optionalRegex = /(\(\?:[^)]+\))\?/g
const namedParam = /(\(\?)?:\w+/g
const splatParam = /\*/g
const escapeRegExp = /[-{}[\]+?.,\\^$|#]/g

export const commandToRegExp = (command: string | RegExp): RegExp => {
  if (command instanceof RegExp) return new RegExp(command.source, 'i')
  const pattern = command
    .replace(escapeRegExp, '\\$&')
    .replace(optionalParam, '(?:$1)?')
    .replace(namedParam, (match: string, optional: string | undefined) =>
      optional ? match : '([^\\s]+)',
    )
    .replace(splatParam, '(.*?)')
    .replace(optionalRegex, '\\s*$1?\\s*')
  return new RegExp(`^${pattern}$`, 'i')
}

/**
 * Sørensen–Dice coefficient over character bigrams.
 * Ported from https://github.com/aceakash/string-similarity (ISC).
 */
export const compareTwoStringsUsingDiceCoefficient = (
  a: string,
  b: string,
): number => {
  const first = a.replace(/\s+/g, '').toLowerCase()
  const second = b.replace(/\s+/g, '').toLowerCase()

  if (!first.length && !second.length) return 1
  if (!first.length || !second.length) return 0
  if (first === second) return 1
  if (first.length === 1 && second.length === 1) return 0
  if (first.length < 2 || second.length < 2) return 0

  const firstBigrams = new Map<string, number>()
  for (let i = 0; i < first.length - 1; i++) {
    const bigram = first.substring(i, i + 2)
    firstBigrams.set(bigram, (firstBigrams.get(bigram) ?? 0) + 1)
  }

  let intersectionSize = 0
  for (let i = 0; i < second.length - 1; i++) {
    const bigram = second.substring(i, i + 2)
    const count = firstBigrams.get(bigram) ?? 0
    if (count > 0) {
      firstBigrams.set(bigram, count - 1)
      intersectionSize++
    }
  }

  return (2.0 * intersectionSize) / (first.length + second.length - 2)
}

interface ExactMatch {
  isFuzzyMatch: false
  command: string | RegExp
  parameters: string[]
}

interface FuzzyMatch {
  isFuzzyMatch: true
  command: string | RegExp
  commandWithoutSpecials: string
  howSimilar: number
}

type MatchResult = ExactMatch | FuzzyMatch

export const testMatch = (
  command: string | RegExp,
  input: string,
): ExactMatch | null => {
  const result = commandToRegExp(command).exec(input)
  if (!result) return null
  return {
    isFuzzyMatch: false,
    command,
    parameters: result.slice(1).map((parameter) => parameter ?? ''),
  }
}

export const testFuzzyMatch = (
  command: string | RegExp,
  input: string,
  fuzzyMatchingThreshold: number,
): FuzzyMatch | null => {
  const commandToString = typeof command === 'object' ? command.toString() : command
  const commandWithoutSpecials = commandToString
    .replace(/[&/\\#,+()!$~%.'":*?<>{}]/g, '')
    .replace(/ {2,}/g, ' ')
    .trim()
  const howSimilar = compareTwoStringsUsingDiceCoefficient(
    commandWithoutSpecials,
    input,
  )
  if (howSimilar >= fuzzyMatchingThreshold) {
    return { isFuzzyMatch: true, command, commandWithoutSpecials, howSimilar }
  }
  return null
}

/**
 * Runs every command against the latest transcript and invokes callbacks.
 *
 * Callback arity is part of the public contract:
 *  - exact/wildcard/regex → `(...captureGroups, context)`
 *  - fuzzy                → `(commandWithoutSpecials, input, howSimilar, context)`
 */
export const matchCommands = (
  commands: readonly Command[],
  newInterimTranscript: string,
  newFinalTranscript: string,
  resetTranscript: () => void,
): void => {
  for (const {
    command,
    callback,
    matchInterim = false,
    isFuzzyMatch = false,
    fuzzyMatchingThreshold = 0.8,
    bestMatchOnly = false,
  } of commands) {
    const input =
      !newFinalTranscript && matchInterim
        ? newInterimTranscript.trim()
        : newFinalTranscript.trim()
    const subcommands = Array.isArray(command) ? command : [command]
    const results = subcommands
      .map((subcommand) =>
        isFuzzyMatch
          ? testFuzzyMatch(subcommand, input, fuzzyMatchingThreshold)
          : testMatch(subcommand, input),
      )
      .filter((result): result is MatchResult => result !== null)

    const invoke = callback as (...args: unknown[]) => void
    const context = (matched: string | RegExp): CommandCallbackContext => ({
      command: matched,
      resetTranscript,
    })

    if (isFuzzyMatch && bestMatchOnly && results.length >= 2) {
      const fuzzyResults = results.filter(
        (result): result is FuzzyMatch => result.isFuzzyMatch,
      )
      fuzzyResults.sort((a, b) => b.howSimilar - a.howSimilar)
      const best = fuzzyResults[0]
      if (best) {
        invoke(
          best.commandWithoutSpecials,
          input,
          best.howSimilar,
          context(best.command),
        )
      }
      continue
    }

    for (const result of results) {
      if (result.isFuzzyMatch) {
        invoke(
          result.commandWithoutSpecials,
          input,
          result.howSimilar,
          context(result.command),
        )
      } else {
        invoke(...result.parameters, context(result.command))
      }
    }
  }
}
