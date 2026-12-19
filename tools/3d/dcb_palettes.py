"""Tint palettes (TintPaletteTree) from Game2.dcb -> {guid: {A,B,C: {tint, spec, gloss}}} for make_manifest.py
python3 dcb_palettes.py Game2.dcb palettes.json"""
import sys, json
sys.path.insert(0, '/home/claude/sc-blueprint-tracker/tools')
from dcb import DCB
d = DCB(sys.argv[1]); out = {}
rgb = lambda c: [c['r'], c['g'], c['b']] if c else [0, 0, 0]
for r in d.records():
    if d.sname(r['si']) != 'TintPaletteTree': continue
    root = (d.inst(r['si'], r['ii'], 0, True) or {}).get('root') or {}
    e = {k: root.get('entry' + k) or {} for k in 'ABC'}
    out[r['guid']] = {k: {'tint': rgb(v.get('tintColor')), 'spec': rgb(v.get('specColor')), 'gloss': v.get('glossiness', 0)} for k, v in e.items()}
json.dump(out, open(sys.argv[2], 'w'), separators=(',', ':'))
print(len(out), 'palettes')
