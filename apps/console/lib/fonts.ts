import localFont from 'next/font/local'

const display = localFont({
  src: '../node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2',
  variable: '--face-display',
  weight: '200 800',
})
const body = localFont({
  src: '../node_modules/@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2',
  variable: '--face-body',
  weight: '400 700',
})
/** The Latin file has no rupee sign, so this one supplies that single character. */
const rupee = localFont({
  src: '../node_modules/@fontsource-variable/instrument-sans/files/instrument-sans-latin-ext-wght-normal.woff2',
  variable: '--face-rupee',
  weight: '400 700',
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: 'unicode-range', value: 'U+20B9' }],
})
export const fontVariables = `${display.variable} ${body.variable} ${rupee.variable}`
