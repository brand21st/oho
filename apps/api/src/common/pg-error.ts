/** Drizzle wraps the driver's error, which has the Postgres code. */
export function pgError(error: unknown): { code?: string; constraint?: string } {
  const outer = error as { code?: string; cause?: { code?: string; constraint_name?: string } }
  return { code: outer?.cause?.code ?? outer?.code, constraint: outer?.cause?.constraint_name }
}
