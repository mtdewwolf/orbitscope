"""Fetch real JPL Horizons trajectories for active deep-space missions and JPL CAD NEA close approaches."""
import datetime as dt
import gzip
import json
import math
from pathlib import Path
import sys
import urllib.parse
import urllib.request

cache = Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/orbitscope-deepspace')
cache.mkdir(parents=True, exist_ok=True)

MISSIONS = [
    {
        'id': 'VGR1',
        'command': '-31',
        'name': 'Voyager 1',
        'agency': 'NASA / JPL',
        'launched': '1977-09-05',
        'target': 'Interstellar Space',
        'status': 'Active · Interstellar medium',
        'color': '#f9c74f',
        'start': '1977-09-06',
        'stop': '2030-12-31',
        'step': '7 d',
    },
    {
        'id': 'VGR2',
        'command': '-32',
        'name': 'Voyager 2',
        'agency': 'NASA / JPL',
        'launched': '1977-08-20',
        'target': 'Interstellar Space',
        'status': 'Active · Interstellar medium',
        'color': '#90e0ef',
        'start': '1977-08-21',
        'stop': '2030-12-31',
        'step': '7 d',
    },
    {
        'id': 'NHOR',
        'command': '-98',
        'name': 'New Horizons',
        'agency': 'NASA / JHUAPL',
        'launched': '2006-01-19',
        'target': 'Kuiper Belt',
        'status': 'Active · Outer Kuiper Belt',
        'color': '#c77dff',
        'start': '2006-01-20',
        'stop': '2030-12-31',
        'step': '5 d',
    },
    {
        'id': 'PSP',
        'command': '-96',
        'name': 'Parker Solar Probe',
        'agency': 'NASA / JHUAPL',
        'launched': '2018-08-12',
        'target': 'Solar Corona',
        'status': 'Active · Heliocentric perihelion dives',
        'color': '#ff7b54',
        'start': '2018-08-13',
        'stop': '2029-12-31',
        'step': '1 d',
    },
    {
        'id': 'ECLIP',
        'command': '-159',
        'name': 'Europa Clipper',
        'agency': 'NASA / JPL',
        'launched': '2024-10-14',
        'target': 'Jupiter / Europa',
        'status': 'En route to Jupiter (arrival Apr 2030)',
        'color': '#64dfdf',
        'start': '2024-10-15',
        'stop': '2030-04-10',
        'step': '5 d',
    },
    {
        'id': 'PSYC',
        'command': '-255',
        'name': 'Psyche',
        'agency': 'NASA / ASU / JPL',
        'launched': '2023-10-13',
        'target': '16 Psyche (Metal Asteroid)',
        'status': 'En route to 16 Psyche (arrival Aug 2029)',
        'color': '#f4a261',
        'start': '2023-10-14',
        'stop': '2029-02-26',
        'step': '5 d',
    },
    {
        'id': 'LUCY',
        'command': '-49',
        'name': 'Lucy',
        'agency': 'NASA / SwRI',
        'launched': '2021-10-16',
        'target': 'Jupiter Trojan Asteroids',
        'status': 'Active · En route to Trojan Eurybates (Aug 2027)',
        'color': '#80ed99',
        'start': '2021-10-17',
        'stop': '2030-12-31',
        'step': '5 d',
    },
    {
        'command': '-28',
        'id': 'JUICE',
        'name': 'JUICE',
        'agency': 'ESA',
        'target': 'Jupiter and icy moons',
        'launched': '2023-04-14',
        'color': '#56e0aa',
        'status': 'Heliocentric trajectory',
        'start': '2023-04-15',
        'stop': '2030-01-01',
        'step': '3 d'
    },
    {
        'command': '-144',
        'id': 'SOLO',
        'name': 'Solar Orbiter',
        'agency': 'ESA / NASA',
        'target': 'Sun',
        'launched': '2020-02-10',
        'color': '#ffc05f',
        'status': 'Heliocentric trajectory',
        'start': '2020-02-11',
        'stop': '2027-01-01',
        'step': '3 d'
    },
    {
        'command': '-121',
        'id': 'BEPI',
        'name': 'BepiColombo MPO',
        'agency': 'ESA / JAXA',
        'target': 'Mercury',
        'launched': '2018-10-20',
        'color': '#9ca2ff',
        'status': 'Heliocentric trajectory',
        'start': '2018-10-21',
        'stop': '2026-11-01',
        'step': '3 d'
    },
    {
        'command': '-82',
        'id': 'CASS',
        'name': 'Cassini',
        'agency': 'NASA / ESA / ASI',
        'target': 'Saturn',
        'launched': '1997-10-15',
        'color': '#eab785',
        'status': 'Historical mission',
        'start': '1997-10-16',
        'stop': '2017-09-15',
        'step': '3 d'
    },
    {
        'command': '-226',
        'id': 'ROSE',
        'name': 'Rosetta',
        'agency': 'ESA',
        'target': 'Comet 67P',
        'launched': '2004-03-02',
        'color': '#cda0e6',
        'status': 'Historical mission',
        'start': '2004-03-03',
        'stop': '2016-09-30',
        'step': '3 d'
    },
    {
        'command': '-77',
        'id': 'GALI',
        'name': 'Galileo',
        'agency': 'NASA / JPL',
        'target': 'Jupiter and moons',
        'launched': '1989-10-18',
        'color': '#f4a261',
        'status': 'Historical mission · Jupiter orbiter',
        'start': '1989-10-20',
        'stop': '2003-09-21',
        'step': '7 d'
    },
    {
        'command': '-61',
        'id': 'JUNO',
        'name': 'Juno',
        'agency': 'NASA / JPL',
        'target': 'Jupiter',
        'launched': '2011-08-05',
        'color': '#84dcc6',
        'status': 'Active · Jupiter orbiter',
        'start': '2011-08-06',
        'stop': '2026-12-31',
        'step': '5 d'
    },
    {
        'command': '-236',
        'id': 'MESS',
        'name': 'MESSENGER',
        'agency': 'NASA / JHUAPL / Carnegie',
        'target': 'Mercury',
        'launched': '2004-08-03',
        'color': '#b8c0ff',
        'status': 'Historical mission · Mercury orbiter',
        'start': '2004-08-04',
        'stop': '2015-04-30',
        'step': '5 d'
    },
    {
        'command': '-203',
        'id': 'DAWN',
        'name': 'Dawn',
        'agency': 'NASA / JPL',
        'target': 'Vesta and Ceres',
        'launched': '2007-09-27',
        'color': '#ffd166',
        'status': 'Historical mission · Asteroid belt orbiter',
        'start': '2007-09-28',
        'stop': '2018-11-01',
        'step': '5 d'
    },
    {
        'command': '-227',
        'id': 'KEPL',
        'name': 'Kepler',
        'agency': 'NASA / JPL',
        'target': 'Earth-trailing heliocentric orbit',
        'launched': '2009-03-07',
        'color': '#cdb4db',
        'status': 'Historical mission · Exoplanet survey',
        'start': '2009-03-08',
        'stop': '2018-10-30',
        'step': '5 d'
    },
    {
        'command': '-79',
        'id': 'SPIT',
        'name': 'Spitzer',
        'agency': 'NASA / JPL / Caltech',
        'target': 'Earth-trailing heliocentric orbit',
        'launched': '2003-08-25',
        'color': '#ffafcc',
        'status': 'Historical mission · Infrared observatory',
        'start': '2003-08-26',
        'stop': '2020-01-30',
        'step': '10 d'
    },
    {
        'command': '-23',
        'id': 'PION',
        'name': 'Pioneer 10',
        'agency': 'NASA / ARC',
        'target': 'Jupiter and interstellar space',
        'launched': '1972-03-03',
        'color': '#f9c74f',
        'status': 'Historical mission · Outer Solar System',
        'start': '1972-03-04',
        'stop': '1990-01-01',
        'step': '30 d'
    },
    {
        'command': '-24',
        'id': 'PIO2',
        'name': 'Pioneer 11',
        'agency': 'NASA / ARC',
        'target': 'Jupiter, Saturn and interstellar space',
        'launched': '1973-04-06',
        'color': '#90e0ef',
        'status': 'Historical mission · Outer Solar System',
        'start': '1973-04-07',
        'stop': '1990-01-01',
        'step': '30 d'
    },
    {
        'id': 'DART',
        'name': 'DART',
        'command': '-135',
        'agency': 'NASA / JHUAPL',
        'launched': '2021-11-24',
        'target': 'Dimorphos',
        'status': 'Historical mission · Asteroid deflection',
        'color': '#f99066',
        'start': '2021-11-25',
        'stop': '2022-09-26',
        'step': '1 d',
    },
    {
        'id': 'STARDUST',
        'name': 'Stardust',
        'command': '-29',
        'agency': 'NASA / JPL',
        'launched': '1999-02-07',
        'target': 'Wild 2 and Tempel 1',
        'status': 'Historical mission · Comet sample return and NExT',
        'color': '#95eaff',
        'start': '1999-02-08',
        'stop': '2011-03-12',
        'step': '5 d',
    },
    {
        'id': 'HAYABUSA',
        'name': 'Hayabusa',
        'command': '-130',
        'agency': 'JAXA / ISAS',
        'launched': '2003-05-09',
        'target': 'Earth return from Itokawa',
        'status': 'Historical mission · Return leg only',
        'color': '#d1b2ff',
        'start': '2009-12-05',
        'stop': '2010-06-13',
        'step': '1 d',
    },
    {
        'id': 'ULYSSES',
        'name': 'Ulysses',
        'command': '-55',
        'agency': 'ESA / NASA',
        'launched': '1990-10-06',
        'target': 'Solar poles via Jupiter',
        'status': 'Historical mission · Solar polar orbit',
        'color': '#ffce77',
        'start': '1990-10-07',
        'stop': '2009-06-30',
        'step': '7 d',
    },
]

