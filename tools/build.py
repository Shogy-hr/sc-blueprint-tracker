#!/usr/bin/env python3
"""Sastavlja index.html iz kiosk_src.html + catalog.json + imgdata.json."""
import os,sys
here=os.path.dirname(os.path.abspath(__file__))
src=open(os.path.join(here,'kiosk_src.html'),encoding='utf-8').read()
cat=open(os.path.join(here,'catalog.json'),encoding='utf-8').read().replace('<','\\u003c')
im=open(os.path.join(here,'imgdata.json'),encoding='utf-8').read().replace('<','\\u003c')
out=sys.argv[1] if len(sys.argv)>1 else os.path.join(here,'..','blueprints','index.html')
import json,time
sp=os.path.join(here,'shops','index.json');shops={'i':{},'d':''}
if os.path.exists(sp):
    sd=json.load(open(sp,encoding='utf-8'));names={i[0] for i in json.loads(cat.replace('\\u003c','<'))['items']}
    last=0
    for e in sd.values():
        L=sorted(e.get('shops') or [],key=lambda x:(x['p'],x['l']))
        if L and e.get('n') in names: shops['i'][e['n']]=[[x['t'],x['l'],x['s'],x['p'],x['d']] for x in L[:12]]
        last=max(last,e.get('checked') or 0)
    shops['d']=time.strftime('%Y-%m-%d',time.gmtime(last)) if last else ''
sh=json.dumps(shops,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')
# 3D models (tools/3d pipeline -> ../blueprints/3d/<id>.glb): item name -> [model id, 1 = colour variant shown in the base colours]
import re,hashlib
m3={'v':'','i':{}};mp=os.path.join(here,'3d','models.json')
if os.path.exists(mp):
    md=json.load(open(mp,encoding='utf-8'));nk=lambda x:re.sub(r'\s+',' ',(x or '').replace('\\n',' ').lower().replace('“','"').replace('”','"')).strip()
    ALIAS={'radr_rsi_s04_polaris':'radar s4 (polaris)'}   # game data renamed the item; the model still carries the old name
    byname={}
    for mid,e in md.items():
        if not os.path.exists(os.path.join(here,'..','blueprints','3d',mid+'.glb')):continue
        vp=os.path.join(here,'..','blueprints','3d',mid+'.v.json');VV=json.load(open(vp,encoding='utf-8')) if os.path.exists(vp) else {}
        for cls,c in e['classes'].items():
            n=c[0]
            if n and nk(n) in ALIAS: byname.setdefault(ALIAS[nk(n)],[mid,0])
            if n: byname.setdefault(nk(n),[mid,0 if n==e.get('name') else (cls if cls in VV else 1)]+([1] if cls in VV and VV[cls].get('p') else []))
        if e.get('name'): byname[nk(e['name'])]=[mid,0]
    for i in json.loads(cat.replace('\\u003c','<'))['items']:
        h=byname.get(nk(i[0])) or (byname.get(nk(i[12])) if len(i)>12 and i[12] else None)
        if h: m3['i'][i[0]]=h
    m3['v']=hashlib.sha1((json.dumps(md,sort_keys=True)+''.join(sorted(os.listdir(os.path.join(here,'..','blueprints','3d'))))).encode()).hexdigest()[:8]
m3s=json.dumps(m3,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')
open(out,'w',encoding='utf-8').write(src.replace('__M3D__',m3s).replace('__CATALOG__',cat).replace('__IMGS__',im).replace('__SHOPS__',sh))
print('OK ->',os.path.abspath(out),'| 3D models for',len(m3['i']),'items')
