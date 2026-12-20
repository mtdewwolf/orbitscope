export async function readBinary(path: string, onHeaders?: (headers: Headers) => void) {
  let response = await fetch(path)
  // Android Capacitor packages compressed assets as *.gz.bin so AAPT2 does not strip .gz.
  if (
    path.endsWith('.gz') &&
    (!response.ok || (response.headers.get('content-type') || '').includes('text/html'))
  ) {
    response = await fetch(path + '.bin')
  }
  if (!response.ok || !response.body) throw Error('Could not load ' + path)
  onHeaders?.(response.headers)
  // Static hosts may already have expanded .gz via Content-Encoding.
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes.buffer
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}

export async function readCompressed(path: string, onHeaders?: (headers: Headers) => void) {
  return new TextDecoder().decode(await readBinary(path, onHeaders))
}
