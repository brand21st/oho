'use client'

import { AlertDialog } from 'radix-ui'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { messageOf } from '@/lib/problems'
import { text } from '@/lib/text'

/** Asks before something is taken away. Stays open, with the reason, when it did not work. */
export function Confirm({
  open,
  title,
  body,
  action,
  cancel = text.common.cancel,
  onCancel,
  onConfirm,
}: {
  open: boolean
  title: string
  body: string
  action: string
  cancel?: string
  onCancel: () => void
  onConfirm: () => Promise<unknown>
}) {
  const [pending, setPending] = useState(false)
  const [problem, setProblem] = useState('')
  async function confirm() {
    setPending(true)
    setProblem('')
    try {
      await onConfirm()
    } catch (error) {
      setProblem(messageOf(error))
    } finally {
      setPending(false)
    }
  }
  function close() {
    setProblem('')
    onCancel()
  }
  return (
    <AlertDialog.Root open={open} onOpenChange={(next) => !next && close()}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-50 animate-fade-in bg-ink-deep/40" />
        <AlertDialog.Content className="fixed top-1/2 left-1/2 z-50 grid w-[calc(100%-2rem)] max-w-md -translate-1/2 animate-fade-in gap-3 rounded-xl bg-white p-5 shadow-2xl">
          <AlertDialog.Title className="text-xl font-bold">{title}</AlertDialog.Title>
          <AlertDialog.Description className="text-leaf">{body}</AlertDialog.Description>
          {problem && (
            <p role="alert" className="font-semibold text-alert">
              {problem}
            </p>
          )}
          <div className="mt-2 flex flex-wrap justify-end gap-2">
            <AlertDialog.Cancel asChild>
              <Button>{cancel}</Button>
            </AlertDialog.Cancel>
            <Button variant="danger" disabled={pending} onClick={confirm}>
              {action}
            </Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
