import { filamentLines, compactFieldData, cosmicRecord, fieldData, type FieldKey } from './fields'
import { fieldTable, searchDeepSky } from './search'
import { compactRow, loadCompact } from './compact'

self.onmessage = async ({ data }) => {
  if (data.request) {
    const result = await searchDeepSky(data.query)
    postMessage({ ...result, request: data.request })
    return
  }
  const key: FieldKey = data.key
  try {
    if (key === 'stars' || key === 'quasars') {
      const compact = await loadCompact(key === 'stars' ? 'starfield' : 'quasarfield')
      if (data.row != null) {
        postMessage({
          key,
          object: cosmicRecord({ ...(await compactRow(compact, data.row)), source: key }),
        })
        return
      }
      const { vertices, lookup } = compactFieldData(compact, key, data.scale)
      postMessage(
        { key, vertices, lookup, scale: data.scale },
        { transfer: [vertices.buffer, lookup.buffer] },
      )
      return
    }
    const rows = await fieldTable(key)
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
    const lines = key === 'filaments' ? filamentLines(indices.map(i => rows[i])) : undefined
    postMessage(
      { key, vertices, lookup, lines, scale: data.scale },
      { transfer: [vertices.buffer, lookup.buffer, ...(lines ? [lines.buffer] : [])] },
    )
  } catch {
    postMessage({ key, failed: true })
  }
}