JD_UNIX_EPOCH = 2440587.5
AU_KM = 149597870.7
DAY_SEC = 86400.0


def fetch_mission(m):
    file = cache / f"{m['id']}-{m['start']}-{m['stop']}-{m['step'].replace(' ', '')}.txt"
    if not file.exists():
        params = dict(
            COMMAND=m['command'],
            CENTER='500@10',
            EPHEM_TYPE='VECTORS',
            TIME_TYPE='UT',
            START_TIME=m['start'],
            STOP_TIME=m['stop'],
            STEP_SIZE=m['step'],
            VEC_TABLE='2',
            CSV_FORMAT='YES',
            VEC_LABELS='NO',
            OUT_UNITS='AU-D',
            REF_PLANE='ECLIPTIC',
        )
        query = urllib.parse.urlencode(
            {k: f"'{v}'" for k, v in params.items()},
            quote_via=urllib.parse.quote,
        )
        url = 'https://ssd.jpl.nasa.gov/api/horizons.api?format=text&' + query
        req = urllib.request.Request(url, headers={'User-Agent': 'OrbitScope/1.0'})
        with urllib.request.urlopen(req, timeout=60) as src:
            text = src.read().decode()
        if '$$EOE' not in text:
            raise ValueError(f"{m['id']} Horizons error:\n{text[:700]}")
        file.write_text(text)
    text = file.read_text()
    rows = []
    start_day = None
    for line in text.split('$$SOE')[1].split('$$EOE')[0].strip().splitlines():
        parts = [p.strip() for p in line.split(',')]
        jd = float(parts[0])
        day_unix = round((jd - JD_UNIX_EPOCH), 4)
        if start_day is None:
            start_day = day_unix
        x, y, z = float(parts[2]), float(parts[3]), float(parts[4])
        vx, vy, vz = float(parts[5]), float(parts[6]), float(parts[7])
        speed_kms = math.sqrt(vx * vx + vy * vy + vz * vz) * AU_KM / DAY_SEC
        rows.append([
            round(day_unix - start_day, 2),
            round(x, 5),
            round(y, 5),
            round(z, 5),
            round(speed_kms, 2),
        ])
    return {
        'id': m['id'],
        'name': m['name'],
        'agency': m['agency'],
        'launched': m['launched'],
        'target': m['target'],
        'status': m['status'],
        'color': m['color'],
        'startDay': start_day,
        'rows': rows,
    }


