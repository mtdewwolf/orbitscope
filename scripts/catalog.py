"""Build the offline solar catalog from JPL Solar System Dynamics tables."""
from pathlib import Path
import sys, gzip, re, html, json, urllib.request

raw = Path(sys.argv[1])
raw.mkdir(exist_ok=True, parents=True)
dest = Path("public/solar")
dest.mkdir(exist_ok=True)
for filename, url in [('planets.html', 'planets/approx_pos.html'), ('moons.html', 'sats/elem/')] + [
    ('ELEMENTS.'+suffix,'dat/ELEMENTS.'+suffix) for suffix in ['NUMBR.gz','UNNUM.gz','COMET']
]:
    if not (raw/filename).exists():
        urllib.request.urlretrieve('https://ssd.jpl.nasa.gov/' + url, raw/filename)

def pack(file, obj):
    payload = obj if isinstance(obj, str) else json.dumps(obj, separators=(',',':'))
    (dest/file).write_bytes(gzip.compress(payload.encode(), compresslevel=5, mtime=0))

def jd(y,m,d):
    # Proleptic Gregorian days since J2000 noon, including ancient comet passages.
    a=(14-m)//12
    y=y+4800-a
    return d+(153*(m+12*a-3)+2)//5+365*y+y//4-y//100+y//400-32045-2451545.5

def epoch(s):
    return jd(int(s[:4]),int(s[5:7]),float(s[8:]))

def peri(s):
    date = str(abs(int(float(s)))).zfill(8)
    return jd(int(date[:4])*(-1 if s.startswith('-') else 1),int(date[4:6]),int(date[6:])+float('0.'+s.split('.')[1]))

# JPL table 1 for 1800–2050, tables 2a/b for longer timelines.
planet_tables = re.findall(r'<pre>.*?\n(Mercury +0\.387.*?)(?:\n--)', (raw/'planets.html').read_text(),re.S)
assert len(planet_tables)==2
planets={}
for table in planet_tables:
    lines=table.splitlines()
    for j in range(0,16,2):
        line=lines[j].replace('EM Bary','Earth').split()
        planets.setdefault(line[0],[]).extend(map(float,line[1:]+lines[j+1].split()))
long_terms=(raw/'planets.html').read_text().split('<h4>Table 2b</h4>')[1].split('</pre>')[0]
for row in long_terms.splitlines():
    if row.startswith(('Jupiter ','Saturn ','Uranus ','Neptune ')):
        name,*terms=row.split()
        planets[name].extend(map(float,terms))
assert len(planets['Jupiter'])==28
moons={}
for row in re.findall('<tr.*?>(.*?)</tr>',(raw/'moons.html').read_text(),re.S):
    r=[html.unescape(re.sub('<[^>]*>','',c)).strip() for c in re.findall('<td.*?>(.*?)</td>',row,re.S)]
    if len(r)!=20: continue
    name=re.sub(r'^S(\d{4})_(.)_(\d+)$',r'S/\1 \2 \3',r[2])
    moons[r[3]]=[name, r[1], epoch(r[6]), *map(float,r[7:14]), r[5]]
comets=[]
for line in (raw/'ELEMENTS.COMET').read_text().splitlines()[2:]:
    name=line[:44].strip()
    mjd,q,e,i,w,node,tp=line[44:].split()[:7]
    if name.startswith('C/2019 Q4 '): name='2I/Borisov · '+name
    if name.startswith('C/2025 N1 '): name='3I/ATLAS · '+name
    comets.append([name,*map(float,[q,e,i,w,node]),peri(tp),float(mjd)-51544.5])

size=8192
index=[]
chunk=[]
featured={}
belt=[]
dwarfs={1,134340,136108,136199,136472}
popular={2,3,4,10,16,433,951,1566,3200,99942,101955,25143,162173,90377,50000,90482,65803,486958}
for numbered in [True,False]:
    with gzip.open(raw/('ELEMENTS.NUMBR.gz' if numbered else 'ELEMENTS.UNNUM.gz'),'rt', encoding='latin1') as f:
        next(f);next(f)
        for line in f:
            idx=len(index)+1
            if numbered: assert int(line[:6])==idx, line
            name=line[7:25].strip() if numbered else line[:13].strip()
            if name=='A/2017 U1': name="1I/ʻOumuamua · A/2017 U1"
            fields=line[25 if numbered else 13:].split()[:7]
            try: mjd,a,e,i,w,node,M=map(float,fields)
            except ValueError: raise ValueError(line)
            elm=[mjd-51544.5,a,e,i,w,node,M]
            index.append(name)
            if idx in dwarfs|popular or name.startswith('1I/'):
                featured[idx]=[name,*elm]
            if 2.08<a<3.4 and e<0.28 and i<18 and len(belt)<1600 and idx%9==0:
                belt.append(elm)
            chunk.append(' '.join(fields))
            if len(chunk)==size:
                pack(f'{(idx-1)//size}.gz','\n'.join(chunk))
                chunk=[]
    if numbered: count=len(index)
if chunk: pack(f'{(len(index)-1)//size}.gz','\n'.join(chunk))
pack('names.gz','\n'.join(index))
pack('objects.gz',dict(planets=planets,moons=moons,comets=comets,featured=featured,belt=belt,
     numbered=count,asteroids=len(index),chunk=size,dwarfs=sorted(dwarfs)))
print(len(index),count,len(moons),len(comets),len(featured),len(belt))
