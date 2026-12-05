// بناء العناصر ثلاثية الأبعاد بقوام حقيقي: الأرضيات، الأسوار والممرات، الأثاث والمباني والمزرعة
import * as THREE from 'three';
import { texMat, colorMat, worldUV } from './tex.js';
import { SURF, LINES, OBJS } from '../data/items.js';
import { plant as plantDef } from '../lib/catalog.js';
import { makePlant, plantRows } from './plants.js';

const PI = Math.PI;
function mk(g, m, cast, recv) { const x = new THREE.Mesh(g, m); x.castShadow = cast !== false; x.receiveShadow = recv !== false; return x; }
function box(w, h, d, m, x, y, z, rep) { const g = new THREE.BoxGeometry(w, h, d); if (rep) worldUV(g, rep); const b = mk(g, m); b.position.set(x || 0, y == null ? h / 2 : y, z || 0); return b; }
function cyl(rt, rb, h, m, seg, x, y, z) { const c = mk(new THREE.CylinderGeometry(rt, rb, h, seg || 16), m); c.position.set(x || 0, y == null ? h / 2 : y, z || 0); return c; }
const glassMat = () => colorMat('#24353f', { roughness: 0.04, metalness: 0.35, envMapIntensity: 1.6 });
const darkMetal = () => colorMat('#2b2f31', { roughness: 0.45, metalness: 0.7 });
const lightMetal = () => colorMat('#c9cfd3', { roughness: 0.3, metalness: 0.85 });
const white = () => colorMat('#f4f2ec', { roughness: 0.6 });
const wood = (c) => texMat('wood', c ? { color: new THREE.Color(c) } : undefined);

/* ---------- أدوات المضلعات ---------- */
function shapeOf(pts, rev) { const s = new THREE.Shape(); const P = rev ? pts.slice().reverse() : pts; P.forEach((p, i) => (i ? s.lineTo(p[0], -p[1]) : s.moveTo(p[0], -p[1]))); s.closePath(); return s; }
function flatGeo(pts) { return new THREE.ShapeGeometry(shapeOf(pts)).rotateX(-PI / 2); }
function extrudeGeo(shape, depth) { return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }).rotateX(-PI / 2); }
function area2(pts) { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }
export function offsetPoly(pts, d) {
  const n = pts.length, s = area2(pts) > 0 ? 1 : -1, out = [];
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n], b = pts[i], c = pts[(i + 1) % n];
    const n1 = norm2([b[1] - a[1], -(b[0] - a[0])]), n2 = norm2([c[1] - b[1], -(c[0] - b[0])]);
    const m = norm2([n1[0] + n2[0], n1[1] + n2[1]]), cos = Math.max(0.3, m[0] * n2[0] + m[1] * n2[1]);
    out.push([b[0] - (s * m[0] * d) / cos, b[1] - (s * m[1] * d) / cos]);
  }
  return out;
}
function norm2(v) { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; }
function segs(pts) { const o = []; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L > 0.01) o.push({ a, b, L, ang: Math.atan2(b[1] - a[1], b[0] - a[0]), cx: (a[0] + b[0]) / 2, cz: (a[1] + b[1]) / 2 }); } return o; }
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const hashS = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

