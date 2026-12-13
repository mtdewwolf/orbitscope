import { webb } from './webb.ts'
import { readCompressed } from '../compressed.ts'
import { sun, type SolarObject, type ObjectInfo } from './dynamics.ts'

type Data = {
  planets: Record<string, number[]>
  moons: Record<
    string,
    [string, string, number, number, number, number, number, number, number, number, string]
  >
  comets: [string, ...number[]][]
  featured: Record<string, [string, ...number[]]>
  belt: number[][]
  asteroids: number
  numbered: number
  dwarfs: number[]
  chunk: number
}
const colors = ['#c2b7ad', '#ffc688', '#54c7ff', '#ff8663', '#f6c49c', '#ffe0a0', '#78e7df', '#799cff']
export const extract = (file: string) => readCompressed('/solar/' + file + '.gz')
export function catalog(data: Data) {
  const planets: SolarObject[] = Object.entries(data.planets).map(([name, elements], index) => ({
    id: name,
    name,
    kind: 'Planet',
    elements,
    color: colors[index],
  }))
  const moons: SolarObject[] = Object.entries(data.moons).map(
    ([id, [name, parent, epoch, a, e, w, m, i, node, period, frame]]) => ({
      id: 'm' + id,
      name,
      parent,
      kind: 'Moon',
      elements: [epoch, a, e, w, m, i, node, period],
      frame,
      dataEpoch: epoch,
      color: '#bfd7fc',
    }),
  )
  const comets: SolarObject[] = data.comets.map(([name, q, e, i, w, node, tp, dataEpoch], index) => ({
    id: 'c' + index,
    name,
    kind: 'Comet',
    elements: [q, e, i, w, node, tp],
    dataEpoch,
    color: '#66f4d4',
  }))
  const minor: SolarObject[] = Object.entries(data.featured).map(([id, [name, ...elements]]) => {
    const dwarf = data.dwarfs.includes(+id)
    return {
      id: 'a' + id,
      name,
      kind: dwarf ? 'Dwarf planet' : 'Asteroid',
      elements,
      dataEpoch: elements[0],
      number: +id <= data.numbered ? +id : undefined,
      color: dwarf ? '#bc9bff' : '#ffae77',
    }
  })
  const dwarfs = minor.filter((o) => o.kind === 'Dwarf planet')
  const asteroids = minor.filter((o) => o.kind === 'Asteroid')
  const all = [sun, ...planets, webb, ...dwarfs, ...asteroids, ...moons, ...comets]
  const map = new Map(all.map((o) => [o.id, o]))
  const belt: SolarObject[] = data.belt.map((elements, i) => ({
    id: 'b' + i,
    name: '',
    kind: 'Asteroid',
    elements,
    color: '#ded5c4',
  }))
  const count = all.length - minor.length + data.asteroids
  return {
    all,
    map,
    belt,
    count,
    planets,
    moons,
    comets,
    asteroids,
    dwarfs,
    numbered: data.numbered,
    minorCount: data.asteroids,
    chunk: data.chunk,
  }
}
export type Catalog = ReturnType<typeof catalog>
export async function loadSolar() {
  return catalog(JSON.parse(await extract('objects')))
}
export async function resolveObject(data: Catalog, obj: ObjectInfo): Promise<SolarObject> {
  const existing = data.map.get(obj.id)
  if (existing) return existing
  const index = Number(obj.id.slice(1)) - 1
  const chunk = await extract(String(Math.floor(index / data.chunk)))
  const values = chunk.split('\n')[index % data.chunk].split(' ').map(Number)
  values[0] -= 51544.5
  return { ...obj, elements: values, color: '#ffae77', dataEpoch: values[0] }
}
