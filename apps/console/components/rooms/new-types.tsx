'use client'

import type { CreateRooms } from '@easybook/contracts/console'
import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { TextField } from '@/components/ui/form'
import { roomNames, splitNames } from '@/lib/room-names'
import { text } from '@/lib/text'
import { typed } from '@/lib/values'

interface Draft {
  key: number
  count: number
  first: string
  /** Null while the names still follow from the first one. */
  names: string | null
}
const MAX_TYPES = 20

/** Room types with their numbered rooms. Read them with `readTypes`. */
export function NewTypes({ count = 1, several = false }: { count?: number; several?: boolean }) {
  const [drafts, setDrafts] = useState<Draft[]>([{ key: 0, count, first: '101', names: null }])
  const change = (key: number, values: Partial<Draft>) =>
    setDrafts((all) => all.map((draft) => (draft.key === key ? { ...draft, ...values } : draft)))
  function add() {
    setDrafts((all) => {
      const last = all.at(-1)
      const key = (last?.key ?? 0) + 1
      const next = last ? roomNames(last.first, last.count + 1).at(-1) : undefined
      return [...all, { key, count, first: next ?? '', names: null }]
    })
  }
  return (
    <>
      {drafts.map(({ key, first, names, ...draft }, i) => (
        <div
          key={key}
          className={several ? 'grid gap-4 rounded-xl border border-mist bg-white p-4' : 'contents'}
        >
          <TextField
            label={text.setup.typeName}
            name={`roomTypes.${i}.name`}
            placeholder={text.setup.typePlaceholder}
            maxLength={120}
          />
          <div className="grid grid-cols-2 items-end gap-4">
            <TextField
              label={text.setup.howMany}
              name={`count.${i}`}
              type="number"
              inputMode="numeric"
              min={1}
              max={100}
              defaultValue={draft.count}
              onChange={({ target }) => {
                const typedCount = Math.trunc(Number(target.value))
                if (typedCount >= 1 && typedCount <= 100) {
                  change(key, { count: typedCount, names: null })
                }
              }}
            />
            <TextField
              label={text.setup.firstRoom}
              name={`first.${i}`}
              value={first}
              maxLength={50}
              onChange={({ target }) => change(key, { first: target.value, names: null })}
            />
          </div>
          <TextField
            label={text.setup.roomNames}
            name={`roomTypes.${i}.roomNames`}
            hint={text.setup.roomNamesHint}
            value={names ?? (first.trim() ? roomNames(first, draft.count).join(', ') : '')}
            onChange={({ target }) => change(key, { names: target.value })}
          />
          {drafts.length > 1 && (
            <Button
              variant="quiet"
              className="justify-self-start text-alert"
              onClick={() => setDrafts((all) => all.filter((item) => item.key !== key))}
            >
              <Trash2 aria-hidden="true" className="size-5" />
              {text.setup.removeType}
            </Button>
          )}
        </div>
      ))}
      {several && drafts.length < MAX_TYPES && (
        <Button className="justify-self-start" onClick={add}>
          <Plus aria-hidden="true" className="size-5" />
          {text.setup.addType}
        </Button>
      )}
    </>
  )
}

export function readTypes(values: FormData): CreateRooms['roomTypes'] {
  const roomTypes: CreateRooms['roomTypes'] = []
  for (let i = 0; values.has(`roomTypes.${i}.name`); i++) {
    roomTypes.push({
      name: typed(values, `roomTypes.${i}.name`),
      roomNames: splitNames(typed(values, `roomTypes.${i}.roomNames`)),
    })
  }
  return roomTypes
}
