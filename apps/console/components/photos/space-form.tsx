'use client'

import { type OwnerSpace, SPACE_IDEAS } from '@easybook/contracts/photos'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Confirm } from '@/components/ui/confirm'
import { Form, Group, Submit, TextField } from '@/components/ui/form'
import { useProperty } from '@/lib/property'
import { fill, text } from '@/lib/text'
import { typed } from '@/lib/values'

export function SpaceForm({
  space,
  onDone,
}: {
  space?: OwnerSpace
  onDone: () => Promise<unknown>
}) {
  const { property, send } = useProperty()
  const [name, setName] = useState(space?.name ?? '')
  const [asking, setAsking] = useState(false)
  return (
    <Form
      onSave={async (values) => {
        const body = { name: name.trim(), details: typed(values, 'details') }
        await (space
          ? send(`photo-spaces/${space.id}`, { method: 'PATCH', body })
          : send(`properties/${property.id}/photo-spaces`, { method: 'POST', body }))
        await onDone()
      }}
    >
      {!space && (
        <Group legend={text.photos.spaceIdeas}>
          <div className="mt-2 flex flex-wrap gap-2">
            {SPACE_IDEAS.map((idea) => (
              <Button
                key={idea}
                aria-pressed={name === idea}
                className="aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-white"
                onClick={() => setName(idea)}
              >
                {idea}
              </Button>
            ))}
          </div>
        </Group>
      )}
      <TextField
        label={text.photos.spaceName}
        name="name"
        maxLength={60}
        autoComplete="off"
        value={name}
        onChange={({ target }) => setName(target.value)}
      />
      <TextField
        label={text.photos.details}
        name="details"
        hint={text.photos.detailsHint}
        optional
        maxLength={200}
        autoComplete="off"
        defaultValue={space?.details}
      />
      <Submit>{text.common.save}</Submit>
      {space && (
        <>
          <Button variant="quiet" className="text-alert" onClick={() => setAsking(true)}>
            {text.photos.removeSpace}
          </Button>
          <Confirm
            open={asking}
            title={fill(text.photos.removeSpaceTitle, { name: space.name })}
            body={text.photos.removeSpaceBody}
            action={text.photos.removeSpace}
            onCancel={() => setAsking(false)}
            onConfirm={async () => {
              await send(`photo-spaces/${space.id}`, { method: 'DELETE' })
              await onDone()
            }}
          />
        </>
      )}
    </Form>
  )
}
