import { Rocket, Satellite, ChartScatter } from 'lucide-react'
import type { Entry } from './orbits'
export function ObjectIcon({ entry, size }: { entry: Entry; size: number }) {
  const Icon =
    entry.OBJECT_TYPE === 'DEB' ? ChartScatter : entry.OBJECT_TYPE === 'R/B' ? Rocket : Satellite
  return <Icon size={size} />
}
