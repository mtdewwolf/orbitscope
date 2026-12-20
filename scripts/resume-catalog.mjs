import { catalogStore } from './catalog-cache.ts'
const cache = catalogStore()
await cache.resume()
console.log(
  'CelesTrak updates resumed. Previous error retained in node_modules/.cache/orbitscope/last-pause.',
)