def fetch_nea():
    url = (
        'https://ssd-api.jpl.nasa.gov/cad.api'
        '?dist-max=0.05&date-min=2026-12-01&date-max=2027-06-30'
        '&diameter=true&fullname=true&sort=date&limit=120'
    )
    req = urllib.request.Request(url, headers={'User-Agent': 'OrbitScope/1.0'})
    with urllib.request.urlopen(req, timeout=30) as src:
        raw = json.loads(src.read().decode())
    fields = raw.get('fields', [])
    idx = {name: i for i, name in enumerate(fields)}
    items = []
    for row in raw.get('data', []):
        des = row[idx['des']]
        fullname = (row[idx['fullname']] or des).strip()
        cd = row[idx['cd']]
        dist_au = float(row[idx['dist']])
        dist_min_au = float(row[idx['dist_min']])
        v_rel = float(row[idx['v_rel']])
        h = float(row[idx['h']]) if row[idx['h']] is not None else None
        diam_raw = row[idx['diameter']] if 'diameter' in idx else None
        diameter_km = float(diam_raw) if diam_raw is not None else None
        items.append({
            'des': des,
            'fullname': fullname,
            'cd': cd,
            'distAu': round(dist_au, 6),
            'distLd': round(dist_au * AU_KM / 384400.0, 2),
            'distMinAu': round(dist_min_au, 6),
            'vRel': round(v_rel, 2),
            'h': round(h, 2) if h is not None else None,
            'diameterKm': round(diameter_km, 4) if diameter_km is not None else None,
        })
    return {
        'source': 'JPL SBDB Close-Approach Data API',
        'fetched': dt.datetime.now(dt.timezone.utc).isoformat(),
        'count': len(items),
        'items': items,
    }


