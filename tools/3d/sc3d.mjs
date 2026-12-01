// ShoGy-HR - Star Citizen FPS weapons -> web 3D (.glb)
//   node sc3d.mjs plan  <data dir> <manifest.json> <needed.json>
//     -> which model files to convert (cgf-converter) and which textures to convert (texconv)
//   node sc3d.mjs build <data dir> <gltf dir> <manifest.json> <out dir>
//     -> one optimised .glb per model (+ magazine) and index.json
// <data dir> = the folder that holds Objects/, Materials/ (the extracted "Data" folder).
import fs from 'fs'; import path from 'path'; import { createRequire } from 'module';
const require = createRequire(import.meta.url);

// ---------- files (case-insensitive lookup, SC paths use / or \ and mixed case)
let IDX = null, GLTF = null;
function walk(dir, fn) {
  let es; try { es = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of es) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p, fn); else fn(p); }
}
function indexData(data) {
  IDX = new Map(); walk(data, p => { const r = path.relative(data, p).split(path.sep).join('/').toLowerCase(); if (!IDX.has(r)) IDX.set(r, p); });
}
function norm(rel) { let r = String(rel || '').replace(/\\/g, '/').toLowerCase(); if (r.startsWith('data/')) r = r.slice(5); return r.replace(/^\/+/, ''); }
function find(rel, ext) { let r = norm(rel); if (ext) r = r.replace(/\.[a-z0-9]+$/, ext); return IDX.get(r) || null; }
const stem = p => path.basename(norm(p)).replace(/\.[a-z0-9]+$/, '');

