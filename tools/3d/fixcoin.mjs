// coin: put the pivot in the middle of the coin, turn it about its own axis, then tilt it towards the camera
import { createRequire } from 'module'; const require = createRequire('/home/claude/m3d/js/x.js');
const { NodeIO } = require('@gltf-transform/core'); const { ALL_EXTENSIONS } = require('@gltf-transform/extensions'); const { getBounds } = require('@gltf-transform/functions'); const { MeshoptDecoder, MeshoptEncoder } = require('meshoptimizer');
await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const q = (ax, deg) => { const a = deg * Math.PI / 360, s = Math.sin(a); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(a)]; };
const spins = JSON.parse(process.argv[2]);   // {id: degrees}
for (const f of process.argv.slice(3)) {
  const id = f.split('/').pop().replace('.glb', ''); const doc = await io.read(f); const sc = doc.getRoot().listScenes()[0];
  const b = getBounds(sc); const c = b.min.map((v, k) => (v + b.max[k]) / 2);
  const ctr = doc.createNode('center').setTranslation(c.map(v => -v)); for (const n of sc.listChildren()) { sc.removeChild(n); ctr.addChild(n); }
  const spin = doc.createNode('spin').setRotation(q([0, 1, 0], -(spins[id] ?? spins._ ?? 0))).addChild(ctr);
  const tilt = doc.createNode('tilt').setRotation(q([1, 0, 0], 65)).addChild(spin); sc.addChild(tilt);
  await io.write(f, doc);
}
