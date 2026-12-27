import { z } from 'zod'

/** Indian numbers may be typed without the country code. Always leaves as +919876543210. */
export const phoneSchema = z
  .string()
  .max(25)
  .transform((value) => value.replace(/[\s()-]/g, ''))
  .transform((value) => (/^0?[6-9]\d{9}$/.test(value) ? `+91${value.slice(-10)}` : value))
  .pipe(z.string().regex(/^\+[1-9]\d{7,14}$/, 'Must be a phone number with country code'))
