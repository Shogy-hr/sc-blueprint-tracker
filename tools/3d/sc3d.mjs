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
  const m = MAT[name]; name = (m && m.attrs.Name) || name; if (!m) return process.env.SC3D_GREY ? { name, color: [.5, .5, .5, 1], metal: 0, rough: .5 } : null;
  const sh = (m.attrs.Shader || '').toLowerCase(); const T = {}; for (const t of iter(m, 'Texture')) T[t.attrs.Map] = t.attrs.File;
  if (sh === 'nodraw' || name.toLowerCase() === 'proxy' || /holo|particle|sprite|uiplane|^ui|fog|volume|beam|lensflare|flare|shield/.test(sh)) return 'hide';
  if (sh === 'meshdecal') {
    if (!T.TexSlot1) return 'hide';
    return { name, color: [.35, .35, .35, 1], tex: { rel: T.TexSlot1, kind: 'decal' }, normal: T.TexSlot3 ? { rel: T.TexSlot3, kind: 'normal' } : null, metal: 0, rough: .6, blend: true };
  }
  if (sh.includes('layerblend') || sh === 'hardsurface') {
    const L = [...iter(m, 'Layer')]; const bl = L.find(l => l.attrs.Name === 'BaseLayer1') || L[0];
    const c = bl ? layerColor(bl, pal) : { col: [.5, .5, .5], metal: 0, rough: .5 };
    // up to 4 base layers mixed by the blend map (TexSlot12, see MIXORDER)
    const BL = [1, 2, 3, 4].map(n => L.find(l => l.attrs.Name === 'BaseLayer' + n)).map(l => l ? layerColor(l, pal) : null);
    const mix = T.TexSlot12 && BL.slice(1).some(Boolean) ? { rel: T.TexSlot12, layers: BL.map(x => x ? [...x.col.map(v => +v.toFixed(4)), x.metal, +x.rough.toFixed(3)] : null) } : null;
    return { name, color: [...c.col, 1], metal: c.metal, rough: c.rough, mix, normal: T.TexSlot3 ? { rel: T.TexSlot3, kind: 'normal' } : null, ao: T.TexSlot13 ? { rel: T.TexSlot13, kind: 'ao' } : null };
  }
  if (sh === 'glass') return { name, color: [.6, .7, .8, .25], metal: 0, rough: .05, blend: true };
  let d = f3(m.attrs.Diffuse, [.5, .5, .5]); if (sh === 'displayscreen') d = [.02, .05, .06];
  return { name, color: [...d, 1], metal: 0, rough: .5, tex: T.TexSlot1 ? { rel: T.TexSlot1, kind: 'color' } : null };
}
const MTLC = new Map();
function loadMtl(p) {
  if (p && MTLC.has(p)) return MTLC.get(p);
  const MAT = {}; if (p) try {
    const subs = []; for (const m of iter(cryxml(p), 'Material')) if (m.attrs.Name) { MAT[m.attrs.Name] = m; subs.push(m); }
    // cgf-converter names the materials material0, material1… when it could not read the file: same order as the sub-materials
    subs.forEach((m, i) => { if (!MAT['material' + i]) MAT['material' + i] = m; });
  } catch { } if (p) MTLC.set(p, MAT); return MAT;
}

// ---------- one model -> list of parts {geomRel, mtl, pal, matrix}
const C = [[1, 0, 0], [0, 0, 1], [0, -1, 0]];   // game Z-up -> glTF Y-up
function q2m([x, y, z, w]) { return [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]; }
const mm = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
const tr = A => A[0].map((_, j) => A.map(r => r[j]));
function boneMatrix(b) {   // column-major glTF matrix of a bone (game space -> glTF space)
  const R = mm(mm(C, q2m(b.q)), tr(C)), t = C.map(r => r[0] * b.t[0] + r[1] * b.t[1] + r[2] * b.t[2]);
  return [R[0][0], R[1][0], R[2][0], 0, R[0][1], R[1][1], R[2][1], 0, R[0][2], R[1][2], R[2][2], 0, t[0], t[1], t[2], 1];
}
function mul4(A, B) { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += A[k * 4 + r] * B[c * 4 + k]; return o; }
const compose = (A, B) => !A ? B : !B ? A : mul4(A, B);
// DCB paths sometimes name another extension than the file in the archive (.cgf vs .cga vs .cdf)
function findGeom(g) { const base = norm(g).replace(/\.[a-z0-9]+$/, ''); for (const e of [norm(g).match(/\.[a-z0-9]+$/)?.[0], '.cdf', '.cga', '.cgf', '.skin', '.chr']) { const f = e && IDX.get(base + e); if (f) return { file: f, rel: base + e }; }
  return GLTF && GLTF.has(stem(g) + '.gltf') ? { file: null, rel: norm(g) } : null; }
