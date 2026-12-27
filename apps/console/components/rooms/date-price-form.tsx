'use client'

import type { OwnerListing } from '@easybook/contracts/console'
import { daysBetween, indiaToday } from '@easybook/domain'
import { useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { Check, Form, Group, MoneyField, Submit, TextField } from '@/components/ui/form'
import { nightsOn } from '@/lib/date-prices'
import { parseRupees } from '@/lib/money'
import { FieldProblem } from '@/lib/problems'
import { useProperty } from '@/lib/property'
import { WEEKDAYS } from '@/lib/rates'
import { text } from '@/lib/text'
import { typed } from '@/lib/values'

const MAX_NIGHTS = 366

export function DatePriceForm({
  listing,
  onDone,
}: {
  listing: OwnerListing
  onDone: () => Promise<unknown>
}) {
  const { send } = useProperty()
  const today = indiaToday(new Date())
  const night = useSearchParams().get('night') ?? undefined
  const [isSpecial, setIsSpecial] = useState(true)
  return (
    <Form
      onSave={async (values) => {
        const from = typed(values, 'from')
        const to = typed(values, 'to')
        if (from < today) throw new FieldProblem('from', text.dates.past)
        if (to < from) throw new FieldProblem('to', text.dates.order)
        if (daysBetween(from, to) >= MAX_NIGHTS) throw new FieldProblem('to', text.dates.long)
        const nights = nightsOn(from, to, values.getAll('days').map(Number))
        if (nights.length === 0) throw new FieldProblem('days', text.dates.noDays)
        const amountPaise = isSpecial ? parseRupees(typed(values, 'price')) : null
        const overrides = nights.map((item) => ({ night: item, amountPaise }))
        const path = `listings/${listing.id}/rate-overrides`
        await send(path, { method: 'PUT', body: { overrides } })
        await onDone()
      }}
    >
      <p className="font-semibold break-words">{listing.name}</p>
      <div className="grid grid-cols-2 items-start gap-4 max-[22rem]:grid-cols-1">
        <TextField label={text.dates.from} name="from" type="date" defaultValue={night} />
        <TextField label={text.dates.to} name="to" type="date" defaultValue={night} />
      </div>
      <Group legend={text.dates.days} name="days">
        <div className="grid grid-cols-2">
          {WEEKDAYS.map((day, i) => (
            <Check key={day} name="days" value={i} label={day} defaultChecked />
          ))}
        </div>
      </Group>
      <Group legend={text.dates.mode}>
        <Check
          type="radio"
          name="mode"
          label={text.dates.special_mode}
          checked={isSpecial}
          onChange={() => setIsSpecial(true)}
        />
        <Check
          type="radio"
          name="mode"
          label={text.dates.normal_mode}
          checked={!isSpecial}
          onChange={() => setIsSpecial(false)}
        />
      </Group>
      {isSpecial && <MoneyField label={text.dates.price} name="price" hint={text.rates.note} />}
      <Submit>{text.common.save}</Submit>
    </Form>
  )
}
