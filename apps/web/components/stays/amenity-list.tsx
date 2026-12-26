import type { AmenityKey } from '@easybook/contracts'
import {
  AirVent,
  BatteryCharging,
  Car,
  Coffee,
  CookingPot,
  Flame,
  Flower2,
  LampDesk,
  Landmark,
  Leaf,
  type LucideIcon,
  Mountain,
  Sailboat,
  ShowerHead,
  Utensils,
  Waves,
  WavesLadder,
  Wifi,
} from 'lucide-react'
import { text } from '@/lib/text'

export const AMENITY_ICONS: Record<AmenityKey, LucideIcon> = {
  wifi: Wifi,
  breakfast: Coffee,
  pool: WavesLadder,
  air_conditioning: AirVent,
  hot_water: ShowerHead,
  parking: Car,
  restaurant: Utensils,
  kitchen: CookingPot,
  garden: Flower2,
  mountain_view: Mountain,
  sea_view: Waves,
  water_view: Sailboat,
  bonfire: Flame,
  ayurveda: Leaf,
  workspace: LampDesk,
  power_backup: BatteryCharging,
  heritage: Landmark,
}

export function AmenityList({ amenities }: { amenities: AmenityKey[] }) {
  return (
    <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
      {amenities.map((amenity) => {
        const Icon = AMENITY_ICONS[amenity]
        return (
          <li key={amenity} className="flex items-center gap-3">
            <Icon className="size-6 shrink-0 text-leaf" aria-hidden="true" />
            {text.amenity[amenity]}
          </li>
        )
      })}
    </ul>
  )
}
