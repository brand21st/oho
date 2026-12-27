import { pgError } from './pg-error.js'

/**
 * An error for the log. A failed query's message holds the values that were sent, such as a guest's
 * phone number, so only its code and place in the code are kept.
 */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return typeof error
  const places = (error.stack ?? '').split('\n').filter((line) => /^\s+at /.test(line))
  const { code, constraint } = pgError(error)
  const isQuery = 'query' in error || 'severity' in error || error.cause !== undefined
  const what = isQuery ? ['Query failed', code, constraint] : [error.name, code, error.message]
  return [what.filter(Boolean).join(' '), ...places].join('\n')
}
