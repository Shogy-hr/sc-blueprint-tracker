"""Bones (name -> world position/rotation, game Z-up) from a Star Citizen #ivo .chr.
Chunk 0xC2011111 (3.24+): count, then per bone 68 bytes: crc, crc, parent, rel quat(xyzw)+pos, world quat+pos; then names."""
import struct
def bones(path):
    b = open(path, 'rb').read()
    if b[:4] != b'#ivo': raise ValueError('not #ivo')
    ver, n, tab = struct.unpack_from('<IIi', b, 4)
    for i in range(n):
        t, v, off = struct.unpack_from('<IIQ', b, tab + i * 16)
        if t == 0xC2011111:
            nb = struct.unpack_from('<i', b, off)[0]; o = off + 4; rec = []
            for k in range(nb):
                c1, c2, par = struct.unpack_from('<IIi', b, o); f = struct.unpack_from('<14f', b, o + 12); o += 68
                rec.append((par, f[:4], f[4:7], f[7:11], f[11:14]))
            names = b[o:].split(b'\0')[:nb]
            return {names[k].decode(): {'parent': r[0], 'q': r[3], 't': r[4]} for k, r in enumerate(rec)}
    raise ValueError('no bones chunk')
if __name__ == '__main__':
    import sys
    for k, v in bones(sys.argv[1]).items(): print(k.ljust(26), [round(x, 4) for x in v['t']], [round(x, 3) for x in v['q']])
