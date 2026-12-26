"""Build the on-demand observatory archives. Supply an empty directory for a fresh snapshot."""

import array
import functools
import shutil
import struct
import csv
import datetime as dt
import gzip
import heapq
import json
import math
from pathlib import Path
import re
import sys
import tarfile
import zipfile
import urllib.request

cache = Path(sys.argv[1])
cache.mkdir(exist_ok=True, parents=True)
dest = Path("public/observatory")
dest.mkdir(exist_ok=True)
urls = json.loads(Path("scripts/observatory.json").read_text())
for key, url in urls.items():
    path = cache / key
    if not path.exists():
        with urllib.request.urlopen(url, timeout=100) as r:
            path.write_bytes(r.read())


def pack(name, data):
    print(name, len(data) if hasattr(data, "__len__") else "", flush=True)
    raw = json.dumps(data, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
    (dest / (name + ".gz")).write_bytes(gzip.compress(raw.encode(), mtime=0))


def compact_pack(name, count, kinds, columns, names_path, info_path):
    """Little-endian numeric columns, with text loaded separately on demand."""
    print(name, count, flush=True)
    header = json.dumps(dict(format=2, count=count, kinds=kinds, key=name)).encode()
    with gzip.GzipFile(dest / (name + ".gz"), "wb", mtime=0, compresslevel=6) as out:
        out.write(header.ljust(255) + b"\n")
        for column in columns.values():
            assert len(column) == count
            if sys.byteorder != "little":
                column.byteswap()
            out.write(column.tobytes())
            out.write(bytes(-column.itemsize * count % 4))
    for suffix, path in [("names", names_path), ("info", info_path)]:
        with gzip.GzipFile(dest / (name + "-" + suffix + ".gz"), "wb", mtime=0, compresslevel=6) as out:
            with path.open("rb") as src:
                shutil.copyfileobj(src, out)
        path.unlink()


def load(key):
    return json.loads((cache / key).read_text())


def lines(key):
    return (cache / key).read_text(errors="replace").splitlines()


def tsv(key):
    for line in lines(key):
        if line and not line.startswith("#"):
            yield [v.strip() for v in line.split("\t")]


def num(x):
    try:
        v = float(x)
        if math.isfinite(v):
            return v
    except (TypeError, ValueError):
        return None


def date(s):
    m = re.match(r"(\d{4}) +(\w{3}) +(\d{1,2})(?: +(\d\d)(\d\d)(?::(\d\d))?)?", s)
    if m:
        try:
            d = dt.datetime.strptime(" ".join(m.groups()[:3]), "%Y %b %d")
            if m[4]:
                return (
                    d.replace(hour=int(m[4]), minute=int(m[5]), second=int(m[6] or 0)).isoformat() + "Z"
                )
            return d.date().isoformat()
        except ValueError:
            pass


def angle(s):
    try:
        a = s.split(":")
        return round(
            (-1 if s.startswith("-") else 1) * sum(abs(float(x)) / 60**i for i, x in enumerate(a)), 6
        )
    except ValueError:
        return None


@functools.lru_cache(maxsize=65536)
def comoving_ly(z):
    """Flat Lambda-CDM comoving distance (H0=70, Om=0.3) in light-years."""
    if z is None or z <= 0 or z > 20:
        return None
    steps = 400
    total = 0.0
    for i in range(steps):
        zz = (i + 0.5) * z / steps
        total += 1 / math.sqrt(0.3 * (1 + zz) ** 3 + 0.7)
    mpc = (299792.458 / 70) * (z / steps) * total
    return round(mpc * 3261560)


def tdat(name):
    """Read a HEASARC TDAT dump, returning rows as dictionaries."""
    with gzip.open(cache / name, "rt", errors="replace") as f:
        fields = None
        started = False
        for line in f:
            if fields is None and line.startswith("line[1] ="):
                fields = line.split("=", 1)[1].strip().split()
            if not started:
                if line.startswith("<DATA>"):
                    started = True
                continue
            if line.startswith("<END>"):
                break
            if fields and line.strip():
                values = line.rstrip("\n").split("|")
                if len(values) >= len(fields):
                    yield dict(zip(fields, values))


def item(id, name, kind, info, **kw):
    return dict(
        id=str(id), name=name, kind=kind, info=info, **{k: v for k, v in kw.items() if v is not None}
    )


def join(*values):
    return " · ".join(dict.fromkeys(v for v in values if v and v != "-"))


def coordinates(lon, lat):
    if num(lon) != None and num(lat) != None:
        return dict(lon=round((float(lon) + 180) % 360 - 180, 6), lat=float(lat))
    return {}


sites = {x[0]: x for x in tsv("site")}
launches = []
for i, x in enumerate(tsv("launch")):
    if len(x) < 30:
        continue
    site = sites.get(x[11])
    name = join(x[7], x[8]) or x[3]
    launches.append(
        item(
            i,
            name,
            "Orbital launch" if x[26][:1] and x[26][:1] in "OD" else "Other launch",
            join(x[0], x[3], x[25], x[29], site[8] if site else x[11], x[12], x[2]),
            at=date(x[2]),
            **(coordinates(site[10], site[11]) if site else {}),
        )
    )
pack("launch", launches[::-1])
pack(
    "ports",
    [
        item(x[0], x[8], "Launch site", join(x[0], x[4], x[5], x[6]), **coordinates(x[10], x[11]))
        for x in sites.values()
        if x[3] == "LS"
    ],
)
pack(
    "landers",
    [
        item(
            i,
            x[2],
            x[5].replace("Luna", "Moon"),
            join(x[3], x[4], x[14], x[15], x[11], "Last contact " + x[12] if x[12] != "-" else ""),
            at=date(x[11]) or date(x[12]),
            **coordinates(x[6], x[7]),
        )
        for i, x in enumerate(tsv("lander"))
    ][::-1],
)
pack(
    "probes",
    [
        item(
            i,
            x[5],
            x[13] if x[13] != "-" else x[10],
            join(x[6], x[10], x[13], x[14], x[15], x[16], x[17], x[41], x[7]),
            at=date(x[7]),
        )
        for i, x in enumerate(tsv("deep"))
        if x[4].startswith("P")
    ][::-1],
)
pack(
    "eva",
    [
        item(
            i,
            x[:18].strip(),
            "Spacewalk",
            join(x[46:69].strip(), x[108:127].strip(), x[170:188].strip(), x[358:].strip()),
            at=date(x[170:]),
        )
        for i, x in enumerate(lines("eva"))
        if len(x) > 350 and "AS-" in x
    ][::-1],
)
pack(
    "dock",
    [
        item(
            i,
            x[5],
            "Docking interval",
            join(x[6], x[41], "Attached " + x[9], "Undocked " + x[11], x[14]),
            at=date(x[9]),
            end=date(x[11]),
        )
        for i, x in enumerate(tsv("dock"))
        if x[12] == "UDK"
    ][::-1],
)
objects = []
for x in tsv("gc"):
    if x[12] in ["R", "D"] and date(x[11]):
        objects.append(item(x[0], x[5], "Reentry", join(x[3], x[11], x[13], x[14]), at=date(x[11])))
    elif x[12] == "O" and 35950 < (num(x[33]) or 0) < 39000 and (num(x[35]) or 1e6) < 40000:
        objects.append(
            item(
                x[0],
                x[5],
                "Above GEO",
                join(x[3], x[14], x[33] + " – " + x[35] + " km", "Disposal orbit candidate by altitude"),
                at=date(x[7]),
            )
        )
pack("decay", sorted(objects, key=lambda o: o.get("at", ""), reverse=True))
for key in ["rover", "rover2"]:
    pts = [x["properties"] for x in load(key)["features"]]
    pack(
        key,
        [
            [x["sol"], x["lon"], x["lat"], x["dist_total_m"]]
            for x in pts
            if x.get("dist_total_m") != None
        ],
    )
pack(
    "targets",
    [
        item(
            k + "-" + str(i),
            x[145:178].strip() or x[:13].strip(),
            x[178:210].strip() or "Observation",
            join(x[93:145].strip(), x[210:].strip(), x[:13].strip()),
            at=x[58:78],
            end=(dt.datetime.fromisoformat(x[58:78].replace("Z","+00:00")) + dt.timedelta(days=int(x[80:82]),hours=int(x[83:85]),minutes=int(x[86:88]),seconds=int(x[89:91]))).isoformat() if re.match(r"\d\d/\d\d:\d\d:\d\d",x[80:91]) else None,
            target="JWST",quality="Scheduled",
        )
        for k in ["j", "j2"]
        for i, x in enumerate(lines(k))
        if re.match(r"202\d-", x[58:])
    ],
)
planets = []
for p in load("planets"):
    radius = p["pl_rade"]
    t = p["pl_eqt"]
    orbit = p["pl_orbsmax"]
    flux = None
    if orbit and p["st_rad"] and p["st_teff"]:
        flux = round((p["st_rad"] / orbit) ** 2 * (p["st_teff"] / 5772) ** 4, 3)
    info = join(
        str(p["disc_year"]),
        str(p["pl_orbper"]) + " d orbit" if p["pl_orbper"] else "",
        str(t) + " K" if t else "",
        str(flux) + " × Earth flux" if flux != None else "",
    )
    planets.append(
        item(
            p["pl_name"],
            p["pl_name"],
            "Temperate flux" if flux and 0.35 <= flux <= 1.1 else "Exoplanet",
            info,
            ly=round(p["sy_dist"] * 3.26156, 2) if p["sy_dist"] else None,
            ra=p["ra"],
            dec=p["dec"],
            km=round(radius * 12742) if radius else None,
            host=p["hostname"],
            orbit=orbit,
            period=p["pl_orbper"],
            eqTemp=t,
            mass=p["pl_bmasse"],
            year=p["disc_year"],
        )
    )
pack("worlds", sorted(planets, key=lambda o: o.get("ly", 1e9)))
stars = []
star_kinds = ["Star", "Giant", "Supergiant", "White dwarf"]
star_ra, star_dec, star_ly = array.array("f"), array.array("f"), array.array("f")
star_mag, star_kind, star_id = array.array("h"), array.array("B"), array.array("I")
star_names_path, star_info_path = cache / "star-names.txt", cache / "star-info.txt"
with gzip.open(cache / "athyg", "rt", errors="replace") as f, open(
    star_names_path, "w", encoding="utf-8"
) as names_file, open(star_info_path, "w", encoding="utf-8") as info_file:
    for row in csv.DictReader(f):
        if row["id"] == "1" or row["proper"] == "Sol":
            continue
        ra = num(row["ra"])
        dec = num(row["dec"])
        if ra is None or dec is None:
            continue
        try:
            star_id.append(int(row["id"]))
        except ValueError:
            continue
        dist = num(row["dist"])
        ly = round(dist * 3.26156, 2) if dist and 0.00001 < dist < 30000 else None
        mag = num(row["mag"])
        name = (
            row["proper"]
            or " ".join(v for v in [row["bayer"], row["flam"]] if v).strip()
            + (" " + row["con"] if row["con"] and (row["bayer"] or row["flam"]) else "")
            or ("HIP " + row["hip"] if row["hip"] else "")
            or ("HD " + row["hd"] if row["hd"] else "")
            or ("TYC " + row["tyc"] if row["tyc"] else "")
            or ("Gaia DR3 " + row["gaia"] if row["gaia"] else "AT-HYG " + row["id"])
        ).strip()
        if not name:
            name = "AT-HYG " + row["id"]
        spect = row["spect"]
        kind = (
            "White dwarf"
            if spect.startswith("D")
            else "Supergiant"
            if re.search(r"(?<!I)I[ab]", spect)
            else "Giant"
            if "III" in spect
            else "Star"
        )
        info = join(
            spect,
            row["con"],
            "HIP " + row["hip"] if row["hip"] else "",
            "Gaia DR3" if row["gaia"] else "",
        )
        ra_deg = 15 * ra
        star_ra.append(ra_deg % 360)
        star_dec.append(dec)
        star_ly.append(ly or 0)
        star_mag.append(-32768 if mag is None else round(mag * 100))
        star_kind.append(star_kinds.index(kind))
        names_file.write(name.replace("\n", " ") + "\n")
        info_file.write(info.replace("\n", " ") + "\n")
        # Searchable Observatory table: magnitude-10 subset plus every star within 100 ly.
        if mag is None or (mag > 10 and (ly is None or ly > 100)):
            continue
        stars.append(
            item(
                row["id"],
                name,
                kind,
                info,
                ly=ly,
                ra=round(ra_deg, 5),
                dec=round(dec, 5),
                mag=mag,
            )
        )
stars.sort(key=lambda x: x.get("mag", 30))
pack("stars", stars)
pack("bright", stars[:3000])
compact_pack(
    "starfield",
    len(star_ra),
    star_kinds,
    {
        "ra": star_ra,
        "dec": star_dec,
        "ly": star_ly,
        "mag": star_mag,
        "kind": star_kind,
        "id": star_id,
    },
    star_names_path,
    star_info_path,
)
# Drop the large table and columns before building the next archives.
del stars, star_ra, star_dec, star_ly, star_mag, star_kind, star_id
pulsars = []
with tarfile.open(cache / "atnf") as tar:
    db = tar.extractfile("psrcat_tar/psrcat.db").read().decode(errors="replace")
for block in re.split("^@.*$", db, flags=re.M):
    v = {p[0]: p[1] for row in block.splitlines() if len(p := row.split()) >= 2}
    if "PSRJ" not in v:
        continue
    f = num(v.get("F0")) or (1 / float(v["P0"]) if num(v.get("P0")) else None)
    ra = angle(v.get("RAJ", ""))
    dec = angle(v.get("DECJ", ""))
    if (
        (ra is None or dec is None)
        and num(v.get("ELONG")) is not None
        and num(v.get("ELAT")) is not None
    ):
        lon, lat = math.radians(float(v["ELONG"])), math.radians(float(v["ELAT"]))
        eps = math.radians(23.439279444)
        x, y, z = math.cos(lat) * math.cos(lon), math.cos(lat) * math.sin(lon), math.sin(lat)
        ra = math.degrees(math.atan2(y * math.cos(eps) - z * math.sin(eps), x)) % 360 / 15
        dec = math.degrees(math.asin(y * math.sin(eps) + z * math.cos(eps)))
    kpc = num(v.get("DIST")) or num(v.get("DIST_A"))
    pulsars.append(
        item(
            v["PSRJ"],
            "PSR " + v["PSRJ"],
            "Magnetar" if "AXP" in block else "Binary pulsar" if "BINARY" in v else "Pulsar",
            join(v.get("PSRB"), v.get("ASSOC"), f"{f:.6g} Hz" if f else ""),
            hz=f,
            ra=ra * 15 if ra != None else None,
            dec=dec,
            ly=round(kpc * 3261.56, 1) if kpc and kpc > 0 else None,
        )
    )
pack("pulsars", sorted(pulsars, key=lambda x: x.get("hz", 0), reverse=True))
kinds = {
    "G": "Galaxy",
    "GPair": "Galaxy pair",
    "GTrpl": "Galaxy triplet",
    "GGroup": "Galaxy group",
    "OCl": "Open cluster",
    "GCl": "Globular cluster",
    "SNR": "Supernova remnant",
    "PN": "Planetary nebula",
    "HII": "Star nursery",
    "Neb": "Nebula",
    "**": "Double star",
    "Cl+N": "Cluster & nebula",
    "RfN": "Reflection nebula",
}
pack(
    "ngc",
    [
        item(
            x["Name"],
            x["Name"],
            kinds[x["Type"]],
            join(x["Common names"], x["Const"], x["Hubble"], "M" + x["M"] if x["M"] else ""),
            ra=angle(x["RA"]) * 15,
            dec=angle(x["Dec"]),
            mag=num(x["V-Mag"]),
            # Low-redshift Hubble law with H0 = 70 km/s/Mpc. Omit local and high-z sources.
            ly=round(z * 299792.458 / 70 * 3261560) if x["Type"].startswith("G") and x["Type"]!="GCl" and (z:=num(x["Redshift"])) and 0.003<=z<=0.1 else None,
            redshift=num(x["Redshift"]),
        )
        for x in csv.DictReader(lines("gals"), delimiter=";")
        if x["Type"] in kinds and angle(x["RA"]) != None
    ],
)
bursts = {}
for x in csv.DictReader(lines("frbs")):
    bursts[x["tns_name"]] = item(
        x["tns_name"],
        x["tns_name"],
        "Repeating FRB" if x["repeater_name"] != "-9999" else "Fast radio burst",
        "Dispersion measure " + x["bonsai_dm"] + " pc/cm³",
        at=dt.datetime.strptime(x["tns_name"][3:11], "%Y%m%d").date().isoformat(),
        ra=num(x["ra"]),
        dec=num(x["dec"]),
    )
pack("frbs", list(bursts.values())[::-1])
events = {}
for e in load("gw")["events"].values():
    n = e["commonName"]
    if not n.startswith("GW") or n in events:
        continue
    a, b = e["mass_1_source"], e["mass_2_source"]
    info = join(e["catalog.shortName"], str(a) + " + " + str(b) + " solar masses" if a and b else "")
    events[n] = item(
        n,
        n,
        "Gravitational wave",
        info,
        at=dt.datetime.strptime(n[2:8], "%y%m%d").date().isoformat(),
        url=e["jsonurl"],
    )
pack("waves", list(events.values()))
news = []
with tarfile.open(cache / "notices.tar.gz", "r|gz") as tar:
    for f in tar:
        if not f.isfile() or not f.name.endswith(".json"):
            continue
        x = json.load(tar.extractfile(f))
        n = x["circularId"]
        title = x.get("subject", "")
        if not title or not x.get("createdOn"):
            continue
        kind = next(
            (
                k
                for match, k in [
                    ("icecube|neutrino", "Neutrino"),
                    ("kilonova", "Kilonova"),
                    ("magnetar|sgr ", "Magnetar"),
                    ("supernova|SN 20", "Supernova"),
                    ("tidal disruption|TDE ", "Tidal disruption"),
                    ("ligo|lvc|gw[0-9]", "Gravity"),
                    ("GRB", "Gamma-ray burst"),
                ]
                if re.search(match, title, re.I)
            ),
            "Transient",
        )
        # Only accept an explicit, paired decimal localization. Multiple positions
        # in follow-up reports are ambiguous, so leave those records unlocated.
        positions = re.findall(r"\bR\.?A\.?\s*(?:\(J2000\))?\s*[:=]\s*(\d{1,3}\.\d+)\s*(?:deg(?:rees?)?|°)?[ ,;\r\n\t]+Dec\.?\s*(?:\(J2000\))?\s*[:=]\s*([+-]?\d{1,2}\.\d+)\s*(?:deg(?:rees?)?\b|°)",x.get("body") or "", re.I)
        ra,dec = map(float,positions[0]) if len(positions)==1 else (None,None)
        if ra is not None and (ra>=360 or abs(dec)>90):
            ra,dec=None,None
        news.append(
            item(
                n,
                "GCN " + str(n),
                kind,
                title[:170],
                ra=ra,dec=dec,quality="Candidate",
                at=dt.datetime.fromtimestamp(x["createdOn"] / 1000, dt.timezone.utc).isoformat(),
                url="https://gcn.nasa.gov/circulars/" + str(n),
            )
        )
pack("notices", sorted(news, key=lambda x: x["at"], reverse=True))

# Quasars & AGN: full Milliquas v8 compact field plus brightest 100,000 Observatory rows.
# HEASARC Broad_Type. R, X and 2 alone are associations, not confirmed AGN.
quasar_types = {"Q": "Quasar", "B": "Blazar", "K": "Type II quasar", "A": "AGN", "N": "Type II AGN"}
quasar_kinds = [*quasar_types.values(), "QSO candidate"]
quasar_ra, quasar_dec = array.array("f"), array.array("f")
quasar_z, quasar_ly = array.array("f"), array.array("f")
quasar_mag, quasar_kind = array.array("h"), array.array("B")
quasar_names_path, quasar_info_path = cache / "quasar-names.txt", cache / "quasar-info.txt"


def quasar_rows(names_file, info_file):
    """Write every compact row and yield eligible Observatory candidates in source order."""
    for x in tdat("milliquas"):
        ra, dec, z = num(x.get("ra")), num(x.get("dec")), num(x.get("redshift"))
        if ra is None or dec is None:
            continue
        red = num(x.get("rmag"))
        mag = red if red is not None else num(x.get("bmag"))
        ly = comoving_ly(z)
        broad = x.get("broad_type", "").strip()
        kind = quasar_types.get(broad[:1], "QSO candidate")
        name = x["name"]
        info = join(
            "Milliquas v8",
            "type " + broad,
            "z=" + str(round(z, 3)) if z is not None else "",
            ("R mag " if red is not None else "B mag ") + str(round(mag, 2)) if mag is not None else "",
            x.get("radio_name", ""),
            x.get("xray_name", ""),
        )
        quasar_ra.append(ra % 360)
        quasar_dec.append(dec)
        quasar_z.append(z if z is not None else 0.0)
        quasar_ly.append(ly if ly is not None else 0.0)
        quasar_mag.append(-32768 if mag is None else round(mag * 100))
        quasar_kind.append(quasar_kinds.index(kind))
        names_file.write(name.replace("\n", " ") + "\n")
        info_file.write(info.replace("\n", " ") + "\n")
        if mag is None or ly is None:
            continue
        yield item(
            "q-" + name,
            name,
            kind,
            info,
            ra=round(ra, 5),
            dec=round(dec, 5),
            redshift=round(z, 4),
            mag=round(mag, 2),
            ly=ly,
        )


with open(quasar_names_path, "w", encoding="utf-8") as names_file, open(
    quasar_info_path, "w", encoding="utf-8"
) as info_file:
    # nsmallest preserves source order on ties and consumes the entire stream.
    brightest = heapq.nsmallest(
        100000, quasar_rows(names_file, info_file), key=lambda x: (x["mag"], x["name"])
    )
pack("quasars", brightest)
del brightest
compact_pack(
    "quasarfield",
    len(quasar_ra),
    quasar_kinds,
    {
        "ra": quasar_ra,
        "dec": quasar_dec,
        "redshift": quasar_z,
        "ly": quasar_ly,
        "mag": quasar_mag,
        "kind": quasar_kind,
    },
    quasar_names_path,
    quasar_info_path,
)
del quasar_ra, quasar_dec, quasar_z, quasar_ly, quasar_mag, quasar_kind

# Galaxy clusters: MCXC X-ray clusters plus unique Abell clusters with measured redshifts.
clusters = []
mcxc_names = set()
for x in tdat("mcxc"):
    ra, dec, z = num(x.get("ra")), num(x.get("dec")), num(x.get("redshift"))
    if ra is None or dec is None:
        continue
    for alias in [x.get("alt_name"), *str(x.get("other_names", "")).replace(";", ",").split(",")]:
        if alias.strip():
            mcxc_names.add(alias.strip().upper().replace("ABELL", "A").replace(" ", ""))
    lx, mass, radius = num(x.get("lx_500")), num(x.get("mass_500")), num(x.get("radius_500"))
    clusters.append(
        item(
            "mcxc-" + x["name"],
            x["name"],
            "Galaxy cluster",
            join(
                x.get("alt_name", ""),
                x.get("other_names", "").replace(";", ", "),
                "z=" + str(z) if z is not None else "",
                f"Lx {lx:.2e} erg/s" if lx else "",
                f"M500 {mass:.2e} M☉" if mass else "",
                f"R500 {radius:.2f} Mpc" if radius else "",
                x.get("catalog_name", ""),
            ),
            ra=round(ra, 5),
            dec=round(dec, 5),
            redshift=round(z, 4) if z is not None and z > 0 else None,
            ly=comoving_ly(z),
        )
    )
for x in tdat("abell"):
    ra, dec, z = num(x.get("ra")), num(x.get("dec")), num(x.get("redshift"))
    if ra is None or dec is None or z is None or z <= 0:
        continue
    name = x.get("name", "").strip()
    if not name:
        continue
    key_abell = name.upper().replace("ABELL", "A").replace(" ", "")
    if key_abell in mcxc_names:
        continue
    clusters.append(
        item(
            "abell-" + name,
            "Abell " + name.replace("ABELL", ""),
            "Galaxy cluster",
            join(
                f"z={z}",
                f"richness {x.get('rich')}" if x.get("rich") else "",
                f"type {x.get('atype')}" if x.get("atype") else "",
                f"BM {x.get('bmtype')}" if x.get("bmtype") else "",
                f"V10 {x.get('vmag')}" if x.get("vmag") else "",
                "Abell, Corwin & Olowin 1989",
            ),
            ra=round(ra, 5),
            dec=round(dec, 5),
            redshift=round(z, 4),
            ly=comoving_ly(z),
        )
    )
clusters.sort(key=lambda x: (x.get("ly") or 1e30, x["name"]))
pack("clusters", clusters)

# SDSS DR7 VoidFinder v1 maximal sphere centers, in comoving h^-1 Mpc.
# Use h=0.7 for the same distance scale as the other extragalactic layers.
voids = []
for line in lines("voids"):
    if line.startswith("#") or not line.strip():
        continue
    x, y, z, radius, flag, s, ra, dec, effective = map(float, line.split())
    assert math.isclose(math.hypot(x, y, z), s, rel_tol=1e-5)
    voids.append(item(
        f"vf-{int(flag)}", f"SDSS Void {int(flag)}", "Cosmic void",
        f"VoidFinder DR7 · maximal sphere {radius:.2f} h⁻¹ Mpc · effective radius {effective:.2f} h⁻¹ Mpc",
        ra=round(ra, 6), dec=round(dec, 6), ly=round(s * 3261560 / 0.7),
        radiusLy=round(radius * 3261560 / 0.7),
    ))
pack("voids", voids)
# Hubble Frontier Fields, Diego v4. Read the unrotated 512² primary FITS image.
# Keep the original convergence normalization and average 4x4 blocks, north up.
lenses = []
for name, key, redshift in [
    ("Abell 2744", "abell2744", .308), ("Abell 370", "abell370", .375),
    ("Abell S1063", "abells1063", .348), ("MACS J0416.1−2403", "macs0416", .396),
    ("MACS J0717.5+3745", "macs0717", .545), ("MACS J1149.5+2223", "macs1149", .543),
]:
    data = (cache / ("lens-" + key)).read_bytes()
    header = {}
    for i in range(0, len(data), 80):
        card = data[i:i+80].decode()
        k = card[:8].strip()
        if k == "END":
            break
        if card[8] == "=":
            header[k] = card[10:].split("/")[0].strip()
    assert [int(header[k]) for k in ("BITPIX", "NAXIS", "NAXIS1", "NAXIS2")] == [-32, 2, 512, 512]
    assert float(header["CD1_2"]) == float(header["CD2_1"]) == 0
    assert float(header["CD1_1"]) == -float(header["CD2_2"]) < 0
    assert float(header.get("BZERO", 0)) == 0 and float(header.get("BSCALE", 1)) == 1
    assert float(header["CRPIX1"]) == float(header["CRPIX2"]) == 256
    values = struct.unpack_from(">262144f", data, (i // 2880 + 1) * 2880)
    grid = [round(sum(values[512 * (y + j) + x + k] for j in range(4) for k in range(4)) / 16, 4)
            for y in range(508, -1, -4) for x in range(0, 512, 4)]
    pack("lens-" + key, grid)
    lenses.append(item(
        key, name, "Gravitational lens", "Hubble Frontier Fields · Diego v4 · redshift " + str(redshift),
        ra=float(header["CRVAL1"]), dec=float(header["CRVAL2"]), ly=comoving_ly(redshift),
        redshift=redshift, quality="Model", lens=dict(id=key, arcmin=round(512 * 60 * float(header["CD2_2"]), 2)),
    ))
pack("lensing", lenses)


# Tempel et al. 2014, Tables A1 and A2. Invert the SDSS survey rotations
# (Eq. 1) into equatorial coordinates before the viewer applies log distance.
filaments = []
with zipfile.ZipFile(cache / "filaments") as z:
    with z.open("cat_table_a1.txt") as summary, z.open("cat_table_a2.txt") as samples:
        next(summary)
        next(samples)
        tilt = math.radians(32.5)
        for row in summary:
            fid, count, length, near = row.split()[:4]
            spine = []
            for _ in range(int(count)):
                fields = next(samples).split()
                assert fields[0] == fid
                x, y, z = map(float, fields[4:7])
                dist = math.hypot(x, y, z)
                plane = y * math.cos(tilt) - z * math.sin(tilt)
                pole = z * math.cos(tilt) + y * math.sin(tilt)
                ra = (95 + math.degrees(math.atan2(plane, x))) % 360
                dec = math.degrees(math.asin(pole / dist))
                spine.extend((round(ra, 5), round(dec, 5), round(dist * 3261560 / 0.7)))
            center = (int(count) // 2) * 3
            filaments.append(item(
                'dr8-' + fid.decode(), 'SDSS Filament ' + fid.decode(), 'Cosmic filament',
                f"SDSS DR8 · length {float(length):.2f} h⁻¹ Mpc · {int(near)} galaxies within 0.5 h⁻¹ Mpc · {int(count)} spine samples",
                ra=spine[center], dec=spine[center + 1], ly=spine[center + 2], spine=spine,
            ))
        assert not samples.readline()
pack("filaments", filaments)


# SETI targets: Breakthrough Listen Exotica Catalog v20E (sidereal targets).
seti = []
with open(cache / "exotica", newline="", encoding="utf-8", errors="replace") as f:
    for row in csv.reader(f):
        if len(row) < 12:
            continue
        ra, dec = num(row[3]), num(row[4])
        if ra is None or dec is None or not (0 <= ra <= 360 and -90 <= dec <= 90):
            continue
        z = num(row[5])
        dist_pc = num(row[8]) or num(row[6])
        ly = round(dist_pc * 3.26156, 1) if dist_pc and dist_pc > 0 else None
        seti.append(
            item(
                "bl-" + row[0],
                row[1],
                "SETI target",
                join(
                    "Breakthrough Listen Exotica Catalog",
                    "Simbad " + row[2] if row[2] else "",
                    "z=" + str(z) if z else "",
                    "angular size " + row[11] + " arcsec" if row[11] else "",
                ),
                ra=round(ra, 5),
                dec=round(dec, 5),
                redshift=round(z, 6) if z is not None and z > 0 else None,
                ly=ly,
                url="https://seti.berkeley.edu/exotica",
            )
        )
pack("seti", seti)

for key in [
    "grace",
    "kp",
    "wind",
    "mag",
    "spots",
    "flares",
    "protons",
    "sw",
    "flare",
    "dsn",
    "people",
    "aurora",
    "sent",
    "fire",
    "socrates",
    "decays",
    "biolit",
]:
    pack(key, (cache / key).read_text())
