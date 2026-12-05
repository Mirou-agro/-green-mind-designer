// النباتات في 3D: صور حقيقية مقصوصة تقف في المشهد وتواجه الكاميرا، مع ظل حقيقي ورمز للمخطط
import * as THREE from 'three';
import { imageOf, avgColor } from '../lib/catalog.js';

const TEX = {}, DISC = {}, GEO = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
GEO.userData.keep = true;
let BLOB = null;
export function plantTexture(p) {
  if (!TEX[p.id]) TEX[p.id] = imageOf(p).then((im) => { const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; t.userData = { aspect: im.naturalWidth / Math.max(1, im.naturalHeight) }; return t; });
  return TEX[p.id];
}
function blobMat() {
  if (BLOB) return BLOB;
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 4, 64, 64, 62); g.addColorStop(0, 'rgba(0,0,0,.45)'); g.addColorStop(0.55, 'rgba(0,0,0,.2)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c);
  return (BLOB = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
}
async function discTexture(p) {
  if (DISC[p.id]) return DISC[p.id];
  const [im, avg] = await Promise.all([imageOf(p), avgColor(p)]);
  const c = document.createElement('canvas'); c.width = c.height = 192; const x = c.getContext('2d'), R = 92;
  const col = (k) => `rgb(${avg.map((v) => Math.max(0, Math.min(255, Math.round(v * k)))).join(',')})`;
  x.save(); x.beginPath(); x.arc(96, 96, R, 0, Math.PI * 2); x.clip();
  const g = x.createRadialGradient(80, 78, 8, 96, 96, R); g.addColorStop(0, col(1.25)); g.addColorStop(1, col(0.7)); x.fillStyle = g; x.fillRect(0, 0, 192, 192);
  const s = Math.min(192 / im.naturalWidth, 192 / im.naturalHeight) * 1.25; x.globalAlpha = 0.55;
  x.drawImage(im, 96 - (im.naturalWidth * s) / 2, 96 - (im.naturalHeight * s) / 2, im.naturalWidth * s, im.naturalHeight * s); x.restore();
  x.lineWidth = 5; x.strokeStyle = col(0.5); x.beginPath(); x.arc(96, 96, R - 2, 0, Math.PI * 2); x.stroke();
  x.fillStyle = col(0.45); x.beginPath(); x.arc(96, 96, 6, 0, Math.PI * 2); x.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return (DISC[p.id] = t);
}

/* نبتة واحدة: لوحة مواجهة للكاميرا + ظل موجّه للشمس + بقعة ظل أرضية + رمز علوي */
export function makePlant(p, item, S, opts) {
  opts = opts || {};
  const g = new THREE.Group(), sc = item.s || 1, H = p.h * sc;
  const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, alphaTest: 0.42, toneMapped: false, color: new THREE.Color(0.9, 0.9, 0.9) });
  mat.alphaToCoverage = true;
  const bb = new THREE.Mesh(GEO, mat); bb.name = 'billboard';
  const sh = new THREE.Mesh(GEO, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); sh.castShadow = true; sh.name = 'shadowProxy';
  sh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, alphaTest: 0.42, side: THREE.DoubleSide });
  const canopy = p.w * sc;
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.5, 28).rotateX(-Math.PI / 2), blobMat()); blob.position.y = 0.025; blob.scale.set(canopy * 0.95, 1, canopy * 0.95); blob.renderOrder = 1;
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.5, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false })); disc.position.y = 0.25 + Math.min(1, p.h) * 0.05; disc.scale.set(canopy, 1, canopy); disc.visible = false; disc.name = 'disc';
  g.add(bb, sh, blob, disc);
  const setAspect = (a) => { const w = H * a; bb.scale.set(w * (item.flip ? -1 : 1), H, 1); sh.scale.set(w, H, 1); g.userData.bw = w; };
  setAspect(p.w / Math.max(0.2, p.h));
  plantTexture(p).then((t) => { mat.map = t; mat.needsUpdate = true; sh.customDepthMaterial.map = t; sh.customDepthMaterial.needsUpdate = true; setAspect(t.userData.aspect || 1); S && (S.dirty = true); });
  discTexture(p).then((t) => { disc.material.map = t; disc.material.needsUpdate = true; S && (S.dirty = true); });
  g.userData.kind = 'plant'; g.userData.radius = Math.max(canopy, 0.4) / 2;
  g.userData.face = (camPos, sunPos, plan) => {
    bb.visible = !plan; disc.visible = !!plan; blob.visible = !plan;
    const wp = g.getWorldPosition(new THREE.Vector3());
    const yaw = g.parent ? g.parent.rotation.y : 0;
    bb.rotation.y = Math.atan2(camPos.x - wp.x, camPos.z - wp.z) - g.rotation.y - yaw;
    sh.rotation.y = Math.atan2(sunPos.x - wp.x, sunPos.z - wp.z) - g.rotation.y - yaw;
  };
  return g;
}

/* صفوف كثيفة (داخل البيوت والأحواض): لوحتان متقاطعتان، بكفاءة عالية */
export function plantRows(p, positions, S, scale) {
  const g = new THREE.Group(); if (!positions.length) return g;
  const H = p.h * (scale || 1), mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, alphaTest: 0.42, toneMapped: false, color: new THREE.Color(0.88, 0.88, 0.88) });
  mat.alphaToCoverage = true;
  const geo = new THREE.BufferGeometry().copy(GEO); const geo2 = geo.clone().rotateY(Math.PI / 2);
  const merged = mergeTwo(geo, geo2);
  const im = new THREE.InstancedMesh(merged, mat, positions.length);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), Sc = new THREE.Vector3();
  const place = (a) => positions.forEach((q, i) => { const s = 0.85 + ((i * 7919) % 100) / 330; V.set(q[0], q[1] || 0, q[2]); Q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (i * 2.3) % 6.28); Sc.set(H * a * s, H * s, H * a * s); M.compose(V, Q, Sc); im.setMatrixAt(i, M); });
  place(p.w / Math.max(0.2, p.h)); im.instanceMatrix.needsUpdate = true;
  plantTexture(p).then((t) => { mat.map = t; mat.needsUpdate = true; place(t.userData.aspect || 1); im.instanceMatrix.needsUpdate = true; S && (S.dirty = true); });
  g.add(im); return g;
}
function mergeTwo(a, b) {
  const g = new THREE.BufferGeometry(), A = a.toNonIndexed(), B = b.toNonIndexed();
  ['position', 'normal', 'uv'].forEach((k) => { const x = A.attributes[k], y = B.attributes[k]; const arr = new Float32Array(x.array.length + y.array.length); arr.set(x.array); arr.set(y.array, x.array.length); g.setAttribute(k, new THREE.BufferAttribute(arr, x.itemSize)); });
  return g;
}
