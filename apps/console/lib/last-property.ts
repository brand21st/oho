const KEY = 'easybook.last-property'

// A browser can refuse to keep things. Then the choice is simply asked again.
export function lastProperty(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}
export function keepLastProperty(id: string) {
  try {
    localStorage.setItem(KEY, id)
  } catch {}
}
