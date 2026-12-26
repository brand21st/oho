import messages from '@/messages/en.json'

export const text = messages

/** Fills `{name}` places in a message. */
export function fill(message: string, values: Record<string, string | number>): string {
  return message.replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole))
}

const rupees = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})
export const formatRupees = (amount: number) => rupees.format(amount)
export const formatPaise = (paise: number) => formatRupees(paise / 100)
