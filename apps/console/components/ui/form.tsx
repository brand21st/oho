'use client'

import {
  type ComponentProps,
  createContext,
  type ReactNode,
  type SubmitEvent,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/cn'
import { parseRupees } from '@/lib/money'
import { type Problems, problemsOf } from '@/lib/problems'
import { fill, text } from '@/lib/text'

const FormState = createContext<{ problems: Problems; pending: boolean }>({
  problems: {},
  pending: false,
})

/** What was typed stays after a failed save, and each problem shows at its own field. */
export function Form({
  onSave,
  children,
  className,
  ...props
}: Omit<ComponentProps<'form'>, 'onSubmit'> & { onSave: (values: FormData) => Promise<unknown> }) {
  const [problems, setProblems] = useState<Problems>({})
  const [pending, setPending] = useState(false)
  const busy = useRef(false)
  const form = useRef<HTMLFormElement>(null)

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    event.stopPropagation() // a panel's form can sit inside another one
    if (busy.current) return
    const element = event.currentTarget
    const wrong = checkFields(element)
    setProblems(wrong)
    if (Object.keys(wrong).length > 0) return
    busy.current = true
    setPending(true)
    try {
      await onSave(new FormData(element))
    } catch (error) {
      setProblems(problemsOf(error, (name) => element.elements.namedItem(name) !== null))
    } finally {
      busy.current = false
      setPending(false)
    }
  }
  useEffect(() => {
    if (Object.keys(problems).length === 0) return
    const wrong = form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"]')
    wrong?.closest('details')?.setAttribute('open', '')
    wrong?.focus()
  }, [problems])

  const { '': general } = problems
  return (
    <FormState value={{ problems, pending }}>
      <form
        ref={form}
        noValidate
        onSubmit={submit}
        className={cn('grid content-start gap-5', className)}
        {...props}
      >
        {children}
        {general && (
          <div role="alert" tabIndex={-1} className="font-semibold text-alert">
            {general}
            {general === text.problem.UNAUTHENTICATED && (
              <a href="/sign-in" target="_blank" rel="noreferrer" className="block underline">
                {text.problem.signIn}
              </a>
            )}
          </div>
        )}
      </form>
    </FormState>
  )
}

function checkFields(form: HTMLFormElement): Problems {
  const problems: Problems = {}
  for (const field of form.elements) {
    if (!(field instanceof HTMLInputElement || field instanceof HTMLSelectElement)) {
      if (!(field instanceof HTMLTextAreaElement)) continue
    }
    const { name, value, validity } = field
    if (!name || problems[name] || field.disabled) continue
    const isBlank = field.required && field.type !== 'radio' && !value.trim()
    if (validity.valueMissing || isBlank) problems[name] = text.problem.required
    else if (isBadAmount(field)) problems[name] = text.problem.money
    else if (validity.typeMismatch) problems[name] = text.problem.email
    else if (field instanceof HTMLInputElement && field.type === 'number' && !validity.valid) {
      problems[name] = fill(text.problem.number, { min: field.min, max: field.max })
    } else if (!validity.valid) problems[name] = field.title || text.problem.pattern
  }
  return problems
}

function isBadAmount({ dataset, value }: HTMLElement & { value: string }) {
  if (dataset.money === undefined || !value.trim()) return false
  return (
    parseRupees(value) === null && !(dataset.money === 'zero' && /^₹?\s*0+$/.test(value.trim()))
  )
}

export function Submit({ children, className, ...props }: ComponentProps<typeof Button>) {
  const { pending } = useContext(FormState)
  return (
    <Button
      type="submit"
      variant="main"
      disabled={pending}
      className={cn('w-full', className)}
      {...props}
    >
      {pending ? text.common.saving : children}
    </Button>
  )
}

export const controlClass =
  'min-h-11 w-full min-w-0 rounded-lg border border-line bg-white px-3 py-2 text-base placeholder:text-leaf aria-invalid:border-alert'

interface FieldInfo {
  label: string
  name: string
  hint?: string
  optional?: boolean
}
type Control = { id: string; name: string; 'aria-describedby'?: string; 'aria-invalid'?: true }

/** A label, a control, a hint and the problem with it. */
export function Field({
  label,
  name,
  hint,
  optional,
  children,
}: FieldInfo & { children: (control: Control) => ReactNode }) {
  const id = useId()
  const problem = useContext(FormState).problems[name]
  const described = [hint && `${id}-hint`, problem && `${id}-problem`].filter(Boolean).join(' ')
  return (
    <div className="grid content-start gap-1.5">
      <label htmlFor={id} className="font-semibold">
        {label}
        {optional && <span className="font-normal text-leaf"> ({text.common.optional})</span>}
      </label>
      {children({
        id,
        name,
        'aria-describedby': described || undefined,
        'aria-invalid': problem ? true : undefined,
      })}
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-leaf">
          {hint}
        </p>
      )}
      <Problem id={`${id}-problem`} name={name} />
    </div>
  )
}

export function Problem({ id, name }: { id?: string; name: string }) {
  const problem = useContext(FormState).problems[name]
  return problem ? (
    <p id={id} className="text-sm font-semibold text-alert">
      {problem}
    </p>
  ) : null
}

export function TextField({
  label,
  name,
  hint,
  optional,
  ...props
}: FieldInfo & Omit<ComponentProps<'input'>, 'name'>) {
  return (
    <Field label={label} name={name} hint={hint} optional={optional}>
      {(control) => <input required={!optional} {...props} {...control} className={controlClass} />}
    </Field>
  )
}

export function MoneyField({
  allowZero = false,
  ...props
}: Omit<ComponentProps<typeof TextField>, 'type'> & { allowZero?: boolean }) {
  const { label, name, hint, optional, ...rest } = props
  return (
    <Field label={label} name={name} hint={hint} optional={optional}>
      {(control) => (
        <div className="relative">
          <span aria-hidden="true" className="absolute inset-y-0 left-3 grid place-items-center">
            ₹
          </span>
          <input
            inputMode="decimal"
            autoComplete="off"
            maxLength={12}
            data-money={allowZero ? 'zero' : ''}
            required={!optional}
            {...rest}
            {...control}
            className={cn(controlClass, 'pl-7')}
          />
        </div>
      )}
    </Field>
  )
}

export function Check({
  label,
  hint,
  className,
  ...props
}: ComponentProps<'input'> & { label: string; hint?: string }) {
  return (
    <label
      className={cn(
        'flex min-h-11 cursor-pointer items-center gap-3 has-disabled:cursor-default',
        className,
      )}
    >
      <input type="checkbox" {...props} />
      <span className="min-w-0">
        {label}
        {hint && <span className="block text-sm text-leaf">{hint}</span>}
      </span>
    </label>
  )
}

export function Group({
  legend,
  name,
  children,
}: {
  legend: string
  name?: string
  children: ReactNode
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 font-semibold">{legend}</legend>
      {children}
      {name && <Problem name={name} />}
    </fieldset>
  )
}
