// turn the picture on the back of a coin: rotates the back disc of the texture atlas (colour, metal/rough and normal map; the normal map's XY is turned too)
import { createRequire } from 'module'; const require = createRequire('/home/claude/m3d/js/x.js');
const { NodeIO } = require('@gltf-transform/core'); const { ALL_EXTENSIONS } = require('@gltf-transform/extensions'); const { MeshoptDecoder, MeshoptEncoder } = require('meshoptimizer'); const sharp = require('sharp');
await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const DISC = { cx: 0.361, cy: 0.707, r: 0.268 };   // back face in the shared coin UV layout (flair_coin_1_a.cgf)
const angles = JSON.parse(process.argv[2]);
async function turn(tex, deg, normal) {
  const { data, info } = await sharp(Buffer.from(tex.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, out = Buffer.from(data), cx = DISC.cx * W, cy = DISC.cy * H, R = DISC.r * W;
  const a = deg * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = x + .5 - cx, dy = y + .5 - cy; if (dx * dx + dy * dy > R * R) continue;
    const sx = cx + dx * ca + dy * sa - .5, sy = cy - dx * sa + dy * ca - .5;   // inverse rotation, bilinear
    const x0 = Math.floor(sx), y0 = Math.floor(sy), fx = sx - x0, fy = sy - y0; const o = (y * W + x) * 4;
    for (let c = 0; c < 4; c++) { let v = 0; for (const [xx, yy, w] of [[x0, y0, (1 - fx) * (1 - fy)], [x0 + 1, y0, fx * (1 - fy)], [x0, y0 + 1, (1 - fx) * fy], [x0 + 1, y0 + 1, fx * fy]]) { const X = Math.min(W - 1, Math.max(0, xx)), Y = Math.min(H - 1, Math.max(0, yy)); v += data[(Y * W + X) * 4 + c] * w; } out[o + c] = Math.round(v); }
    if (normal) { const nx = out[o] / 127.5 - 1, ny = out[o + 1] / 127.5 - 1; out[o] = Math.round((nx * ca - ny * sa + 1) * 127.5); out[o + 1] = Math.round((nx * sa + ny * ca + 1) * 127.5); }
  }
  tex.setImage(await sharp(out, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 92 }).toBuffer()).setMimeType('image/webp');
}
for (const f of process.argv.slice(3)) {
  const id = f.split('/').pop().replace('.glb', ''); const deg = angles[id] ?? 0; if (!deg) continue;
  const doc = await io.read(f); const m = doc.getRoot().listMaterials()[0]; const done = new Set();
  for (const [t, n] of [[m.getBaseColorTexture(), 0], [m.getMetallicRoughnessTexture(), 0], [m.getNormalTexture(), 1]]) if (t && !done.has(t)) { done.add(t); await turn(t, deg, n); }
  await io.write(f, doc);
}
