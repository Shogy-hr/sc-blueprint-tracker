"""Ship components, ship weapons, mining/salvage tools, fuel nozzles, ore pods of the kiosk catalog -> 3D manifest entries.
Items are found by the item UUID the catalog keeps (first 12 hex digits).
python3 dcb_items.py Game2.dcb catalog.json items.json"""
import sys, json, re
sys.path.insert(0, '/home/claude/sc-blueprint-tracker/tools')
from dcb import DCB
d = DCB(sys.argv[1]); cat = json.load(open(sys.argv[2]))['items']
want = {i[11]: i for i in cat if i[1] in sys.argv[4] and i[11]} if len(sys.argv) > 4 else {i[11]: i for i in cat if i[1] in 'PVTX' and i[11]}
def full(c): return d.inst(c[1], c[2], 0, True)
out = {}; seen = set()
for r in d.records():
    if d.sname(r['si']) != 'EntityClassDefinition': continue
    u = r['guid'].replace('-', '')[:12]
    if u not in want: continue
    e = d.inst(r['si'], r['ii'], 0, False); cs = {}
    for c in e.get('Components') or []:
        if c and c[0] == 'ptr': cs.setdefault(d.sname(c[1]), c)
    g = cs.get('SGeometryResourceParams')
    if not g: continue
    base = full(g)['Geometry']['Geometry']
    pal = (base.get('Palette') or {}).get('RootRecord')
    it = want[u]; seen.add(u)
    out[r['name'].split('.', 1)[1]] = {'name': it[0], 'geom': base['Geometry']['path'], 'mtl': (base.get('Material') or {}).get('path') or '',
        'palette': pal[1] if isinstance(pal, (list, tuple)) and len(pal) > 1 else None, 'attach': [], 'kind': {'P': 'component', 'V': 'shipweapon', 'T': 'tool', 'X': 'other', 'A': 'armor', 'C': 'clothing'}[it[1]]}
json.dump(out, open(sys.argv[3], 'w'), indent=1)
print(len(want), 'items,', len(out), 'found,', len({v['geom'].lower() for v in out.values()}), 'models; missing:', [want[u][0] for u in want if u not in seen][:20])
