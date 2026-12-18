import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { fetchLaunches, refreshMs, type Feed } from '../src/launches/data.ts'
import type { ViteDevServer, PreviewServer } from 'vite'

// One upstream request per interval, shared by local tabs and visitors.
export function serveLaunches(server: ViteDevServer | PreviewServer) {
  const dir = 'node_modules/.cache/orbitscope'
  const file = dir + '/launches.json'
  let feed: Feed = JSON.parse(readFileSync('public/launches.json', 'utf8'))
  if (existsSync(file)) {
    const cached: Feed = JSON.parse(readFileSync(file, 'utf8'))
    if (cached.checked > feed.checked) feed = cached
  }
  let next = feed.static ? 0 : feed.checked + refreshMs
  let pending: Promise<void> | undefined
  async function refresh() {
    try {
      feed = await fetchLaunches()
    } catch (err) {
      console.warn('Using saved launch schedule', err)
      feed = { ...feed, offline: true }
      return
    }
    mkdirSync(dir, { recursive: true })
    const tmp = file + '.' + process.pid
    writeFileSync(tmp, JSON.stringify(feed))
    renameSync(tmp, file)
  }
  server.middlewares.use('/launches.json', async (_req, res) => {
    if (Date.now() >= next) {
      next = Date.now() + refreshMs
      pending = refresh().catch((err) => console.warn('Could not cache schedule', err))
    }
    await pending
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    res.end(JSON.stringify({ ...feed, static: false }))
  })

  // Cached JPL CAD Near-Earth Asteroid close-approach radar proxy (6h refresh)
  const neaFile = dir + '/nea.json'
  let neaBody = existsSync('public/solar/nea.json')
    ? readFileSync('public/solar/nea.json', 'utf8')
    : '{"source":"JPL","fetched":"","count":0,"items":[]}'
  if (existsSync(neaFile)) {
    try {
      neaBody = readFileSync(neaFile, 'utf8')
    } catch {
      /* ignore corrupt cache */
    }
  }
  let neaChecked = 0
  let neaPending: Promise<void> | undefined
  async function refreshNea() {
    const start = new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10)
    const stop = new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10)
    const url = `https://ssd-api.jpl.nasa.gov/cad.api?dist-max=0.05&date-min=${start}&date-max=${stop}&diameter=true&fullname=true&sort=date&limit=120`
    const resp = await fetch(url, { headers: { 'User-Agent': 'OrbitScope/1.0' } })
    if (!resp.ok) throw new Error(`JPL CAD ${resp.status}`)
    const raw = (await resp.json()) as { fields?: string[]; data?: (string | null)[][] }
    const fields = raw.fields ?? []
    const idx = Object.fromEntries(fields.map((f, i) => [f, i]))
    const items = (raw.data ?? []).map((row) => {
      const distAu = Number(row[idx.dist])
      const hRaw = row[idx.h]
      const diamRaw = idx.diameter !== undefined ? row[idx.diameter] : null
      return {
        des: String(row[idx.des] ?? ''),
        fullname: String(row[idx.fullname] ?? row[idx.des] ?? '').trim(),
        cd: String(row[idx.cd] ?? ''),
        distAu: Math.round(distAu * 1e6) / 1e6,
        distLd: Math.round(((distAu * 149597870.7) / 384400) * 100) / 100,
        distMinAu: Math.round(Number(row[idx.dist_min]) * 1e6) / 1e6,
        vRel: Math.round(Number(row[idx.v_rel]) * 100) / 100,
        h: hRaw !== null && hRaw !== undefined ? Math.round(Number(hRaw) * 100) / 100 : null,
        diameterKm:
          diamRaw !== null && diamRaw !== undefined ? Math.round(Number(diamRaw) * 1e4) / 1e4 : null,
      }
    })
    neaBody = JSON.stringify({
      source: 'JPL SBDB Close-Approach Data API',
      fetched: new Date().toISOString(),
      count: items.length,
      items,
    })
    mkdirSync(dir, { recursive: true })
    const tmp = neaFile + '.' + process.pid
    writeFileSync(tmp, neaBody)
    renameSync(tmp, neaFile)
  }
  server.middlewares.use('/api/nea', async (_req, res) => {
    if (Date.now() - neaChecked > 6 * 3600000) {
      neaChecked = Date.now()
      neaPending = refreshNea().catch((err) => console.warn('Using saved NEA snapshot', err))
    }
    await neaPending
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'private, max-age=1800')
    res.end(neaBody)
  })
}