function boneLookup(bones, name) { if (!name) return null; if (bones[name]) return bones[name]; const k = Object.keys(bones).find(x => x.toLowerCase() === name.toLowerCase()); return k ? bones[k] : null; }
// glTF node (helper) by name in already converted parts, world matrix in glTF space (for .cga models without skeleton)
function gltfHelper(parts, name, gltfOf) {
  if (!gltfOf || !name) return null;
  for (const p of parts) {
    const f = gltfOf(p.geom); if (!f) continue; let j; try { j = JSON.parse(fs.readFileSync(f)); } catch { continue; }
    const nodes = j.nodes || []; const i = nodes.findIndex(n => (n.name || '').toLowerCase() === name.toLowerCase()); if (i < 0) continue;
    const parent = {}; nodes.forEach((n, k) => (n.children || []).forEach(c => parent[c] = k));
    const local = n => { if (n.matrix) return n.matrix; const [x, y, z, w] = n.rotation || [0, 0, 0, 1], t = n.translation || [0, 0, 0], s = n.scale || [1, 1, 1];
      return [(1 - 2 * (y * y + z * z)) * s[0], (2 * (x * y + z * w)) * s[0], (2 * (x * z - y * w)) * s[0], 0, (2 * (x * y - z * w)) * s[1], (1 - 2 * (x * x + z * z)) * s[1], (2 * (y * z + x * w)) * s[1], 0, (2 * (x * z + y * w)) * s[2], (2 * (y * z - x * w)) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0, t[0], t[1], t[2], 1]; };
    let m = local(nodes[i]), k = i; while (parent[k] !== undefined) { k = parent[k]; m = mul4(local(nodes[k]), m); }
    return compose(p.matrix, m);
  }
  return null;
}
// one geometry (cdf/cga/cgf/skin) -> parts; returns the skeleton bones of a .cdf
function expand(geom, pal, matrix, parts, missing, mtl, depth = 0) {
  const g = findGeom(geom); if (!g) { missing.push('file ' + stem(geom)); return {}; }
  let bones = {};
  if (g.rel.endsWith('.cdf') && depth < 3) {
    const x = cryxml(g.file); const cmtl = mtl || mtlFor(g.rel);
    const md = [...iter(x, 'Model')][0]; const chr = md && find(md.attrs.File);
    if (chr) try { bones = chrBones(chr); } catch (e) { missing.push('skeleton'); }
    let n = 0;
    for (const a of iter(x, 'Attachment')) {
      const bind = a.attrs.Binding; if (!bind) continue;
      const b = a.attrs.Type === 'CA_BONE' && a.attrs.BoneName && a.attrs.BoneName !== 'root' ? boneLookup(bones, a.attrs.BoneName) : null;
      const own = !/\.(skin|chr)$/i.test(bind) && !norm(bind).startsWith(path.posix.dirname(g.rel) + '/') ? mtlFor(bind) : null;
      if (/\.cdf$/i.test(bind)) expand(bind, pal, compose(matrix, b ? boneMatrix(b) : null), parts, missing, null, depth + 1);
      else parts.push({ geom: bind, mtl: (own ? null : mtl) || (a.attrs.Material && find(a.attrs.Material)) || own || cmtl, pal, matrix: compose(matrix, b ? boneMatrix(b) : null) });   // the item's own material file (colour variant) wins for its own parts
      n++;
    }
    if (md && md.attrs.File && !/\.chr$/i.test(md.attrs.File)) parts.push({ geom: md.attrs.File, mtl: cmtl, pal, matrix });   // rigid (.cga) weapons
    else if (!n && md) parts.push({ geom: md.attrs.File, mtl: cmtl, pal, matrix });
  } else parts.push({ geom: g.rel, mtl: mtl || mtlFor(g.rel), pal, matrix });
  return bones;
}
function partsOf(M, PAL, gltfOf) {
  const parts = [], missing = []; const wpal = PAL[M.palette] || null;
  if (!findGeom(M.geom)) return { parts, missing: ['not in the game files: ' + M.geom], absent: true };
  const bones = expand(M.geom, wpal, null, parts, missing, M.mtl ? find(M.mtl) : null);
  parts.forEach(p => p.body = true);
  const main = parts.slice();
  for (const a of M.attach || []) {
    const b = boneLookup(bones, a.helper) || boneLookup(bones, a.port);
    const m = b ? boneMatrix(b) : gltfHelper(main, a.helper, gltfOf) || gltfHelper(main, a.port, gltfOf);
    if (!m && !gltfOf) { expand(a.geom, null, null, parts, missing); continue; }   // plan: still convert it
    if (!m) { missing.push(`${a.port} (helper ${a.helper}; bones: ${Object.keys(bones).slice(0, 60).join(' ')})`); continue; }
    expand(a.geom, PAL[a.palette] || wpal, m, parts, missing);
  }
  return { parts, missing };
}