// ---------- CryXmlB (binary XML used by .cdf/.mtl) -> {tag, attrs, children}
function cryxml(file) {
  const b = fs.readFileSync(file);
  if (b.toString('latin1', 0, 7) !== 'CryXmlB') return parseTextXml(b.toString('utf8'));
  const u = o => b.readUInt32LE(o);
  const nto = u(12), nc = u(16), ato = u(20), cto = u(28), sdo = u(36);
  const S = o => { const s = sdo + o; let e = s; while (b[e]) e++; return b.toString('utf8', s, e); };
  const build = i => {
    const o = nto + i * 28, t = u(o), na = b.readUInt16LE(o + 8), nch = b.readUInt16LE(o + 10), fa = u(o + 16), fc = u(o + 20);
    const attrs = {}; for (let j = 0; j < na; j++) attrs[S(u(ato + (fa + j) * 8))] = S(u(ato + (fa + j) * 8 + 4));
    const children = []; for (let j = 0; j < nch; j++) children.push(build(u(cto + (fc + j) * 4)));
    return { tag: S(t), attrs, children };
  };
  return nc ? build(0) : { tag: '', attrs: {}, children: [] };
}
function parseTextXml(s) {   // small XML reader for plain-text .mtl/.cdf
  const re = /<(\/?)([A-Za-z0-9_:]+)((?:\s+[^\s=>\/]+\s*=\s*"[^"]*")*)\s*(\/?)>/g; const root = { tag: '', attrs: {}, children: [] }; const st = [root]; let m;
  while ((m = re.exec(s))) {
    if (m[1]) { st.pop(); continue; }
    const attrs = {}; for (const a of m[3].matchAll(/([^\s=]+)\s*=\s*"([^"]*)"/g)) attrs[a[1]] = a[2];
    const n = { tag: m[2], attrs, children: [] }; st[st.length - 1].children.push(n); if (!m[4]) st.push(n);
  }
  return root.children[0] || root;
}
function* iter(n, tag) { if (!n) return; if (!tag || n.tag === tag) yield n; for (const c of n.children) yield* iter(c, tag); }

// ---------- .chr bones (#ivo, chunk 0xC2011111: count, 68-byte records, names)
function chrBones(file) {
  const b = fs.readFileSync(file); if (b.toString('latin1', 0, 4) !== '#ivo') return {};
  const n = b.readUInt32LE(8), tab = b.readInt32LE(12);
  for (let i = 0; i < n; i++) {
    const t = b.readUInt32LE(tab + i * 16), off = Number(b.readBigUInt64LE(tab + i * 16 + 8));
    if (t !== 0xC2011111) continue;
    const nb = b.readInt32LE(off); let o = off + 4; const rec = [];
    for (let k = 0; k < nb; k++) { const f = []; for (let j = 0; j < 14; j++) f.push(b.readFloatLE(o + 12 + j * 4)); rec.push({ q: f.slice(7, 11), t: f.slice(11, 14) }); o += 68; }
    const names = []; let s = o; while (names.length < nb && s < b.length) { let e = s; while (e < b.length && b[e]) e++; names.push(b.toString('utf8', s, e)); s = e + 1; }
    const out = {}; names.forEach((nm, k) => out[nm] = rec[k]); return out;
  }
  return {};
}

// ---------- materials
const f3 = (s, d = [1, 1, 1]) => { const v = String(s || '').split(',').map(Number); return v.length >= 3 && v.every(x => !isNaN(x)) ? v.slice(0, 3) : d; };
const srgb2lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const LIB = new Map();
function layerLib(p) {
  const k = norm(p); if (LIB.has(k)) return LIB.get(k);
  let v = null; const f = p && find(p);
  if (f) try { const m = cryxml(f); v = { d: f3(m.attrs.Diffuse, [.5, .5, .5]), s: f3(m.attrs.Specular, [.04, .04, .04]), gloss: (+m.attrs.Shininess || 255) / 255, tex: [...iter(m, 'Texture')].some(t => t.attrs.Map === 'TexSlot1') }; } catch { }
  LIB.set(k, v); return v;
}
function layerColor(L, pal) {
  let lib = layerLib(L.attrs.Path);
  const tint = f3(L.attrs.TintColor), pt = +(L.attrs.PaletteTint || 0), gm = +(L.attrs.GlossMult || 1);
  if (!lib) {
    const p = norm(L.attrs.Path); const met = /metal|alumin|bronze|copper|gold|steel|chrome|bare|anodized|parkerized/.test(p);
    lib = { d: [.5, .5, .5], s: met ? [.6, .6, .6] : [.04, .04, .04], gloss: .8, tex: false };
  }
  const metal = Math.max(...lib.s) > 0.2;
  let col = [...(metal ? lib.s : lib.d)], gloss = lib.gloss * gm;
  const e = pt && pal ? pal['ABC'[pt - 1]] : null;
  if (e) {
    col = metal ? e.spec.map(srgb2lin) : col.map((a, i) => a * (e.tint[i] / 255) ** 1.6);   // matches fabricator screenshots best
    gloss = e.gloss / 255 * gm; lib = { ...lib, tex: false };
  }
  if (lib.tex && !metal) col = col.map(c => c * .55);
  col = col.map((a, i) => Math.min(1, a * tint[i]));
  return { col, metal: metal ? 1 : 0, rough: Math.max(.06, Math.min(1, 1 - Math.max(0, Math.min(1, gloss)) * .92)) };
}
function mtlFor(geom) {
  const base = norm(geom).replace(/\.[a-z0-9]+$/, '');
  const p = find(base + '_mat.mtl') || find(base + '.mtl'); if (p) return p;
  const d = path.posix.dirname(base); const c = [...IDX.keys()].filter(r => r.startsWith(d + '/') && r.endsWith('.mtl') && r.split('/').length === d.split('/').length + 1).sort((a, b) => a.length - b.length);
  return c.length ? IDX.get(c[0]) : null;
}
// material description (plain object) for one sub-material name; textures = {rel, kind}
function matDesc(MAT, name, pal) {
  const m = MAT[name]; if (!m) return null;
  const sh = (m.attrs.Shader || '').toLowerCase(); const T = {}; for (const t of iter(m, 'Texture')) T[t.attrs.Map] = t.attrs.File;
  if (sh === 'nodraw' || name.toLowerCase() === 'proxy') return 'hide';
  if (sh === 'meshdecal') {
    if (!T.TexSlot1) return 'hide';
    return { name, color: [.35, .35, .35, 1], tex: { rel: T.TexSlot1, kind: 'decal' }, normal: T.TexSlot3 ? { rel: T.TexSlot3, kind: 'normal' } : null, metal: 0, rough: .6, blend: true };
  }
  if (sh.includes('layerblend') || sh === 'hardsurface') {
    const L = [...iter(m, 'Layer')]; const bl = L.find(l => l.attrs.Name === 'BaseLayer1') || L[0];
    const c = bl ? layerColor(bl, pal) : { col: [.5, .5, .5], metal: 0, rough: .5 };
    return { name, color: [...c.col, 1], metal: c.metal, rough: c.rough, normal: T.TexSlot3 ? { rel: T.TexSlot3, kind: 'normal' } : null, ao: T.TexSlot13 ? { rel: T.TexSlot13, kind: 'ao' } : null };
  }
  if (sh === 'glass') return { name, color: [.6, .7, .8, .25], metal: 0, rough: .05, blend: true };
  let d = f3(m.attrs.Diffuse, [.5, .5, .5]); if (sh === 'displayscreen') d = [.02, .05, .06];
  return { name, color: [...d, 1], metal: 0, rough: .5, tex: T.TexSlot1 ? { rel: T.TexSlot1, kind: 'color' } : null };
}
function loadMtl(p) { const MAT = {}; if (p) try { for (const m of iter(cryxml(p), 'Material')) if (m.attrs.Name) MAT[m.attrs.Name] = m; } catch { } return MAT; }

// ---------- one model -> list of parts {geomRel, mtl, pal, matrix}
const C = [[1, 0, 0], [0, 0, 1], [0, -1, 0]];   // game Z-up -> glTF Y-up
function q2m([x, y, z, w]) { return [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]; }
const mm = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
const tr = A => A[0].map((_, j) => A.map(r => r[j]));
function boneMatrix(b) {   // column-major glTF matrix of a bone (game space -> glTF space)
  const R = mm(mm(C, q2m(b.q)), tr(C)), t = C.map(r => r[0] * b.t[0] + r[1] * b.t[1] + r[2] * b.t[2]);
  return [R[0][0], R[1][0], R[2][0], 0, R[0][1], R[1][1], R[2][1], 0, R[0][2], R[1][2], R[2][2], 0, t[0], t[1], t[2], 1];
}
function partsOf(M, PAL) {
  const parts = [], missing = []; const wpal = PAL[M.palette] || null; const wmtl = mtlFor(M.geom);
  const cdf = find(M.geom); let bones = {};
  if (!cdf) return { parts, missing: ['model ' + M.geom] };
  if (norm(M.geom).endsWith('.cdf')) {
    const x = cryxml(cdf);
    const md = [...iter(x, 'Model')][0]; const chr = md && find(md.attrs.File);
    if (chr) try { bones = chrBones(chr); } catch (e) { missing.push('skeleton'); }
    for (const a of iter(x, 'Attachment')) {
      if (!a.attrs.Binding) continue;
      const p = { geom: a.attrs.Binding, mtl: /\.(skin|chr)$/i.test(a.attrs.Binding) ? wmtl : (mtlFor(a.attrs.Binding) && !norm(a.attrs.Binding).startsWith(path.posix.dirname(norm(M.geom))) ? mtlFor(a.attrs.Binding) : wmtl), pal: wpal };
      const b = a.attrs.Type === 'CA_BONE' && a.attrs.BoneName && bones[a.attrs.BoneName];
      if (b && a.attrs.BoneName !== 'root') p.matrix = boneMatrix(b);
      parts.push(p);
    }
    if (!parts.length && md) parts.push({ geom: md.attrs.File, mtl: wmtl, pal: wpal });
  } else parts.push({ geom: M.geom, mtl: wmtl, pal: wpal });
  for (const a of M.attach || []) {
    const b = bones[a.helper]; if (!b) { missing.push(a.port); continue; }
    parts.push({ geom: a.geom, mtl: mtlFor(a.geom), pal: PAL[a.palette] || wpal, matrix: boneMatrix(b), port: a.port });
  }
  return { parts, missing };
}

const [cmd, DATA, ...rest] = process.argv.slice(2);
if (!cmd || !DATA) { console.log('usage: plan <data> <manifest> <needed.json> | build <data> <gltf dir> <manifest> <out>'); process.exit(1); }
indexData(DATA);

if (cmd === 'plan') {
  const [MAN, OUTF] = rest; const man = JSON.parse(fs.readFileSync(MAN)); const models = new Set(), tex = new Set();
  for (const M of man.models) {
    const { parts } = partsOf(M, man.palettes);
    for (const p of parts) {
      const f = find(p.geom); if (f) models.add(f);
      const MAT = loadMtl(p.mtl);
      for (const n of Object.keys(MAT)) { const d = matDesc(MAT, n, p.pal); if (d && d !== 'hide') for (const t of [d.tex, d.normal, d.ao]) if (t) tex.add(norm(t.rel).replace(/\.[a-z0-9]+$/, '.dds')); }
    }
  }
  fs.writeFileSync(OUTF, JSON.stringify({ models: [...models], textures: [...tex] }, null, 1));
  console.log(`plan: ${models.size} model files, ${tex.size} textures`);
  process.exit(0);
}

// ---------- build
const [GDIR, MAN, OUT] = rest;
const { NodeIO, Logger } = require('@gltf-transform/core'); const { ALL_EXTENSIONS } = require('@gltf-transform/extensions');
const F = require('@gltf-transform/functions'); const sharp = require('sharp'); const { MeshoptEncoder } = require('meshoptimizer');
await MeshoptEncoder.ready;
const QUIET = new Logger(Logger.Verbosity.ERROR);
const io = new NodeIO().setLogger(QUIET).registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
GLTF = new Map(); walk(GDIR, p => { if (p.toLowerCase().endsWith('.gltf')) { const k = path.basename(p).toLowerCase(); if (!GLTF.has(k)) GLTF.set(k, p); } });
const gltfOf = g => GLTF.get(stem(g) + '.gltf');
fs.mkdirSync(OUT, { recursive: true });
const man = JSON.parse(fs.readFileSync(MAN)); const report = [];

async function texture(doc, cache, t) {
  if (!t) return null; const key = norm(t.rel) + '|' + t.kind; if (cache.has(key)) return cache.get(key);
  const src = find(t.rel, '.png'); let img = null;
  if (src) try {
    let s = sharp(src);
    if (t.kind === 'normal') {
      const { data, info } = await s.ensureAlpha().raw().toBuffer({ resolveWithObject: true }); const o = Buffer.alloc(info.width * info.height * 3);
      for (let i = 0, j = 0; i < data.length; i += 4, j += 3) { const x = data[i] / 127.5 - 1, y = data[i + 1] / 127.5 - 1; o[j] = data[i]; o[j + 1] = data[i + 1]; o[j + 2] = Math.round((Math.sqrt(Math.max(0, 1 - x * x - y * y)) * .5 + .5) * 255); }
      img = await sharp(o, { raw: { width: info.width, height: info.height, channels: 3 } }).png().toBuffer();
    } else if (t.kind === 'ao') img = await s.ensureAlpha().extractChannel(1).toColourspace('b-w').png().toBuffer();
    else if (t.kind === 'decal') img = await s.ensureAlpha().png().toBuffer();
    else img = await s.removeAlpha().png().toBuffer();
  } catch (e) { img = null; }
  const tx = img ? doc.createTexture(path.basename(src)).setImage(img).setMimeType('image/png') : null;
  cache.set(key, tx); return tx;
}

function cleanPart(file, i, part, work) {
  const j = JSON.parse(fs.readFileSync(file)); delete j.images; delete j.textures; delete j.samplers;
  for (const m of j.materials || []) { const p = m.pbrMetallicRoughness || {}; delete p.baseColorTexture; delete p.metallicRoughnessTexture; delete m.normalTexture; delete m.occlusionTexture; delete m.emissiveTexture; delete m.extensions; }
  j.extensionsUsed = (j.extensionsUsed || []).filter(e => !e.startsWith('KHR_materials') && e !== 'KHR_texture_transform'); if (!j.extensionsUsed.length) delete j.extensionsUsed; delete j.extensionsRequired;
  // cgf-converter adds the bounding-box centre of #ivo skins twice -> move skinned meshes back by half the centre
  for (const n of j.nodes || []) if (n.skin !== undefined && n.mesh !== undefined) {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const p of j.meshes[n.mesh].primitives) { const a = j.accessors[p.attributes.POSITION]; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], a.min[k]); hi[k] = Math.max(hi[k], a.max[k]); } }
    n.translation = [0, 1, 2].map(k => -(lo[k] + hi[k]) / 4);
  }
  const names = (j.materials || []).map(m => m.name); (j.materials || []).forEach((m, k) => m.name = `p${i}|${k}`);
  const sc = j.scenes[j.scene || 0]; const wrap = { name: `part${i}`, children: sc.nodes }; if (part.matrix) wrap.matrix = part.matrix;
  j.nodes.push(wrap); sc.nodes = [j.nodes.length - 1];
  for (const b of j.buffers || []) { const bn = `part${i}_${path.basename(b.uri)}`; fs.copyFileSync(path.join(path.dirname(file), decodeURIComponent(b.uri)), path.join(work, bn)); b.uri = bn; }
  const o = path.join(work, `part${i}.gltf`); fs.writeFileSync(o, JSON.stringify(j)); return { file: o, names };
}

