export function isE164(value: string): boolean {
  return /^\+[1-9]\d{7,14}$/.test(value)
}

// Spaces, brackets, dots and dashes, plus the invisible marks that come along when a number is
// copied from a phone's contact list.
const SEPARATORS = /[\s().\-\u2010-\u2015\u200b-\u200f\u202a-\u202e\u2060-\u2069]/g

// Reads a number as a person types it and returns it as +919847012345, or null. A number without
// a country code is taken as an Indian mobile number; any other needs its "+" and country code,
// because "4155551212" could belong to several countries.
export function parsePhone(input: string): string | null {
  // "+44 (0)7911": the zero is only for calls inside the country.
  const compact = input
    .replace(/^(\s*(?:\+|00).*?)\(0\)/, '$1')
    .replace(SEPARATORS, '')
    .replace(/^00/, '+')
  if (/^(?:0|91)?[6-9]\d{9}$/.test(compact)) return `+91${compact.slice(-10)}`
  const indian = /^\+910?(\d*)$/.exec(compact)
  if (indian) return /^[1-9]\d{9}$/.test(indian[1] ?? '') ? `+91${indian[1]}` : null
  return isE164(compact) ? compact : null
}
