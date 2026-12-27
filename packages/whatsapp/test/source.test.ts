import { readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

it('does not depend on Supabase, Next.js or environment variables', () => {
  const folder = new URL('../src/', import.meta.url)
  const files = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((f) =>
    f.endsWith('.ts'),
  )
  expect(files.length).toBeGreaterThan(5)
  for (const file of files) {
    const source = readFileSync(new URL(file.replaceAll('\\', '/'), folder), 'utf8')
    expect(source, file).not.toMatch(/['"]@supabase|['"]next(\/|['"])|process\.env|['"]@\//)
  }
})
