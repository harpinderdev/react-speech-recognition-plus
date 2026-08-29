/** Joins transcript fragments the way react-speech-recognition does. */
export const concatTranscripts = (...transcriptParts: string[]): string =>
  transcriptParts
    .map((t) => t.trim())
    .join(' ')
    .trim()
