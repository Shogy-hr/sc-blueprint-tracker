// ShoGy-HR kiosk: 3D model viewer (three.js, bundled with esbuild into blueprints/vendor/viewer3d.js)
import { WebGLRenderer, Scene, PerspectiveCamera, PMREMGenerator, DirectionalLight, Box3, Vector3, Quaternion, ACESFilmicToneMapping, SRGBColorSpace } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const cache = new Map();
let loader = null;
// patch: {glTF material name: [r, g, b, metalness, roughness]} = colours of a colour variant
export function recolor(root, patch) {
  if (!patch) return;
  root.traverse(o => { if (!o.isMesh) return; const ms = Array.isArray(o.material) ? o.material : [o.material];
    const out = ms.map(m => { const p = m && patch[m.name]; if (!p) return m; const c = m.clone(); c.color.setRGB(p[0], p[1], p[2]); c.metalness = p[3]; c.roughness = p[4]; if (p[5]) { c.map = null; c.metalnessMap = null; c.roughnessMap = null; c.needsUpdate = true; } return c; });
    o.material = Array.isArray(o.material) ? out : out[0]; });
}
export function mount(el, url, { onProgress, onLoad, onError, autoRotate = true, patch = null } = {}) {
  const R = new WebGLRenderer({ antialias: true, alpha: true });
  R.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); R.toneMapping = ACESFilmicToneMapping; R.outputColorSpace = SRGBColorSpace;
  R.domElement.className = 'm3dc'; el.appendChild(R.domElement);
  const S = new Scene(); const pm = new PMREMGenerator(R); S.environment = pm.fromScene(new RoomEnvironment(), .04).texture;
  const key = new DirectionalLight(0xffffff, 1.2); key.position.set(1, 2, 3); S.add(key);
  const C = new PerspectiveCamera(30, 1, .001, 100), O = new OrbitControls(C, R.domElement);
  O.enableDamping = true; O.autoRotate = autoRotate && !matchMedia('(prefers-reduced-motion: reduce)').matches; O.autoRotateSpeed = 1.2;
  O.addEventListener('start', () => { O.autoRotate = false; });
  let model = null, home = null, dead = false, fl = null, dist = 1;
  const size = () => { const w = el.clientWidth || 300, h = el.clientHeight || 260; R.setSize(w, h, false); C.aspect = w / h; C.updateProjectionMatrix(); };
  const fit = () => {
    const b = new Box3().setFromObject(model), c = b.getCenter(new Vector3()), s = b.getSize(new Vector3()).length();
    model.position.sub(c); const d = s * 1.35 * Math.max(1, 1.5 / C.aspect), a = 1.05;
    home = new Vector3(Math.sin(a) * d, s * .2, Math.cos(a) * d); C.near = s / 200; C.far = s * 30; C.updateProjectionMatrix();
    dist = d; C.position.copy(home); O.target.set(0, 0, 0); O.minDistance = s * .3; O.maxDistance = s * 4; O.update();
  };
  const ro = new ResizeObserver(() => { size(); }); ro.observe(el); size();
  if (!loader) loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const got = scene => { if (dead) return; model = scene.clone(); recolor(model, patch); S.add(model); fit(); onLoad && onLoad(); };
  if (cache.has(url)) got(cache.get(url));
  else loader.load(url, g => { cache.set(url, g.scene); got(g.scene); }, e => { if (e.total && onProgress) onProgress(e.loaded / e.total); }, e => { if (!dead && onError) onError(e); });
  // coin toss: camera faces the coin's front (+Z), the coin flies up and turns end over end n half turns
  const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), tq = new Quaternion(), tz = new Quaternion(); let side = 0;
  const tick = () => {
    if (!fl) return; const t = Math.min(1, (performance.now() - fl.t0) / fl.dur), e = 1 - Math.pow(1 - t, 3);
    model.quaternion.copy(tq.setFromAxisAngle(X, fl.n * Math.PI * e)).multiply(tz.setFromAxisAngle(Z, (fl.n % 2) * Math.PI * e)).multiply(fl.q0);
    model.position.copy(fl.p0).addScaledVector(Y, fl.h * Math.sin(Math.PI * t) * (1 - .25 * t));
    if (t >= 1) { model.quaternion.copy(tq.setFromAxisAngle(X, fl.n * Math.PI)).multiply(tz.setFromAxisAngle(Z, (fl.n % 2) * Math.PI)).multiply(fl.q0); model.position.copy(fl.p0); const f = fl; fl = null; O.enabled = true; side ^= f.n % 2; f.cb && f.cb(side === 0); }
  };
  R.setAnimationLoop(() => { tick(); O.update(); R.render(S, C); });
  return {
    reset() { if (home) { C.position.copy(home); O.target.set(0, 0, 0); O.update(); } },
    spin(on) { O.autoRotate = on; return O.autoRotate; },
    get spinning() { return O.autoRotate; },
    get flipping() { return !!fl; },
    flip(cb, { front = 1 } = {}) {
      if (!model || fl) return false;
      O.autoRotate = false; O.enabled = false; O.target.set(0, 0, 0); C.position.set(0, 0, front * dist * 1.05); C.lookAt(0, 0, 0); O.update();
      const r = new Box3().setFromObject(model).getSize(new Vector3()).length();
      fl = { t0: performance.now(), dur: 1900, n: 8 + (Math.random() < .5 ? 1 : 0), q0: model.quaternion.clone(), p0: model.position.clone(), h: r * .3, cb }; return true;
    },
    dispose() { dead = true; ro.disconnect(); R.setAnimationLoop(null); O.dispose(); pm.dispose(); R.dispose(); R.forceContextLoss(); R.domElement.remove(); }
  };
}
