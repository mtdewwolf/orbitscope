// Keep the index warm for quick reopenings, then release its text and offset buffers.
export function releaseIdleIndex(ref: { current: Worker | null }) {
  const worker = ref.current
  if (!worker) return
  const timer = setTimeout(() => {
    if (ref.current !== worker) return
    worker.terminate()
    ref.current = null
  }, 30000)
  return () => clearTimeout(timer)
}
