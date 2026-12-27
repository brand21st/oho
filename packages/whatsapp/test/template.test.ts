import { describe, expect, it } from 'vitest'
import { buildSendComponents } from '../src/index.js'

describe('buildSendComponents', () => {
  it('returns nothing for a template without variables', () => {
    expect(
      buildSendComponents({
        body: 'Thank you.',
        header: { type: 'text', text: 'Hello' },
        buttons: [
          { type: 'url', url: 'https://x.test' },
          { type: 'quick_reply' },
          { type: 'phone_number' },
        ],
      }),
    ).toEqual([])
  })

  it('fills the body in number order, not order of appearance', () => {
    expect(
      buildSendComponents(
        { body: '{{2}} for {{1}}, {{1}}. {{10}}' },
        { body: ['Anu', 'Room', 'Ten'] },
      ),
    ).toEqual([
      {
        type: 'body',
        parameters: [
          { type: 'text', text: 'Anu' },
          { type: 'text', text: 'Room' },
          { type: 'text', text: 'Ten' },
        ],
      },
    ])
  })

  it('fills named variables in name order', () => {
    expect(
      buildSendComponents({ body: 'Hi {{name}} on {{date}}' }, { body: ['Monday', 'Sam'] }),
    ).toEqual([
      {
        type: 'body',
        parameters: [
          { type: 'text', parameter_name: 'date', text: 'Monday' },
          { type: 'text', parameter_name: 'name', text: 'Sam' },
        ],
      },
    ])
  })

  it('removes line breaks and repeated spaces, which Meta refuses', () => {
    expect(buildSendComponents({ body: '{{1}}' }, { body: [' Sea\n\tView     Resort '] })).toEqual([
      { type: 'body', parameters: [{ type: 'text', text: 'Sea View Resort' }] },
    ])
  })

  it('fills headers and buttons, keeping each button position', () => {
    expect(
      buildSendComponents(
        {
          body: 'Hi {{1}}',
          header: { type: 'document' },
          buttons: [
            { type: 'quick_reply' },
            { type: 'url', url: 'https://x.test/{{1}}' },
            { type: 'copy_code' },
          ],
        },
        {
          body: ['Anu'],
          headerMedia: { link: 'https://x.test/bill.pdf', filename: 'bill.pdf' },
          buttons: { 1: 'abc', 2: '123456' },
        },
      ),
    ).toEqual([
      {
        type: 'header',
        parameters: [
          { type: 'document', document: { link: 'https://x.test/bill.pdf', filename: 'bill.pdf' } },
        ],
      },
      { type: 'body', parameters: [{ type: 'text', text: 'Anu' }] },
      { type: 'button', sub_type: 'url', index: '1', parameters: [{ type: 'text', text: 'abc' }] },
      {
        type: 'button',
        sub_type: 'copy_code',
        index: '2',
        parameters: [{ type: 'coupon_code', coupon_code: '123456' }],
      },
    ])
    expect(
      buildSendComponents(
        { body: 'x', header: { type: 'text', text: 'Hi {{1}}' } },
        { headerText: 'Anu' },
      ),
    ).toEqual([{ type: 'header', parameters: [{ type: 'text', text: 'Anu' }] }])
  })

  it.each([
    [{ body: '{{1}} {{2}}' }, { body: ['one'] }],
    [{ body: '{{1}}' }, { body: ['one', 'two'] }],
    [{ body: '{{1}}' }, { body: [' '] }],
    [{ body: 'x', header: { type: 'text' as const, text: '{{1}}' } }, {}],
    [{ body: 'x', header: { type: 'image' as const } }, {}],
    [{ body: 'x', buttons: [{ type: 'url' as const, url: 'https://x.test/{{1}}' }] }, {}],
    [{ body: 'x', buttons: [{ type: 'copy_code' as const }] }, {}],
  ])('refuses missing or extra values: %j', (template, values) => {
    expect(() => buildSendComponents(template, values)).toThrow(
      expect.objectContaining({ code: 'TEMPLATE_VALUES' }),
    )
  })
})
