// coin: put the pivot in the middle of the coin, turn it about its own axis, then tilt it towards the camera
import { createRequire } from 'module'; const require = createRequire('/home/claude/m3d/js/x.js');
const { NodeIO } = require('@gltf-transform/core'); const { ALL_EXTENSIONS } = require('@gltf-transform/extensions'); const { getBounds } = require('@gltf-transform/functions'); const { MeshoptDecoder, MeshoptEncoder } = require('meshoptimizer');
await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const q = (ax, deg) => { const a = deg * Math.PI / 360, s = Math.sin(a); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(a)]; };
const spins = JSON.parse(process.argv[2]);   // {id: degrees}
const backs = JSON.parse(process.env.BACKS || '{}');   // {id: degrees} turns only the picture on the side facing -Y (UV rotation)
for (const f of process.argv.slice(3)) {
  const id = f.split('/').pop().replace('.glb', ''); const doc = await io.read(f); const sc = doc.getRoot().listScenes()[0];
  const bd = backs[id] ?? backs._ ?? 0;
  if (bd) for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
    const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), U = p.getAttribute('TEXCOORD_0'); if (!P || !N || !U) continue;
    const sel = []; const n = [], uv = [];
    for (let i = 0; i < P.getCount(); i++) { N.getElement(i, n); if (n[1] < -0.9) sel.push(i); }
    if (!sel.length) continue;
    // turn the picture by giving every vertex of the face the texture coordinate of the vertex the angle away (positions stay, so the rim is untouched)
    const pos = [], old = []; const pp = [];
    for (const i of sel) { P.getElement(i, pp); pos.push([Math.atan2(pp[2], pp[0]), Math.hypot(pp[0], pp[2])]); U.getElement(i, uv); old.push([...uv]); }
    const th = bd * Math.PI / 180;
    sel.forEach((i, k) => { const [ang, r] = pos[k]; if (r < 1e-4) return; const want = ang - th; let best = -1, bd2 = 1e9;
      pos.forEach(([a2, r2], j) => { if (r2 < 1e-4) return; let da = Math.abs(((a2 - want) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI); const d = da * 10 + Math.abs(r2 - r); if (d < bd2) { bd2 = d; best = j; } });
      U.setElement(i, old[best]); });
  }
  const b = getBounds(sc); const c = b.min.map((v, k) => (v + b.max[k]) / 2);
  const ctr = doc.createNode('center').setTranslation(c.map(v => -v)); for (const n of sc.listChildren()) { sc.removeChild(n); ctr.addChild(n); }
  const spin = doc.createNode('spin').setRotation(q([0, 1, 0], -(spins[id] ?? spins._ ?? 0))).addChild(ctr);
  const tilt = doc.createNode('tilt').setRotation(q([1, 0, 0], +(process.env.TILT || 90))).addChild(spin); sc.addChild(tilt);
  await io.write(f, doc);
}