const work = path.join(OUT, '_work');
let n = 0;
for (const M of man.models) {
  n++; const id = M.id; process.stdout.write(`[${n}/${man.models.length}] ${M.name || id} ... `);
  try {
    fs.rmSync(work, { recursive: true, force: true }); fs.mkdirSync(work, { recursive: true });
    const { parts, missing } = partsOf(M, man.palettes);
    const ok = parts.map(p => ({ ...p, gltf: gltfOf(p.geom) })).filter(p => { if (!p.gltf) missing.push('no glTF for ' + stem(p.geom)); return p.gltf; });
    if (!ok.length) throw new Error('nothing converted');
    const cleaned = ok.map((p, i) => cleanPart(p.gltf, i, p, work));
    const doc = await io.read(cleaned[0].file); doc.setLogger(QUIET);
    for (let i = 1; i < cleaned.length; i++) F.mergeDocuments(doc, (await io.read(cleaned[i].file)).setLogger(QUIET));
    const root = doc.getRoot(); const scs = root.listScenes(); for (const s of scs.slice(1)) { for (const c of s.listChildren()) scs[0].addChild(c); s.dispose(); } root.setDefaultScene(scs[0]);
    const descs = ok.map((p, i) => { const MAT = loadMtl(p.mtl); return cleaned[i].names.map(nm => matDesc(MAT, nm, p.pal)); });
    const made = new Map(), tcache = new Map();
    for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
      const old = prim.getMaterial(); const k = old && /^p(\d+)\|(\d+)$/.exec(old.getName()); const d = k ? descs[+k[1]][+k[2]] : null;
      if (!d || d === 'hide') { prim.dispose(); continue; }
      const key = JSON.stringify(d); let mat = made.get(key);
      if (!mat) {
        mat = doc.createMaterial(d.name).setBaseColorFactor(d.color).setMetallicFactor(d.metal).setRoughnessFactor(d.rough);
        const ct = await texture(doc, tcache, d.tex); if (ct) mat.setBaseColorTexture(ct);
        const nt = await texture(doc, tcache, d.normal); if (nt) mat.setNormalTexture(nt);
        const at = await texture(doc, tcache, d.ao); if (at) mat.setOcclusionTexture(at);
        if (d.blend) mat.setAlphaMode('BLEND');
        made.set(key, mat);
      }
      prim.setMaterial(mat);
    }
    for (const nd of root.listNodes()) if (nd.getSkin()) { nd.setSkin(null); for (const pr of nd.getMesh().listPrimitives()) for (const a of ['JOINTS_0', 'WEIGHTS_0', 'JOINTS_1', 'WEIGHTS_1']) if (pr.getAttribute(a)) pr.setAttribute(a, null); }
    await doc.transform(F.unpartition(), F.prune(), F.dedup(), F.weld(),
      F.textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 85 }), F.meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    const of = path.join(OUT, id + '.glb'); await io.write(of, doc);
    const kb = Math.round(fs.statSync(of).size / 1024); console.log(`${kb} KB${missing.length ? '  (missing: ' + missing.join(', ') + ')' : ''}`);
    report.push({ id, name: M.name, classes: M.classes, kb, parts: ok.length, missing });
  } catch (e) { console.log('FAILED: ' + e.message); report.push({ id, name: M.name, classes: M.classes, error: e.message }); }
}
fs.rmSync(work, { recursive: true, force: true });
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify({ made: new Date().toISOString(), models: report }, null, 1));
console.log(`done: ${report.filter(r => !r.error).length}/${report.length} models -> ${OUT}`);
