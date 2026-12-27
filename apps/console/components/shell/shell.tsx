'use client'

import { Building2, ChevronDown, CircleUser, LogOut, Plus } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { DropdownMenu } from 'radix-ui'
import type { ReactNode } from 'react'
import { Brand } from '@/components/brand'
import { useMe } from '@/components/session'
import { Button } from '@/components/ui/button'
import { auth } from '@/lib/auth'
import { cn } from '@/lib/cn'
import { menuFor } from '@/lib/menu'
import { useProperty } from '@/lib/property'
import { text } from '@/lib/text'

/** The frame around every hotel screen: a menu at the side, or below on phones. */
export function Shell({ children }: { children: ReactNode }) {
  const { property, business } = useProperty()
  const here = usePathname()
  const menu = menuFor(business.role).map((item) => {
    const href = `/app/${property.id}/${item.path}`
    return { ...item, href, isHere: here.startsWith(href) }
  })
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[14rem_minmax(0,1fr)]">
      <a
        href="#page"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-white focus:p-3"
      >
        {text.common.skip}
      </a>
      <aside className="border-mist max-lg:hidden lg:sticky lg:top-0 lg:h-dvh lg:border-r lg:p-3">
        <div className="px-3 pb-3">
          <Brand />
        </div>
        <nav aria-label={text.shell.menu} className="grid gap-1">
          {menu.map(({ href, isHere, icon: Icon, label }) => (
            <Link
              key={href}
              href={href}
              aria-current={isHere ? 'page' : undefined}
              className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-leaf hover:bg-wash aria-[current]:bg-mist aria-[current]:font-semibold aria-[current]:text-ink"
            >
              <Icon aria-hidden="true" className="size-5" />
              {label}
            </Link>
          ))}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-mist px-4 py-2 lg:px-6">
          <PropertySwitch />
          <AccountMenu />
        </header>
        <main id="page" tabIndex={-1} className="flex-1 pb-28 outline-none lg:pb-10">
          {children}
        </main>
      </div>
      {menu.length > 0 && (
        <nav
          aria-label={text.shell.menu}
          className="fixed inset-x-0 bottom-0 z-30 flex border-t border-mist bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
        >
          {menu.map(({ href, isHere, icon: Icon, label }) => (
            <Link
              key={href}
              href={href}
              aria-current={isHere ? 'page' : undefined}
              className="grid min-h-16 flex-1 content-center justify-items-center gap-1 text-sm text-leaf aria-[current]:font-bold aria-[current]:text-ink"
            >
              <Icon aria-hidden="true" className="size-5" />
              {label}
            </Link>
          ))}
        </nav>
      )}
    </div>
  )
}

const menuClass =
  'z-40 grid max-h-(--radix-dropdown-menu-content-available-height) w-72 max-w-[calc(100vw-2rem)] animate-fade-in overflow-y-auto rounded-xl border border-mist bg-white p-1.5 shadow-xl'
const itemClass =
  'flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 outline-none data-highlighted:bg-mist'

function PropertySwitch() {
  const { property, business, can } = useProperty()
  const { businesses } = useMe()
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <Button className="min-w-0">
          <span className="sr-only">{text.shell.switch}: </span>
          <Building2 aria-hidden="true" className="size-5 flex-none" />
          <span className="truncate">{property.name}</span>
          <ChevronDown aria-hidden="true" className="size-4 flex-none" />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="start" sideOffset={6} className={menuClass}>
          {businesses.map(({ id, name, properties }) => (
            <DropdownMenu.Group key={id}>
              <DropdownMenu.Label className="px-3 pt-2 text-sm break-words text-leaf">
                {name}
              </DropdownMenu.Label>
              {properties.map((item) => (
                <DropdownMenu.Item key={item.id} asChild>
                  <Link
                    href={`/app/${item.id}`}
                    className={cn(itemClass, item.id === property.id && 'font-semibold')}
                    aria-current={item.id === property.id ? 'true' : undefined}
                  >
                    <span className="min-w-0 break-words">{item.name}</span>
                  </Link>
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Group>
          ))}
          {can('property.edit') && (
            <>
              <DropdownMenu.Separator className="my-1.5 h-px bg-mist" />
              <DropdownMenu.Item asChild>
                <Link href={`/setup?property=new&business=${business.id}`} className={itemClass}>
                  <Plus aria-hidden="true" className="size-5" />
                  {text.shell.addProperty}
                </Link>
              </DropdownMenu.Item>
            </>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

export function AccountMenu() {
  const { name, email } = useMe()
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <Button variant="quiet" size="icon" aria-label={text.shell.account}>
          <CircleUser aria-hidden="true" />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} className={menuClass}>
          <DropdownMenu.Label className="px-3 py-2 break-words">
            {name && <span className="block font-semibold">{name}</span>}
            <span className="text-leaf">{email}</span>
          </DropdownMenu.Label>
          <DropdownMenu.Item className={itemClass} onSelect={() => auth.signOut()}>
            <LogOut aria-hidden="true" className="size-5" />
            {text.shell.signOut}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
