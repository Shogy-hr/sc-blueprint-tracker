"""Minimal CryXmlB -> xml.etree reader (layout from scdatatools / unforge)."""
import struct
import xml.etree.ElementTree as ET
def parse(b):
    if not b.startswith(b'CryXmlB'):
        return ET.fromstring(b)
    (sz,nto,nc,ato,ac,cto,cc,sdo,sds)=struct.unpack_from('<9I',b,8)
    S=lambda o: b[sdo+o:b.index(b'\0',sdo+o)].decode('utf-8','replace')
    NS=28
    nodes=[]
    for i in range(nc):
        t,c,na,nch,par,fa,fc=struct.unpack_from('<IIHHIII',b,nto+i*NS)
        nodes.append((S(t),S(c),na,nch,fa,fc))
    def attrs(fa,na): return {S(k):S(v) for k,v in (struct.unpack_from('<II',b,ato+(fa+j)*8) for j in range(na))}
    def build(i):
        t,c,na,nch,fa,fc=nodes[i]; e=ET.Element(t,attrs(fa,na)); e.text=c or None
        for j in range(nch): e.append(build(struct.unpack_from('<I',b,cto+(fc+j)*4)[0]))
        return e
    return build(0)
def load(path): return parse(open(path,'rb').read())
