// القوام: صور CC0 حقيقية (ambientCG) إن وُجدت، وإلا بديل مرسوم
import * as THREE from 'three';

let INFO = null, ready = null;
const loader = new THREE.TextureLoader();
const TX = {}, MATS = {};

export function initTextures() {
  if (!ready) ready = fetch('textures/textures.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})).then((j) => (INFO = j || {}));
  return ready;
}
export const hasReal = (k) => !!(INFO && INFO[k]);

function setup(t, color) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (color) t.colorSpace = THREE.SRGBColorSpace; return t; }
function loadTex(url, color, fallback) {
  const t = loader.load(url, undefined, undefined, () => { if (fallback) { t.image = fallback.image; t.needsUpdate = true; } });
  return setup(t, color);
}
export function maps(key) {
  if (TX[key]) return TX[key];
  const fb = procedural(key), r = INFO && INFO[key];
  if (!r) return (TX[key] = { map: fb });
  const m = { map: loadTex(`textures/${key}_color.jpg`, true, fb) };
  if (r.normal) m.normalMap = loadTex(`textures/${key}_normal.jpg`, false);
  if (r.rough) m.roughnessMap = loadTex(`textures/${key}_rough.jpg`, false);
  if (r.alpha) m.alphaMap = loadTex(`textures/${key}_alpha.jpg`, false);
  return (TX[key] = m);
}
export function texMat(key, opts) {
  const k = key + JSON.stringify(opts || {});
  if (MATS[k]) return MATS[k];
  const m = maps(key), o = Object.assign({ roughness: 0.92, metalness: 0 }, opts || {});
  const mat = new THREE.MeshStandardMaterial(Object.assign({ map: m.map, normalMap: m.normalMap || null, roughnessMap: m.roughnessMap || null }, o));
  if (m.normalMap) mat.normalScale = new THREE.Vector2(0.9, 0.9);
  return (MATS[k] = mat);
}
export function colorMat(c, o) { const k = 'c' + c + JSON.stringify(o || {}); return MATS[k] || (MATS[k] = new THREE.MeshStandardMaterial(Object.assign({ color: new THREE.Color(c), roughness: 0.75 }, o || {}))); }

/* إحداثيات UV بالأمتار حتى يتكرر القوام بالمقاس الحقيقي */
export function worldUV(g, rep, mode) {
  const p = g.attributes.position, n = g.attributes.normal, a = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i); let u, v;
    if (mode === 'top') { u = x; v = z; }
    else if (n) { const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i)); if (ny > nx && ny > nz) { u = x; v = z; } else if (nx > nz) { u = z; v = y; } else { u = x; v = y; } }
    else { u = x; v = z; }
    a[i * 2] = u / rep; a[i * 2 + 1] = v / rep;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(a, 2));
  return g;
}

/* ---------- بدائل مرسومة ---------- */
function rng(s) { return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function canvasTex(draw, size) { const c = document.createElement('canvas'); c.width = c.height = size || 256; draw(c.getContext('2d'), c.width); return setup(new THREE.CanvasTexture(c), true); }
function speck(x, s, n, cols, sz, seed) { const r = rng(seed || 7); for (let i = 0; i < n; i++) { x.fillStyle = cols[i % cols.length]; x.fillRect(r() * s, r() * s, sz, sz); } }
function procedural(key) {
  const base = { grass: '#6f9a45', gravel: '#b8b1a4', pavers: '#a9a296', tiles: '#b9714a', soil: '#5e4632', mulch: '#6b4a2f', deck: '#9b6b43', wood: '#8b5e3c', bricks: '#a5553a', stone: '#9a9386', plaster: '#efe9df', roof: '#b65a3e', concrete: '#bdbab3', sand: '#d8c79f', hedge: '#3f6f34', metal: '#a9b0b5', fabric: '#efe6d2' }[key] || '#999999';
  return canvasTex((x, s) => {
    x.fillStyle = base; x.fillRect(0, 0, s, s); const r = rng(key.length * 97 + 3);
    if (key === 'grass' || key === 'hedge') speck(x, s, 7000, ['#5d8a3a', '#7fae52', '#4f7a31', '#8cbc5e'], 2, 3);
    else if (key === 'gravel' || key === 'sand' || key === 'concrete' || key === 'soil' || key === 'mulch') { for (let i = 0; i < 2500; i++) { const v = Math.round(r() * 60 - 30); x.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${Math.abs(v) / 200})`; const z = key === 'gravel' ? 3 + r() * 4 : 2; x.beginPath(); x.arc(r() * s, r() * s, z, 0, 7); x.fill(); } }
    else if (key === 'pavers' || key === 'tiles' || key === 'bricks' || key === 'stone') { const cw = key === 'bricks' ? 64 : key === 'tiles' ? 64 : 85, chh = key === 'bricks' ? 24 : cw; for (let y = 0; y < s; y += chh) for (let xx = -cw; xx < s; xx += cw) { const off = key === 'bricks' || key === 'pavers' ? ((y / chh) % 2) * cw * 0.5 : 0; const v = Math.round(r() * 30 - 15); x.fillStyle = `rgb(${parseInt(base.slice(1, 3), 16) + v},${parseInt(base.slice(3, 5), 16) + v},${parseInt(base.slice(5, 7), 16) + v})`; x.fillRect(xx + off + 2, y + 2, cw - 4, chh - 4); } }
    else if (key === 'deck' || key === 'wood') { for (let i = 0; i < 8; i++) { x.fillStyle = `hsl(28,${35 + r() * 10}%,${30 + r() * 12}%)`; x.fillRect(0, i * 32, s, 30); x.fillStyle = 'rgba(0,0,0,.08)'; for (let k = 0; k < 6; k++) x.fillRect(0, i * 32 + r() * 30, s, 1); } }
    else if (key === 'roof') { for (let y = 0; y < s; y += 32) { const g = x.createLinearGradient(0, y, 0, y + 32); g.addColorStop(0, 'rgba(0,0,0,.3)'); g.addColorStop(0.4, 'rgba(255,255,255,.1)'); g.addColorStop(1, 'rgba(0,0,0,.05)'); x.fillStyle = g; x.fillRect(0, y, s, 32); } }
    else if (key === 'metal') { for (let i = 0; i < s; i++) { const v = Math.round(170 + 50 * Math.sin((i / s) * Math.PI * 16)); x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(i, 0, 1, s); } }
    else speck(x, s, 3000, ['rgba(0,0,0,.05)', 'rgba(255,255,255,.4)'], 2, 5);
  });
}
