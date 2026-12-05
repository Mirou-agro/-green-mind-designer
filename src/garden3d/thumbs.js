// صور مصغّرة حقيقية للعناصر (تُرسم مرة واحدة وتُحفظ)
import * as THREE from 'three';
import { buildObj } from './builders.js';
import { OBJS } from '../data/items.js';

let R = null, scene, cam, queue = Promise.resolve();
const VER = 'gmd-th-3-';
function ensure() {
  if (R) return;
  R = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  R.setSize(200, 200, false); R.setPixelRatio(1); R.toneMapping = THREE.ACESFilmicToneMapping; R.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x667755, 1.4));
  const d = new THREE.DirectionalLight(0xffffff, 2.2); d.position.set(4, 8, 6); scene.add(d);
  cam = new THREE.PerspectiveCamera(32, 1, 0.1, 500);
}
export function objThumb(key) {
  try { const c = localStorage.getItem(VER + key); if (c) return Promise.resolve(c); } catch (e) { /* */ }
  queue = queue.then(() => new Promise((res) => {
    try {
      ensure();
      const d = OBJS[key], g = buildObj({ id: 'th' + key, key, r: 0, s: 1 }, null); scene.add(g);
      const b = new THREE.Box3().setFromObject(g), s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()), r = Math.max(s.x, s.y, s.z);
      cam.position.set(c.x + r * 1.25, c.y + r * 0.85, c.z + r * 1.7); cam.lookAt(c);
      setTimeout(() => { R.render(scene, cam); const u = R.domElement.toDataURL('image/png'); scene.remove(g); try { localStorage.setItem(VER + key, u); } catch (e) { /* */ } res(u); }, 120);
    } catch (e) { res(null); }
  }));
  return queue;
}
