"""Put the PC results (glb, v.json) + rendered pictures into the site repo.
python3 integrate.py <dir with glb/index.json> [<dir> ...]"""
import json, os, glob, shutil, sys
from PIL import Image
R = '/home/claude/sc-blueprint-tracker'; T = '/home/claude/m3d/thumbs'
models, fab = {}, {}
TMPID = set(os.environ.get('TMPID', '').split(','))   # models whose colours are known to be wrong yet
for f in glob.glob(f'{R}/blueprints/3d/*'): os.remove(f)
for f in glob.glob(f'{R}/tools/m3d/img/*'): os.remove(f)
def thumb(key):
    src = f'{T}/{key}.png'
    if not os.path.exists(src): return False
    im = Image.open(src); bb = im.getbbox()
    if not bb: return False
    im = im.crop(bb); w, h = im.size; S = int(max(w, h) * 1.08); c = Image.new('RGBA', (S, S)); c.paste(im, ((S - w) // 2, (S - h) // 2))
    c.resize((360, 360), Image.LANCZOS).save(f'{R}/tools/m3d/img/{key}-l.webp', quality=82, alpha_quality=70)
    c.resize((120, 120), Image.LANCZOS).save(f'{R}/tools/m3d/img/{key}-s.webp', quality=80, alpha_quality=60); return True
skipped = []
for W in sys.argv[1:]:
    for m in json.load(open(f'{W}/index.json'))['models']:
        i = m['id']
        if m.get('error') or not os.path.exists(f'{W}/{i}.glb') or m.get('kb', 0) < 5: skipped.append(i); continue
        if i in models: continue
        shutil.copy(f'{W}/{i}.glb', f'{R}/blueprints/3d/{i}.glb')
        V = {}
        if os.path.exists(f'{W}/{i}.v.json'): shutil.copy(f'{W}/{i}.v.json', f'{R}/blueprints/3d/{i}.v.json'); V = json.load(open(f'{W}/{i}.v.json'))
        if thumb(i):
            for cls, c in m['classes'].items():
                if c[0] and cls not in V: fab.setdefault(c[0], {'f': i})
            if m.get('name'): fab[m['name']] = {'f': i}
            if any(i.startswith(t) for t in TMPID if t):
                for c in m['classes'].values():
                    if c[0] in fab: fab[c[0]]['tmp'] = 1
        for cls, e in V.items():
            k = f'{i}__{cls}'
            if thumb(k): fab[e['n']] = {'f': k, **({'tmp': 1} if e.get('p') else {})}
        models[i] = {'name': m.get('name'), 'kb': m['kb'], 'kind': m.get('kind', 'weapon'), 'classes': m['classes']}
fab = {k.replace('\\n', '').strip(): v for k, v in fab.items()}
ALIAS = {'RADR_RSI_S04_Polaris': 'Radar S4 (Polaris)'}   # game data renamed the item
for a, b in ALIAS.items():
    if a in fab: fab[b] = fab.pop(a)
json.dump(fab, open(f'{R}/tools/m3d/index.json', 'w'), indent=1, ensure_ascii=False)
json.dump(models, open(f'{R}/tools/3d/models.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(models), 'models', len(fab), 'pictures', sum(1 for e in fab.values() if e.get('tmp')), 'temporary; skipped', len(skipped))
