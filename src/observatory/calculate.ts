import {
  Body,
  Equator,
  Horizon,
  Observer,
  SearchGlobalSolarEclipse,
  SearchLocalSolarEclipse,
  SearchLunarEclipse,
  SearchTransit,
  AngleBetween,
} from 'astronomy-engine'
import { day, iso, type Datum } from './catalog.ts'
import type { ObserverLocation } from '../passes.ts'
const showers: [string, string, string][] = [
  ['Quadrantids', '01-03', '2003 EH1'],
  ['Lyrids', '04-22', 'C/1861 G1 Thatcher'],
  ['Eta Aquariids', '05-06', '1P/Halley'],
  ['Perseids', '08-12', '109P/Swift–Tuttle'],
  ['Orionids', '10-21', '1P/Halley'],
  ['Leonids', '11-17', '55P/Tempel–Tuttle'],
  ['Geminids', '12-14', '3200 Phaethon'],
  ['Ursids', '12-22', '8P/Tuttle'],
]
export const planets = [
  Body.Mercury,
  Body.Venus,
  Body.Mars,
  Body.Jupiter,
  Body.Saturn,
  Body.Uranus,
  Body.Neptune,
]
export function observer(o: ObserverLocation) {
  return new Observer(o.lat, o.lon, (o.heightKm || 0) * 1000)
}
export function calendar(t: number, o: ObserverLocation, extended = true): Datum[] {
  const rows: Datum[] = []
  const location = observer(o)
  function event(name: string, kind: string, at: string, info: string, target?: string) {
    rows.push({
      name,
      id: name + at,
      kind,
      at,
      info,
      target,
      quality: 'Forecast',
      url: 'https://github.com/cosinekitty/astronomy',
    })
  }
  for (const [name, date, parent] of showers) {
    let year = new Date(t).getUTCFullYear()
    if (Date.parse(year + '-' + date) + day < t) year++
    event(name, 'Meteor shower', year + '-' + date, 'Approximate annual peak · parent ' + parent)
    rows.at(-1)!.url = 'https://science.nasa.gov/solar-system/meteors-meteorites/'
  }
  let solar = t,
    lunar = t
  for (let i = 0; i < 4; i++) {
    const a = SearchGlobalSolarEclipse(new Date(solar)),
      b = SearchLunarEclipse(new Date(lunar))
    event(
      a.kind + ' solar eclipse',
      'Eclipse',
      a.peak.date.toISOString(),
      'Global maximum · visibility depends on location',
      'Sun',
    )
    event(
      b.kind + ' lunar eclipse',
      'Eclipse',
      b.peak.date.toISOString(),
      'Maximum eclipse · Moon altitude here ' +
        Horizon(b.peak, location, ...coordinates(Body.Moon, b.peak.date, location)).altitude.toFixed(1) +
        '°',
      'Moon',
    )
    solar = a.peak.date.getTime() + day
    lunar = b.peak.date.getTime() + day
  }
  const local = SearchLocalSolarEclipse(new Date(t), location)
  event(
    local.kind + ' solar eclipse here',
    'Local eclipse',
    local.peak.time.date.toISOString(),
    o.label + ' · ' + (local.obscuration * 100).toFixed(1) + '% obscuration at peak',
    'Sun',
  )
  for (const b of [Body.Mercury, Body.Venus]) {
    const transit = SearchTransit(b, new Date(t))
    event(
      b + ' crosses the Sun',
      'Transit',
      transit.peak.date.toISOString(),
      'Global midpoint · local visibility varies',
      b,
    )
  }
  if (extended) {
    const bodies = [Body.Moon, ...planets.slice(0, 5)]
    const sep = (a: Body, b: Body, ms: number) =>
      AngleBetween(
        Equator(a, new Date(ms), location, true, true).vec,
        Equator(b, new Date(ms), location, true, true).vec,
      )
    const step = day / 2
    const samples = Array.from({ length: 183 }, (_, i) =>
      bodies.map((b) => Equator(b, new Date(t + step * i), location, true, true).vec),
    )
    for (let a = 0; a < bodies.length; a++)
      for (let b = a + 1; b < bodies.length; b++) {
        const angles = samples.map((arr) => AngleBetween(arr[a], arr[b]))
        for (let j = 1; j < angles.length - 1; j++) {
          if (angles[j] >= angles[j - 1] || angles[j] > angles[j + 1] || angles[j] > 5) continue
          let l = t + (j - 1) * step,
            h = l + step * 2
          for (let k = 0; k < 20; k++) {
            const d = (h - l) / 3
            if (sep(bodies[a], bodies[b], l + d) < sep(bodies[a], bodies[b], h - d)) h -= d
            else l += d
          }
          const ms = (l + h) / 2
          const angle = sep(bodies[a], bodies[b], ms)
          if (angle > 3) continue
          const alt = Horizon(
            new Date(ms),
            location,
            ...coordinates(bodies[b], new Date(ms), location),
          ).altitude
          const moonRadius =
            (Math.asin(
              1737.4 / (Equator(Body.Moon, new Date(ms), location, true, true).dist * 149597870.7),
            ) *
              180) /
            Math.PI
          event(
            bodies[a] + ' & ' + bodies[b],
            a === 0 && angle < moonRadius ? 'Possible occultation' : 'Close pairing',
            iso(ms),
            angle.toFixed(3) + '° apart · ' + alt.toFixed(1) + '° altitude at ' + o.label,
            bodies[b],
          )
        }
      }
  }
  return rows.sort((a, b) => Date.parse(a.at!) - Date.parse(b.at!))
}
function coordinates(body: Body, date: Date, location: Observer): [number, number] {
  const eq = Equator(body, date, location, true, true)
  return [eq.ra, eq.dec]
}
export function skyBodies(ms: number, o: ObserverLocation) {
  const date = new Date(ms),
    obs = observer(o)
  return [Body.Sun, Body.Moon, ...planets].map((name) => {
    const [ra, dec] = coordinates(name, date, obs)
    const { altitude, azimuth } = Horizon(date, obs, ra, dec, 'normal')
    return { name, altitude, azimuth }
  })
}
export function ancient() {
  let time = new Date('-000599-01-01T00:00Z')
  const result: Datum[] = []
  for (let j = 0; j < 40; j++) {
    const e = SearchGlobalSolarEclipse(time)
    result.push({
      name: e.kind + ' solar eclipse',
      id: String(j),
      kind: 'Ancient eclipses',
      quality: 'Model',
      info:
        1 -
        e.peak.date.getUTCFullYear() +
        ' BCE · ' +
        e.peak.date.toUTCString().split(' ').slice(1, 3).join(' ') +
        ' · astronomical reconstruction, dates approximate',
    })
    time = new Date(+e.peak.date + day)
  }
  return result
}
