import { table } from '../observatory/feeds'
import type { Datum } from '../observatory/catalog'
import { fieldData, cosmicRecord, type FieldKey } from './fields'
const catalogs = new Map<FieldKey, Promise<Datum[]>>()
self.onmessage = async ({ data }) => {
  const key: FieldKey = data.key
  try {
    if (!catalogs.has(key)) catalogs.set(key, table(key))
    const rows = await catalogs.get(key)!
    if (data.row != null) {
      const row = rows[data.row]
      postMessage({
        key,
        object: cosmicRecord(
          { ...row, source: key },
          key === 'worlds' ? rows.filter((x) => x.host === row.host) : undefined,
        ),
      })
      return
    }
    const { vertices, indices } = fieldData(rows, key, data.scale)
    const lookup = new Uint32Array(indices)
    postMessage(
      { key, vertices, lookup, scale: data.scale },
      { transfer: [vertices.buffer, lookup.buffer] },
    )
  } catch {
    catalogs.delete(key)
    postMessage({ key, failed: true })
  }
}
