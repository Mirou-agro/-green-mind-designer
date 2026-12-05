// مصمم الحدائق والمزارع ثلاثي الأبعاد
import * as THREE from 'three';
import { createScene } from './scene.js';
import { initTextures, hasReal } from './tex.js';
import { buildArea, buildLine, buildObj, bbox } from './builders.js';
import { makePlant } from './plants.js';
import { SURF, LINES, OBJS, OBJ_CATS } from '../data/items.js';
import { plant as plantDef, search, CATS, thumbSrc, SUN, WATER } from '../lib/catalog.js';
import { h, esc, I, toast, sheet, dialog, promptDlg, confirmDlg } from '../lib/ui.js';
import { saveProject, uid } from '../lib/store.js';
import { shareFile, canvasBlob } from '../lib/share.js';
import { watermark } from '../lib/brand.js';
import { openTour } from './tour.js';
import { objThumb } from './thumbs.js';

const PI = Math.PI, deg = (r) => (r * PI) / 180;

export async function Garden3D(root, { project, go }) {
  const P = project; P.items = P.items || []; P.plot = P.plot || { w: 16, d: 12 };
  const farm = P.kind === 'farm';
  const el = h(`<div class="d3">
    <div class="d3-view"></div>
    <div class="d3-top glass">
      <button class="icon-btn" data-a="back" aria-label="رجوع">${I.back}</button>
      <button class="d3-title" data-a="rename"></button>
      <button class="icon-btn" data-a="undo" aria-label="تراجع">${I.undo}</button>
      <button class="icon-btn" data-a="redo" aria-label="إعادة">${I.redo}</button>
      <div class="seg"><button data-a="v3d" class="on">3D</button><button data-a="vplan">مخطط</button></div>
      <button class="icon-btn" data-a="menu" aria-label="المزيد">${I.more}</button>
    </div>
    <div class="d3-views glass">
      <button class="icon-btn" data-a="cam-iso" title="منظر مائل">${I.cube}</button>
      <button class="icon-btn" data-a="cam-top" title="منظر علوي">${I.plan}</button>
      <button class="icon-btn" data-a="cam-eye" title="بعين الزائر"><svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg></button>
      <button class="icon-btn" data-a="tour" title="جولة فيديو" style="color:#ff6b5e">${I.video}</button>
    </div>
    <div class="d3-hint"></div>
    <div class="d3-labels"></div>
    <div class="d3-sel glass" hidden></div>
    <div class="d3-draw glass" hidden><span class="txt"></span><button class="icon-btn" data-a="dundo" aria-label="حذف آخر نقطة">${I.undo}</button><button class="chip" data-a="dshape">شكل حر</button><button class="btn pri sm" data-a="ddone">إنهاء</button><button class="btn sm" data-a="dcancel">إلغاء</button></div>
    <div class="d3-dock glass">
      <button data-a="lib-plants">${I.plant}<span>نباتات</span></button>
      <button data-a="lib-surf">${I.ground}<span>أرضيات</span></button>
      <button data-a="lib-obj">${farm ? I.farm : I.chair}<span>${farm ? 'منشآت' : 'عناصر'}</span></button>
      <button data-a="lib-line">${I.fence}<span>أسوار وممرات</span></button>
    </div>
  </div>`);
  root.appendChild(el);
  const $ = (s) => el.querySelector(s);
  $('.d3-title').textContent = P.name;

  await initTextures();
  const S = createScene($('.d3-view'));
  S.setPlot(P.plot.w, P.plot.d); S.sunT = P.sun || 0.42; S.setSun(S.sunT);
  const itemsRoot = new THREE.Group(); S.scene.add(itemsRoot);
  const helpers = new THREE.Group(); S.scene.add(helpers);
  let snap = true, sel = null, mode = 'select', draw = null, faceList = [], saveT = 0;
  const objs = new Map();

  /* ---------- البناء والمزامنة ---------- */
  function disposeTree(o) { o.traverse((x) => { if (x.geometry && !x.geometry.userData.keep) x.geometry.dispose(); }); }
  function build(it) {
    let g;
    if (it.t === 'plant') { const p = plantDef(it.key); g = p ? makePlant(p, it, S) : new THREE.Group(); g.position.set(it.x, 0, it.z); }
    else if (it.t === 'obj') { g = buildObj(it, S); g.position.set(it.x, 0, it.z); g.rotation.y = -deg(it.r || 0); g.scale.setScalar(it.s || 1); }
    else if (it.t === 'area') g = buildArea(it, S);
    else g = buildLine(it, S);
    g.userData.oid = it.id; return g;
  }
  function sync() {
    const ids = new Set(P.items.map((i) => i.id));
    for (const [id, o] of objs) if (!ids.has(id)) { itemsRoot.remove(o.g); disposeTree(o.g); objs.delete(id); }
    P.items.forEach((it) => { const v = JSON.stringify(it), o = objs.get(it.id); if (o && o.v === v) return; if (o) { itemsRoot.remove(o.g); disposeTree(o.g); } const g = build(it); itemsRoot.add(g); objs.set(it.id, { g, v }); });
    faceList = []; itemsRoot.traverse((x) => { if (x.userData.face) faceList.push(x); });
    drawHelpers(); updSel(); S.dirty = true;
  }
  const camPos = new THREE.Vector3();
  S.onFrame.push(() => { S.cam.getWorldPosition(camPos); const sp = S.sun.position; faceList.forEach((g) => g.userData.face(camPos, sp, S.plan)); updLabels(); });

  /* ---------- السجل ---------- */
  let hist = [JSON.stringify(P.items)], hi = 0;
  function commit() { const s = JSON.stringify(P.items); if (s === hist[hi]) return; hist = hist.slice(0, hi + 1); hist.push(s); if (hist.length > 80) hist.shift(); hi = hist.length - 1; sync(); updUndo(); scheduleSave(); }
  function restore() { P.items = JSON.parse(hist[hi]); if (sel && !find(sel)) sel = null; sync(); updUndo(); scheduleSave(); }
  const updUndo = () => { $('[data-a=undo]').disabled = hi <= 0; $('[data-a=redo]').disabled = hi >= hist.length - 1; };
  const find = (id) => P.items.find((i) => i.id === id);
  const BIG = ['villa', 'house', 'barn', 'shadehouse', 'tunnel', 'shed'];
  // أفضل مكان للزائر: نقطة على حافة الحديقة بعيدة عن الأشجار والمباني، تطل على وسطها
  const eyeSpot = () => {
    const W = P.plot.w, D = P.plot.d, cx = W / 2, cz = D / 2, mb = mainBuilding();
    const box = new THREE.Box3();
    const solid = P.items.filter((i) => i.t === 'plant' || i.t === 'obj').map((i) => {
      const o = objs.get(i.id), big = i.t === 'obj' && BIG.includes(i.key);
      if (i.t === 'plant') { const pd = plantDef(i.key), r = Math.max(0.3, ((pd && pd.w) || 1.2) * (i.s || 1) * 0.42); return [i.x - r, i.z - r, i.x + r, i.z + r, false]; }
      if (o) { box.setFromObject(o.g); if (!box.isEmpty()) return [box.min.x, box.min.z, box.max.x, box.max.z, big]; }
      return [i.x - 0.7, i.z - 0.7, i.x + 0.7, i.z + 0.7, big];
    });
    const bigBox = solid.filter((b) => b[4]).sort((a, b) => (b[2] - b[0]) * (b[3] - b[1]) - (a[2] - a[0]) * (a[3] - a[1]))[0];
    const distBox = (px, pz, [x0, z0, x1, z1]) => Math.hypot(Math.max(x0 - px, 0, px - x1), Math.max(z0 - pz, 0, pz - z1));
    const hit = (x, z) => solid.find(([x0, z0, x1, z1]) => x > x0 && x < x1 && z > z0 && z < z1);
    const inside = (x, z) => !!hit(x, z);
    // المبنى الرئيسي على بعد كافٍ خلفية جميلة للمشهد، لا عائق
    const viewLen = (px, pz, dx, dz) => {
      for (let t = 0.6; t < 16; t += 0.4) {
        const x = px + dx * t, z = pz + dz * t;
        if (x < 0 || z < 0 || x > W || z > D) return t;
        if (hit(x, z)) return t;
      }
      return 16;
    };
    // أطول خط رؤية مفتوح داخل الحديقة (المباني والأشجار تحجبه)، من نقطة لها مساحة حولها
    let best = null;
    for (let px = 0.9; px <= W - 0.9; px += 0.8) for (let pz = 0.9; pz <= D - 0.9; pz += 0.8) {
      if (inside(px, pz)) continue;
      const clear = solid.reduce((a, b) => Math.min(a, distBox(px, pz, b)), 9);
      if (clear < 0.9) continue;
      for (let j = 0; j < 16; j++) {
        const an = j * Math.PI / 8, dx = Math.cos(an), dz = Math.sin(an), L = viewLen(px, pz, dx, dz);
        const score = Math.min(L, 14) * 0.8 + Math.min(clear, 3) * 1.5 + (bigBox ? Math.min(distBox(px, pz, bigBox), 3) * 0.5 : 0);
        if (!best || score > best.score) best = { score, x: px, z: pz, dir: { dx, dz, L } };
      }
    }
    if (!best) return {};
    const L = Math.min(best.dir.L, 9);
    return { eye: [best.x, best.z], look: [best.x + best.dir.dx * L, best.z + best.dir.dz * L] };
  };
  const mainBuilding = () => { const b = P.items.filter((i) => i.t === 'obj' && BIG.includes(i.key)).sort((x, y) => BIG.indexOf(x.key) - BIG.indexOf(y.key))[0]; return b ? [b.x, b.z] : null; };
  function scheduleSave() { clearTimeout(saveT); saveT = setTimeout(() => saveProject(P), 1200); }

  /* ---------- مساعدات المخطط: حدود الأرض والشبكة ---------- */
  function drawHelpers() {
    helpers.clear();
    const w = P.plot.w, d = P.plot.d, gm = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthTest: false }), pts = [];
    if (S.plan) { for (let x = 0; x <= w + 1e-6; x += 1) pts.push(x, 0.5, 0, x, 0.5, d); for (let z = 0; z <= d + 1e-6; z += 1) pts.push(0, 0.5, z, w, 0.5, z); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); const l = new THREE.LineSegments(g, gm); l.renderOrder = 10; helpers.add(l); }
    const bg = new THREE.BufferGeometry().setFromPoints([[0, 0], [w, 0], [w, d], [0, d], [0, 0]].map((p) => new THREE.Vector3(p[0], 0.55, p[1])));
    const bl = new THREE.Line(bg, new THREE.LineDashedMaterial({ color: 0xfff176, dashSize: 0.6, gapSize: 0.4, depthTest: false })); bl.computeLineDistances(); bl.renderOrder = 11; bl.visible = S.plan; helpers.add(bl);
    // تحديد العنصر
    const it = sel && find(sel); if (!it) return;
    const lm = new THREE.LineBasicMaterial({ color: 0x9ccc65, depthTest: false });
    if (it.t === 'plant' || it.t === 'obj') {
      const g = objs.get(it.id) && objs.get(it.id).g; const r = it.t === 'plant' ? Math.max(0.45, (plantDef(it.key) || { w: 1 }).w * (it.s || 1) * 0.55) : Math.max(OBJS[it.key].w, OBJS[it.key].d) * (it.s || 1) * 0.58;
      const ring = new THREE.Mesh(new THREE.RingGeometry(r, r + Math.max(0.06, r * 0.07), 48).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: 0x9ccc65, transparent: true, opacity: 0.9, depthTest: false })); ring.position.set(it.x, 0.06, it.z); ring.renderOrder = 12; helpers.add(ring);
    } else {
      const closed = it.t === 'area', P2 = it.pts.map((p) => new THREE.Vector3(p[0], 0.6, p[1])); if (closed) P2.push(P2[0].clone());
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(P2), lm); l.renderOrder = 12; helpers.add(l);
      if (S.plan) it.pts.forEach((p, i) => { const hm = new THREE.Mesh(new THREE.CircleGeometry(handleR(), 20).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false })); hm.position.set(p[0], 0.7, p[1]); hm.renderOrder = 13; hm.userData.vi = i; helpers.add(hm); });
    }
  }
  const handleR = () => Math.max(0.15, (S.ortho.right - S.ortho.left) / S.ortho.zoom / 70);

  /* ---------- شريط التحديد ---------- */
  function nameOf(it) { if (it.t === 'plant') return (plantDef(it.key) || {}).ar || ''; if (it.t === 'obj') return OBJS[it.key].n; if (it.t === 'area') return SURF[it.key].n; return LINES[it.key].n; }
  function updSel() {
    const box = $('.d3-sel'), it = sel && find(sel);
    if (!it || mode !== 'select') { box.hidden = true; return; }
    const B = (a, ic, t) => `<button class="icon-btn" data-s="${a}" title="${t}" aria-label="${t}">${ic}</button>`;
    let btns = '';
    if (it.t === 'plant') btns = B('info', I.info, 'معلومات') + B('flip', I.flip, 'قلب') + B('smaller', I.minus, 'تصغير') + B('bigger', I.plus, 'تكبير') + B('dup', I.copy, 'نسخ') + B('row', I.repeat, 'تكرار صف') + B('del', I.trash, 'حذف');
    else if (it.t === 'obj') btns = B('rot', I.rotate, 'تدوير') + B('smaller', I.minus, 'تصغير') + B('bigger', I.plus, 'تكبير') + (OBJS[it.key].plant || it.key === 'pergola' ? B('setplant', I.plant, 'تغيير النبتة') : '') + B('dup', I.copy, 'نسخ') + B('row', I.repeat, 'تكرار صف') + B('del', I.trash, 'حذف');
    else if (it.t === 'area') btns = B('type', I.layers, 'تغيير النوع') + B('dup', I.copy, 'نسخ') + B('del', I.trash, 'حذف');
    else btns = B('type', I.layers, 'تغيير النوع') + (LINES[it.key].kind === 'wall' || LINES[it.key].kind === 'hedge' || LINES[it.key].kind === 'fence' || LINES[it.key].kind === 'rail' ? B('lower', I.down, 'أخفض') + B('higher', I.up, 'أعلى') : '') + B('del', I.trash, 'حذف');
    box.innerHTML = `<span class="txt">${esc(nameOf(it))}${measure(it)}</span><div class="row">${btns}</div>`;
    box.hidden = false;
  }
  function measure(it) {
    if (it.t === 'area') { let a = 0; const p = it.pts; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return ` · ${Math.abs(a / 2).toFixed(1)} م²`; }
    if (it.t === 'line') { let l = 0; for (let i = 1; i < it.pts.length; i++) l += Math.hypot(it.pts[i][0] - it.pts[i - 1][0], it.pts[i][1] - it.pts[i - 1][1]); return ` · ${l.toFixed(1)} م`; }
    if (it.t === 'plant') { const p = plantDef(it.key); return p ? ` · ${(p.h * (it.s || 1)).toFixed(1)} م` : ''; }
    return '';
  }
  $('.d3-sel').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-s]'); if (!b) return; const it = find(sel); if (!it) return; const a = b.dataset.s;
    if (a === 'del') { P.items = P.items.filter((x) => x.id !== it.id); sel = null; commit(); toast('حُذف'); return; }
    if (a === 'flip') it.flip = !it.flip;
    if (a === 'bigger') it.s = Math.min(3, +((it.s || 1) * 1.12).toFixed(3));
    if (a === 'smaller') it.s = Math.max(0.3, +((it.s || 1) / 1.12).toFixed(3));
    if (a === 'rot') it.r = ((it.r || 0) + 15) % 360;
    if (a === 'higher') it.h = +((it.h || LINES[it.key].h) + 0.2).toFixed(2);
    if (a === 'lower') it.h = Math.max(0.2, +((it.h || LINES[it.key].h) - 0.2).toFixed(2));
    if (a === 'dup') { const c = JSON.parse(JSON.stringify(it)); c.id = uid('i'); if (c.pts) c.pts = c.pts.map((p) => [p[0] + 1, p[1] + 1]); else { c.x += 1.2; c.z += 0.6; } P.items.push(c); sel = c.id; }
    if (a === 'info') { plantInfo(plantDef(it.key)); return; }
    if (a === 'row') { rowDialog(it); return; }
    if (a === 'type') { typeDialog(it); return; }
    if (a === 'setplant') { pickPlant((p) => { it.plant = p.id; commit(); }, it.key === 'pergola' ? 'climber' : null); return; }
    commit();
  });

  /* ---------- اللمس: تحديد، سحب، رسم ---------- */
  const host = $('.d3-view'), ptr = new Map(); let G = null;
  host.addEventListener('pointerdown', (e) => {
    ptr.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptr.size > 1) { if (G && G.type === 'draw-rect') { G = null; clearPreview(); } if (mode === 'draw') pinchStart(); return; }
    const p0 = S.groundAt(e.clientX, e.clientY);
    G = { sx: e.clientX, sy: e.clientY, moved: false, p0, id: e.pointerId, t: performance.now() };
    if (mode === 'draw') { S.controls.enabled = false; host.setPointerCapture(e.pointerId); if (draw.rect && p0) { G.type = 'draw-rect'; } else G.type = 'draw-tap'; return; }
    // مقابض الرؤوس في المخطط
    if (S.plan && sel) { const hh = S.pick(e.clientX, e.clientY, helpers.children.filter((c) => c.userData.vi != null)); if (hh) { G.type = 'vertex'; G.vi = hh.object.userData.vi; S.controls.enabled = false; host.setPointerCapture(e.pointerId); return; } }
    const hit = pickItem(e.clientX, e.clientY);
    if (hit) {
      const it = find(hit); if (sel !== hit) { sel = hit; drawHelpers(); updSel(); S.dirty = true; }
      if (p0) { G.type = 'move'; G.it = it; G.orig = JSON.parse(JSON.stringify(it)); S.controls.enabled = false; host.setPointerCapture(e.pointerId); }
    } else G.type = 'empty';
  }, { capture: true });
  host.addEventListener('pointermove', (e) => {
    if (!ptr.has(e.pointerId)) return; ptr.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptr.size > 1) { if (mode === 'draw') pinchMove(); return; }
    if (!G || G.id !== e.pointerId) return;
    if (!G.moved && Math.hypot(e.clientX - G.sx, e.clientY - G.sy) > 6) G.moved = true;
    if (!G.moved) return;
    const p = S.groundAt(e.clientX, e.clientY); if (!p) return;
    if (G.type === 'move') {
      const dx = sn(p.x - G.p0.x), dz = sn(p.z - G.p0.z), o = objs.get(G.it.id);
      if (G.it.pts) { o.g.position.set(dx, 0, dz); } else { G.it.x = +(G.orig.x + dx).toFixed(2); G.it.z = +(G.orig.z + dz).toFixed(2); o.g.position.set(G.it.x, 0, G.it.z); }
      drawHelpersLight(G.it, dx, dz); S.dirty = true;
    } else if (G.type === 'vertex') { const it = find(sel); it.pts[G.vi] = [sn(p.x), sn(p.z)]; const o = objs.get(it.id); itemsRoot.remove(o.g); disposeTree(o.g); o.g = build(it); itemsRoot.add(o.g); o.v = ''; drawHelpers(); S.dirty = true; }
    else if (G.type === 'draw-rect') { const a = G.p0; preview([[sn(a.x), sn(a.z)], [sn(p.x), sn(a.z)], [sn(p.x), sn(p.z)], [sn(a.x), sn(p.z)]], true); }
  }, { capture: true });
  const endP = (e) => {
    const had = ptr.delete(e.pointerId);
    if (!had || !G || G.id !== e.pointerId) { if (ptr.size === 0 && mode !== 'draw') S.controls.enabled = true; return; }
    const p = S.groundAt(e.clientX, e.clientY);
    if (G.type === 'move' && G.moved) {
      if (G.it.pts) { const o = objs.get(G.it.id), dx = o.g.position.x, dz = o.g.position.z; G.it.pts = G.it.pts.map((q) => [+(q[0] + dx).toFixed(2), +(q[1] + dz).toFixed(2)]); o.g.position.set(0, 0, 0); }
      commit();
    } else if (G.type === 'vertex' && G.moved) { objs.get(sel).v = ''; commit(); }
    else if (G.type === 'draw-rect' && G.moved && p) {
      const a = G.p0, x0 = sn(Math.min(a.x, p.x)), x1 = sn(Math.max(a.x, p.x)), z0 = sn(Math.min(a.z, p.z)), z1 = sn(Math.max(a.z, p.z));
      clearPreview();
      if (x1 - x0 > 0.25 && z1 - z0 > 0.25) { const it = { id: uid('i'), t: 'area', key: draw.key, pts: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]] }; P.items.push(it); endDraw(); sel = it.id; commit(); toast(SURF[it.key].n + ' · ' + ((x1 - x0) * (z1 - z0)).toFixed(1) + ' م²'); }
    } else if ((G.type === 'draw-tap' || (G.type === 'draw-rect' && !G.moved)) && p) {
      if (draw.rect) { hint('اسحب بإصبعك لرسم المستطيل، أو اختر «شكل حر»'); }
      else { draw.pts.push([sn(p.x), sn(p.z)]); preview(draw.pts, draw.kind === 'area'); updDraw(); }
    } else if (G.type === 'empty' && !G.moved && performance.now() - G.t < 400) { if (sel) { sel = null; drawHelpers(); updSel(); S.dirty = true; } }
    G = null; if (mode !== 'draw') S.controls.enabled = true;
  };
  host.addEventListener('pointerup', endP, { capture: true }); host.addEventListener('pointercancel', endP, { capture: true });
  host.addEventListener('wheel', (e) => { if (mode === 'draw' && S.plan) { e.preventDefault(); S.ortho.zoom = Math.max(0.3, Math.min(12, S.ortho.zoom * Math.exp(-e.deltaY * 0.0015))); S.ortho.updateProjectionMatrix(); S.dirty = true; } }, { passive: false });
  let pz = null;
  function pinchStart() { const a = [...ptr.values()]; pz = { d: Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]), z: S.ortho.zoom }; }
  function pinchMove() { if (!pz || !S.plan) return; const a = [...ptr.values()]; const d = Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]); S.ortho.zoom = Math.max(0.3, Math.min(12, (pz.z * d) / pz.d)); S.ortho.updateProjectionMatrix(); S.dirty = true; }
  const sn = (v) => (snap ? Math.round(v / (S.plan ? 0.25 : 0.1)) * (S.plan ? 0.25 : 0.1) : +v.toFixed(2));
  function pickItem(x, y) {
    const list = []; objs.forEach((o, id) => { const it = find(id); if (!it) return; if (it.t === 'area' && !S.plan) return; list.push(o.g); });
    const hit = S.pick(x, y, list); let ob = hit && hit.object; while (ob && !ob.userData.oid) ob = ob.parent;
    if (ob) return ob.userData.oid;
    if (!S.plan) { const gp = S.groundAt(x, y); if (gp) { const ar = [...P.items].reverse().find((it) => it.t === 'area' && inPoly([gp.x, gp.z], it.pts)); if (ar && sel === ar.id) return ar.id; } }
    return null;
  }
  function inPoly(p, pts) { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
  function drawHelpersLight(it, dx, dz) { helpers.children.forEach((c) => { if (c.isMesh && c.geometry.type === 'RingGeometry') c.position.set(it.x, 0.06, it.z); else if (c.isLine && it.pts) c.position.set(dx, 0, dz); }); }

  /* ---------- أوضاع الرسم ---------- */
  let prev = null;
  function preview(pts, closed) {
    clearPreview(); if (pts.length < 1) return;
    const V = pts.map((p) => new THREE.Vector3(p[0], 0.65, p[1])); if (closed && pts.length > 2) V.push(V[0].clone());
    prev = new THREE.Group();
    if (V.length > 1) { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(V), new THREE.LineBasicMaterial({ color: 0xfff176, depthTest: false })); l.renderOrder = 20; prev.add(l); }
    pts.forEach((p) => { const m = new THREE.Mesh(new THREE.CircleGeometry(handleR(), 16).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff176, depthTest: false })); m.position.set(p[0], 0.7, p[1]); m.renderOrder = 21; prev.add(m); });
    if (closed && pts.length > 2) { const sh = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], -p[1]))); const f = new THREE.Mesh(new THREE.ShapeGeometry(sh).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff176, transparent: true, opacity: 0.25, depthTest: false })); f.position.y = 0.6; f.renderOrder = 19; prev.add(f); }
    S.scene.add(prev); S.dirty = true;
  }
  function clearPreview() { if (prev) { S.scene.remove(prev); disposeTree(prev); prev = null; S.dirty = true; } }
  function startDraw(kind, key) {
    sel = null; mode = 'draw'; draw = { kind, key, pts: [], rect: kind === 'area' }; updSel(); drawHelpers();
    if (!S.plan) setPlan(true);
    $('.d3-draw').hidden = false; $('.d3-dock').hidden = true; S.controls.enabled = false; updDraw();
  }
  function updDraw() {
    const n = draw.pts.length, nm = draw.kind === 'area' ? SURF[draw.key].n : LINES[draw.key].n;
    $('.d3-draw .txt').textContent = draw.rect ? `${nm}: اسحب لرسم مستطيل` : `${nm}: ${n === 0 ? 'اضغط لوضع أول نقطة' : n < (draw.kind === 'area' ? 3 : 2) ? 'أضف نقطة أخرى' : n + ' نقاط — اضغط إنهاء'}`;
    $('[data-a=dshape]').hidden = draw.kind !== 'area'; $('[data-a=dshape]').textContent = draw.rect ? 'شكل حر' : 'مستطيل';
    $('[data-a=ddone]').hidden = draw.rect; $('[data-a=dundo]').hidden = draw.rect;
  }
  function finishDraw() {
    const need = draw.kind === 'area' ? 3 : 2;
    if (draw.pts.length >= need) { const it = { id: uid('i'), t: draw.kind, key: draw.key, pts: draw.pts.slice() }; P.items.push(it); endDraw(); sel = it.id; commit(); }
    else endDraw();
  }
  function endDraw() { mode = 'select'; draw = null; clearPreview(); $('.d3-draw').hidden = true; $('.d3-dock').hidden = false; S.controls.enabled = true; updSel(); }

  /* ---------- العرض ---------- */
  function setPlan(on) { S.setPlan(on); el.querySelector('[data-a=v3d]').classList.toggle('on', !on); el.querySelector('[data-a=vplan]').classList.toggle('on', on); drawHelpers(); }
  let hT = 0; function hint(t, ms) { const e = $('.d3-hint'); e.textContent = t; e.classList.add('show'); clearTimeout(hT); hT = setTimeout(() => e.classList.remove('show'), ms || 2600); }
  const labelsEl = $('.d3-labels');
  function updLabels() {
    const it = sel && find(sel); if (!it || !S.plan || it.t === 'plant') { if (labelsEl.childElementCount) labelsEl.innerHTML = ''; return; }
    let txt = '', at;
    if (it.t === 'obj') { const d = OBJS[it.key]; txt = `${(d.w * (it.s || 1)).toFixed(1)} × ${(d.d * (it.s || 1)).toFixed(1)} م`; at = new THREE.Vector3(it.x, 0, it.z + (d.d * (it.s || 1)) / 2 + 0.4); }
    else { const b = bbox(it.pts); txt = it.t === 'area' ? `${(b[2] - b[0]).toFixed(2)} × ${(b[3] - b[1]).toFixed(2)} م` : measure(it).slice(3); at = new THREE.Vector3((b[0] + b[2]) / 2, 0, b[3] + 0.5); }
    at.project(S.cam); const r = host.getBoundingClientRect(), x = ((at.x + 1) / 2) * r.width, y = ((1 - at.y) / 2) * r.height;
    if (labelsEl.firstChild && labelsEl.firstChild.textContent === txt) { labelsEl.firstChild.style.transform = `translate(${x}px,${y}px)`; return; }
    labelsEl.innerHTML = `<span style="transform:translate(${x}px,${y}px)">${esc(txt)}</span>`;
  }

  /* ---------- المكتبات ---------- */
  function center() { const r = host.getBoundingClientRect(); const p = S.groundAt(r.left + r.width / 2, r.top + r.height * 0.55); let x = p ? p.x : P.plot.w / 2, z = p ? p.z : P.plot.d / 2; x = Math.max(-2, Math.min(P.plot.w + 2, x)); z = Math.max(-2, Math.min(P.plot.d + 2, z)); return [sn(x), sn(z)]; }
  function addPlant(p) { const [x, z] = center(); const it = { id: uid('i'), t: 'plant', key: p.id, x, z, s: 1, flip: Math.random() > 0.5 }; P.items.push(it); sel = it.id; commit(); hint('اسحب النبتة إلى مكانها · استعمل + و − لتغيير الحجم'); }
  function addObj(key) { const [x, z] = center(); const it = { id: uid('i'), t: 'obj', key, x, z, r: 0, s: 1 }; if (OBJS[key].plant) it.plant = OBJS[key].plant; P.items.push(it); sel = it.id; commit(); hint('اسحب العنصر إلى مكانه · زر التدوير يدير 15°'); }
  function plantCard(p) { return `<button class="pcard" data-p="${p.id}"><span class="pimg"><img loading="lazy" src="${thumbSrc(p)}" alt=""></span><b>${esc(p.ar)}</b><small>${p.h} م${p.real ? '' : ' · صورة مؤقتة'}</small><i class="pinfo" data-info="${p.id}">${I.info}</i></button>`; }
  function plantsSheet(onPick, onlyCat) {
    let cat = onlyCat || 'all';
    const body = h(`<div><div class="searchbar">${I.search}<input type="search" placeholder="ابحث: زيتون، خزامى، نخيل، Olea…"></div><div class="chips">${CATS.filter((c) => c.k !== 'decor').map((c) => `<button class="chip ${c.k === cat ? 'on' : ''}" data-c="${c.k}">${c.n}</button>`).join('')}</div><div class="pgrid"></div></div>`);
    const render = () => { const L = search(body.querySelector('input').value, cat, farm ? 'farm' : 'garden'); body.querySelector('.pgrid').innerHTML = L.map(plantCard).join('') || '<p class="empty">لا نتائج</p>'; };
    body.querySelector('input').oninput = render;
    body.querySelector('.chips').onclick = (e) => { const c = e.target.closest('[data-c]'); if (!c) return; cat = c.dataset.c; body.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === c)); render(); };
    const sh = sheet(el, { title: 'النباتات (صور حقيقية)', content: body, tall: true });
    body.querySelector('.pgrid').onclick = (e) => { const inf = e.target.closest('[data-info]'); if (inf) { e.stopPropagation(); plantInfo(plantDef(inf.dataset.info)); return; } const c = e.target.closest('[data-p]'); if (!c) return; sh.close(); onPick(plantDef(c.dataset.p)); };
    render();
  }
  const pickPlant = (cb, cat) => plantsSheet(cb, cat);
  function swatch(key, def) { const tx = def.tex; const img = tx && hasReal(tx) ? `textures/${tx}_color.jpg` : null; return `<button class="swatch" data-k="${key}"><span style="${img ? `background-image:url(${img})` : `background:${def.c || '#999'}`}"></span><b>${esc(def.n)}</b></button>`; }
  function surfSheet(onPick) {
    const keys = Object.keys(SURF).filter((k) => farm || !SURF[k].farm);
    const body = h(`<div><p class="note">اختر نوع الأرضية ثم اسحب بإصبعك على المخطط لرسمها.</p><div class="sgrid">${keys.map((k) => swatch(k, SURF[k])).join('')}</div></div>`);
    const sh = sheet(el, { title: 'الأرضيات', content: body });
    body.onclick = (e) => { const b = e.target.closest('[data-k]'); if (!b) return; sh.close(); onPick ? onPick(b.dataset.k) : startDraw('area', b.dataset.k); };
  }
  function lineSheet(onPick) {
    const keys = Object.keys(LINES).filter((k) => k !== 'edging' && (farm || !LINES[k].farm));
    const body = h(`<div><p class="note">اضغط على المخطط نقطة بعد نقطة لرسم السور أو الممر، ثم «إنهاء».</p><div class="sgrid">${keys.map((k) => swatch(k, Object.assign({ c: '#8a8a7a' }, LINES[k]))).join('')}</div></div>`);
    const sh = sheet(el, { title: 'أسوار وممرات', content: body });
    body.onclick = (e) => { const b = e.target.closest('[data-k]'); if (!b) return; sh.close(); onPick ? onPick(b.dataset.k) : startDraw('line', b.dataset.k); };
  }
  function objSheet() {
    const cats = farm ? ['farm', 'house', 'garden', 'furniture'] : ['house', 'garden', 'furniture', 'farm'];
    const body = h(`<div>${cats.map((c) => `<h4 class="ghead">${OBJ_CATS.find((x) => x.k === c).n}</h4><div class="ogrid">${Object.keys(OBJS).filter((k) => OBJS[k].cat === c).map((k) => `<button class="ocard" data-k="${k}"><img data-th="${k}" alt=""><b>${esc(OBJS[k].n)}</b></button>`).join('')}</div>`).join('')}</div>`);
    const sh = sheet(el, { title: farm ? 'منشآت وعناصر' : 'عناصر الحديقة', content: body, tall: true });
    body.querySelectorAll('img[data-th]').forEach((im) => objThumb(im.dataset.th).then((u) => { if (u) im.src = u; }));
    body.onclick = (e) => { const b = e.target.closest('[data-k]'); if (!b) return; sh.close(); addObj(b.dataset.k); };
  }
  function plantInfo(p) {
    if (!p) return;
    const c = p.credit;
    dialog({ title: p.ar, body: `<div class="pinfo-card"><div class="pinfo-img"><img src="${p.real ? p.img : thumbSrc(p)}" alt=""></div>
      <p class="sci">${esc(p.sci)}${p.fr ? ' · ' + esc(p.fr) : ''}</p>
      <div class="facts"><span>الارتفاع <b>${p.h} م</b></span><span>العرض <b>${p.w} م</b></span>${p.sun ? `<span>${SUN[p.sun]}</span>` : ''}${p.water ? `<span>${WATER[p.water]}</span>` : ''}</div>
      ${c ? `<p class="credit">الصورة: ${esc(c.author)} — ${esc(c.license)} (Wikimedia Commons)</p>` : '<p class="credit">صورة مؤقتة إلى حين توليد الصور الحقيقية.</p>'}</div>`, actions: [{ label: 'إغلاق', value: true, primary: true }] });
  }
  function rowDialog(it) {
    const body = h(`<div><div class="row2"><label class="fld"><span>العدد الإضافي</span><input id="rn" type="number" min="1" max="60" value="5" inputmode="numeric"></label><label class="fld"><span>المسافة بين المراكز (م)</span><input id="rs" type="number" step="0.1" min="0.2" value="${it.t === 'plant' ? Math.max(0.5, ((plantDef(it.key) || { w: 1 }).w * (it.s || 1)).toFixed(1)) : (OBJS[it.key].w * (it.s || 1) + 1).toFixed(1)}" inputmode="decimal"></label></div>
      <label class="fld"><span>الاتجاه</span><select id="rd"><option value="e">نحو الشرق (يمين المخطط)</option><option value="w">نحو الغرب</option><option value="s">نحو الجنوب (أسفل)</option><option value="n">نحو الشمال</option></select></label></div>`);
    dialog({ title: 'تكرار في صف', body, actions: [{ label: 'إلغاء', value: null }, { label: 'تطبيق', primary: true, value: (d) => ({ n: +d.querySelector('#rn').value, s: +d.querySelector('#rs').value, dir: d.querySelector('#rd').value }) }] }).then((r) => {
      if (!r || !(r.n > 0) || !(r.s > 0)) return; const v = { e: [1, 0], w: [-1, 0], s: [0, 1], n: [0, -1] }[r.dir];
      for (let i = 1; i <= Math.min(60, r.n); i++) { const c = JSON.parse(JSON.stringify(it)); c.id = uid('i'); c.x = +(it.x + v[0] * r.s * i).toFixed(2); c.z = +(it.z + v[1] * r.s * i).toFixed(2); if (c.t === 'plant') c.flip = Math.random() > 0.5; P.items.push(c); }
      commit(); toast('أُضيف ' + Math.min(60, r.n) + ' عنصراً');
    });
  }
  function typeDialog(it) { if (it.t === 'area') surfSheet((k) => { it.key = k; commit(); }); else lineSheet((k) => { it.key = k; delete it.h; commit(); }); }

  /* ---------- القائمة ---------- */
  async function exportImage() {
    toast('جارٍ تجهيز الصورة…');
    const R = S.R, cw = R.domElement.width, ch = R.domElement.height, W = 2000, H = Math.round((W * ch) / cw);
    const pr = R.getPixelRatio(); R.setPixelRatio(1); R.setSize(W, H, false); if (!S.plan) { S.persp.aspect = W / H; S.persp.updateProjectionMatrix(); }
    faceList.forEach((g) => g.userData.face(S.cam.getWorldPosition(new THREE.Vector3()), S.sun.position, S.plan));
    R.render(S.scene, S.cam);
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.drawImage(R.domElement, 0, 0, W, H);
    R.setPixelRatio(pr); S.resize();
    await watermark(x, W, H, P.name);
    const b = await canvasBlob(c, 'image/jpeg', 0.92); await shareFile(b, `${safe(P.name)}.jpg`, P.name);
  }
  const safe = (s) => String(s || 'تصميم').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 40) || 'تصميم';
  function menu() {
    const body = h(`<div class="mlist">
      <button data-m="img">${I.image}<span>حفظ صورة للتصميم</span></button>
      <button data-m="tour">${I.video}<span>جولة فيديو سينمائية</span></button>
      <button data-m="plot">${I.plan}<span>مقاس الأرض (${P.plot.w}×${P.plot.d} م)</span></button>
      <button data-m="sun">${I.sun}<span>وقت النهار والظلال</span></button>
      <button data-m="snap">${I.grid}<span>الالتصاق بالشبكة: ${snap ? 'مفعّل' : 'متوقف'}</span></button>
      <button data-m="rename">${I.brush}<span>إعادة تسمية المشروع</span></button>
      <button data-m="clear" class="danger">${I.trash}<span>حذف كل العناصر</span></button></div>`);
    const sh = sheet(el, { title: 'المزيد', content: body });
    body.onclick = async (e) => {
      const b = e.target.closest('[data-m]'); if (!b) return; const m = b.dataset.m; sh.close();
      if (m === 'img') exportImage();
      if (m === 'tour') tour();
      if (m === 'snap') { snap = !snap; toast(snap ? 'الالتصاق بالشبكة مفعّل' : 'الالتصاق متوقف'); }
      if (m === 'rename') rename();
      if (m === 'clear' && (await confirmDlg('حذف كل العناصر', 'سيتم حذف كل ما في التصميم. يمكنك التراجع بعد ذلك.', 'حذف', true))) { P.items = []; sel = null; commit(); }
      if (m === 'plot') { const bd = h(`<div class="row2"><label class="fld"><span>العرض (م)</span><input id="pw" type="number" value="${P.plot.w}" min="3" max="500" inputmode="decimal"></label><label class="fld"><span>العمق (م)</span><input id="pd" type="number" value="${P.plot.d}" min="3" max="500" inputmode="decimal"></label></div>`); const r = await dialog({ title: 'مقاس الأرض', body: bd, actions: [{ label: 'إلغاء', value: null }, { label: 'حفظ', primary: true, value: (d) => [+d.querySelector('#pw').value, +d.querySelector('#pd').value] }] }); if (r && r[0] >= 3 && r[1] >= 3) { P.plot = { w: r[0], d: r[1] }; S.setPlot(r[0], r[1]); if (S.plan) S.fitPlan(); drawHelpers(); scheduleSave(); } }
      if (m === 'sun') { const bd = h(`<div><input type="range" min="0" max="100" value="${Math.round((S.sunT || 0.42) * 100)}" style="width:100%"><div class="row-sp"><span>صباحاً</span><span>الظهر</span><span>مساءً</span></div></div>`); const rg = bd.querySelector('input'); rg.oninput = () => { S.sunT = rg.value / 100; S.setSun(S.sunT); }; await dialog({ title: 'وقت النهار', body: bd }); P.sun = S.sunT; scheduleSave(); }
    };
  }
  async function rename() { const n = await promptDlg('اسم المشروع', P.name, 'الاسم'); if (n) { P.name = n; $('.d3-title').textContent = n; scheduleSave(); } }
  function tour() { if (S.plan) setPlan(false); sel = null; updSel(); drawHelpers(); openTour({ S, P, faceList: () => faceList, root: el }); }
  let left = false;
  async function leave() {
    if (left) return; left = true; clearTimeout(saveT);
    try { const c = document.createElement('canvas'); c.width = 360; c.height = 240; S.R.render(S.scene, S.cam); c.getContext('2d').drawImage(S.R.domElement, 0, 0, 360, 240); P.thumb = c.toDataURL('image/jpeg', 0.72); } catch (e) { /* */ }
    await saveProject(P); try { S.dispose(); } catch (e) { /* */ }
  }
  const exit = () => go('home');

  /* ---------- الأزرار ---------- */
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
    if (a === 'back') exit();
    else if (a === 'rename') rename();
    else if (a === 'undo') { if (hi > 0) { hi--; restore(); } }
    else if (a === 'redo') { if (hi < hist.length - 1) { hi++; restore(); } }
    else if (a === 'v3d') setPlan(false);
    else if (a === 'vplan') setPlan(true);
    else if (a === 'menu') menu();
    else if (a === 'cam-iso') { S.view('iso'); setPlan(false); }
    else if (a === 'cam-top') { S.view('top'); setPlan(false); }
    else if (a === 'cam-eye') { S.view('eye', eyeSpot()); setPlan(false); }
    else if (a === 'tour') tour();
    else if (a === 'lib-plants') plantsSheet(addPlant);
    else if (a === 'lib-surf') surfSheet();
    else if (a === 'lib-line') lineSheet();
    else if (a === 'lib-obj') objSheet();
    else if (a === 'dundo') { if (draw && draw.pts.length) { draw.pts.pop(); preview(draw.pts, draw.kind === 'area'); updDraw(); } }
    else if (a === 'dshape') { draw.rect = !draw.rect; draw.pts = []; clearPreview(); updDraw(); }
    else if (a === 'ddone') finishDraw();
    else if (a === 'dcancel') endDraw();
  });
  window.addEventListener('beforeunload', () => saveProject(P));

  sync(); updUndo(); S.view('iso'); S.start();
  setTimeout(() => hint(P.items.length ? 'اسحب للتدوير · إصبعان للتكبير · اضغط على عنصر لتعديله' : 'ابدأ بإضافة أرضيات ونباتات من الشريط السفلي', 3500), 600);
  return { destroy() { if (left) return; left = true; clearTimeout(saveT); saveProject(P); try { S.dispose(); } catch (e) { /* */ } }, leave };
}
