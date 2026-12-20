import type { DeepSkyHit } from './search'

// Cosmos and unified search lease one copy of the catalogs, even across frame changes.
let worker: Worker | undefined
let leases = 0,
  idle = 0,
  sequence = 0
export function acquireCatalogWorker() {
  window.clearTimeout(idle)
  const client = (worker ??= new Worker(new URL('./field.worker.ts', import.meta.url), {
    type: 'module',
  }))
  leases++
  return {
    client,
    release() {
      if (--leases === 0)
        idle = window.setTimeout(() => {
          client.terminate()
          if (worker === client) worker = undefined
        }, 15000)
    },
  }
}
export function queryCatalog(
  query: string,
  callback: (result: { hits: DeepSkyHit[]; failed: string[] }) => void,
) {
  const { client, release } = acquireCatalogWorker()
  const request = ++sequence
  function receive({ data }: MessageEvent) {
    if (data.request === request) callback(data)
  }
  function fail() {
    callback({ hits: [], failed: ['deep sky'] })
  }
  client.addEventListener('message', receive)
  client.addEventListener('error', fail)
  client.postMessage({ query, request })
  return () => {
    client.removeEventListener('message', receive)
    client.removeEventListener('error', fail)
    release()
  }
}
