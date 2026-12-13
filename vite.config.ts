import { serveLaunches } from './scripts/launches'
import { defineConfig, type PreviewServer, type ViteDevServer } from 'vite'
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { refreshActive, refreshDebris, SourceResponseError } from './scripts/earth'

// Share updates across tabs and keep the last good catalog across server restarts.
function serveCatalog(server: ViteDevServer | PreviewServer) {
  serveLaunches(server)
  const dir = 'node_modules/.cache/orbitscope'
  const pauseFile = dir + '/refresh-paused'
  // CelesTrak requests that clients stop on HTTP errors until investigated.
  let queue = Promise.resolve()
  function serve(file: string, hours: number, fetchItems: typeof refreshActive) {
    const cache = dir + '/' + file
    let data = readFileSync('public/' + file)
    if (existsSync(cache)) {
      const cached = readFileSync(cache)
      if (cached.readUInt32LE(4) > data.readUInt32LE(4)) data = cached
    }
    let checked = data.readUInt32LE(4) * 1000
    let pending: Promise<void> | undefined
    async function refresh() {
      const items = await fetchItems()
      data = gzipSync(JSON.stringify(items))
      data.writeUInt32LE(Math.floor(Date.now() / 1000), 4)
      mkdirSync(dir, { recursive: true })
      const tmp = cache + '.' + process.pid
      writeFileSync(tmp, data)
      renameSync(tmp, cache)
    }
    server.middlewares.use('/' + file, async (_req, res) => {
      if (Date.now() - checked > hours * 3600000) {
        checked = Date.now()
        pending = queue = queue.then(async () => {
          if (existsSync(pauseFile)) return
          try {
            await refresh()
          } catch (err) {
            console.warn('Using saved ' + file, err)
            if (err instanceof SourceResponseError) {
              mkdirSync(dir, { recursive: true })
              writeFileSync(pauseFile, err.message)
              console.warn('Automatic refresh paused. See ' + pauseFile)
            }
          }
        })
      }
      await pending
      if (existsSync(pauseFile)) res.setHeader('X-Catalog-Refresh', 'paused')
      res.setHeader('Content-Type', 'application/gzip')
      res.setHeader('Cache-Control', 'private, max-age=3600')
      res.end(data)
    })
  }
  serve('catalog.gz', 4, refreshActive)
  serve('debris.gz', 12, refreshDebris)
}

export default defineConfig({
  optimizeDeps: {
    exclude: ['cesium-rs'],
  },
  plugins: [
    { name: 'orbital-catalog', configureServer: serveCatalog, configurePreviewServer: serveCatalog },
  ],
})
