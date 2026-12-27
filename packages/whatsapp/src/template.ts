import { WhatsAppError } from './errors.js'

type MediaType = 'image' | 'video' | 'document'
interface MediaLink {
  link: string
  filename?: string
}

export type MetaSendParameter =
  | { type: 'text'; text: string; parameter_name?: string }
  | { type: 'image'; image: MediaLink }
  | { type: 'video'; video: MediaLink }
  | { type: 'document'; document: MediaLink }
  | { type: 'coupon_code'; coupon_code: string }

export type MetaSendComponent =
  | { type: 'header' | 'body'; parameters: MetaSendParameter[] }
  | {
      type: 'button'
      sub_type: 'url' | 'copy_code'
      index: string
      parameters: MetaSendParameter[]
    }

// A template as approved by Meta. Variables are {{1}}, {{2}} or {{name}}, never mixed.
export interface TemplateShape {
  body: string
  header?: { type: 'text'; text: string } | { type: MediaType }
  buttons?: (
    | { type: 'url'; url: string }
    | { type: 'copy_code' | 'quick_reply' | 'phone_number' }
  )[]
}

export interface TemplateValues {
  // In number order for {{1}}, {{2}}; in alphabetical order for named variables.
  body?: string[]
  headerText?: string
  headerMedia?: MediaLink
  // By the button's position in the template, starting at 0.
  buttons?: Record<number, string>
}

const isNumber = (key: string) => /^\d+$/.test(key)

function variablesIn(text: string): string[] {
  const keys = new Set(Array.from(text.matchAll(/\{\{(\w+)\}\}/g), (match) => match[1] ?? ''))
  return [...keys].sort((a, b) =>
    isNumber(a) && isNumber(b) ? Number(a) - Number(b) : a < b ? -1 : 1,
  )
}

// Meta refuses values with line breaks, tabs or several spaces in a row.
function textParameters(where: string, template: string, values: string[]): MetaSendParameter[] {
  const keys = variablesIn(template)
  if (values.length !== keys.length) {
    throw new WhatsAppError(
      'TEMPLATE_VALUES',
      `Template ${where} needs ${keys.length} values but got ${values.length}`,
    )
  }
  return keys.map((key, i) => {
    const text = values[i]?.replace(/\s+/g, ' ').trim()
    if (!text) {
      throw new WhatsAppError('TEMPLATE_VALUES', `Template ${where} value {{${key}}} is empty`)
    }
    return isNumber(key) ? { type: 'text', text } : { type: 'text', parameter_name: key, text }
  })
}

function headerParameters(
  header: TemplateShape['header'],
  values: TemplateValues,
): MetaSendParameter[] {
  if (!header) return []
  if (header.type === 'text') {
    const given = values.headerText === undefined ? [] : [values.headerText]
    return textParameters('header', header.text, given)
  }
  const media = values.headerMedia
  if (!media) throw new WhatsAppError('TEMPLATE_VALUES', `Template needs its ${header.type}`)
  switch (header.type) {
    case 'image':
      return [{ type: 'image', image: media }]
    case 'video':
      return [{ type: 'video', video: media }]
    case 'document':
      return [{ type: 'document', document: media }]
  }
}

function buttonComponents(template: TemplateShape, values: TemplateValues): MetaSendComponent[] {
  return (template.buttons ?? []).flatMap((button, i): MetaSendComponent[] => {
    const value = values.buttons?.[i]
    const given = value === undefined ? [] : [value]
    const where = `button ${i + 1}`
    if (button.type === 'url') {
      const parameters = textParameters(where, button.url, given)
      return parameters.length
        ? [{ type: 'button', sub_type: 'url', index: String(i), parameters }]
        : []
    }
    if (button.type !== 'copy_code') return []
    if (!value?.trim()) throw new WhatsAppError('TEMPLATE_VALUES', `Template ${where} needs a code`)
    return [
      {
        type: 'button',
        sub_type: 'copy_code',
        index: String(i),
        parameters: [{ type: 'coupon_code', coupon_code: value.trim() }],
      },
    ]
  })
}

// Fills an approved template. Throws if a value is missing, which Meta would refuse without saying
// which one. Empty when the template has nothing to fill.
export function buildSendComponents(
  template: TemplateShape,
  values: TemplateValues = {},
): MetaSendComponent[] {
  const header = headerParameters(template.header, values)
  const body = textParameters('body', template.body, values.body ?? [])
  return [
    ...(header.length ? [{ type: 'header' as const, parameters: header }] : []),
    ...(body.length ? [{ type: 'body' as const, parameters: body }] : []),
    ...buttonComponents(template, values),
  ]
}