# Reuse the prior mission if the upstream service is down.
output = Path('public/solar/deepspace.gz')
existing = {m['id']:m for m in json.loads(gzip.decompress(output.read_bytes()))['missions']} if output.exists() else {}
missions_out = []
for m in MISSIONS:
    try:
        previous = existing.get(m['id'])
        requested = (dt.date.fromisoformat(m['start']) - dt.date(1970, 1, 1)).days
        reuse = '--extend' in sys.argv and previous and previous['startDay'] <= requested
        res = previous if reuse else fetch_mission(m)
        print(f"{m['id']} ({m['name']}): {len(res['rows'])} rows, startDay={res['startDay']}")
        missions_out.append(res)
    except Exception as e:
        if m['id'] in existing:
            missions_out.append(existing[m['id']])
        else:
            raise
        print(f"WARN {m['id']}: {e}", file=sys.stderr)

payload = {
    'source': 'JPL Horizons Heliocentric Ecliptic J2000',
    'fetched': dt.datetime.now(dt.timezone.utc).isoformat(),
    'missions': missions_out,
}
gz_bytes = gzip.compress(json.dumps(payload, separators=(',', ':')).encode(), mtime=0)
Path('public/solar/deepspace.gz').write_bytes(gz_bytes)
print(f"Wrote public/solar/deepspace.gz ({len(gz_bytes)} bytes, {len(missions_out)} missions)")

# Keep search, layer classification and trajectory rendering in sync with the archive.
index = [{k: m[k] for k in ('id', 'name', 'color')} for m in missions_out]
Path('src/solar/missionIndex.json').write_text(json.dumps(index, indent=2) + '\n')

if '--extend' in sys.argv:
    sys.exit(0)
nea = fetch_nea()
Path('public/solar/nea.json').write_text(json.dumps(nea, separators=(',', ':')))
print(f"Wrote public/solar/nea.json ({nea['count']} close approaches)")
