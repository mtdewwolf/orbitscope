import {
  existsSync,
  readFileSync,
  writeFileSync,
  renameSync,
  mkdirSync,
  rmdirSync,
  statSync,
} from 'node:fs'
import { gzipSync, gunzipSync } from 'node:zlib'
import { SourceResponseError, refreshActive, refreshDebris } from './earth.ts'
import type { Entry } from '../src/orbits.ts'

export const catalogs = {
  'catalog.gz': { hours: 4, download: refreshActive },
  'debris.gz': { hours: 12, download: refreshDebris },
}
export type FileName = keyof typeof catalogs
const timestamp = (data: Buffer) => data.readUInt32LE(4) * 1000

function atomic(path: string, data: string | Buffer) {
  const tmp = path + '.' + process.pid
  writeFileSync(tmp, data)
  renameSync(tmp, path)
}
export function verifyUpdate(file: FileName, rows: Entry[], previous: Entry[]) {
  const ids = new Set(rows.map((row) => row.NORAD_CAT_ID))
  if (rows.length < previous.length * 0.8 || ids.size !== rows.length)
    throw Error('Catalog is incomplete or contains duplicate IDs')
  if (
    file === 'catalog.gz'
      ? !ids.has(25544)
      : !rows.some((x) => x.OBJECT_TYPE === 'DEB') || !rows.some((x) => x.OBJECT_TYPE === 'R/B')
  )
    throw Error('Missing expected objects')
  const median = (data: Entry[]) => data.map((x) => x.EPOCH).sort()[data.length >> 1]
  if (median(rows) < median(previous)) throw Error('Received older orbital elements')
}
// Dev, preview and manual recovery share a disk lock, pause flag and last successful download.
export function catalogStore(dir = 'node_modules/.cache/orbitscope', base = 'public') {
  mkdirSync(dir, { recursive: true })
  const pause = dir + '/refresh-paused',
    lock = dir + '/catalog.lock'
  const memory = new Map<FileName, Buffer>()
  const version = new Map<FileName, number>()
  function attempted(file: FileName) {
    const path = dir + '/' + file + '.attempt'
    return existsSync(path) ? Number(readFileSync(path, 'utf8')) || 0 : 0
  }
  function due(file: FileName) {
    return (
      Date.now() - Math.max(timestamp(read(file)), attempted(file)) >= catalogs[file].hours * 3600000
    )
  }
  let queue = Promise.resolve()
  function read(file: FileName) {
    let data = memory.get(file) ?? readFileSync(base + '/' + file)
    const path = dir + '/' + file
    if (existsSync(path) && statSync(path).mtimeMs !== version.get(file)) {
      version.set(file, statSync(path).mtimeMs)
      try {
        const cached = readFileSync(path)
        if (timestamp(cached) > timestamp(data)) {
          verifyUpdate(
            file,
            JSON.parse(gunzipSync(cached).toString()),
            JSON.parse(gunzipSync(data).toString()),
          )
          data = cached
        }
      } catch {
        console.warn('Ignoring damaged catalog cache', file)
      }
    }
    memory.set(file, data)
    return data
  }
  async function update(file: FileName, recover = false) {
    const previous = read(file)
    const { hours, download } = catalogs[file]
    const now = Date.now()
    if (now - timestamp(previous) < hours * 3600000) return
    if (!recover && (existsSync(pause) || !due(file))) return
    atomic(dir + '/' + file + '.attempt', String(now))
    try {
      const items = await download()
      verifyUpdate(file, items, JSON.parse(gunzipSync(previous).toString()))
      const data = gzipSync(JSON.stringify(items))
      data.writeUInt32LE(Math.floor(Date.now() / 1000), 4)
      atomic(dir + '/' + file, data)
      memory.set(file, data)
    } catch (error) {
      if (error instanceof SourceResponseError)
        atomic(pause, new Date().toISOString() + ' ' + file + ' ' + error.message)
      throw error
    }
  }
  async function exclusive(task: () => Promise<void>) {
    try {
      mkdirSync(lock)
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err
      // Recover an abandoned lock only after all upstream timeouts have elapsed.
      if (Date.now() - statSync(lock).mtimeMs < 300000) throw Error('Catalog update in progress')
      rmdirSync(lock)
      mkdirSync(lock)
    }
    try {
      await task()
    } finally {
      rmdirSync(lock)
    }
  }
  return {
    async get(file: FileName) {
      if (!existsSync(pause) && due(file)) {
        queue = queue
          .then(() => exclusive(() => update(file)))
          .catch((e) => console.warn('Using saved ' + file, e))
      }
      await queue
      const data = read(file)
      const state = existsSync(pause)
        ? 'paused'
        : Date.now() - timestamp(data) >= catalogs[file].hours * 3600000
          ? 'stale'
          : 'enabled'
      return { data, checked: timestamp(data), state }
    },
    async resume() {
      if (!existsSync(pause)) throw Error('Refresh is already enabled.')
      await exclusive(async () => {
        await update('catalog.gz', true)
        await update('debris.gz', true)
        renameSync(pause, dir + '/last-pause')
      })
    },
  }
}
