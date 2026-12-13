import type { SolarObject } from './dynamics'

// Generate small projected texture sprites once. Lighting is applied relative
// to the projected Sun when drawing the actual scene.
const textures = new Map<string, HTMLCanvasElement>()
export const textureName = (body: SolarObject) =>
  body.kind === 'Planet' || body.kind === 'Star' ? body.name.toLowerCase() : 'moon'
const webbSprite = new Image()
export async function loadSprites(invalidate: () => void) {
  webbSprite.onload = invalidate
  webbSprite.src = '/solar/webb.svg'
  await Promise.all(
    ['sun', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'moon'].map(
      async (name) => {
        if (textures.has(name)) return
        const img = new Image()
        img.src = '/solar/' + name + '.jpg'
        try {
          await img.decode()
        } catch {
          return
        }
        const ctx = document.createElement('canvas').getContext('2d')!
        const w = (ctx.canvas.width = img.width),
          h = (ctx.canvas.height = img.height)
        ctx.drawImage(img, 0, 0)
        const src = ctx.getImageData(0, 0, w, h).data
        const s = 300
        ctx.canvas.width = ctx.canvas.height = s
        const pixels = ctx.createImageData(s, s)
        for (let j = 0; j < s; j++)
          for (let i = 0; i < s; i++) {
            const x = (2 * i + 1) / s - 1,
              y = (2 * j + 1) / s - 1,
              z = Math.sqrt(1 - x * x - y * y)
            if (!Number.isFinite(z)) continue
            const u = Math.floor(w * (0.5 + Math.atan2(x, z) / (Math.PI * 2)))
            const v = Math.floor(h * (0.5 + Math.asin(y) / Math.PI))
            const a = 4 * (v * w + u),
              b = 4 * (j * s + i)
            const gain = name === 'sun' ? 1.22 : 0.83 + 0.39 * z
            for (let channel = 0; channel < 3; channel++)
              pixels.data[b + channel] = src[a + channel] * gain
            pixels.data[b + 3] = 255
          }
        ctx.putImageData(pixels, 0, 0)
        textures.set(name, ctx.canvas)
        invalidate()
      },
    ),
  )
}

const tau = Math.PI * 2
function rings(ctx: CanvasRenderingContext2D, r: number, front: boolean) {
  ctx.save()
  ctx.rotate(-0.31)
  ctx.scale(1, 0.28)
  for (const [size, width, color] of [
    [1.35, 0.23, '#b4a08099'],
    [1.59, 0.25, '#f2daa5df'],
    [1.85, 0.18, '#cfb88ec9'],
    [1.97, 0.03, '#fff3cfbd'],
  ] as const) {
    ctx.beginPath()
    ctx.arc(0, 0, r * size, front ? 0 : Math.PI, front ? Math.PI : tau)
    ctx.strokeStyle = color
    ctx.lineWidth = r * width
    ctx.stroke()
  }
  ctx.restore()
}
export function drawObject(
  ctx: CanvasRenderingContext2D,
  body: SolarObject,
  x: number,
  y: number,
  r: number,
  angle: number,
  active: boolean,
) {
  const star = body.kind === 'Star',
    comet = body.kind === 'Comet',
    saturn = body.name === 'Saturn'
  const color = body.color
  ctx.save()
  ctx.translate(x, y)
  const glow = star ? 5.4 : active ? 3 : 1.7
  const fog = ctx.createRadialGradient(0, 0, r * 0.8, 0, 0, r * glow)
  fog.addColorStop(0, star ? '#fff4a3' : color + '61')
  fog.addColorStop(0.12, star ? '#ff9f36a6' : color + '24')
  fog.addColorStop(0.4, star ? '#ff831b30' : color + '0b')
  fog.addColorStop(1, star ? '#ff860000' : color + '00')
  ctx.fillStyle = fog
  ctx.fillRect(-r * glow, -r * glow, r * 2 * glow, r * 2 * glow)
  if (body.kind === 'Spacecraft') {
    if (webbSprite.naturalWidth) ctx.drawImage(webbSprite, -r, -r, 2 * r, 2 * r)
    ctx.beginPath()
    ctx.arc(0, 0, r + 6, 0, tau)
    ctx.strokeStyle = color
    ctx.lineWidth = 1.5
    ctx.stroke()
    ctx.restore()
    return
  }
  if (comet) {
    ctx.save()
    ctx.rotate(angle)
    // Overlap soft ion and dust plumes, pointing away from the Sun.
    for (let i = 0; i < 2; i++) {
      ctx.save()
      ctx.rotate(i ? 0.085 : -0.055)
      ctx.scale(i ? 1.04 : 0.78, i ? 0.09 : 0.18)
      const tail = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 13)
      tail.addColorStop(0, '#ecfffb')
      tail.addColorStop(0.16, i ? '#88f7ffc4' : '#67ffdb93')
      tail.addColorStop(0.5, i ? '#54caff44' : '#54d6ca30')
      tail.addColorStop(1, '#73d7ff00')
      ctx.fillStyle = tail
      ctx.fillRect(0, -r * 13, r * 13, r * 26)
      ctx.restore()
    }
    ctx.restore()
  }
  if (saturn) rings(ctx, r, false)
  const sprite = textures.get(textureName(body))
  ctx.save()
  ctx.beginPath()
  if (body.kind === 'Asteroid') {
    for (let i = 0; i < 11; i++) {
      const t = (tau * i) / 11
      ctx.lineTo(Math.cos(t) * r * (1 + 0.17 * Math.sin(3 * t)), Math.sin(t) * r * 0.8)
    }
    ctx.closePath()
  } else ctx.arc(0, 0, r, 0, tau)
  ctx.clip()
  ctx.fillStyle = color
  if (comet) {
    const core = ctx.createRadialGradient(0, 0, 0, 0, 0, r)
    core.addColorStop(0, 'white')
    core.addColorStop(0.35, '#ecfff9')
    core.addColorStop(0.75, '#8cfbeebe')
    core.addColorStop(1, '#3efff300')
    ctx.fillStyle = core
  }
  ctx.fillRect(-r, -r, 2 * r, 2 * r)
  if (sprite && !comet) ctx.drawImage(sprite, -r, -r, r * 2, r * 2)
  if (!comet) {
    const shade = ctx.createRadialGradient(
      -r * 0.5 * Math.cos(angle),
      -r * 0.5 * Math.sin(angle),
      0,
      -r * 0.42 * Math.cos(angle),
      -r * 0.42 * Math.sin(angle),
      r * 1.4,
    )
    shade.addColorStop(0, star ? '#fff69fa1' : '#ffffff08')
    shade.addColorStop(0.54, star ? '#ffdb5e36' : '#02051312')
    shade.addColorStop(0.94, star ? '#ff953648' : '#000312db')
    shade.addColorStop(1, star ? '#fff6c3' : '#02050fe6')
    ctx.fillStyle = shade
    ctx.fillRect(-r, -r, r * 2, r * 2)
  }
  ctx.restore()
  if (saturn) rings(ctx, r, true)
  if (active) {
    ctx.beginPath()
    ctx.arc(0, 0, r + 6, 0, tau)
    ctx.strokeStyle = color
    ctx.lineWidth = 1.5
    ctx.stroke()
  }
  ctx.restore()
}
