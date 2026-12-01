"""FPS weapons from Game2.dcb: geometry, default loadout (magazine etc.) and where each port attaches.
python3 dcb_weapons.py Game2.dcb global.ini out.json"""
import sys, json, re
sys.path.insert(0, '/home/claude/sc-blueprint-tracker/tools')
from dcb import DCB
d = DCB(sys.argv[1])
names = {}
for line in open(sys.argv[2], encoding='utf-8-sig', errors='replace'):
    k, _, v = line.rstrip('\r\n').partition('=')
    if ',' in k: names.setdefault(k.lower().split(',')[0], v.strip())
    else: names[k.lower()] = v.strip()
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
def _pal(g):
    pal = (g.get('Palette') or {}).get('RootRecord')
    return pal[1] if isinstance(pal, (list, tuple)) and len(pal) > 1 else None
def geom(cs, tag=''):
    """geometry path, palette, material override; a colour variant picks a SubGeometry by its weapon geometryTags"""
    g = cs.get('SGeometryResourceParams')
    if not g: return None, None, ''
    node = full(g)['Geometry']; base = node['Geometry']
    path, pal, mtl = base['Geometry']['path'], _pal(base), (base.get('Material') or {}).get('path') or ''
    if tag:
        for sg in node.get('SubGeometry') or []:
            if (sg.get('Tags') or '').lower() == tag.lower():
                d = sg['Geometry']; path = d['Geometry']['path'] or path
                pal = _pal(d) or pal; mtl = (d.get('Material') or {}).get('path') or mtl
                break
    return path, pal, mtl
def name_of(cs):
    a = cs.get('SAttachableComponentParams')
    if not a: return None, None
    ad = full(a).get('AttachDef') or {}
    loc = ad.get('Localization') or {}
    nk = (loc.get('Name') or '').lstrip('@').lower(); nm = names.get(nk)
    if not nm:   # some colour variants have no name string; their description says "The <X> edition ..."
        dk = (loc.get('Description') or '').lstrip('@').lower(); bk = re.sub(r'_[a-z]+\d+$', '', nk)
        m = re.search(r"The ([A-Z][\w'-]*(?: [A-Z][\w'-]*)?) edition", names.get(dk, '').replace('\\n', ' '))
        base = names.get(bk)
        if m and base and dk != re.sub('^item_name', 'item_desc', bk):
            w = base.split(' ', 1); nm = f'{w[0]} "{m.group(1)}" {w[1]}' if len(w) > 1 else base
    return nm, ad.get('Type')
out = {}
for cls, r in ents.items():
    if '/fps_weapons/' not in r['file'].lower() and '/weapons/magazines/' not in r['file'].lower(): continue
    cs = comps(r)
    wc = cs.get('SCItemWeaponComponentParams')
    tag = (full(wc).get('geometryTags') or '') if wc else ''
    path, pal, mtl = geom(cs, tag)
    if not path or not path.lower().endswith(('.cdf', '.cga', '.cgf')): continue
    nm, typ = name_of(cs)
    if typ not in ('WeaponPersonal', 'WeaponAttachment'): continue
    if typ == 'WeaponAttachment':   # magazines etc. as their own models (no ports)
        out[cls] = {'name': nm, 'geom': path, 'palette': pal, 'mtl': mtl, 'attach': [], 'kind': 'attachment'}; continue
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
            g2, pal2, _m2 = geom(comps(rr))
            if g2: att.append({'port': e['itemPortName'], 'cls': rr['name'].split('.', 1)[1], 'geom': g2, 'palette': pal2, 'helper': helpers.get(e['itemPortName'])})
    out[cls] = {'name': nm, 'geom': path, 'palette': pal, 'mtl': mtl, 'tag': tag, 'attach': att}
json.dump(out, open(sys.argv[3], 'w'), indent=1)
print(len(out), 'weapons;', sum(1 for v in out.values() if v['attach']), 'with default attachments')
