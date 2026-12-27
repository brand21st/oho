'use client'

import { PROPERTY_KINDS, type PropertyKind } from '@easybook/contracts'
import type { Business, OwnerProperty } from '@easybook/contracts/console'
import { useState } from 'react'
import { NewTypes, readTypes } from '@/components/rooms/new-types'
import { RatesFields } from '@/components/rooms/rates-fields'
import { useMe } from '@/components/session'
import { Button } from '@/components/ui/button'
import { Check, controlClass, Field, Form, Group, Submit, TextField } from '@/components/ui/form'
import { ApiError, api } from '@/lib/api'
import { readRates } from '@/lib/rates'
import { STATES } from '@/lib/states'
import { text } from '@/lib/text'
import { typed } from '@/lib/values'

/** `onDone` looks up what is saved and moves to the step that is still missing. */
interface Step {
  onDone: () => Promise<unknown>
}

export function ContactStep({ business, onDone }: Step & { business?: Business }) {
  const me = useMe()
  return (
    <Form
      onSave={async (values) => {
        if (!business) {
          await api('tenants', { method: 'POST', body: { name: typed(values, 'businessName') } })
        }
        const body = { name: typed(values, 'name'), phone: typed(values, 'phone') }
        await api('me', { method: 'PATCH', body })
        await onDone()
      }}
    >
      {!business && (
        <TextField
          label={text.setup.businessName}
          name="businessName"
          hint={text.setup.businessHint}
          autoComplete="organization"
          maxLength={120}
        />
      )}
      <TextField
        label={text.setup.yourName}
        name="name"
        autoComplete="name"
        maxLength={120}
        defaultValue={me.name ?? ''}
      />
      <TextField
        label={text.setup.yourPhone}
        name="phone"
        type="tel"
        autoComplete="tel"
        maxLength={25}
        hint={text.setup.yourPhoneHint}
        defaultValue={me.phone ?? ''}
      />
      <Submit>{text.setup.next}</Submit>
    </Form>
  )
}

function ContactFields({ property }: { property?: OwnerProperty }) {
  return (
    <>
      <TextField
        label={text.setup.address}
        name="address"
        autoComplete="street-address"
        maxLength={300}
        defaultValue={property?.address ?? ''}
      />
      <TextField
        label={text.setup.pinCode}
        name="pinCode"
        inputMode="numeric"
        autoComplete="postal-code"
        pattern="[1-9][0-9]{5}"
        maxLength={6}
        title={text.setup.pinProblem}
        defaultValue={property?.pinCode ?? ''}
      />
      <TextField
        label={text.setup.hotelPhone}
        name="phoneE164"
        type="tel"
        autoComplete="off"
        maxLength={25}
        hint={text.setup.hotelPhoneHint}
        defaultValue={property?.phoneE164 ?? ''}
      />
    </>
  )
}
const contactOf = (values: FormData) => ({
  address: typed(values, 'address'),
  pinCode: typed(values, 'pinCode'),
  phoneE164: typed(values, 'phoneE164'),
})

export function PropertyStep({
  save,
}: {
  save: (body: Record<string, string> & { kind: PropertyKind }) => Promise<unknown>
}) {
  return (
    <Form
      onSave={(values) =>
        save({
          name: typed(values, 'name'),
          kind: typed(values, 'kind') as PropertyKind,
          city: typed(values, 'city'),
          state: typed(values, 'state'),
          ...contactOf(values),
        })
      }
    >
      <TextField label={text.setup.propertyName} name="name" maxLength={120} autoComplete="off" />
      <Group legend={text.setup.kind}>
        <div className="grid grid-cols-3 gap-2">
          {PROPERTY_KINDS.map((kind) => (
            <label
              key={kind}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-line bg-white px-3 has-checked:border-ink has-checked:bg-wash max-sm:col-span-3"
            >
              <input type="radio" name="kind" value={kind} defaultChecked={kind === 'hotel'} />
              {text.setup.kinds[kind]}
            </label>
          ))}
        </div>
      </Group>
      <TextField label={text.setup.city} name="city" autoComplete="address-level2" maxLength={60} />
      <Field label={text.setup.state} name="state">
        {(control) => (
          <select {...control} required defaultValue="" className={controlClass}>
            <option value="" disabled>
              {text.setup.chooseState}
            </option>
            {STATES.map((state) => (
              <option key={state}>{state}</option>
            ))}
          </select>
        )}
      </Field>
      <ContactFields />
      <Submit>{text.setup.next}</Submit>
    </Form>
  )
}

interface PropertyStepProps extends Step {
  businessId: string
  property: OwnerProperty
}

export function PropertyContactStep({ businessId, property, onDone }: PropertyStepProps) {
  return (
    <Form
      onSave={async (values) => {
        const body = contactOf(values)
        await api(`properties/${property.id}`, { method: 'PATCH', body, businessId })
        await onDone()
      }}
    >
      <ContactFields property={property} />
      <Submit>{text.setup.next}</Submit>
    </Form>
  )
}

export function RoomsStep({ businessId, property, onDone }: PropertyStepProps) {
  // The rooms can be there already when an answer was lost on the way.
  const [exist, setExist] = useState(false)
  const isHome = property.kind === 'homestay'
  return (
    <Form
      onSave={async (values) => {
        const body = {
          roomTypes: readTypes(values),
          wholeHome: values.has('whole') ? text.setup.wholeName : undefined,
        }
        const path = `properties/${property.id}/room-types`
        try {
          await api(path, { method: 'POST', body, businessId })
        } catch (error) {
          setExist(error instanceof ApiError && error.code === 'VALIDATION_FAILED')
          throw error
        }
        await onDone()
      }}
    >
      <p className="text-leaf">{text.setup.roomsBody}</p>
      <NewTypes several count={isHome ? 1 : 5} />
      {isHome && <Check name="whole" label={text.setup.whole} hint={text.setup.wholeHint} />}
      <Submit>{text.setup.createRooms}</Submit>
      {exist && <Button onClick={onDone}>{text.setup.next}</Button>}
    </Form>
  )
}

export function PricesStep({ businessId, property, onDone }: PropertyStepProps) {
  const active = property.listings.filter((listing) => listing.active)
  const types = active.length > 0 ? active : property.listings
  return (
    <Form
      onSave={async (values) => {
        for (const [i, { id, rates }] of types.entries()) {
          const body = readRates(values, `${i}.`, rates)
          try {
            await api(`listings/${id}/rates`, { method: 'PUT', body, businessId })
          } catch (error) {
            throw atType(error, i)
          }
        }
        await onDone()
      }}
    >
      <p className="text-leaf">{text.rates.note}</p>
      {types.map(({ id, name, rates }, i) => (
        <section
          key={id}
          aria-label={name}
          className="grid gap-4 rounded-xl border border-mist bg-white p-4"
        >
          <h2 className="text-xl font-bold break-words">{name}</h2>
          <RatesFields prefix={`${i}.`} rates={rates} />
        </section>
      ))}
      <Submit>{text.setup.finish}</Submit>
    </Form>
  )
}

/** Puts the problems at the fields of the room type they are about. */
function atType(error: unknown, index: number) {
  if (!(error instanceof ApiError) || error.code !== 'VALIDATION_FAILED') return error
  const details = ((error.details ?? []) as { field: string; message: string }[]).map((item) => ({
    ...item,
    field: `${index}.${item.field}`,
  }))
  return new ApiError(error.status, error.code, error.message, details)
}
