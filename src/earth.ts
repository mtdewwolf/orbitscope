// Inverse orthographic projection. A cached globe only needs repainting when
// the camera or a surface layer changes, independently of the satellite clock.
const width = 4096
async function texture(name: string) {
  const img = new Image()
  img.src = '/textures/' + name + '.jpg'
  await img.decode()
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = width / 2
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(img, 0, 0)
  return ctx.getImageData(0, 0, width, width / 2).data
}

export async function loadEarth() {
  const [day, night, cloud] = await Promise.all(['earth', 'night', 'cloud'].map(texture))
  return function paint(
    canvas: HTMLCanvasElement,
    size: number,
    lon: number,
    lat: number,
    clouds: boolean,
    lights: boolean,
  ) {
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')!
    const pixels = ctx.createImageData(size, size)
    const out = pixels.data
    const sina = Math.sin(lat),
      cosa = Math.cos(lat)
    const center = width * (0.5 + lon / (Math.PI * 2))
    const scale = width / (Math.PI * 2)
    for (let j = 0; j < size; j++) {
      const y = 1 - (2 * j + 1) / size
      const span = Math.sqrt(1 - y * y)
      const start = Math.floor(((1 - span) * size) / 2)
      for (let i = start; i < size - start; i++) {
        const x = (2 * i + 1) / size - 1
        const z = Math.sqrt(Math.max(0, 1 - x * x - y * y))
        const tx = Math.floor(center + Math.atan2(x, z * cosa - y * sina) * scale) & (width - 1)
        const ty = Math.min(
          width / 2 - 1,
          Math.floor(width / 4 - Math.asin(y * cosa + z * sina) * scale),
        )
        const a = (ty * width + tx) * 4
        const b = (j * size + i) * 4
        const sun = lights ? -0.84 * x + 0.51 * y + 0.12 * z : 0.95
        const lit = Math.min(1, Math.max(0, (sun + 0.17) * 2.3))
        const brightness = 0.065 + lit * (0.48 + 0.59 * Math.max(0, sun))
        const c = clouds ? Math.min(1, cloud[a] * 0.0054) : 0
        const haze = (1 - z) * (1 - z)
        const limb = haze * haze * (0.18 + 0.82 * lit)
        const cities = (1 - lit) * Math.max(0, night[a] - 19)
        const ocean = Math.max(0, Math.min(1, (day[a + 2] - day[a] - 12) / 42))
        const base = (1 - c) * brightness
        const white = c * brightness
        out[b] = day[a] * (0.92 - 0.5 * ocean) * base + 226 * white + 2 + 1.85 * cities + limb * 112
        out[b + 1] = day[a + 1] * base + 242 * white + 6 + 1.19 * cities + limb * 179 + haze * lit * 22
        out[b + 2] =
          (day[a + 2] * 1.08 + 22 + ocean * 8) * base +
          262 * white +
          13 +
          0.55 * cities +
          limb * 222 +
          haze * lit * 54
        out[b + 3] = 255
      }
    }
    ctx.putImageData(pixels, 0, 0)
  }
}

export function starField(canvas: HTMLCanvasElement, w: number, h: number, dpr: number) {
  canvas.width = w * dpr
  canvas.height = h * dpr
  const ctx = canvas.getContext('2d')!
  ctx.scale(dpr, dpr)
  let seed = 12345
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let i = 0; i < (w * h) / 350; i++) {
    const r = 0.2 + random() ** 5 * 0.92
    const x = random() * w,
      y = random() * h
    ctx.fillStyle = 'rgba(205,227,255,' + (random() ** 2 * 0.72 + 0.18) + ')'
    if (r > 1) {
      ctx.shadowColor = '#89c5ff'
      ctx.shadowBlur = 5
    }
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.shadowBlur = 0
  }
}
