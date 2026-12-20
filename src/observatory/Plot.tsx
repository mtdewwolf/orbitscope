import { Drive } from '../universe/Drive'
import { useEffect, useRef, useState } from 'react'
import { pretty, type Datum } from './catalog'
import { radioRange } from './guides'

export function Chart({ values }: { values: number[] }) {
  const min = Math.min(...values),
    max = Math.max(...values)
  const points = values
    .map((v, i) =>
      [(300 * i) / Math.max(1, values.length - 1), 81 - (70 * (v - min)) / (max - min || 1)].join(','),
    )
    .join(' ')
  return (
    <div>
      <svg className="obs-chart" viewBox="0 0 300 90">
        <polygon points={'0,90 ' + points + ' 300,90'} fill="#48ddfa1c" />
        <polyline
          points={points}
          fill="none"
          stroke="#5ce4ff"
          strokeWidth="1.6"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <small>
        Low {pretty(min)} · High {pretty(max)} · {values.length.toLocaleString()} samples
      </small>
    </div>
  )
}
function Model({ id, time }: { id: string; time: number }) {
  const [u, set] = useState(0.4)
  const [fuel, setFuel] = useState(100)
  const pts = (count: number, fn: (i: number) => [number, number], color = '#a2dfff', r = 1) =>
    Array.from({ length: count }, (_, i) => {
      const [x, y] = fn(i)
      return <circle key={i} cx={x} cy={y} r={r} fill={color} />
    })
  const orbit = (r: number, color = '#506683') => <circle r={r} fill="none" stroke={color} />
  const dot = (x: number, y: number, r = 5, fill = '#ffd482') => (
    <circle cx={x} cy={y} r={r} fill={fill} />
  )
  const polar = (t: number, r: number): [number, number] => [Math.cos(t) * r, Math.sin(t) * r]
  let graphic,
    label = ''
  const angle = u * 2 * Math.PI
  if (id === 'collision' || id === 'breakup') {
    // Circular orbits of slightly different radii shear apart under Kepler's third law.
    const elapsed = u * 48
    label = elapsed.toFixed(1) + ' h since breakup · illustrative fragment motion'
    graphic = (
      <>
        {dot(0, 0, 45, '#2c6890')}
        {orbit(72)}
        {[1, -1].slice(0, id === 'collision' ? 2 : 1).map((sign) => (
          <g key={sign}>
            {pts(
              160,
              (i) => {
                const period = 1.7 * (1 + 0.035 * Math.sin(i * 17))
                const theta = (sign * elapsed * 2 * Math.PI) / period
                const r = 72 + 5 * Math.sin(i * 17) * (1 - Math.cos(theta))
                return [
                  r * Math.cos(theta),
                  r * Math.sin(theta) * 0.64 + Math.sin(i * 11) * Math.sin(theta) * 5,
                ]
              },
              sign === 1 ? '#ffb451' : '#5ee6fc',
              1.2,
            )}
          </g>
        ))}
      </>
    )
  } else if (id === 'expansion') {
    const z = 1101 ** (1 - u) - 1
    label =
      'Redshift ' + pretty(z) + ' · CMB ' + pretty(2.725 * (1 + z)) + ' K · scale ' + pretty(1 / (1 + z))
    graphic = (
      <>
        {pts(160, (i) => polar(i * 2.4, (0.04 + 0.96 * u) * Math.sqrt(i) * 8), '#ffbd7f', 1.7)}
        {orbit(84)}
        {dot(0, 0, 3)}
      </>
    )
  } else if (id === 'filaments') {
    label = 'Matter concentration · ' + Math.round(100 * u) + '%'
    graphic = pts(
      850,
      (i) => {
        const x = (((i * 373) % 850) - 425) * 0.4,
          y = (((i * 191) % 859) - 430) * 0.215
        return [
          x + u * 14 * Math.sin(x * 0.058 + y * 0.026),
          y + u * 15 * Math.sin(y * 0.061 - x * 0.014),
        ]
      },
      '#a2abfc',
      1.2,
    )
  } else if (id === 'lens') {
    const b = (u - 0.5) * 4
    label = 'Source offset ' + b.toFixed(2) + ' Einstein radii'
    graphic = (
      <>
        {orbit(54)}
        {dot(0, 0, 16, '#03040a')}
        {dot(b * 54, 0, 4, '#ffcb70')}
        {Math.abs(b) < 0.02
          ? orbit(54, '#56eaff')
          : [1, -1].map((sign) => (
              <g key={sign}>{dot(27 * (b + sign * Math.sqrt(b * b + 4)), 0, 5, '#5ee2ff')}</g>
            ))}
      </>
    )
  } else if (id === 'merger') {
    label = 'Encounter progress · ' + Math.round(u * 100) + '%'
    graphic = [1, -1].map((sign) => (
      <g
        key={sign}
        transform={'translate(' + (1 - u) * 100 * sign + ' ' + 30 * Math.sin(angle) * sign + ')'}
      >
        {pts(
          310,
          (i) => polar(i * 0.09 + u * 6 + Math.PI * (i % 2), i * 0.14 * (1 + u * Math.sin(i * 0.055))),
          sign === 1 ? '#8cdfff' : '#ffb28a',
        )}
      </g>
    ))
  } else if (id === 'stellar') {
    label =
      u < 0.5 ? 'Main sequence' : u < 0.76 ? 'Red giant' : u < 0.9 ? 'Planetary nebula' : 'White dwarf'
    graphic = (
      <>
        {orbit(39)}
        {orbit(65)}
        {dot(
          0,
          0,
          u < 0.5 ? 15 + u * 8 : u < 0.76 ? 20 + 220 * (u - 0.5) : 5,
          u < 0.5 ? '#ffc754' : u < 0.76 ? '#fa7958' : '#c9e8ff',
        )}
        {u > 0.76 && pts(180, (i) => polar(i * 2.4, (u - 0.76) * (200 + i)), '#6ed9ff')}
        {dot(...polar(angle, 65), 4, '#81b5ff')}
      </>
    )
  } else if (id === 'field') {
    label =
      'Relative pressure ×' +
      pretty(1 + 9 * u) +
      ' · idealized dayside size ×' +
      pretty((1 + u * 9) ** (-1 / 6))
    graphic = (
      <g transform="translate(-42 0)">
        {[1, -1].map((s) => (
          <path
            key={s}
            d={
              'M200 ' +
              s * 80 +
              ' Q' +
              -170 * (1 + u * 9) ** (-1 / 6) +
              ' ' +
              s * 96 +
              ' ' +
              -86 * (1 + u * 9) ** (-1 / 6) +
              ' 0'
            }
            stroke="#60dfff"
            strokeWidth="2"
            fill="none"
          />
        ))}
        {[24, 42].map((r) => (
          <ellipse
            key={r}
            rx={r}
            ry={r * 0.7}
            stroke="#e7a85b"
            strokeWidth={7}
            fill="none"
            opacity=".65"
          />
        ))}
        {dot(0, 0, 13, '#4c9cef')}
      </g>
    )
  } else if (id === 'radio') {
    const y = 1974 + Math.round(u * 200)
    label =
      'Year ' +
      y +
      ' · ' +
      pretty(radioRange(Date.UTC(y, 10, 16))) +
      ' ly · today ' +
      pretty(radioRange(time)) +
      ' ly'
    graphic = (
      <>
        {dot(-142, 0)}
        <path d={'M-142 0 l' + u * 280 + ' -23 v46Z'} fill="#61d6ff55" />
        {dot(-142 + u * 280, 0, 3, '#71f1ff')}
      </>
    )
  } else if (id === 'fuel' || id === 'power') {
    const rate = 0.1 + u * 9.9
    label =
      id === 'power'
        ? Math.round(u * 25) + ' years · ~' + Math.round(u * 25) * 4 + ' W lost'
        : rate.toFixed(2) + ' kg/year · ' + pretty(fuel / rate) + ' years'
    graphic = (
      <>
        <rect x="-140" y="-13" width="280" height="26" rx="6" fill="#21344d" />
        <rect
          x="-140"
          y="-13"
          width={280 * (id === 'power' ? u : Math.min(1, fuel / rate / 50))}
          height="26"
          rx="6"
          fill="#69e2be"
        />
      </>
    )
  } else if (id === 'outer') {
    label = pretty(10 ** (u * 5)) + ' AU · Kuiper Belt ~30–50 AU · distant cloud beyond'
    graphic = (
      <>
        {[1, 2, 3, 4, 5].map((i) => (
          <g key={i}>{orbit(i * 17)}</g>
        ))}
        {pts(100, (i) => polar(i * 1.57, 25 + (i % 4)))}
        {pts(180, (i) => polar(i * 1.63, 58 + (i % 27)), '#af97ff')}
        {dot(0, 0, 4)}
        {dot(u * 85, 0, 3, '#57f')}
      </>
    )
  } else {
    label =
      id === 'trojans'
        ? 'Jupiter and the L4 / L5 swarms'
        : 'L1 · SOHO     L2 · Webb     L3 · opposite Earth'
    graphic = (
      <g>
        {orbit(70)}
        {dot(0, 0, 10)}
        {dot(...polar(angle, 70), 7, '#64bcff')}
        {[1, -1].map((s) => (
          <g key={s}>
            {pts(
              52,
              (i) => polar(angle + (s * Math.PI) / 3 + Math.sin(i * 3) * 0.17, 70 + Math.cos(i * 4) * 5),
              '#75ebca',
              1.5,
            )}
          </g>
        ))}
        {id === 'lagrange' &&
          [52, 88, -70].map((r, i) => (
            <g key={i}>
              {dot(...polar(angle, r), 3, '#ff8b83')}
              <text x={polar(angle, r)[0] + 4} y={polar(angle, r)[1]} fill="white" fontSize={10}>
                L{i + 1}
              </text>
            </g>
          ))}
      </g>
    )
  }
  return (
    <div className="obs-model">
      <svg viewBox="-180 -100 360 200">{graphic}</svg>
      {id === 'fuel' && (
        <label>
          Usable kg{' '}
          <input
            type="number"
            value={fuel}
            min={0}
            onChange={(e) => setFuel(Math.max(0, +e.target.value))}
          />
        </label>
      )}
      <input
        type="range"
        min="0"
        max="1"
        step=".005"
        value={u}
        aria-label="Adjust model"
        onChange={(e) => set(+e.target.value)}
      />
      <small>{label}</small>
    </div>
  )
}
function Grid({ row }: { row: Datum }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = ref.current!.getContext('2d')!
    ctx.clearRect(0, 0, 720, 360)
    if (row.kind === 'Density') {
      const max = Math.max(...row.series!.flat())
      row.series!.forEach((bins, y) =>
        bins.forEach((n, x) => {
          ctx.fillStyle = 'rgba(66,221,255,' + (0.04 + (0.96 * Math.log1p(n)) / Math.log1p(max)) + ')'
          ctx.fillRect(x * 20, (17 - y) * 20, 18, 18)
        }),
      )
    } else if (row.kind === 'Decay estimate') {
      ctx.fillStyle = '#ffb65e'
      for (const [lon, lat] of row.series!)
        ctx.fillRect(((lon + 180) % 360) * 2 - 2, (90 - lat) * 2 - 2, 5, 5)
    } else
      for (const [lon, lat, intensity] of row.series!) {
        if (intensity < 3) continue
        ctx.fillStyle =
          'hsla(' + (160 - intensity) + ',95%,60%,' + Math.min(1, 0.16 + intensity / 35) + ')'
        ctx.fillRect(((lon + 180) % 360) * 2, (90 - lat) * 2, 2, 2)
      }
  }, [row])
  return (
    <canvas
      className={row.kind === 'Density' ? 'obs-heat' : 'obs-world'}
      ref={ref}
      width={720}
      height={360}
    />
  )
}
export function Plot({ row, time }: { row: Datum; time: number }) {
  if (row.kind === 'Milestone' && (row.name.includes('Fengyun') || row.name.includes('Iridium')))
    return <Model id={row.name.includes('Iridium') ? 'collision' : 'breakup'} time={time} />
  if (row.kind === 'Interactive model') return <Model id={row.id} time={time} />
  if (row.points?.length) return <Chart values={row.points} />
  if (row.series) return row.kind === 'Mars traverse' ? <Drive data={row.series} /> : <Grid row={row} />
  if (row.hz)
    return <Chart values={Array.from({ length: 151 }, (_, i) => Math.cos((i * Math.PI) / 25) ** 32)} />
  if (row.lat != null && row.lon != null) {
    const surface = row.source === 'landers' ? row.kind.toLowerCase() : 'earth'
    if (!['earth', 'moon', 'mars', 'mercury', 'venus'].includes(surface)) return null
    return (
      <div className="obs-world" style={{ backgroundImage: 'url(/solar/' + surface + '.jpg)' }}>
        <i style={{ left: (row.lon + 180) / 3.6 + '%', top: (90 - row.lat) / 1.8 + '%' }} />
      </div>
    )
  }
  return null
}