const [cmd, DATA, ...rest] = process.argv.slice(2);
if (!cmd || !DATA) { console.log('usage: plan <data> <manifest> <needed.json> | build <data> <gltf dir> <manifest> <out>'); process.exit(1); }
if (cmd !== 'notex' && cmd !== 'restore') indexData(DATA);

if (cmd === 'notex' || cmd === 'restore') {   // node sc3d.mjs notex <data> <model file>: its folder's .mtl files without <Textures> (backup .mtl.sc3dbak)
  const dir = path.dirname(rest[0]); const esc = v => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const xml = n => `<${n.tag}${Object.entries(n.attrs).map(([k, v]) => ` ${k}="${esc(v)}"`).join('')}>${n.children.filter(c => c.tag !== 'Textures').map(xml).join('')}</${n.tag}>`;
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (cmd === 'notex' && /\.mtl$/i.test(f) && !fs.existsSync(p + '.sc3dbak')) { fs.copyFileSync(p, p + '.sc3dbak'); fs.writeFileSync(p, xml(cryxml(p + '.sc3dbak'))); }
    if (cmd === 'restore' && f.endsWith('.sc3dbak')) fs.renameSync(p, p.slice(0, -8));
  }
  process.exit(0);
}
if (cmd === 'plan') {
  const [MAN, OUTF] = rest; const man = JSON.parse(fs.readFileSync(MAN)); const models = new Set(), tex = new Set();
  for (const M of man.models) {
    const { parts } = partsOf(M, man.palettes);
    for (const p of parts) {
      const f = findGeom(p.geom); if (f && f.file) models.add(f.file);
      const MAT = loadMtl(p.mtl);
      for (const n of Object.keys(MAT)) { const d = matDesc(MAT, n, p.pal); if (d && d !== 'hide') for (const t of [d.tex, d.normal, d.ao, d.mix]) if (t) tex.add(norm(t.rel).replace(/\.[a-z0-9]+$/, '.dds')); }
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

const lin2s = v => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
const BLENDC = new Map();
async function blendMap(rel) {   // raw RGBA of the blend map (max 512 px) + mean of R, G, B
  const k = norm(rel); if (BLENDC.has(k)) return BLENDC.get(k);
  const src = find(rel, '.png'); let v = null;
  if (src) try { const { data, info } = await sharp(src).resize(512, 512, { fit: 'inside', withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const m = [0, 0, 0]; for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) m[c] += data[i + c]; const n = data.length / 4;
    v = { data, w: info.width, h: info.height, mean: m.map(x => x / n / 255) }; } catch { }
  BLENDC.set(k, v); return v;
}
// blend map channels -> layers, found by comparing with in-game pictures (CBH-3 Orange, Balor HCH Orange):
// where no channel is set the surface shows BaseLayer3; B -> BaseLayer4, G -> BaseLayer2, R -> BaseLayer1 (applied in that order)
const MIXORDER = [[2, 3], [1, 1], [0, 0]];
function mixAvg(mix, mean) {   // one colour for the whole material: the layers weighted by how much of the map they cover
  let c = mix.layers[2] || mix.layers[0] || [.5, .5, .5, 0, .5];
  for (const [ch, l] of MIXORDER) { const L = mix.layers[l]; if (!L) continue; const w = mean[ch]; c = c.map((x, j) => x * (1 - w) + L[j] * w); }
  return c;
}
async function mixTextures(doc, cache, mix) {
  const key = 'mix|' + JSON.stringify(mix); if (cache.has(key)) return cache.get(key);
  const b = await blendMap(mix.rel); let out = null;
  if (b) {
    const n = b.w * b.h, A = Buffer.alloc(n * 3), MR = Buffer.alloc(n * 3);
    for (let p = 0; p < n; p++) {
      let c = mix.layers[2] || mix.layers[0] || [.5, .5, .5, 0, .5];
      for (const [ch, l] of MIXORDER) { const L = mix.layers[l]; if (!L) continue; const w = b.data[p * 4 + ch] / 255; if (w > 0) c = c.map((x, j) => x * (1 - w) + L[j] * w); }
      A[p * 3] = lin2s(c[0]); A[p * 3 + 1] = lin2s(c[1]); A[p * 3 + 2] = lin2s(c[2]);
      MR[p * 3] = 255; MR[p * 3 + 1] = Math.round(c[4] * 255); MR[p * 3 + 2] = Math.round(c[3] * 255);
    }
    const png = async buf => sharp(buf, { raw: { width: b.w, height: b.h, channels: 3 } }).png().toBuffer();
    out = { albedo: doc.createTexture('albedo').setImage(await png(A)).setMimeType('image/png'), mr: doc.createTexture('mr').setImage(await png(MR)).setMimeType('image/png') };
  }
  cache.set(key, out); return out;
}
async function texture(doc, cache, t) {
  if (!t) return null; const key = norm(t.rel) + '|' + t.kind; if (cache.has(key)) return cache.get(key);
  const src = find(t.rel, '.png'); let img = null, cut = false;
  if (src) try {
    let s = sharp(src);
    if (t.kind === 'normal') {
      const { data, info } = await s.ensureAlpha().raw().toBuffer({ resolveWithObject: true }); const o = Buffer.alloc(info.width * info.height * 3);
      for (let i = 0, j = 0; i < data.length; i += 4, j += 3) { const x = data[i] / 127.5 - 1, y = data[i + 1] / 127.5 - 1; o[j] = data[i]; o[j + 1] = data[i + 1]; o[j + 2] = Math.round((Math.sqrt(Math.max(0, 1 - x * x - y * y)) * .5 + .5) * 255); }
      img = await sharp(o, { raw: { width: info.width, height: info.height, channels: 3 } }).png().toBuffer();
    } else if (t.kind === 'ao') img = await s.ensureAlpha().extractChannel(1).toColourspace('b-w').png().toBuffer();
    else if (t.kind === 'decal') img = await s.ensureAlpha().png().toBuffer();
    else {   // colour map: keep its alpha when it really cuts shapes out (plates with a round hole etc.)
      const st = await sharp(src).stats(); cut = st.channels.length > 3 && st.channels[3].min < 128;
      img = cut ? await s.ensureAlpha().png().toBuffer() : await s.removeAlpha().png().toBuffer();
    }
  } catch (e) { img = null; }
  const tx = img ? doc.createTexture(path.basename(src)).setImage(img).setMimeType('image/png') : null;
  if (tx && cut) tx.setExtras({ cut: 1 });
  cache.set(key, tx); return tx;
}

function cleanPart(file, i, part, work) {
  const j = JSON.parse(fs.readFileSync(file)); delete j.images; delete j.textures; delete j.samplers;
  for (const m of j.materials || []) { const p = m.pbrMetallicRoughness || {}; delete p.baseColorTexture; delete p.metallicRoughnessTexture; delete m.normalTexture; delete m.occlusionTexture; delete m.emissiveTexture; delete m.extensions; }
  j.extensionsUsed = (j.extensionsUsed || []).filter(e => !e.startsWith('KHR_materials') && e !== 'KHR_texture_transform'); if (!j.extensionsUsed.length) delete j.extensionsUsed; delete j.extensionsRequired;
  // cgf-converter adds the bounding-box centre of #ivo skins twice -> move skinned meshes back by half the centre
  if (/\.skin$/i.test(norm(part.geom))) for (const n of j.nodes || []) if (n.skin !== undefined && n.mesh !== undefined) {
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
// small pack of the source files of models that need a closer look (sent back to Claude in the zip)
function debugPack(M, parts) {
  try {
    const d = path.join(OUT, '_debug', M.id); fs.mkdirSync(d, { recursive: true });
    const g = findGeom(M.geom); if (g && g.file && g.rel.endsWith('.cdf')) fs.writeFileSync(path.join(d, 'cdf.json'), JSON.stringify(cryxml(g.file), null, 1));
    for (const p of parts) { const f = gltfOf(p.geom); if (!f) continue; const j = JSON.parse(fs.readFileSync(f)); fs.copyFileSync(f, path.join(d, path.basename(f))); for (const b of j.buffers || []) try { fs.copyFileSync(path.join(path.dirname(f), decodeURIComponent(b.uri)), path.join(d, path.basename(b.uri))); } catch { } }
    const chrs = []; if (g && g.file && g.rel.endsWith('.cdf')) for (const m of iter(cryxml(g.file), 'Model')) { const c = find(m.attrs.File); if (c) { fs.copyFileSync(c, path.join(d, path.basename(c))); chrs.push(Object.keys(chrBones(c))); } }
    for (const p of parts) { const dd = path.posix.dirname(norm(p.geom)); for (const [r, f] of IDX) if (r.startsWith(dd + '/') && r.endsWith('.mtl') && r.split('/').length === dd.split('/').length + 1) try { fs.writeFileSync(path.join(d, path.basename(f) + '.json'), JSON.stringify(cryxml(f))); } catch { } }
    for (const f of [M.mtl && find(M.mtl), ...parts.map(p => p.mtl)]) if (f) try { fs.writeFileSync(path.join(d, 'used_' + path.basename(f) + '.json'), JSON.stringify(cryxml(f))); } catch { }
    fs.writeFileSync(path.join(d, 'parts.json'), JSON.stringify({ parts, bones: chrs }, null, 1));
    const td = path.join(d, 'tex'); fs.mkdirSync(td, { recursive: true });   // the textures those materials use (blend maps first of all)
    for (const f of [M.mtl && find(M.mtl), ...parts.map(p => p.mtl)]) if (f) try { for (const t of iter(cryxml(f), 'Texture')) if (/_blend|_decal/i.test(t.attrs.File || ''))
      for (const ext of ['.png', '.dds']) { const x = find(t.attrs.File, ext); if (x) fs.copyFileSync(x, path.join(td, path.basename(x))); } } catch { }
  } catch (e) { }
}
let n = 0;
for (const M of man.models) {
  n++; const id = M.id; process.stdout.write(`[${n}/${man.models.length}] ${M.name || id} ... `);
  try {
    fs.rmSync(work, { recursive: true, force: true }); fs.mkdirSync(work, { recursive: true });
    // weapons (+ magazines) and everything else go into two folders = two zips; components get smaller textures
    const SMALL = !['weapon', 'attachment'].includes(M.kind || 'weapon'), GOUT = path.join(OUT, !SMALL ? 'weapons' : ['armor', 'clothing'].includes(M.kind) ? 'armor' : 'components'); fs.mkdirSync(GOUT, { recursive: true });
    const { parts, missing, absent } = partsOf(M, man.palettes, gltfOf);
    if (absent) throw new Error(missing[0]);
    const ok = parts.map(p => ({ ...p, gltf: gltfOf(p.geom) })).filter(p => { if (!p.gltf) missing.push('no glTF for ' + stem(p.geom)); return p.gltf; });
    if (!ok.length) throw new Error('nothing converted');
    const cleaned = ok.map((p, i) => cleanPart(p.gltf, i, p, work));
    const doc = await io.read(cleaned[0].file); doc.setLogger(QUIET);
    for (let i = 1; i < cleaned.length; i++) F.mergeDocuments(doc, (await io.read(cleaned[i].file)).setLogger(QUIET));
    const root = doc.getRoot(); const scs = root.listScenes(); for (const s of scs.slice(1)) { for (const c of s.listChildren()) scs[0].addChild(c); s.dispose(); } root.setDefaultScene(scs[0]);
    // material file: the expected one, or (when most names are missing in it) the .mtl next to the model that knows most of them
    ok.forEach((p, i) => {
      const names = cleaned[i].names, hit = f => { const M = loadMtl(f); return names.filter(n => M[n]).length; };
      if (names.length && hit(p.mtl) < names.length / 2) {
        // look in the model's folder and up to two folders above (component materials often sit higher up),
        // score = names found, then words shared with the model's file name (qdrv_acas_s01_pl02 ~ qdrv_acas_smal_pl02)
        const g = norm(p.geom), words = new Set(stem(g).split('_'));
        const sim = f => path.basename(f).toLowerCase().replace(/\.mtl$/, '').split('_').filter(w => words.has(w)).length;
        let d = path.posix.dirname(g), best = p.mtl, bh = hit(p.mtl) * 100;
        for (let up = 0; up < 3 && d && d !== '.'; up++, d = path.posix.dirname(d)) {
          for (const [r, f] of IDX) if (r.startsWith(d + '/') && r.endsWith('.mtl') && !r.includes('/cosmetics/')) { const h = hit(f) * 100 + sim(r); if (h > bh) { bh = h; best = f; } }
          if (bh >= names.length * 50) break;
        }
        if (best !== p.mtl) { p.mtl = best; missing.push('material file ' + path.basename(best)); }
      }
    });
    // a name missing in the model's material file: look for it in the other material files around the model,
    // else show it in a neutral colour (hiding it left holes, e.g. mining lasers and some ship weapons)
    const near = p => { const out = []; let d = path.posix.dirname(norm(p.geom)); for (let up = 0; up < 3 && d && d !== '.'; up++, d = path.posix.dirname(d)) for (const [r, f] of IDX) if (r.startsWith(d + '/') && r.endsWith('.mtl') && !r.includes('/cosmetics/')) out.push(f); return [...new Set(out)]; };
    const descs = ok.map((p, i) => { const MAT = loadMtl(p.mtl); let cand = null;
      return cleaned[i].names.map(nm => {
        const d = matDesc(MAT, nm, p.pal); if (d || /proxy|nodraw|shadow|occlu|collision/i.test(nm)) return d;
        cand = cand || near(p); for (const f of cand) { const M2 = loadMtl(f); if (M2[nm]) return matDesc(M2, nm, p.pal); }
        return { name: nm, color: [.45, .46, .48, 1], metal: .6, rough: .45 };
      }); });
    const made = new Map(), tcache = new Map(), seen = new Set();
    for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
      const old = prim.getMaterial(); const k = old && /^p(\d+)\|(\d+)$/.exec(old.getName()); const d = k ? descs[+k[1]][+k[2]] : null;
      if (!d || d === 'hide') { prim.dispose(); continue; }
      const key = k[1] + '|' + JSON.stringify(d); let mat = made.get(key);
      if (mat === null) { prim.dispose(); continue; }
      if (!mat) {
        mat = doc.createMaterial(`m${k[1]}_${d.name}`).setBaseColorFactor(d.color).setMetallicFactor(d.metal).setRoughnessFactor(d.rough).setDoubleSided(true);   // many SC panels are single-sided
        const ct = await texture(doc, tcache, d.tex); if (ct) mat.setBaseColorTexture(ct);
        else if (d.blend && d.tex) { made.set(key, null); prim.dispose(); continue; }
        if (ct && !d.blend && ct.getExtras().cut) mat.setAlphaMode('MASK').setAlphaCutoff(.5);   // decal whose texture is missing: would be a solid grey plate
        if (d.mix) { const mt = await mixTextures(doc, tcache, d.mix); if (mt) mat.setBaseColorFactor([1, 1, 1, 1]).setBaseColorTexture(mt.albedo).setMetallicRoughnessTexture(mt.mr).setMetallicFactor(1).setRoughnessFactor(1); }
        const nt = await texture(doc, tcache, d.normal); if (nt) mat.setNormalTexture(nt);
        const at = await texture(doc, tcache, d.ao); if (at) mat.setOcclusionTexture(at);
        if (d.blend) mat.setAlphaMode('BLEND');
        made.set(key, mat);
      }
      prim.setMaterial(mat); seen.add(+k[1]);
    }
    ok.forEach((p, i) => { if (p.body && !seen.has(i)) missing.push('nothing visible in ' + stem(p.geom)); });
    for (const nd of root.listNodes()) if (nd.getSkin()) { nd.setSkin(null); for (const pr of nd.getMesh().listPrimitives()) for (const a of ['JOINTS_0', 'WEIGHTS_0', 'JOINTS_1', 'WEIGHTS_1']) if (pr.getAttribute(a)) pr.setAttribute(a, null); }
    await doc.transform(F.unpartition(), F.prune(), F.dedup(), F.weld(),
      F.textureCompress({ encoder: sharp, targetFormat: 'webp', resize: SMALL ? [512, 512] : [1024, 1024], quality: SMALL ? 80 : 85 }), F.meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    const of = path.join(GOUT, id + '.glb'); await io.write(of, doc);
    // colour variants: same model, other material file and/or palette -> colour of every body material, by glTF material name
    const V = {}, base = JSON.stringify([M.palette || '', norm(M.mtl || '')]);
    for (const [cls, [vname, vpal, vmtl]] of Object.entries(M.classes || {})) {
      if (!vname || JSON.stringify([vpal || '', norm(vmtl || '')]) === base) continue;
      const pal = man.palettes[vpal] || null, patch = {}; let pattern = 0;
      for (const [i, p] of ok.entries()) {
        if (!p.body) continue;
        const MAT = loadMtl((vmtl && find(vmtl)) || p.mtl);
        if (vmtl && find(vmtl)) {   // variant brings its own textures (camo, print): colours only here -> marked as temporary
          const tx = M => new Set(Object.values(M).flatMap(m => [...iter(m, 'Texture')].map(t => norm(t.attrs.File))));
          const bt = tx(loadMtl(p.mtl)); for (const t of tx(MAT)) if (!bt.has(t) && !/_ddna?\.|_hal\.|_wear\.|_blend|grime|\$/.test(t)) pattern = 1;
        }
        for (const nm of cleaned[i].names) { const d = matDesc(MAT, nm, pal); if (!d || d === 'hide' || d.blend || d.tex) continue;
          const bm = d.mix && await blendMap(d.mix.rel);
          if (bm) { const c = mixAvg(d.mix, bm.mean); patch[`m${i}_${nm}`] = [...c.slice(0, 3).map(x => +x.toFixed(4)), +c[3].toFixed(2), +c[4].toFixed(3), 1]; }
          else patch[`m${i}_${nm}`] = [...d.color.slice(0, 3).map(x => +x.toFixed(4)), d.metal, +d.rough.toFixed(3)]; }
      }
      V[cls] = pattern ? { n: vname, m: patch, p: 1 } : { n: vname, m: patch };
    }
    if (Object.keys(V).length) fs.writeFileSync(path.join(GOUT, id + '.v.json'), JSON.stringify(V));
    const kb = Math.round(fs.statSync(of).size / 1024); console.log(`${kb} KB${missing.length ? '  (missing: ' + missing.join(', ') + ')' : ''}`);
    report.push({ id, name: M.name, kind: M.kind || 'weapon', classes: M.classes, kb, parts: ok.length, missing });
    if (missing.some(x => !/^no glTF for ammo|^material file /.test(x)) || (man.debug || []).includes(id)) debugPack(M, ok);
  } catch (e) { console.log('FAILED: ' + e.message); report.push({ id, name: M.name, classes: M.classes, error: e.message }); }
}
fs.rmSync(work, { recursive: true, force: true });
const IDXJ = JSON.stringify({ made: new Date().toISOString(), models: report }, null, 1);
fs.writeFileSync(path.join(OUT, 'index.json'), IDXJ);
for (const g of ['weapons', 'components', 'armor']) if (fs.existsSync(path.join(OUT, g))) fs.writeFileSync(path.join(OUT, g, 'index.json'), IDXJ);
console.log(`done: ${report.filter(r => !r.error).length}/${report.length} models -> ${OUT}`);
