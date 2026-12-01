"""Armour, undersuits, flight suits and clothing of the kiosk catalog -> 3D manifest entries.
Worn geometry = the male (male_v7) .skin / .cdf in the SubGeometry tree (the item's own Geometry is the crate it is dropped in).
python3 dcb_armor.py Game2.dcb catalog.json armor.json"""
import sys, json, re
sys.path.insert(0, '/home/claude/sc-blueprint-tracker/tools')
from dcb import DCB
d = DCB(sys.argv[1]); cat = json.load(open(sys.argv[2]))['items']
want = {i[11]: i for i in cat if i[1] in 'AC' and i[11]}
def full(c): return d.inst(c[1], c[2], 0, True)
def leaves(node, out):
    g = node.get('Geometry') or {}
    p = (g.get('Geometry') or {}).get('path') or ''; m = (g.get('Material') or {}).get('path') or ''
    pal = (g.get('Palette') or {}).get('RootRecord')
    if p or m: out.append((p, m, pal[1] if isinstance(pal, (list, tuple)) and len(pal) > 1 else None))
    for s in node.get('SubGeometry') or []: leaves(s, out)
    return out
out = {}; miss = []
for r in d.records():
    if d.sname(r['si']) != 'EntityClassDefinition': continue
    u = r['guid'].replace('-', '')[:12]
    if u not in want: continue
    e = d.inst(r['si'], r['ii'], 0, False); g = None
    for c in e.get('Components') or []:
        if c and c[0] == 'ptr' and d.sname(c[1]) == 'SGeometryResourceParams': g = full(c); break
    it = want[u]
    if not g: miss.append(it[0]); continue
    L = leaves(g['Geometry'], [])
    norm = lambda p: p.replace('\\', '/').lower()
    male = [x for x in L if 'male_v7' in norm(x[0]) and 'female' not in norm(x[0])]
    pick = next((x for x in male if norm(x[0]).endswith('.cdf')), None) or next((x for x in male if norm(x[0]).endswith('.skin') and '/visor/' not in norm(x[0])), None) \
        or next((x for x in L if norm(x[0]).endswith(('.cdf', '.skin')) and '/visor/' not in norm(x[0])), None) \
        or next((x for x in L if x[0] and 'buildingsets' not in norm(x[0]) and 'female' not in norm(x[0])), None)   # backpacks: plain model
    if not pick: miss.append(it[0]); continue
    mtl = pick[1] or next((x[1] for x in L if x[1] and 'male_v7' in norm(x[1])), '') or next((x[1] for x in L if x[1]), '')
    pal = pick[2] or next((x[2] for x in L if x[2]), None)
    visor = next((x[0] for x in male if '/visor/' in norm(x[0]) and '16x9.skin' in norm(x[0])), None)
    out[r['name'].split('.', 1)[1]] = {'name': it[0], 'geom': pick[0], 'mtl': mtl, 'palette': pal, 'attach': [],
        'extra': [visor] if visor and not norm(pick[0]).endswith('.cdf') else [], 'kind': 'armor' if it[1] == 'A' else 'clothing'}
json.dump(out, open(sys.argv[3], 'w'), indent=1)
print(len(want), 'items,', len(out), 'with a worn model,', len({v['geom'].lower() for v in out.values()}), 'models; no model:', miss[:15], len(miss))
