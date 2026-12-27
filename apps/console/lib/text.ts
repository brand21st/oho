import messages from '@/messages/en.json'

export const text = messages

/** Fills `{name}` places in a message. */
export function fill(message: string, values: Record<string, string | number>): string {
  return message.replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole))
}
export const count = (n: number, one: string, many: string) => (n === 1 ? one : fill(many, { n }))
