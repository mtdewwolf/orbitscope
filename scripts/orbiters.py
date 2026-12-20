"""Build body-fixed JPL Horizons samples for Moon and Mars close-ups."""
from pathlib import Path
import datetime as dt
import gzip
import json
import sys
import urllib.parse
import urllib.request

cache = Path(sys.argv[1])
cache.mkdir(parents=True, exist_ok=True)
tracks = []
for target, source, key, name, date, stop, minutes in [
    (301, -85, 'LRO', 'Lunar Reconnaissance Orbiter', '2026-12-12', '2026-12-22', 2),
    (499, -74, 'MRO', 'Mars Reconnaissance Orbiter', '2026-12-12', '2026-12-22', 2),
    (301, -1023, 'Orion', 'Artemis I · Orion', '2022-11-16 09:00', '2022-12-11 16:00', 10),
]:
    params = dict(COMMAND=target, CENTER='500@'+str(source), EPHEM_TYPE='OBSERVER',
                  START_TIME=date, STOP_TIME=stop, STEP_SIZE=f'{minutes} m',
                  CSV_FORMAT='YES', QUANTITIES='14,20', EXTRA_PREC='YES', RANGE_UNITS='KM')
    file = cache / key
    if not file.exists():
        query = urllib.parse.urlencode({k: f"'{v}'" for k, v in params.items()}, quote_via=urllib.parse.quote)
        with urllib.request.urlopen('https://ssd.jpl.nasa.gov/api/horizons.api?format=text&'+query, timeout=45) as response:
            text = response.read().decode()
        if '$$EOE' not in text:
            raise ValueError(text[:512])
        file.write_text(text)
    text = file.read_text()
    west = 'West-longitude positive' in text
    points = []
    for line in text.split('$$SOE')[1].split('$$EOE')[0].strip().splitlines():
        x = line.split(',')
        instant = dt.datetime.strptime(x[0].strip(), '%Y-%b-%d %H:%M').replace(tzinfo=dt.timezone.utc)
        lon = float(x[3]) * (-1 if west else 1)
        points.append([int(instant.timestamp()*1000), round((lon+180)%360-180, 5),
                       round(float(x[4]), 5), round(float(x[5]), 2)])
    tracks.append(dict(name=name, key=key, world='Moon' if target==301 else 'Mars', points=points))

Path('public/solar/orbiters.gz').write_bytes(gzip.compress(json.dumps(tracks, separators=(',', ':')).encode(), mtime=0))
