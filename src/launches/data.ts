export const refreshMs = 5 * 60_000
export function feedUrl(now: number) {
  const since = new Date(now - 3 * 86400000).toISOString().slice(0, 10)
  return (
    'https://ll.thespacedevs.com/2.3.0/launches/?net__gte=' +
    since +
    '&ordering=net&limit=40&mode=detailed'
  )
}
type Link = { url: string; publisher?: string; priority: number }
type RawLaunch = {
  id: string
  name: string
  net: string
  window_start: string
  window_end: string
  net_precision?: { abbrev: string }
  status: { abbrev: string; name: string; id: number }
  pad?: { name: string; location?: { name: string }; latitude: number | null; longitude: number | null }
  launch_service_provider?: { name: string }
  rocket?: { configuration?: { full_name: string } }
  mission?: { name: string; orbit?: { name: string }; type?: string }
  webcast_live: boolean
  info_urls?: Link[]
  vid_urls?: Link[]
  updates?: { created_on: string; comment: string; info_url?: string }[]
  timeline?: { type: { abbrev: string }; relative_time: string }[]
}
function https(url?: string) {
  try {
    if (url && new URL(url).protocol === 'https:') return url
  } catch {
    /* Ignore malformed external links. */
  }
}
export function youtubeId(url: string) {
  const u = new URL(url)
  const id =
    u.hostname === 'youtu.be'
      ? u.pathname.slice(1)
      : ['www.youtube.com', 'youtube.com', 'm.youtube.com'].includes(u.hostname)
        ? (u.searchParams.get('v') ?? u.pathname.split('/live/')[1])
        : null
  return id && /^[\w-]{11}$/.test(id) ? id : null
}
function offset(s: string) {
  const m = /^(-)?P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(s)
  return m
    ? (m[1] ? -1 : 1) *
        (Number(m[2] || 0) * 86400 +
          Number(m[3] || 0) * 3600 +
          Number(m[4] || 0) * 60 +
          Number(m[5] || 0))
    : NaN
}
function normalize(o: RawLaunch) {
  const place = o.pad?.location?.name || 'Location pending'
  const parts = o.name.split(' | ')
  const site = o.pad
  const update = o.updates?.[0]
  const videos = (o.vid_urls ?? [])
    .filter((v) => https(v.url))
    .sort((a, b) => b.priority - a.priority)
    .map((v) => ({ url: v.url, source: v.publisher || new URL(v.url).hostname }))
  return {
    id: o.id,
    name: parts.slice(1).join(' | ') || o.mission?.name || o.name,
    provider: o.launch_service_provider?.name || 'Provider pending',
    rocket: o.rocket?.configuration?.full_name || parts[0],
    net: Date.parse(o.net),
    start: Date.parse(o.window_start),
    end: Date.parse(o.window_end),
    precision: o.net_precision?.abbrev || 'TBD',
    status: o.status.abbrev,
    statusName: o.status.name,
    statusId: o.status.id,
    live: !!o.webcast_live,
    orbit: o.mission?.orbit?.name,
    missionType: o.mission?.type,
    place,
    pad: site?.name,
    point:
      site &&
      typeof site.latitude === 'number' &&
      typeof site.longitude === 'number' &&
      Math.abs(site.latitude) <= 90 &&
      Math.abs(site.longitude) <= 180 &&
      (site.latitude || site.longitude)
        ? { lat: site.latitude, lon: site.longitude }
        : null,
    videos,
    website: https(o.info_urls?.[0]?.url),
    update: update && {
      time: Date.parse(update.created_on),
      text: update.comment,
      url: https(update.info_url),
    },
    events: (o.timeline ?? [])
      .map((t) => ({ title: t.type.abbrev, seconds: offset(t.relative_time) }))
      .filter((e) => Number.isFinite(e.seconds))
      .sort((a, b) => a.seconds - b.seconds),
  }
}
export type Launch = ReturnType<typeof normalize>
export type Feed = { missions: Launch[]; checked: number; offline?: boolean; static?: boolean }
export function parseFeed(data: { results: RawLaunch[] }, now: number): Feed {
  const missions = data.results
    .filter((o) => o.id && o.name && o.status?.abbrev && Number.isFinite(Date.parse(o.net)))
    .map(normalize)
  if (!missions.length) throw Error('Empty launch schedule')
  return { missions, checked: now }
}
export async function fetchLaunches(): Promise<Feed> {
  const res = await fetch(feedUrl(Date.now()), { signal: AbortSignal.timeout(13500), cache: 'no-store' })
  if (!res.ok) throw Error('Launch Library HTTP ' + res.status)
  return parseFeed(await res.json(), Date.now())
}
export const complete = (o: Launch) => [3, 4, 7, 9].includes(o.statusId)
export const timed = (o: Launch) => ['MIN', 'SEC', 'HR'].includes(o.precision)
export function schedule(o: Launch) {
  const d = new Date(o.net)
  const fmt = (opt: Intl.DateTimeFormatOptions) =>
    d.toLocaleDateString('en-US', { ...opt, timeZone: 'UTC' })
  if (timed(o))
    return fmt({ month: 'short', day: 'numeric' }) + ' · ' + d.toISOString().slice(11, 16) + ' UTC'
  if (o.precision === 'DAY') return fmt({ month: 'short', day: 'numeric', year: 'numeric' })
  if (o.precision === 'M') return fmt({ month: 'long', year: 'numeric' })
  if (/^Q[1-4]$/.test(o.precision)) return o.precision + ' ' + d.getUTCFullYear()
  return o.precision === 'Y' ? String(d.getUTCFullYear()) : 'Date pending'
}
export function duration(seconds: number) {
  const s = Math.floor(Math.abs(seconds))
  const days = Math.floor(s / 86400)
  return (
    (days ? days + 'd ' : '') +
    [Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60]
      .map((n) => String(n).padStart(2, '0'))
      .join(':')
  )
}
export function countdown(o: Launch, now: number) {
  if (complete(o) || o.statusId === 5) return o.statusName
  if (!timed(o) || o.statusId === 2) return 'Time pending'
  const delta = Math.floor((now - o.net) / 1000)
  if (delta >= 0 && o.statusId !== 6) return 'Awaiting update'
  return (delta < 0 ? 'T−' : 'T+') + duration(delta)
}
export type LaunchPin = {
  key: string
  lat: number
  lon: number
  label: string
  count: number
  primary: Launch
  live: boolean
  status: string
}
export function groupLaunchPins(
  missions: Launch[],
  selectedId: string,
  offline: boolean,
): LaunchPin[] {
  const buckets = new Map<string, Launch[]>()
  const visible = missions.filter((m) => m.point && (!complete(m) || m.id === selectedId))
  for (const m of visible) {
    const key = m.point!.lat.toFixed(2) + ',' + m.point!.lon.toFixed(2)
    const list = buckets.get(key)
    if (list) list.push(m)
    else buckets.set(key, [m])
  }
  const pins: LaunchPin[] = []
  for (const [key, list] of buckets.entries()) {
    list.sort(
      (a, b) =>
        Number(b.id === selectedId) - Number(a.id === selectedId) ||
        Number(b.live || b.statusId === 6) - Number(a.live || a.statusId === 6) ||
        a.net - b.net,
    )
    const primary = list[0]
    const label =
      primary.pad && !/unknown|TBD/i.test(primary.pad)
        ? primary.pad
        : primary.place.split(',')[0]
    pins.push({
      key,
      lat: primary.point!.lat,
      lon: primary.point!.lon,
      label,
      count: list.length,
      primary,
      live: Boolean(
        (primary.live && !offline && !complete(primary)) ||
          primary.statusId === 6 ||
          primary.statusId === 1,
      ),
      status: primary.live && !offline && !complete(primary) ? 'On air' : primary.status,
    })
  }
  return pins
}
