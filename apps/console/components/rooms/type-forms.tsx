'use client'

import type { OwnerListing, OwnerUnit } from '@easybook/contracts/console'
import type { Rates } from '@easybook/contracts/schemas'
import { NewTypes, readTypes } from '@/components/rooms/new-types'
import { RatesFields } from '@/components/rooms/rates-fields'
import { Check, controlClass, Field, Form, Group, Submit, TextField } from '@/components/ui/form'
import { FieldProblem } from '@/lib/problems'
import { useProperty } from '@/lib/property'
import { readRates } from '@/lib/rates'
import { text } from '@/lib/text'
import { typed } from '@/lib/values'

export function NewTypeForm({ onDone }: { onDone: (listingId: string) => Promise<unknown> }) {
  const { property, send } = useProperty()
  return (
    <Form
      onSave={async (values) => {
        const body = { roomTypes: readTypes(values) }
        const path = `properties/${property.id}/room-types`
        const made = await send<{ listings: OwnerListing[] }>(path, { method: 'POST', body })
        await onDone(made.listings[0]?.id ?? '')
      }}
    >
      <NewTypes />
      <Submit>{text.setup.createRooms}</Submit>
    </Form>
  )
}

export function TypeForm({
  listing,
  units,
  onDone,
}: {
  listing: OwnerListing
  units: OwnerUnit[]
  onDone: () => Promise<unknown>
}) {
  const { send } = useProperty()
  return (
    <Form
      onSave={async (values) => {
        const unitIds = values.getAll('unitIds')
        if (unitIds.length === 0) throw new FieldProblem('unitIds', text.rooms.chooseRoom)
        const body = {
          name: typed(values, 'name'),
          description: typed(values, 'description'),
          active: values.has('active'),
          unitIds,
        }
        await send(`listings/${listing.id}`, { method: 'PATCH', body })
        await onDone()
      }}
    >
      <TextField
        label={text.setup.typeName}
        name="name"
        maxLength={120}
        defaultValue={listing.name}
      />
      <Field
        label={text.rooms.description}
        name="description"
        hint={text.rooms.descriptionHint}
        optional
      >
        {(control) => (
          <textarea
            {...control}
            rows={5}
            maxLength={5000}
            defaultValue={listing.description}
            className={controlClass}
          />
        )}
      </Field>
      <Group legend={text.rooms.typeRooms} name="unitIds">
        <div className="grid grid-cols-2 gap-x-4">
          {units.map((unit) => (
            <Check
              key={unit.id}
              name="unitIds"
              value={unit.id}
              label={unit.name}
              hint={unit.active ? undefined : text.rooms.roomOff}
              defaultChecked={listing.unitIds.includes(unit.id)}
            />
          ))}
        </div>
      </Group>
      <Check name="active" label={text.rooms.typeOn} defaultChecked={listing.active} />
      <Submit>{text.common.save}</Submit>
    </Form>
  )
}

export function RatesForm({
  listing,
  onDone,
}: {
  listing: OwnerListing
  onDone: () => Promise<unknown>
}) {
  const { send } = useProperty()
  return (
    <Form
      onSave={async (values) => {
        const body: Rates = readRates(values, '', listing.rates)
        await send(`listings/${listing.id}/rates`, { method: 'PUT', body })
        await onDone()
      }}
    >
      <p className="text-leaf">
        {text.rates.note} {text.rates.newOnly}
      </p>
      <RatesFields rates={listing.rates} open />
      <Submit>{text.common.save}</Submit>
    </Form>
  )
}
