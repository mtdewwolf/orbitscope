"""Build local history indices from SATCAT, JPL and Minor Planet Center archives."""
import csv
import gzip
import html
import json
from pathlib import Path
import re
import sys

raw, satcat = Path(sys.argv[1]), Path(sys.argv[2])
dest = Path("public/history")
dest.mkdir(exist_ok=True)
solar = Path("public/solar")


def read(path):
    return json.loads(gzip.decompress(path.read_bytes()))


def pack(file, data):
    text = data if isinstance(data, str) else json.dumps(data, separators=(',', ':'))
    (dest / file).write_bytes(gzip.compress(text.encode(), compresslevel=6, mtime=0))


data = read(solar / "objects.gz")
# Match the unique catalog number and international designator. A debris
# launch date describes the parent launch, not the fragmentation event.
ids = {r["NORAD_CAT_ID"]: r["OBJECT_ID"] for file in ["catalog", "debris"]
       for r in read(Path("public") / (file + ".gz"))}
earth = {}
with satcat.open(encoding="utf-8-sig") as src:
    for row in csv.DictReader(src):
        key = int(row["NORAD_CAT_ID"])
        if ids.get(key) == row["OBJECT_ID"] and row["LAUNCH_DATE"]:
            earth[key] = [row["OBJECT_ID"], row["LAUNCH_DATE"], row["LAUNCH_SITE"]]
pack("earth.gz", earth)
print("Launch dates", len(earth), "of", len(ids))


def normalize(name):
    return re.sub(r"[ /_]", "", name)


aliases = {"Magaclite": "Megaclite", "Philophrosyn": "Philophrosyne"}
discoveries = {}
for row in re.findall('<tr.*?>(.*?)</tr>', (raw / "moons.html").read_text(), re.S):
    cells = [html.unescape(re.sub('<[^>]*>', '', c)).strip()
             for c in re.findall('<td.*?>(.*?)</td>', row, re.S)]
    if len(cells) == 6:
        for name in cells[1:3]:
            if name:
                discoveries[normalize(name)] = cells[3:5]
moons = {}
for key, (name, *_) in data["moons"].items():
    record = discoveries.get(normalize(aliases.get(name, name)))
    if record:
        moons['m' + key] = record
print("Moon discoveries", len(moons), "of", len(data['moons']))


# JPL uses the comet designations for Borisov and ATLAS. The viewer
# adds their interstellar designations in front of the original names.
sbdb = json.loads((raw / 'jpl-comets.json').read_text())
assert sbdb['fields'] == ['full_name', 'first_obs', 'last_obs', 'n_obs_used']
observations = {name.strip(): [first.strip(), last.strip(), count]
                for name, first, last, count in sbdb['data'] if first and last}
comets = {}
for name, *_ in data['comets']:
    record = observations.get(name.split(" · ")[-1])
    if record:
        comets[name] = record
print("Comet observations", len(comets), "of", len(data['comets']))
pack("solar.gz", dict(moons=moons, comets=comets, chunk=data['chunk']))

# MPCORB fixed-width fields. Never assume the two archives use the same row
# order. Match numbered bodies by number, unnumbered ones by designation.
names = gzip.decompress((solar / 'names.gz').read_bytes()).decode().splitlines()
unnum = {name: i for i, name in enumerate(names) if i >= data['numbered']}
records = [''] * len(names)
with gzip.open(raw / 'MPCORB.DAT.gz', 'rt', encoding='latin1') as f:
    for line in f:
        if not line[194:202].isdigit():
            continue
        name = line[166:194].strip()
        m = re.match(r'^\((\d+)\)', name)
        if m:
            i = int(m[1]) - 1
            if not 0 <= i < data['numbered']:
                continue
        else:
            i = unnum.get(name)
            if i is None:
                continue
        count, arc = line[117:122].strip(), line[127:136].strip()
        year = arc[:4] if re.fullmatch(r'\d{4}-\d{4}', arc) else ''
        if count.isdigit():
            records[i] = '|'.join([name if not m else '', year, line[194:202], count])
print("Minor planet observations", sum(map(bool, records)), "of", len(names))
size = data['chunk']
for start in range(0, len(names), size):
    pack(f'{start // size}.gz', '\n'.join(records[start:start + size]))
