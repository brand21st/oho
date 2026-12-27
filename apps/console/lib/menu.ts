import { can, type Permission, type Role } from '@easybook/contracts'
import { BedDouble, Images, type LucideIcon } from 'lucide-react'
import { text } from './text'

interface MenuItem {
  path: string
  label: string
  icon: LucideIcon
  permission: Permission
}
/** A screen is added here when it works. */
const MENU: MenuItem[] = [
  { path: 'rooms', label: text.shell.rooms, icon: BedDouble, permission: 'property.edit' },
  { path: 'photos', label: text.shell.photos, icon: Images, permission: 'property.edit' },
]
export const menuFor = (role: Role) => MENU.filter((item) => can(role, item.permission))
