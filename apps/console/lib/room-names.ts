/** Counts on from the first name: 101, 102 or Garden 1, Garden 2. */
export function roomNames(first: string, count: number): string[] {
  const name = first.trim()
  const [, start = '', digits] = /^(.*?)(\d{1,9})$/.exec(name) ?? []
  return Array.from({ length: count }, (_, i) => {
    if (digits) return start + String(Number(digits) + i).padStart(digits.length, '0')
    return count === 1 ? name : `${name} ${i + 1}`
  })
}

export const splitNames = (list: string) =>
  list
    .split(/[,\n]/)
    .map((name) => name.trim())
    .filter(Boolean)
