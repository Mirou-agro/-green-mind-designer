// المشهد: محرك العرض، سماء HDRI حقيقية، الشمس والظلال، الأرض، الكاميرات
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { texMat, worldUV } from './tex.js';

export const isLowEnd = () => /Android|iPhone|iPad/i.test(navigator.userAgent) || window.innerWidth < 900;

export function createScene(host) {
  const R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  R.setPixelRatio(Math.min(isLowEnd() ? 1.6 : 2, window.devicePixelRatio || 1));
  R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.0;
  R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  host.appendChild(R.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#cfe0ea');
  const persp = new THREE.PerspectiveCamera(50, 1, 0.1, 4000);
  const ortho = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 1000);
  const S = { R, scene, persp, ortho, cam: persp, plan: false, host, onFrame: [], dirty: true, plot: { w: 20, d: 14 } };

  const controls = new OrbitControls(persp, R.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.09; controls.maxPolarAngle = Math.PI * 0.47; controls.minDistance = 2; controls.maxDistance = 400;
  controls.addEventListener('change', () => (S.dirty = true));
  S.controls = controls;

  const hemi = new THREE.HemisphereLight(0xdfeeff, 0x4c5b33, 0.35); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.6); sun.castShadow = true;
  const ms = isLowEnd() ? 1024 : 2048; sun.shadow.mapSize.set(ms, ms); sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3;
  scene.add(sun); scene.add(sun.target); S.sun = sun; S.hemi = hemi;

  // السماء الحقيقية (HDRI) مع بديل متدرّج
  const pm = new THREE.PMREMGenerator(R);
  const fallbackSky = () => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#5f97cf'); g.addColorStop(0.48, '#d9e7ef'); g.addColorStop(0.52, '#c9d3c2'); g.addColorStop(1, '#5c6b45');
    x.fillStyle = g; x.fillRect(0, 0, 512, 256); const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  const applySky = (t, hdr) => { scene.background = t; scene.environment = pm.fromEquirectangular(t).texture; scene.backgroundIntensity = hdr ? 1.0 : 1; scene.environmentIntensity = hdr ? 0.9 : 1.1; S.dirty = true; };
  applySky(fallbackSky(), false);
  new RGBELoader().load('hdri/sky.hdr', (t) => { t.mapping = THREE.EquirectangularReflectionMapping; applySky(t, true); }, undefined, () => {});
  scene.fog = new THREE.Fog(0xd6e2e8, 160, 1200);

  // أرض واسعة بعشب حقيقي
  const gg = worldUV(new THREE.PlaneGeometry(3000, 3000, 1, 1).rotateX(-Math.PI / 2), 3, 'top');
  const ground = new THREE.Mesh(gg, texMat('grass', { color: new THREE.Color('#d8e6c8') })); ground.receiveShadow = true; ground.position.y = -0.01; ground.name = 'ground';
  scene.add(ground); S.ground = ground;

  S.setSun = (t) => { // t: 0 صباح .. 1 مساء
    const az = Math.PI * (0.15 + t * 0.7), el = 0.25 + Math.sin(t * Math.PI) * 0.75, D = Math.max(S.plot.w, S.plot.d) * 1.6 + 30;
    const cx = S.plot.w / 2, cz = S.plot.d / 2;
    sun.position.set(cx + Math.cos(az) * D * Math.cos(el), D * Math.sin(el), cz + Math.sin(az) * D * Math.cos(el) * 0.6 + D * 0.4);
    sun.target.position.set(cx, 0, cz);
    const warm = 1 - Math.sin(t * Math.PI); sun.color.setRGB(1, 0.94 - warm * 0.18, 0.86 - warm * 0.3); sun.intensity = 1.6 + Math.sin(t * Math.PI) * 1.2;
    const e = Math.max(S.plot.w, S.plot.d) * 0.85 + 12, sc = sun.shadow.camera; sc.left = -e; sc.right = e; sc.top = e; sc.bottom = -e; sc.near = 1; sc.far = D * 3; sc.updateProjectionMatrix();
    S.dirty = true;
  };
  S.setPlot = (w, d) => { S.plot = { w, d }; S.setSun(S.sunT == null ? 0.42 : S.sunT); };

  S.setPlan = (on) => {
    S.plan = on; S.cam = on ? ortho : persp; controls.object = S.cam;
    controls.enableRotate = !on; controls.screenSpacePanning = true;
    controls.touches = on ? { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN } : { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    controls.mouseButtons = on ? { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN } : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    if (on) { const cx = S.plot.w / 2, cz = S.plot.d / 2; ortho.position.set(cx, 200, cz + 0.001); ortho.up.set(0, 0, -1); controls.target.set(cx, 0, cz); ortho.lookAt(cx, 0, cz); S.fitPlan(); }
    controls.update(); resize();
  };
  S.fitPlan = () => {
    const w = host.clientWidth, h = host.clientHeight, a = w / Math.max(1, h), m = 1.2, pw = S.plot.w * m + 4, pd = S.plot.d * m + 4;
    let hw = pw / 2, hh = pd / 2; if (hw / hh > a) hh = hw / a; else hw = hh * a;
    ortho.left = -hw; ortho.right = hw; ortho.top = hh; ortho.bottom = -hh; ortho.zoom = 1; ortho.updateProjectionMatrix();
    const cx = S.plot.w / 2, cz = S.plot.d / 2; ortho.position.set(cx, 200, cz + 0.001); controls.target.set(cx, 0, cz); S.dirty = true;
  };
  S.view = (kind, opt = {}) => {
    const cx = S.plot.w / 2, cz = S.plot.d / 2, D = Math.max(S.plot.w, S.plot.d);
    if (S.plan) S.setPlan(false);
    if (kind === 'eye') {
      // زاوية الزائر: من ركن الحديقة الأبعد عن المبنى، بنظرة قطرية نحو وسطها
      const c = opt.eye || [cx + S.plot.w * 0.3, S.plot.d * 0.93];
      const [tx, tz] = opt.look || [c[0] + (cx - c[0]) * 1.15, c[1] + (cz - c[1]) * 1.15];
      persp.position.set(c[0], 1.65, c[1]); controls.target.set(tx, 1.1, tz);
    }
    else if (kind === 'top') { persp.position.set(cx, D * 1.3, cz + D * 0.35); controls.target.set(cx, 0, cz); }
    else { persp.position.set(cx + D * 0.55, D * 0.55, cz + D * 0.95); controls.target.set(cx, 0, cz); }
    controls.update(); S.dirty = true;
  };

  function resize() {
    if (S.paused) return;
    const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
    R.setSize(w, h, false); persp.aspect = w / h; persp.fov = w / h < 0.8 ? 64 : 50; persp.updateProjectionMatrix();
    if (S.plan) S.fitPlan(); S.dirty = true;
  }
  const ro = new ResizeObserver(resize); ro.observe(host); S.resize = resize;

  let alive = true, raf = 0;
  const loop = () => {
    if (!alive) return;
    if (S.paused) { raf = requestAnimationFrame(loop); return; }
    const ch = controls.update();
    S.onFrame.forEach((f) => f());
    if (S.dirty || ch || S.animating) { R.render(scene, S.cam); S.dirty = false; }
    raf = requestAnimationFrame(loop);
  };
  S.start = () => { resize(); loop(); };
  S.dispose = () => {
    alive = false; cancelAnimationFrame(raf); ro.disconnect(); controls.dispose();
    scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    R.dispose(); R.forceContextLoss && R.forceContextLoss(); R.domElement.remove();
  };
  /* أشعة اللمس: نقطة على الأرض */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
  S.groundAt = (cx, cy) => {
    const r = R.domElement.getBoundingClientRect(); ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, S.cam); return ray.ray.intersectPlane(plane, hit) ? hit.clone() : null;
  };
  S.pick = (cx, cy, list) => {
    const r = R.domElement.getBoundingClientRect(); ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, S.cam); const hs = ray.intersectObjects(list, true); return hs.length ? hs[0] : null;
  };
  S.setSun(0.42);
  return S;
}
