import { ApiError } from './api'
import { AuthError } from './auth/types'
import { fill, text } from './text'

/** Problems by field name. An empty name holds the one that belongs to the whole form. */
export type Problems = Record<string, string>

/** Something wrong with what was typed, found before sending it. */
export class FieldProblem extends Error {
  constructor(
    readonly field: string,
    message: string,
  ) {
    super(message)
  }
}

/** One plain sentence about what went wrong. */
export function messageOf(error: unknown): string {
  if (error instanceof AuthError) return text.auth[error.problem]
  if (!(error instanceof ApiError)) return text.problem.INTERNAL
  const { references } = (error.details ?? {}) as { references?: string[] }
  if (error.code === 'UNIT_IN_USE' && references) {
    return fill(text.rooms.inUse, { list: references.join(', ') })
  }
  const known = text.problem[error.code as keyof typeof text.problem]
  return known ?? error.message
}

/** `hasField` says which names the form has. A problem inside a list goes to the list's field. */
export function problemsOf(error: unknown, hasField: (name: string) => boolean): Problems {
  if (error instanceof FieldProblem) return { [error.field]: error.message }
  if (!(error instanceof ApiError) || error.code !== 'VALIDATION_FAILED') {
    return { '': messageOf(error) }
  }
  const problems: Problems = {}
  for (const { field, message } of (error.details ?? []) as { field: string; message: string }[]) {
    let name = field
    while (name && !hasField(name)) name = name.slice(0, Math.max(0, name.lastIndexOf('.')))
    problems[name] ??= message
  }
  return Object.keys(problems).length > 0 ? problems : { '': error.message }
}
