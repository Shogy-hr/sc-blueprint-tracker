"""FPS weapons from Game2.dcb: geometry, default loadout (magazine etc.) and where each port attaches.
python3 dcb_weapons.py Game2.dcb global.ini out.json"""
import sys, json
sys.path.insert(0, '/home/claude/sc-blueprint-tracker/tools')
from dcb import DCB
d = DCB(sys.argv[1])
names = {}
for line in open(sys.argv[2], encoding='utf-8-sig', errors='replace'):
    k, _, v = line.rstrip('\r\n').partition('=')
    names[k.lower()] = v.strip()
ents = {}; byguid = {}
for r in d.records():
    if d.sname(r['si']) != 'EntityClassDefinition': continue
    ents[r['name'].split('.', 1)[1].lower()] = r; byguid[r['guid']] = r
def comps(r):
    e = d.inst(r['si'], r['ii'], 0, False); out = {}
    for c in e.get('Components') or []:
        if c and c[0] == 'ptr': out.setdefault(d.sname(c[1]), c)
    return out
def full(c): return d.inst(c[1], c[2], 0, True)
def geom(cs):
    g = cs.get('SGeometryResourceParams')
    if not g: return None, None
    g = full(g)['Geometry']['Geometry']
    pal = (g.get('Palette') or {}).get('RootRecord')
    return g['Geometry']['path'], (pal[1] if isinstance(pal, (list, tuple)) and len(pal) > 1 else None)
def name_of(cs):
    a = cs.get('SAttachableComponentParams')
    if not a: return None, None
    ad = full(a).get('AttachDef') or {}
    nk = ((ad.get('Localization') or {}).get('Name') or '').lstrip('@').lower()
    return names.get(nk), ad.get('Type')
out = {}
for cls, r in ents.items():
    if '/fps_weapons/' not in r['file'].lower(): continue
    cs = comps(r)
    path, pal = geom(cs)
    if not path or not path.lower().endswith(('.cdf', '.cga', '.cgf')): continue
    nm, typ = name_of(cs)
    if typ != 'WeaponPersonal': continue
    helpers = {}
    pc = cs.get('SItemPortContainerComponentParams')
    if pc:
        for p in full(pc).get('Ports') or []:
            h = ((p.get('AttachmentImplementation') or {}).get('Helper') or {}).get('Helper') or {}
            o = h.get('Offset') or {}
            helpers[p['Name']] = [h.get('Name'), [o.get('Position', {}).get(k, 0) for k in 'xyz'], [o.get('Rotation', {}).get(k, 0) for k in 'xyz']]
    att = []
    lo = cs.get('SEntityComponentDefaultLoadoutParams')
    if lo:
        for e in (full(lo).get('loadout') or {}).get('entries') or []:
            ec = (e.get('entityClassName') or '').lower(); ref = e.get('entityClassReference')
            rr = ents.get(ec) or (byguid.get(ref[1]) if isinstance(ref, (list, tuple)) else None)
            if not rr: continue
            g2, pal2 = geom(comps(rr))
            if g2: att.append({'port': e['itemPortName'], 'cls': rr['name'].split('.', 1)[1], 'geom': g2, 'palette': pal2, 'helper': helpers.get(e['itemPortName'])})
    out[cls] = {'name': nm, 'geom': path, 'palette': pal, 'attach': att}
json.dump(out, open(sys.argv[3], 'w'), indent=1)
print(len(out), 'weapons;', sum(1 for v in out.values() if v['attach']), 'with default attachments')
