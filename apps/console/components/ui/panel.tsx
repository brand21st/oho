'use client'

import { X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { type ReactNode, useState } from 'react'
import { Confirm } from '@/components/ui/confirm'
import { text } from '@/lib/text'

const veil = 'fixed inset-0 z-40 animate-fade-in bg-ink-deep/40'

/** Details beside the page, or over all of it on a phone. Asks before losing what was typed. */
export function Panel({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  const [changed, setChanged] = useState(false)
  const [asking, setAsking] = useState(false)
  return (
    <Dialog.Root open onOpenChange={() => (changed ? setAsking(true) : onClose())}>
      <Dialog.Portal>
        <Dialog.Overlay className={veil} />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-y-0 right-0 z-40 flex w-full animate-panel-in flex-col bg-paper shadow-2xl sm:max-w-md"
        >
          <header className="flex items-center gap-3 border-b border-mist px-5 py-3">
            <Dialog.Title className="min-w-0 flex-1 text-xl font-bold break-words">
              {title}
            </Dialog.Title>
            <Dialog.Close
              aria-label={text.common.close}
              className="grid size-11 place-items-center rounded-lg hover:bg-mist"
            >
              <X aria-hidden="true" />
            </Dialog.Close>
          </header>
          <div onInput={() => setChanged(true)} className="flex-1 overflow-y-auto p-5">
            {children}
          </div>
          <Confirm
            open={asking}
            title={text.unsaved.title}
            body={text.unsaved.body}
            action={text.unsaved.leave}
            cancel={text.unsaved.stay}
            onCancel={() => setAsking(false)}
            onConfirm={async () => onClose()}
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
