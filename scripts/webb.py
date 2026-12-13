"""Rebuild the Webb Earth-relative track from two JPL Horizons vector tables."""
import gzip
import json
import math
from pathlib import Path
import re
import sys
import urllib.parse
import urllib.request

cache = Path(sys.argv[1])
cache.mkdir(parents=True, exist_ok=True)


def vectors(target, step, stop):
    file = cache / f'{target}-{step[2]}.txt'
    if not file.exists():
        params = dict(COMMAND=target, CENTER='500@399', EPHEM_TYPE='VECTORS',
                      TIME_TYPE='UT', START_TIME='2021-12-25 14:00', STOP_TIME=stop,
                      STEP_SIZE=step, VEC_TABLE='1', CSV_FORMAT='YES', VEC_LABELS='NO',
                      OUT_UNITS='KM-S', REF_PLANE='ECLIPTIC')
        query = urllib.parse.urlencode({k: f"'{v}'" for k, v in params.items()},
                                       quote_via=urllib.parse.quote)
        url = 'https://ssd.jpl.nasa.gov/api/horizons.api?format=text&' + query
        with urllib.request.urlopen(url, timeout=60) as source:
            text = source.read().decode()
        if '$$EOE' not in text:
            raise ValueError(text[:500])
        file.write_text(text)
    text = file.read_text()
    if target == '-170':
        # Do not silently promote predictions when updating the saved solution.
        if not re.search(r'DEFINITIVE_EPHEMERIS.*2026-Dec-07 00:01', text):
            raise ValueError('Review the new definitive trajectory cutoff and update prediction time.')
    for row in text.split('$$SOE')[1].split('$$EOE')[0].strip().splitlines():
        jd, _, x, y, z, *_ = row.split(',')
        yield round((float(jd) - 2459574.083333333) * 24), (float(x), float(y), float(z))


samples = {}
for step, stop in [('1 d', '2031-12-06 14:00'), ('1 h', '2021-12-28 14:00')]:
    for (hour, p), (sun_hour, s) in zip(vectors('-170', step, stop), vectors('10', step, stop), strict=True):
        assert hour == sun_hour
        # Rotate into the Sun–Earth frame. +X points away from the Sun,
        # +Y lies in the ecliptic, +Z completes a right-handed basis.
        r = math.hypot(*s)
        a, b, c = (-v / r for v in s)
        d = math.hypot(a, b)
        x, y, z = p
        samples[hour] = [hour, round(x*a+y*b+z*c), round((y*a-x*b)/d),
                         round(z*d-(x*a+y*b)*c/d), round(math.dist(p,s))]
rows = sorted(samples.values())
assert rows[0][0] == 0 and all(0 < b[0]-a[0] <= 24 for a, b in zip(rows, rows[1:]))
data = dict(start='2021-12-25T14:00:00Z', prediction='2026-12-07T00:00:00Z', rows=rows)
Path('public/solar/webb.gz').write_bytes(gzip.compress(json.dumps(data, separators=(',', ':')).encode(),mtime=0))
print(len(rows), rows[0], rows[-1])
