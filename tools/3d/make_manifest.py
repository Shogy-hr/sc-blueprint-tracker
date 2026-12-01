import json,collections,re
w=json.load(open('weapons.json')); w.update(json.load(open('items.json'))); w.update(json.load(open('armor.json'))); P=json.load(open('palettes.json'))
g=collections.defaultdict(list)
for k,v in w.items(): g[v['geom'].replace('\\','/').lower()].append(k)
models=[];pals={}
def good(c): n=w[c]['name'] or ''; return bool(n) and 'PLACEHOLDER' not in n
USED=set()
for geom,cls in sorted(g.items()):
    if not geom: continue
    mid=re.sub(r'\.[a-z0-9]+$','',geom.split('/')[-1])
    if mid in USED: mid=geom.split('/')[-2]+'_'+mid
    USED.add(mid)
    base=sorted(cls,key=lambda c:(not good(c),len(c),c))[0]; v=w[base]
    for pg in [v['palette']]+[a['palette'] for a in v['attach']]+[w[c]['palette'] for c in cls]:
        if pg and pg in P: pals[pg]={k:P[pg][k] for k in 'ABC'}
    models.append({'id':mid,'name':v['name'] if good(base) else None,'geom':geom,'palette':v['palette'],
      'attach':[{'port':a['port'],'geom':a['geom'],'palette':a['palette'],'helper':(a['helper'] or [None])[0]} for a in v['attach']],
      'classes':{c:[w[c]['name'],w[c]['palette'],w[c].get('mtl','')] for c in sorted(cls)},'mtl':v.get('mtl',''),'kind':v.get('kind','weapon')})
ids=[m['id'] for m in models]; assert len(ids)==len(set(ids))
COMP={'weapons','power_plants','coolers','shields','radar','quantum_drives','utilities','weapons_bespoke','sub_items','cargo','turret','mining','salvage','tractor_beams','tractor'}
ext=set()
for x in models:
    if x['kind'] in ('weapon','attachment'): continue
    p=x['geom'].replace(chr(92),'/').lower().split('/')
    if x['kind'] in ('armor','clothing'):
        if len(p)>5 and p[:3]==['objects','characters','human']: ext.add('/'.join(p[:5] if p[3]!='backpack' else p[:4])+'/')
        continue
    if len(p)>3 and p[0]=='objects' and p[1]=='spaceships' and p[2] in COMP: ext.add('/'.join(p[:3])+'/')
    elif x['geom']: ext.add(re.sub(r'\.[a-z0-9]+$','',p[-1]))
models=[x for x in models if x['geom']]
json.dump({'models':models,'palettes':pals,'extract':sorted(ext)},open('manifest.json','w'),separators=(',',':'))
print(len(models),'models',len(pals),'palettes',len(open('manifest.json').read())//1024,'KB')
