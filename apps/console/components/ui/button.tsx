import { cva, type VariantProps } from 'class-variance-authority'
import { Slot } from 'radix-ui'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/cn'

const look = cva(
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 font-semibold transition-colors disabled:cursor-not-allowed disabled:border-mist disabled:bg-mist disabled:text-leaf',
  {
    variants: {
      variant: {
        main: 'bg-ink text-white hover:bg-ink-deep',
        plain: 'border border-line bg-white hover:bg-wash',
        quiet: 'hover:bg-mist',
        danger: 'bg-alert text-white hover:bg-alert/90',
      },
      size: { normal: '', icon: 'w-11 px-0' },
    },
    defaultVariants: { variant: 'plain', size: 'normal' },
  },
)
type ButtonProps = ComponentProps<'button'> & VariantProps<typeof look> & { asChild?: boolean }

export function Button({ variant, size, asChild, className, ...props }: ButtonProps) {
  const Tag = asChild ? Slot.Root : 'button'
  return (
    <Tag
      {...(!asChild && { type: 'button' as const })}
      className={cn(look({ variant, size }), className)}
      {...props}
    />
  )
}