/* ماء متموّج بانعكاس السماء */
let WATER = null;
export function waterMat(c) {
  if (WATER && WATER.userData.c === c) return WATER;
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const x = cv.getContext('2d'), img = x.createImageData(256, 256);
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
    const h = (u, v) => Math.sin(u * 0.098 + Math.sin(v * 0.05) * 2) * 0.5 + Math.sin(v * 0.073 + u * 0.021) * 0.5 + Math.sin((u + v) * 0.12) * 0.25;
    const dx = h(i + 1, j) - h(i - 1, j), dy = h(i, j + 1) - h(i, j - 1), k = (j * 256 + i) * 4;
    img.data[k] = 128 + dx * 60; img.data[k + 1] = 128 + dy * 60; img.data[k + 2] = 255; img.data[k + 3] = 255;
  }
  x.putImageData(img, 0, 0); const n = new THREE.CanvasTexture(cv); n.wrapS = n.wrapT = THREE.RepeatWrapping;
  WATER = new THREE.MeshStandardMaterial({ color: new THREE.Color(c).multiplyScalar(0.8), roughness: 0.14, metalness: 0.0, normalMap: n, normalScale: new THREE.Vector2(0.25, 0.25), envMapIntensity: 0.75, transparent: true, opacity: 0.95 });
  WATER.userData.c = c; return WATER;
}
let WHEAT = null;
function wheatMat() {
  if (WHEAT) return WHEAT;
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#c9a548'; x.fillRect(0, 0, 256, 256); const r = rng(5);
  for (let i = 0; i < 5000; i++) { x.strokeStyle = r() > 0.5 ? 'rgba(240,215,130,.7)' : 'rgba(150,115,40,.45)'; x.beginPath(); const X = r() * 256, Y = r() * 256; x.moveTo(X, Y); x.lineTo(X + (r() - 0.5) * 3, Y - 6 - r() * 6); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return (WHEAT = new THREE.MeshStandardMaterial({ map: t, roughness: 1 }));
}

/* ---------- الأرضيات ---------- */
export function buildArea(item, S) {
  const d = SURF[item.key] || SURF.lawn, g = new THREE.Group(), pts = item.pts;
  if (!pts || pts.length < 3) return g;
  if (d.water) {
    const pool = d.water === 'pool';
    const outer = offsetPoly(pts, pool ? 0.38 : 0.25), sh = shapeOf(outer); sh.holes.push(shapeOf(pts, true));
    const rim = mk(worldUV(extrudeGeo(sh, pool ? 0.07 : 0.05), 0.9), pool ? texMat('concrete', { color: new THREE.Color('#efe9dd') }) : texMat('stone'));
    g.add(rim);
    const w = mk(worldUV(flatGeo(pts), pool ? 3 : 2, 'top'), waterMat(pool ? '#1d86b8' : d.c), false, true); w.position.y = pool ? 0.035 : 0.02; g.add(w);
    if (!pool) { const r = rng(hashS(item.id)); const rocks = []; for (let i = 0; i < outer.length; i++) { const a = outer[i], b = outer[(i + 1) % outer.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let t = 0; t < L; t += 0.6) rocks.push([a[0] + ((b[0] - a[0]) * t) / L, a[1] + ((b[1] - a[1]) * t) / L]); } rocks.forEach((p) => { const s = 0.2 + r() * 0.25; const m = mk(new THREE.IcosahedronGeometry(1, 1), texMat('stone')); m.scale.set(s * 1.3, s * 0.6, s); m.position.set(p[0], s * 0.2, p[1]); m.rotation.y = r() * 6; g.add(m); }); }
    g.userData.water = w; return g;
  }
  if (d.proc === 'wheat') { const m = mk(worldUV(flatGeo(pts), 2, 'top'), wheatMat(), false, true); m.position.y = d.y; g.add(m); return g; }
  if (d.raise) {
    const m = mk(worldUV(extrudeGeo(shapeOf(pts), d.raise), d.rep), texMat(d.tex));
    g.add(m);
    if (d.edge) { const ring = pts.concat([pts[0]]); g.add(buildLine({ id: item.id + 'e', key: 'edging', pts: ring, h: d.raise + 0.08 }, S)); }
    return g;
  }
  const m = mk(worldUV(flatGeo(pts), d.rep, 'top'), texMat(d.tex), false, true); m.position.y = d.y || 0.01; g.add(m);
  if (d.rows) { const bb = bbox(pts), rm = colorMat('#4f3a28', { roughness: 1 }); for (let x = bb[0] + 0.5; x < bb[2]; x += 0.9) { const r = box(0.35, 0.08, bb[3] - bb[1] - 0.6, rm, x, 0.04, (bb[1] + bb[3]) / 2); r.castShadow = false; g.add(r); } }
  return g;
}
export function bbox(pts) { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; pts.forEach((p) => { a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]); }); return [a, b, c, d]; }

