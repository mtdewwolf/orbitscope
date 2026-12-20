"""Build the on-demand observatory archives. Supply an empty directory for a fresh snapshot."""

import csv
import datetime as dt
import gzip
import json
import math
from pathlib import Path
import re
import sys
import tarfile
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
    print(name, len(data), flush=True)
    raw = json.dumps(data, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
    (dest / (name + ".gz")).write_bytes(gzip.compress(raw.encode(), mtime=0))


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
for x in csv.DictReader(lines("stars")):
    if x["id"] == "0":
        continue
    name = x["proper"] or x["bf"] or ("HIP " + x["hip"] if x["hip"] else "HYG " + x["id"])
    spect = x["spect"]
    kind = (
        "Variable star"
        if x["var"]
        else "Multiple star"
        if x["comp"] and x["comp"] != "1"
        else "White dwarf"
        if spect.startswith("D")
        else "Supergiant"
        if re.search(r"(?<!I)I[ab]", spect)
        else "Giant"
        if "III" in spect
        else "Star"
    )
    dist = float(x["dist"])
    stars.append(
        item(
            x["id"],
            name,
            kind,
            join(spect, x["con"], "HIP " + x["hip"] if x["hip"] else "", x["var"]),
            ly=round(dist * 3.26156, 2) if dist < 100000 else None,
            ra=round(15 * float(x["ra"]), 5),
            dec=num(x["dec"]),
            mag=num(x["mag"]),
        )
    )
stars.sort(key=lambda x: x.get("mag", 30))
pack("stars", stars)
pack("bright", stars[:3000])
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
for key in [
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
]:
    pack(key, (cache / key).read_text())
