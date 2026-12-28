'use client'

import type { OwnerProperty, OwnerUnit } from '@easybook/contracts/console'
import { useQueryClient } from '@tanstack/react-query'
import { useRef } from 'react'
import { Check, Form, Group, Submit, TextField } from '@/components/ui/form'
import { FieldProblem } from '@/lib/problems'
import { useProperty } from '@/lib/property'
import { text } from '@/lib/text'
import { typed } from '@/lib/values'

export function RoomForm({
  room,
  property,
  onDone,
}: {
  room?: OwnerUnit
  property: OwnerProperty
  onDone: () => Promise<unknown>
}) {
  const { send } = useProperty()
  const queries = useQueryClient()
  // A new room that was made stays made when a later part fails, so trying again goes on from there.
  const id = useRef(room?.id)
  return (
    <Form
      onSave={async (values) => {
        const name = typed(values, 'name')
        const wanted = values.getAll('types')
        const changes = property.listings.flatMap((listing) => {
          const isIn = room ? listing.unitIds.includes(room.id) : false
          if (isIn === wanted.includes(listing.id)) return []
          return [{ listing, isIn }]
        })
        if (changes.some(({ listing, isIn }) => isIn && listing.unitIds.length === 1)) {
          throw new FieldProblem('types', text.rooms.lastRoom)
        }
        try {
          if (!id.current) {
            const path = `properties/${property.id}/units`
            const made = await send<{ id: string }>(path, { method: 'POST', body: { name } })
            id.current = made.id
          } else {
            const body = room ? { name, active: values.has('active') } : { name }
            await send(`units/${id.current}`, { method: 'PATCH', body })
          }
          for (const { listing, isIn } of changes) {
            const unitIds = isIn
              ? listing.unitIds.filter((unitId) => unitId !== id.current)
              : [...new Set([...listing.unitIds, id.current])]
            await send(`listings/${listing.id}`, { method: 'PATCH', body: { unitIds } })
          }
        } catch (error) {
          // Part of it may be saved, so show the page as it is now.
          queries.invalidateQueries({ queryKey: ['property', property.id] })
          throw error
        }
        await onDone()
      }}
    >
      <TextField
        label={text.rooms.roomName}
        name="name"
        maxLength={60}
        autoComplete="off"
        defaultValue={room?.name}
      />
      <Group legend={text.rooms.roomTypes} name="types">
        {property.listings.map((listing) => (
          <Check
            key={listing.id}
            name="types"
            value={listing.id}
            label={listing.name}
            defaultChecked={room ? listing.unitIds.includes(room.id) : false}
          />
        ))}
      </Group>
      {room && <Check name="active" label={text.rooms.roomOn} defaultChecked={room.active} />}
      <Submit>{text.common.save}</Submit>
    </Form>
  )
}
