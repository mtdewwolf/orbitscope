export async function readCompressed(path: string, onHeaders?: (headers: Headers) => void) {
  const response = await fetch(path)
  if (!response.ok || !response.body) throw Error('Could not load ' + path)
  onHeaders?.(response.headers)
  // Static hosts may already have expanded .gz via Content-Encoding.
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return new TextDecoder().decode(bytes)
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
}
