const rupees = (digits: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
const whole = rupees(0)
const exact = rupees(2)

export const formatPaise = (paise: number) => (paise % 100 ? exact : whole).format(paise / 100)

/** What a price field shows for a saved price. */
export const priceText = (paise: number | null | undefined) =>
  paise ? formatPaise(paise).slice(1) : ''

/** Reads what people type, like "₹4,100" or "4100.50". Null when it is not an amount. */
export function parseRupees(typed: string): number | null {
  const plain = typed.replace(/[₹,\s]/g, '')
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(plain)) return null
  const paise = Math.round(Number(plain) * 100)
  return paise > 0 ? paise : null
}