/* ---------- الأسوار والممرات ---------- */
export function buildLine(item, S) {
  const d = LINES[item.key] || LINES.wall_stone, g = new THREE.Group(), pts = item.pts || [], h = item.h || d.h, w = d.w || 0.2, SG = segs(pts);
  if (!SG.length) return g;
  if (d.kind === 'wall') {
    const m = texMat(d.tex, d.color ? { color: new THREE.Color(d.color) } : undefined);
    SG.forEach((s) => { const b = box(s.L + w, h, w, m, s.cx, h / 2, s.cz, d.rep || 1.5); b.rotation.y = -s.ang; g.add(b); if (d.cap) { const c = box(s.L + w + 0.08, 0.07, w + 0.08, texMat('concrete', { color: new THREE.Color('#e9e4d8') }), s.cx, h + 0.035, s.cz, 1); c.rotation.y = -s.ang; g.add(c); } });
  } else if (d.kind === 'hedge') {
    const m = texMat('hedge', { color: new THREE.Color('#c9dcc0') }), r = rng(hashS(item.id || 'h'));
    SG.forEach((s) => {
      const geo = new THREE.BoxGeometry(s.L + w * 0.6, h, w, Math.max(2, Math.round(s.L / 0.35)), 5, 3), p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const n = Math.sin(x * 7.1 + z * 5.3) * 0.04 + Math.sin(x * 13 + y * 9) * 0.03 + (r() - 0.5) * 0.04; p.setXYZ(i, x, y + (y > 0 ? n * 2 : 0), z + Math.sign(z) * n); }
      geo.computeVertexNormals(); worldUV(geo, d.rep || 1.2);
      const b = mk(geo, m); b.position.set(s.cx, h / 2, s.cz); b.rotation.y = -s.ang; g.add(b);
    });
  } else if (d.kind === 'fence') {
    const m = wood('#d8c3a5'), bw = 0.12, gap = 0.035, list = [], posts = [];
    SG.forEach((s) => { const n = Math.floor(s.L / (bw + gap)); for (let i = 0; i <= n; i++) { const t = (i * (bw + gap) + bw / 2) / s.L; list.push([s.a[0] + (s.b[0] - s.a[0]) * t, s.a[1] + (s.b[1] - s.a[1]) * t, -s.ang]); } const np = Math.max(1, Math.round(s.L / 2)); for (let i = 0; i <= np; i++) posts.push([s.a[0] + ((s.b[0] - s.a[0]) * i) / np, s.a[1] + ((s.b[1] - s.a[1]) * i) / np, -s.ang]); [0.35, h - 0.25].forEach((y) => { const rl = box(s.L, 0.08, 0.05, m, s.cx, y, s.cz, 1); rl.rotation.y = -s.ang; rl.translateZ(-0.05); g.add(rl); }); });
    g.add(instBoxes(new THREE.BoxGeometry(bw, h, 0.022), m, list, h / 2));
    g.add(instBoxes(new THREE.BoxGeometry(0.1, h + 0.1, 0.1), wood('#bfa58a'), posts, (h + 0.1) / 2));
  } else if (d.kind === 'rail') {
    const m = darkMetal(), bars = [], posts = [];
    SG.forEach((s) => { const n = Math.floor(s.L / 0.13); for (let i = 0; i <= n; i++) { const t = (i * 0.13) / s.L; bars.push([s.a[0] + (s.b[0] - s.a[0]) * t, s.a[1] + (s.b[1] - s.a[1]) * t, -s.ang]); } const np = Math.max(1, Math.round(s.L / 2.4)); for (let i = 0; i <= np; i++) posts.push([s.a[0] + ((s.b[0] - s.a[0]) * i) / np, s.a[1] + ((s.b[1] - s.a[1]) * i) / np, -s.ang]); [0.12, h - 0.08].forEach((y) => { const rl = box(s.L, 0.05, 0.05, m, s.cx, y, s.cz); rl.rotation.y = -s.ang; g.add(rl); }); });
    g.add(instBoxes(new THREE.BoxGeometry(0.018, h, 0.018), m, bars, h / 2));
    g.add(instBoxes(new THREE.BoxGeometry(0.07, h + 0.12, 0.07), m, posts, (h + 0.12) / 2));
  } else if (d.kind === 'path') {
    const m = texMat(d.tex), parts = [];
    SG.forEach((s) => { const nx = -Math.sin(s.ang) * w / 2, nz = Math.cos(s.ang) * w / 2; parts.push(quad([s.a[0] + nx, s.a[1] + nz], [s.b[0] + nx, s.b[1] + nz], [s.b[0] - nx, s.b[1] - nz], [s.a[0] - nx, s.a[1] - nz])); });
    pts.forEach((p, i) => { if (i > 0 && i < pts.length - 1) { const c = new THREE.CircleGeometry(w / 2, 20).rotateX(-PI / 2); c.translate(p[0], 0, p[1]); parts.push(c); } });
    parts.forEach((pg) => { worldUV(pg, d.rep || 1.5, 'top'); const pm = mk(pg, m, false, true); pm.position.y = 0.03; g.add(pm); });
  } else if (d.kind === 'step') {
    const m = texMat('stone', { color: new THREE.Color('#d9d4ca') }), r = rng(hashS(item.id || 's'));
    SG.forEach((s) => { for (let t = 0.3; t < s.L; t += 0.72) { const st = mk(worldUV(new THREE.CylinderGeometry(w / 2, w / 2, 0.05, 12), 0.6), m); const k = 0.85 + r() * 0.3; st.scale.set(k * 1.15, 1, k); st.position.set(s.a[0] + ((s.b[0] - s.a[0]) * t) / s.L, 0.025, s.a[1] + ((s.b[1] - s.a[1]) * t) / s.L); st.rotation.y = r() * 3; g.add(st); } });
  }
  return g;
}
function quad(a, b, c, d) { const g = new THREE.BufferGeometry(); const P = [a, b, c, a, c, d].flatMap((p) => [p[0], 0, p[1]]); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); const n = g.attributes.normal; if (n.getY(0) < 0) { const Q = [a, c, b, a, d, c].flatMap((p) => [p[0], 0, p[1]]); g.setAttribute('position', new THREE.Float32BufferAttribute(Q, 3)); g.computeVertexNormals(); } return g; }
function instBoxes(geo, m, list, y) { const im = new THREE.InstancedMesh(geo, m, Math.max(1, list.length)); const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), Sc = new THREE.Vector3(1, 1, 1); list.forEach((p, i) => { V.set(p[0], y, p[1]); Q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), p[2]); M.compose(V, Q, Sc); im.setMatrixAt(i, M); }); im.count = list.length; im.castShadow = true; im.receiveShadow = true; return im; }

