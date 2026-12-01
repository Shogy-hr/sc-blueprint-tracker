import json,collections,re
w=json.load(open('weapons.json')); P=json.load(open('palettes.json'))
g=collections.defaultdict(list)
for k,v in w.items(): g[v['geom'].replace('\\','/').lower()].append(k)
models=[];pals={}
def good(c): n=w[c]['name'] or ''; return bool(n) and 'PLACEHOLDER' not in n
for geom,cls in sorted(g.items()):
    base=sorted(cls,key=lambda c:(not good(c),len(c),c))[0]; v=w[base]
    for pg in [v['palette']]+[a['palette'] for a in v['attach']]+[w[c]['palette'] for c in cls]:
        if pg and pg in P: pals[pg]={k:P[pg][k] for k in 'ABC'}
    models.append({'id':re.sub(r'\.[a-z0-9]+$','',geom.split('/')[-1]),'name':v['name'] if good(base) else None,'geom':geom,'palette':v['palette'],
      'attach':[{'port':a['port'],'geom':a['geom'],'palette':a['palette'],'helper':(a['helper'] or [None])[0]} for a in v['attach']],
      'classes':{c:[w[c]['name'],w[c]['palette'],w[c].get('mtl','')] for c in sorted(cls)},'mtl':v.get('mtl',''),'kind':v.get('kind','weapon')})
ids=[m['id'] for m in models]; assert len(ids)==len(set(ids))
json.dump({'models':models,'palettes':pals},open('manifest.json','w'),separators=(',',':'))
print(len(models),'models',len(pals),'palettes',len(open('manifest.json').read())//1024,'KB')
