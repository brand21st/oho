'use client'

import { MAX_SEARCH_GUESTS } from '@easybook/contracts'
import { Minus, Plus } from 'lucide-react'
import { text } from '@/lib/text'

export function GuestCount(props: {
  guests: number
  onChange(guests: number): void
  className: string
}) {
  const { guests, onChange, className } = props
  return (
    <fieldset className={className}>
      <legend className="float-left text-sm font-medium text-leaf">{text.search.guests}</legend>
      <div className="clear-both -mx-3 -mt-1 flex items-center">
        <Step
          label={text.search.fewer}
          icon={Minus}
          disabled={guests <= 1}
          onClick={() => onChange(guests - 1)}
        />
        <output className="w-8 text-center text-lg tabular-nums" aria-live="polite">
          {guests}
        </output>
        <Step
          label={text.search.more}
          icon={Plus}
          disabled={guests >= MAX_SEARCH_GUESTS}
          onClick={() => onChange(guests + 1)}
        />
      </div>
    </fieldset>
  )
}

function Step(props: { label: string; icon: typeof Plus; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={props.label}
      disabled={props.disabled}
      onClick={props.onClick}
      className="grid size-11 place-items-center rounded-full hover:bg-mist disabled:cursor-default disabled:opacity-35 disabled:hover:bg-transparent"
    >
      <props.icon className="size-5" aria-hidden="true" />
    </button>
  )
}