/* ---------- العناصر ---------- */
function windows(g, W, D, y0, fh, floors, door) {
  const fm = white(), gm = glassMat();
  for (let f = 0; f < floors; f++) {
    const y = y0 + f * fh + fh * 0.52, big = f === 0;
    [[W, D / 2 + 0.02, 0], [W, -D / 2 - 0.02, PI], [D, W / 2 + 0.02, PI / 2], [D, -W / 2 - 0.02, -PI / 2]].forEach((side, si) => {
      const L = side[0], n = Math.max(1, Math.floor(L / 3.3));
      for (let i = 0; i < n; i++) {
        const u = -L / 2 + (L / n) * (i + 0.5); if (si === 0 && f === 0 && door && Math.abs(u) < 1.4) continue;
        const ww = big && si === 0 ? 2.2 : 1.3, wh = big && si === 0 ? 2.3 : 1.45, yy = big && si === 0 ? y0 + f * fh + 1.25 : y;
        const grp = new THREE.Group(); grp.add(box(ww + 0.14, wh + 0.14, 0.08, fm, 0, yy, 0)); grp.add(box(ww, wh, 0.1, gm, 0, yy, 0.01)); grp.add(box(ww + 0.3, 0.07, 0.22, fm, 0, yy - wh / 2 - 0.07, 0.08)); if (ww > 2) grp.add(box(0.05, wh, 0.12, fm, 0, yy, 0.02));
        grp.rotation.y = side[2]; const ax = side[2] === 0 || side[2] === PI;
        grp.position.set(ax ? (side[2] === 0 ? u : -u) : side[1], 0, ax ? side[1] : (side[2] > 0 ? -u : u)); g.add(grp);
      }
    });
  }
}
function hipRoof(L, W, H, oh) {
  const x0 = -L / 2 - oh, x1 = L / 2 + oh, z0 = -W / 2 - oh, z1 = W / 2 + oh, m = W / 2 + oh, ye = (-oh * H) / (W / 2);
  let A = x0 + m, B = x1 - m; if (A > B) { A = 0; B = 0; }
  const T = [[x0, ye, z0], [B, H, 0], [x1, ye, z0], [x0, ye, z0], [A, H, 0], [B, H, 0], [x0, ye, z1], [x1, ye, z1], [B, H, 0], [x0, ye, z1], [B, H, 0], [A, H, 0], [x0, ye, z0], [x0, ye, z1], [A, H, 0], [x1, ye, z0], [B, H, 0], [x1, ye, z1]];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(T.flat(), 3)); g.computeVertexNormals(); return worldUV(g, 1.2, 'top');
}
function gableRoof(L, W, H, oh) {
  const x0 = -L / 2 - oh, x1 = L / 2 + oh, z0 = -W / 2 - oh, z1 = W / 2 + oh, ye = (-oh * H) / (W / 2);
  const T = [[x0, ye, z0], [x1, H, 0], [x1, ye, z0], [x0, ye, z0], [x0, H, 0], [x1, H, 0], [x0, ye, z1], [x1, ye, z1], [x1, H, 0], [x0, ye, z1], [x1, H, 0], [x0, H, 0]];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(T.flat(), 3)); g.computeVertexNormals(); return worldUV(g, 1.2, 'top');
}
function triWall(W, H, m) { const s = new THREE.Shape(); s.moveTo(-W / 2, 0); s.lineTo(W / 2, 0); s.lineTo(0, H); s.closePath(); const g = new THREE.ShapeGeometry(s); const p = g.attributes.position, a = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { a[i * 2] = p.getX(i) / 1.5; a[i * 2 + 1] = p.getY(i) / 1.5; } g.setAttribute('uv', new THREE.BufferAttribute(a, 2)); const mm = mk(g, m); mm.material = m; return mm; }

