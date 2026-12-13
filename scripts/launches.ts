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
}
