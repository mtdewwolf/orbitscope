import { serveObservatory } from './scripts/feeds'
import { serveLaunches } from './scripts/launches'
import { defineConfig, type PreviewServer, type ViteDevServer } from 'vite'
import { catalogStore, catalogs, type FileName } from './scripts/catalog-cache'

function serveCatalog(server: ViteDevServer | PreviewServer) {
  serveLaunches(server)
  serveObservatory(server)
  const store = catalogStore()
  for (const file of Object.keys(catalogs) as FileName[]) {
    server.middlewares.use('/' + file, async (_req, res, next) => {
      try {
        const { data, state, checked } = await store.get(file)
        res.setHeader('X-Catalog-Refresh', state)
        res.setHeader('X-Catalog-Updated', new Date(checked).toISOString())
        res.setHeader('Content-Type', 'application/gzip')
        res.setHeader('Cache-Control', 'private, no-cache')
        res.end(data)
      } catch (error) {
        next(error)
      }
    })
  }
}

export default defineConfig({
  server: { watch: { ignored: ['**/android/**'] } },
  optimizeDeps: {
    exclude: ['cesium-rs'],
  },
  plugins: [
    { name: 'orbital-catalog', configureServer: serveCatalog, configurePreviewServer: serveCatalog },
  ],
})