class Arch extends THREE.Curve { constructor(r, h) { super(); this.r = r; this.h = h; } getPoint(t, o = new THREE.Vector3()) { const a = PI * t; return o.set(this.r * Math.cos(a), this.h * Math.sin(a), 0); } }
function filmGeo(R, H, L, sp, sag) {
  const na = 26, nz = Math.max(4, Math.round(L / sp) * 4), pos = [], uv = [], idx = [];
  for (let j = 0; j <= nz; j++) { const z = -L / 2 + (L * j) / nz, f = ((z + L / 2) / sp) % 1, k = 1 - sag * Math.sin(PI * f); for (let i = 0; i <= na; i++) { const a = (PI * i) / na; pos.push(R * Math.cos(a) * k, H * Math.sin(a) * k, z); uv.push(i / na, z / 3); } }
  for (let j = 0; j < nz; j++) for (let i = 0; i < na; i++) { const a = j * (na + 1) + i, b = a + 1, c = a + na + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setIndex(idx); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}

export function buildObj(item, S) {
  const d = OBJS[item.key] || OBJS.bench, g = new THREE.Group(), W = d.w, D = d.d, H = d.h, k = item.key;
  if (k === 'villa') {
    const floors = H > 5 ? 2 : 1, fh = (H - 0.5) / floors, pl = texMat('plaster', { color: new THREE.Color('#f6f1e7') });
    g.add(box(W + 0.24, 0.5, D + 0.24, texMat('stone'), 0, 0.25, 0, 1.4));
    g.add(box(W, H - 0.5, D, pl, 0, 0.5 + (H - 0.5) / 2, 0, 2.5));
    if (floors > 1) g.add(box(W + 0.12, 0.2, D + 0.12, texMat('concrete', { color: new THREE.Color('#e3ddd0') }), 0, 0.5 + fh, 0, 2));
    g.add(box(W + 0.5, 0.25, D + 0.5, texMat('concrete', { color: new THREE.Color('#ece7dc') }), 0, H + 0.12, 0, 2));
    [[W + 0.5, 0, (D + 0.5) / 2 - 0.1], [W + 0.5, 0, -(D + 0.5) / 2 + 0.1]].forEach((q) => g.add(box(q[0], 0.55, 0.2, pl, q[1], H + 0.52, q[2], 2)));
    [[(W + 0.5) / 2 - 0.1], [-(W + 0.5) / 2 + 0.1]].forEach((q) => g.add(box(0.2, 0.55, D + 0.5, pl, q[0], H + 0.52, 0, 2)));
    windows(g, W, D, 0.5, fh, floors, true);
    g.add(box(1.5, 2.4, 0.1, wood('#7a4b2a'), 0, 0.5 + 1.2, D / 2 + 0.04)); g.add(box(2.6, 0.14, 1.4, texMat('concrete', { color: new THREE.Color('#e9e3d6') }), 0, 0.5 + 2.75, D / 2 + 0.7, 1.5));
    g.add(box(2.4, 0.18, 1.0, texMat('stone'), 0, 0.09, D / 2 + 0.6, 1)); g.add(box(2.0, 0.18, 0.6, texMat('stone'), 0, 0.27, D / 2 + 0.4, 1));
  } else if (k === 'house') {
    const pl = texMat('plaster', { color: new THREE.Color('#efe6d4') });
    g.add(box(W + 0.2, 0.4, D + 0.2, texMat('stone'), 0, 0.2, 0, 1.4)); g.add(box(W, H - 0.4, D, pl, 0, 0.4 + (H - 0.4) / 2, 0, 2.5));
    const rf = mk(hipRoof(W, D, Math.min(W, D) * 0.3, 0.55), texMat('roof', { side: THREE.DoubleSide })); rf.position.y = H; g.add(rf);
    windows(g, W, D, 0.4, H - 0.4, 1, true); g.add(box(1.2, 2.2, 0.1, wood('#7a4b2a'), 0, 0.4 + 1.1, D / 2 + 0.04));
  } else if (k === 'pergola') {
    const wm = wood('#c9a77f'), np = W > 4.5 ? 3 : 2;
    for (let i = 0; i < np; i++) [-1, 1].forEach((s) => g.add(box(0.15, H, 0.15, wm, -W / 2 + 0.1 + ((W - 0.2) * i) / (np - 1), H / 2, s * (D / 2 - 0.1), 0.8)));
    [-1, 1].forEach((s) => g.add(box(W + 0.4, 0.22, 0.09, wm, 0, H - 0.05, s * (D / 2 - 0.1), 0.8)));
    for (let x = -W / 2; x <= W / 2 + 0.01; x += 0.42) g.add(box(0.07, 0.16, D + 0.5, wm, x, H + 0.13, 0, 0.8));
    const cl = item.plant ? plantDef(item.plant) : null; if (cl) [-1, 1].forEach((s) => { const p = makePlant(cl, { id: item.id + 'c' + s, s: Math.min(1.2, H / cl.h) }, S); p.position.set(s * (W / 2 - 0.1), 0, D / 2 - 0.05); g.add(p); });
  } else if (k === 'gazebo') {
    const wm = wood('#b98d63'), post = H * 0.66;
    g.add(box(W, 0.18, D, texMat('deck'), 0, 0.09, 0, 1.5));
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach((q) => g.add(box(0.16, post, 0.16, wm, (q[0] * W) / 2.3, post / 2 + 0.18, (q[1] * D) / 2.3, 0.8)));
    const rf = mk(new THREE.ConeGeometry(Math.SQRT1_2 * 1.15, 1, 4, 1), texMat('roof', { side: THREE.DoubleSide })); rf.rotation.y = PI / 4; rf.scale.set(W, H - post, D); rf.position.y = post + 0.18 + (H - post) / 2; g.add(rf);
    g.add(box(W * 0.6, 0.06, 0.45, wm, 0, 0.62, -D / 2 + 0.5)); g.add(box(W * 0.6, 0.42, 0.06, wm, 0, 0.84, -D / 2 + 0.3));
  } else if (k === 'fountain') {
    const st = texMat('stone', { color: new THREE.Color('#e6e0d4') }), wm = waterMat('#3a96c4');
    const ring = mk(worldUV(new THREE.CylinderGeometry(W / 2, W / 2 + 0.05, 0.5, 40, 1, true), 0.8), st); ring.position.y = 0.25; ring.material = st; g.add(ring);
    g.add(cyl(W / 2 + 0.12, W / 2 + 0.12, 0.08, st, 40, 0, 0.52, 0)); const w1 = mk(new THREE.CircleGeometry(W / 2 - 0.02, 40).rotateX(-PI / 2), wm); w1.position.y = 0.4; g.add(w1);
    g.add(cyl(0.12, 0.2, 0.9, st, 16, 0, 0.45 + 0.4, 0)); g.add(cyl(0.55, 0.25, 0.22, st, 24, 0, 1.3, 0)); const w2 = mk(new THREE.CircleGeometry(0.5, 24).rotateX(-PI / 2), wm); w2.position.y = 1.41; g.add(w2);
    g.add(cyl(0.06, 0.1, 0.28, st, 12, 0, 1.55, 0));
  } else if (k === 'pot') {
    const prof = [[0.0, 0], [0.24, 0], [0.26, 0.04], [0.33, H * 0.92], [0.36, H * 0.95], [0.36, H], [0.32, H]].map((p) => new THREE.Vector2(p[0] * (W / 0.7), p[1]));
    const pot = mk(new THREE.LatheGeometry(prof, 28), colorMat('#b5653a', { roughness: 0.85 })); g.add(pot);
    const soil = mk(new THREE.CircleGeometry(0.32 * (W / 0.7), 24).rotateX(-PI / 2), colorMat('#4a3627', { roughness: 1 })); soil.position.y = H - 0.05; g.add(soil);
    const p = plantDef(item.plant || d.plant); if (p) { const pl = makePlant(p, { id: item.id + 'p', s: Math.min(1, (W * 1.3) / p.w) }, S); pl.position.y = H - 0.05; pl.children.forEach((c) => { if (c.name !== 'billboard' && c.name !== 'shadowProxy' && c.name !== 'disc') c.visible = false; }); g.add(pl); g.userData.child = pl; }
  } else if (k === 'planter') {
    const wm = wood('#9c7650');
    [[W, 0, D / 2 - 0.03, 0], [W, 0, -D / 2 + 0.03, 0], [D, W / 2 - 0.03, 0, PI / 2], [D, -W / 2 + 0.03, 0, PI / 2]].forEach((q) => { const b = box(q[0], H, 0.06, wm, q[1], H / 2, q[2], 0.8); b.rotation.y = q[3]; g.add(b); });
    g.add(box(W - 0.1, 0.04, D - 0.1, colorMat('#4a3627', { roughness: 1 }), 0, H - 0.08, 0));
    const p = plantDef(item.plant || d.plant); if (p) { const pos = []; for (let x = -W / 2 + 0.25; x < W / 2 - 0.1; x += 0.35) for (let z = -D / 2 + 0.25; z < D / 2 - 0.1; z += 0.35) pos.push([x, H - 0.06, z]); g.add(plantRows(p, pos, S)); }
  } else if (k === 'rock') {
    const geo = new THREE.IcosahedronGeometry(1, 3), p = geo.attributes.position, r = rng(hashS(item.id));
    const ph = [r() * 9, r() * 9, r() * 9];
    for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i)); const n = 1 + Math.sin(v.x * 3 + ph[0]) * 0.12 + Math.sin(v.y * 4 + ph[1]) * 0.1 + Math.sin(v.z * 5 + ph[2]) * 0.08; v.multiplyScalar(n); if (v.y < -0.3) v.y = -0.3; p.setXYZ(i, v.x, v.y, v.z); }
    geo.computeVertexNormals(); worldUV(geo, 0.6);
    const m = mk(geo, texMat('stone', { color: new THREE.Color('#d8d2c6') })); m.scale.set(W / 2, H / 1.3, D / 2); m.position.y = (H / 1.3) * 0.3; g.add(m);
  } else if (k === 'lamp') {
    g.add(cyl(0.16, 0.2, 0.25, darkMetal(), 12)); g.add(cyl(0.045, 0.06, H - 0.5, darkMetal(), 10, 0, (H - 0.5) / 2 + 0.25, 0));
    const lt = mk(new THREE.CylinderGeometry(0.13, 0.1, 0.32, 6), new THREE.MeshStandardMaterial({ color: 0xfff2cf, emissive: 0xffd88a, emissiveIntensity: 1.2, roughness: 0.3 })); lt.position.y = H - 0.15; g.add(lt);
    const cp = mk(new THREE.ConeGeometry(0.2, 0.18, 6), darkMetal()); cp.position.y = H + 0.08; g.add(cp);
  } else if (k === 'bollard') {
    g.add(cyl(0.08, 0.08, H, darkMetal(), 12)); const lt = mk(new THREE.CylinderGeometry(0.075, 0.075, 0.1, 12), new THREE.MeshStandardMaterial({ color: 0xfff2cf, emissive: 0xffd88a, emissiveIntensity: 1 })); lt.position.y = H - 0.08; g.add(lt);
  } else if (k === 'shed') {
    const pm = texMat('deck', { color: new THREE.Color('#d2b28f') }), E = H * 0.78;
    g.add(box(W, E, D, pm, 0, E / 2, 0, 1)); const rf = mk(gableRoof(W, D, H - E, 0.25), texMat('roof', { side: THREE.DoubleSide })); rf.position.y = E; g.add(rf);
    [-1, 1].forEach((s) => { const t = triWall(D, H - E, pm); t.position.set((s * W) / 2, E, 0); t.rotation.y = PI / 2; g.add(t); });
    g.add(box(0.9, 1.9, 0.06, wood('#7a5636'), 0, 0.95, D / 2 + 0.03));
  } else if (k === 'bench') {
    const wm = wood('#b3875b'), fm = darkMetal();
    for (let i = 0; i < 4; i++) g.add(box(W, 0.035, 0.1, wm, 0, 0.45, -0.18 + i * 0.12));
    for (let i = 0; i < 3; i++) g.add(box(W, 0.1, 0.03, wm, 0, 0.62 + i * 0.12, -0.26 - i * 0.025));
    [-1, 1].forEach((s) => { g.add(box(0.05, 0.45, 0.5, fm, s * (W / 2 - 0.12), 0.22, 0)); g.add(box(0.05, 0.5, 0.05, fm, s * (W / 2 - 0.12), 0.7, -0.27)); g.add(box(0.05, 0.05, 0.5, fm, s * (W / 2 - 0.12), 0.64, 0)); });
  } else if (k === 'table_set') {
    const wm = wood('#a77a4f'), fm = darkMetal();
    g.add(cyl(0.55, 0.55, 0.05, wm, 32, 0, 0.74, 0)); g.add(cyl(0.05, 0.05, 0.72, fm, 10, 0, 0.36, 0)); g.add(cyl(0.3, 0.3, 0.03, fm, 20, 0, 0.015, 0));
    for (let i = 0; i < 4; i++) { const c = new THREE.Group(); c.add(box(0.45, 0.04, 0.45, wm, 0, 0.45, 0)); c.add(box(0.45, 0.45, 0.04, wm, 0, 0.7, 0.21)); [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach((q) => c.add(box(0.03, 0.45, 0.03, fm, q[0] * 0.2, 0.22, q[1] * 0.2))); c.position.set(Math.sin((i * PI) / 2) * 0.85, 0, Math.cos((i * PI) / 2) * 0.85); c.rotation.y = (i * PI) / 2; g.add(c); }
  } else if (k === 'umbrella') {
    g.add(cyl(0.3, 0.32, 0.12, darkMetal(), 16)); g.add(cyl(0.03, 0.03, H, lightMetal(), 8, 0, H / 2, 0));
    const can = mk(new THREE.ConeGeometry(W / 2, 0.55, 8, 1, true), texMat('fabric', { color: new THREE.Color('#f2ead8'), side: THREE.DoubleSide })); can.position.y = H - 0.25; g.add(can);
  } else if (k === 'lounger') {
    const fm = lightMetal(), cu = texMat('fabric', { color: new THREE.Color('#f7f4ee') });
    g.add(box(W, 0.08, D * 0.62, cu, 0, 0.38, 0.35)); const bk = box(W, 0.08, D * 0.4, cu, 0, 0.55, -0.62); bk.rotation.x = 0.7; g.add(bk);
    [[-1, 0.8], [1, 0.8], [-1, -0.5], [1, -0.5]].forEach((q) => g.add(box(0.04, 0.34, 0.04, fm, q[0] * (W / 2 - 0.04), 0.17, q[1])));
  } else if (k === 'swing') {
    const wm = wood('#a37a52');
    [-1, 1].forEach((s) => [-1, 1].forEach((q) => { const p = box(0.1, H * 1.05, 0.1, wm, s * (W / 2 - 0.1), H / 2, q * 0.4); p.rotation.x = q * -0.2; g.add(p); }));
    g.add(box(W, 0.12, 0.12, wm, 0, H, 0)); [-0.35, 0.35].forEach((x) => { g.add(box(0.015, H - 0.5, 0.015, colorMat('#555'), x - 0.2, (H + 0.5) / 2, 0)); g.add(box(0.015, H - 0.5, 0.015, colorMat('#555'), x + 0.2, (H + 0.5) / 2, 0)); g.add(box(0.5, 0.04, 0.22, wm, x, 0.5, 0)); });
  } else if (k === 'playset') {
    const wm = wood('#b98d63');
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach((q) => g.add(box(0.1, H, 0.1, wm, -0.4 + q[0] * 0.55, H / 2, q[1] * 0.55)));
    g.add(box(1.2, 0.06, 1.2, wm, -0.4, 1.2, 0)); const rf = mk(new THREE.ConeGeometry(0.95, 0.6, 4), colorMat('#2e7d32')); rf.rotation.y = PI / 4; rf.position.set(-0.4, H + 0.2, 0); g.add(rf);
    const sl = box(0.55, 0.04, 2.0, colorMat('#e2574c', { roughness: 0.3 }), 0.9, 0.62, 0); sl.rotation.z = 0; sl.rotation.x = 0; sl.rotation.y = PI / 2; sl.rotateX(0.62); g.add(sl);
  } else if (k === 'bbq') {
    g.add(box(W, 0.95, D, texMat('bricks'), 0, 0.475, 0, 0.8)); g.add(box(W * 0.8, 0.04, D * 0.7, darkMetal(), 0, 0.97, 0));
    g.add(box(0.6, H - 0.95, 0.6, texMat('bricks'), 0, 0.95 + (H - 0.95) / 2, -D / 2 + 0.3, 0.8));
  } else if (k === 'tunnel') {
    const R = W / 2, n = Math.max(1, Math.round(D / 2)), sp = D / n, ag = new THREE.TubeGeometry(new Arch(R, H), 28, 0.028, 6, false);
    const im = new THREE.InstancedMesh(ag, lightMetal(), n + 1); const M = new THREE.Matrix4(); for (let i = 0; i <= n; i++) { M.makeTranslation(0, 0, -D / 2 + i * sp); im.setMatrixAt(i, M); } im.castShadow = true; g.add(im);
    const fm = new THREE.MeshStandardMaterial({ color: 0xf2f7f4, transparent: true, opacity: 0.42, roughness: 0.25, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 1.3 });
    const film = mk(filmGeo(R * 1.004, H * 1.004, D, sp, 0.014), fm, false, false); film.renderOrder = 3; g.add(film);
    [-1, 1].forEach((s) => { const sh = new THREE.Shape(); sh.moveTo(R, 0); for (let i = 1; i <= 24; i++) { const a = (i / 24) * PI; sh.lineTo(R * Math.cos(a), H * Math.sin(a)); } sh.lineTo(-1.2, 0); sh.lineTo(-1.2, 2.2); sh.lineTo(1.2, 2.2); sh.lineTo(1.2, 0); sh.closePath(); const e = mk(new THREE.ShapeGeometry(sh), fm, false, false); e.position.z = (s * D) / 2; e.renderOrder = 3; g.add(e); [-1.2, 1.2].forEach((x) => g.add(box(0.06, 2.2, 0.06, lightMetal(), x, 1.1, (s * D) / 2))); g.add(box(2.46, 0.07, 0.07, lightMetal(), 0, 2.2, (s * D) / 2)); });
    const p = plantDef(item.plant || d.plant), nb = Math.max(1, Math.round(W / 1.6)), bw = W / nb, pos = [];
    if (p) { const step = Math.max(0.45, (nb * (D - 1.5)) / 380); for (let i = 0; i < nb; i++) for (let z = -D / 2 + 0.8; z < D / 2 - 0.7; z += step) pos.push([-W / 2 + bw * (i + 0.5), 0.12, z]); g.add(plantRows(p, pos, S)); }
    for (let i = 0; i < nb; i++) g.add(box(bw * 0.6, 0.12, D - 0.9, colorMat('#5a3f2c', { roughness: 1 }), -W / 2 + bw * (i + 0.5), 0.06, 0));
  } else if (k === 'shadehouse') {
    const posts = [], nx = Math.max(1, Math.round(W / 4)), nz = Math.max(1, Math.round(D / 4));
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) if (i === 0 || j === 0 || i === nx || j === nz) g.add(cyl(0.05, 0.05, H, lightMetal(), 8, -W / 2 + (W / nx) * i, H / 2, -D / 2 + (D / nz) * j));
    const net = mk(new THREE.PlaneGeometry(W, D).rotateX(-PI / 2), new THREE.MeshStandardMaterial({ color: 0x1f3a26, transparent: true, opacity: 0.8, side: THREE.DoubleSide, roughness: 1 }), true, false); net.position.y = H; g.add(net);
    const sd = plantDef('lettuce'); if (sd) { const pos = []; for (let x = -W / 2 + 0.8; x < W / 2 - 0.5; x += 1.4) for (let z = -D / 2 + 1; z < D / 2 - 0.8; z += 0.6) pos.push([x, 0.8, z]); for (let x = -W / 2 + 0.8; x < W / 2 - 0.5; x += 1.4) g.add(box(1.0, 0.06, D - 1.6, lightMetal(), x, 0.78, 0)); g.add(plantRows(sd, pos, S, 0.7)); }
  } else if (k === 'barn') {
    const E = H * 0.75, mm = texMat('metal', { color: new THREE.Color('#9fb0b8'), metalness: 0.5, roughness: 0.4, side: THREE.DoubleSide });
    g.add(box(W, 0.12, D, texMat('concrete'), 0, 0.06, 0, 2));
    g.add(box(W, E, 0.1, mm, 0, E / 2, -D / 2, 1)); g.add(box(0.1, E, D, mm, -W / 2, E / 2, 0, 1)); g.add(box(0.1, E, D, mm, W / 2, E / 2, 0, 1));
    for (let x = -W / 2; x <= W / 2 + 0.01; x += W / Math.max(1, Math.round(W / 5))) g.add(box(0.2, E, 0.2, darkMetal(), x, E / 2, D / 2 - 0.1));
    const rf = mk(gableRoof(W, D, H - E, 0.4), texMat('metal', { color: new THREE.Color('#8a3b2e'), metalness: 0.4, roughness: 0.45, side: THREE.DoubleSide })); rf.position.y = E; g.add(rf);
    [-1, 1].forEach((s) => { const t = triWall(D, H - E, mm); t.position.set((s * W) / 2, E, 0); t.rotation.y = PI / 2; g.add(t); });
    const hay = new THREE.CylinderGeometry(0.7, 0.7, 1.2, 16).rotateZ(PI / 2); const hm = colorMat('#d4b363', { roughness: 1 }); for (let i = 0; i < Math.floor((W - 2) / 1.4); i++) { const b = mk(hay, hm); b.position.set(-W / 2 + 1.2 + i * 1.4, 0.82, -D / 2 + 1.2); g.add(b); }
  } else if (k === 'tank') {
    const r = W / 2, mm = texMat('metal', { color: new THREE.Color('#c8ced2'), metalness: 0.6, roughness: 0.38 });
    g.add(cyl(r, r, H, mm, 32)); const cn = mk(new THREE.ConeGeometry(r * 1.03, r * 0.35, 32), lightMetal()); cn.position.y = H + r * 0.17; g.add(cn);
    for (let y = 0.3; y < H; y += 0.35) g.add(box(0.4, 0.04, 0.04, lightMetal(), 0, y, r + 0.12));
  } else if (k === 'well') {
    const r = W / 2, st = texMat('stone');
    const ring = mk(worldUV(new THREE.CylinderGeometry(r, r, H, 24, 1, true), 0.8), st); ring.material = st; ring.position.y = H / 2; g.add(ring); ring.material.side = THREE.DoubleSide;
    const wtr = mk(new THREE.CircleGeometry(r * 0.88, 24).rotateX(-PI / 2), waterMat('#2a5d79')); wtr.position.y = H * 0.4; g.add(wtr);
    const wm = wood('#7a5a3c'); [-1, 1].forEach((s) => g.add(box(0.14, 2.2, 0.14, wm, s * r * 0.95, H + 1.1, 0)));
    const rf = mk(gableRoof(r * 2.4, 1.4, 0.6, 0.1), texMat('roof', { side: THREE.DoubleSide })); rf.position.y = H + 2.2; g.add(rf);
  } else if (k === 'tractor') {
    const rm = colorMat('#c0392b', { metalness: 0.35, roughness: 0.35 }), tm = colorMat('#1e1e1e', { roughness: 0.9 });
    g.add(box(W * 0.34, 0.25, D * 0.85, darkMetal(), 0, 0.75, 0)); g.add(box(W * 0.36, 0.85, D * 0.5, rm, 0, 1.25, -D * 0.2));
    g.add(box(W * 0.55, 1.25, D * 0.36, colorMat('#a6cfe0', { transparent: true, opacity: 0.55, roughness: 0.05 }), 0, 1.85, D * 0.2)); g.add(box(W * 0.6, 0.1, D * 0.42, rm, 0, 2.52, D * 0.2));
    const wh = (r, wd, x, z) => { const t = mk(new THREE.CylinderGeometry(r, r, wd, 20).rotateZ(PI / 2), tm); t.position.set(x, r, z); g.add(t); const rim = mk(new THREE.CylinderGeometry(r * 0.55, r * 0.55, wd + 0.02, 14).rotateZ(PI / 2), colorMat('#e8c547', { metalness: 0.4 })); rim.position.set(x, r, z); g.add(rim); };
    wh(0.82, 0.48, -W * 0.4, D * 0.22); wh(0.82, 0.48, W * 0.4, D * 0.22); wh(0.46, 0.3, -W * 0.33, -D * 0.33); wh(0.46, 0.3, W * 0.33, -D * 0.33);
  }
  return g;
}
