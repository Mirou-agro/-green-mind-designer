// جولة سينمائية بالفيديو: عنوان بالشعار، دوران حول الحديقة، نزول لمستوى النظر، خاتمة — مع تسجيل ومشاركة
import * as THREE from 'three';
import { h, I, toast } from '../lib/ui.js';
import { LOGO, logoReady, rr } from '../lib/brand.js';
import { shareFile } from '../lib/share.js';
import { plant as plantDef } from '../lib/catalog.js';

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fade = (t, a, b, c, d) => (t < a ? 0 : t < b ? (t - a) / (b - a) : t < c ? 1 : t < d ? 1 - (t - c) / (d - c) : 0);

export async function openTour({ S, P, faceList, root }) {
  await logoReady(); try { await document.fonts.load('800 30px Cairo'); } catch (e) { /* */ }
  const DUR = 26, W = 1280, H = 720;
  const ov = h(`<div class="tour"><div class="tour-top"><b>جولة فيديو</b><span class="st"></span><button class="icon-btn" data-t="x" aria-label="إغلاق">${I.close}</button></div>
    <div class="tour-stage"><canvas width="${W}" height="${H}"></canvas></div>
    <div class="tour-ctl"><button class="icon-btn" data-t="play"></button><input type="range" min="0" max="1000" value="0"><span class="tm">0:00</span><button class="btn pri" data-t="rec">${I.video}<span>تسجيل وحفظ الفيديو</span></button></div></div>`);
  root.appendChild(ov);
  const cv = ov.querySelector('canvas'), x = cv.getContext('2d'), R = S.R, cam = S.persp;
  const saved = { pos: cam.position.clone(), tgt: S.controls.target.clone(), pr: R.getPixelRatio(), aspect: cam.aspect };
  S.controls.enabled = false; S.paused = true;
  R.setPixelRatio(1); R.setSize(W, H, false); cam.aspect = W / H; cam.updateProjectionMatrix();
  const cx = P.plot.w / 2, cz = P.plot.d / 2, D = Math.max(P.plot.w, P.plot.d), ctr = new THREE.Vector3(cx, 0, cz);
  const nPlants = P.items.filter((i) => i.t === 'plant').length, species = new Set(P.items.filter((i) => i.t === 'plant').map((i) => i.key)).size;
  const camAt = (t) => {
    const p = new THREE.Vector3(), l = ctr.clone();
    if (t < 9) { const a = 0.9 + t * 0.16, r = D * (1.25 - t * 0.04), y = D * (0.75 - t * 0.04); p.set(cx + Math.sin(a) * r, y, cz + Math.cos(a) * r); }
    else if (t < 18) { const k = ease((t - 9) / 9), a = 0.9 + 9 * 0.16 + k * 1.4, r = D * (0.89 - k * 0.42), y = D * 0.39 * (1 - k) + 1.7 * k; p.set(cx + Math.sin(a) * r, y, cz + Math.cos(a) * r); l.y = 1.2 * k; }
    else { const k = ease(clamp((t - 18) / 6, 0, 1)), a = 0.9 + 9 * 0.16 + 1.4 + k * 0.6, r = D * (0.47 + k * 0.8), y = 1.7 + k * D * 0.7; p.set(cx + Math.sin(a) * r, y, cz + Math.cos(a) * r); }
    cam.position.copy(p); cam.lookAt(l);
  };
  const txt = (s, X, Y, size, w, c, al) => { x.font = `${w || 800} ${size}px Cairo, sans-serif`; x.fillStyle = c || '#fff'; x.textAlign = al || 'center'; x.fillText(s, X, Y); };
  const draw = (t) => {
    camAt(t); const cp = cam.position; faceList().forEach((g) => g.userData.face(cp, S.sun.position, false));
    R.render(S.scene, cam); x.drawImage(R.domElement, 0, 0, W, H); x.direction = 'rtl';
    const vg = x.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, H); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.3)'); x.fillStyle = vg; x.fillRect(0, 0, W, H);
    const lh = 110, lw = LOGO.naturalWidth ? (LOGO.naturalWidth / LOGO.naturalHeight) * lh : 0;
    const a1 = fade(t, -1, 0, 2.6, 3.8), a2 = fade(t, 0.3, 1, 3, 3.8), a3 = fade(t, 22.5, 23.6, 99, 100);
    if (a1 > 0) { x.fillStyle = `rgba(6,32,14,${0.72 * a1})`; x.fillRect(0, 0, W, H); }
    if (a2 > 0) { x.globalAlpha = a2; x.fillStyle = '#fff'; rr(x, W / 2 - lw / 2 - 14, 170, lw + 28, lh + 20, 18); x.fill(); if (lw) x.drawImage(LOGO, W / 2 - lw / 2, 180, lw, lh); txt(P.name, W / 2, 380, 52); txt('تصميم ثلاثي الأبعاد', W / 2, 420, 24, 700, '#cfe8cf'); x.globalAlpha = 1; }
    if (t > 4 && t < 22.5) { x.fillStyle = 'rgba(255,255,255,.92)'; rr(x, W - 96, 18, 78, 66, 12); x.fill(); if (lw) { const h2 = 56, w2 = (LOGO.naturalWidth / LOGO.naturalHeight) * h2; x.drawImage(LOGO, W - 57 - w2 / 2, 23, w2, h2); } }
    const capA = fade(t, 5, 5.6, 9, 9.6), capB = fade(t, 12, 12.6, 17, 17.6);
    [[capA, P.kind === 'farm' ? 'المزرعة كاملة' : 'الحديقة كاملة', `${P.plot.w} × ${P.plot.d} م · ${(P.plot.w * P.plot.d).toLocaleString('en-US')} م²`], [capB, 'النباتات المختارة', `${nPlants} نبتة من ${species} نوعاً بصورها الحقيقية`]].forEach((c) => {
      if (c[0] <= 0) return; x.globalAlpha = c[0]; x.font = '800 30px Cairo, sans-serif'; const w1 = x.measureText(c[1]).width; x.font = '700 19px Cairo, sans-serif'; const w2 = x.measureText(c[2]).width; const bw = Math.max(w1, w2) + 56, bx = W - bw - 36, by = H - 140;
      x.fillStyle = 'rgba(8,40,18,.82)'; rr(x, bx, by, bw, 100, 14); x.fill(); x.fillStyle = '#8BC21A'; x.fillRect(bx + bw - 8, by + 14, 5, 72); txt(c[1], bx + bw - 26, by + 46, 30, 800, '#fff', 'right'); txt(c[2], bx + bw - 26, by + 80, 19, 700, '#cfe8cf', 'right'); x.globalAlpha = 1;
    });
    if (a3 > 0) { x.fillStyle = `rgba(6,32,14,${0.8 * a3})`; x.fillRect(0, 0, W, H); x.globalAlpha = a3; x.fillStyle = '#fff'; rr(x, W / 2 - lw / 2 - 14, 150, lw + 28, lh + 20, 18); x.fill(); if (lw) x.drawImage(LOGO, W / 2 - lw / 2, 160, lw, lh); txt(P.name, W / 2, 360, 46); txt('Green Mind DZ — تصميم وتهيئة الحدائق', W / 2, 410, 24, 700, '#cfe8cf'); if (P.contact) txt(P.contact, W / 2, 460, 26, 800, '#fff'); x.globalAlpha = 1; }
  };
  let t = 0, playing = true, last = performance.now(), rec = null, chunks = [], alive = true, seeking = false;
  const ui = { play: ov.querySelector('[data-t=play]'), rg: ov.querySelector('input'), tm: ov.querySelector('.tm'), st: ov.querySelector('.st'), rec: ov.querySelector('[data-t=rec]') };
  const upd = () => { ui.play.innerHTML = playing ? I.pause : I.play; };
  const frame = (now) => {
    if (!alive) return;
    if (playing) { t += Math.min(rec ? 0.25 : 0.1, (now - last) / 1000); if (t >= DUR) { t = DUR; playing = false; upd(); if (rec && rec.state !== 'inactive') rec.stop(); } }
    last = now; draw(t); if (!seeking) ui.rg.value = String(Math.round((t / DUR) * 1000)); ui.tm.textContent = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
    requestAnimationFrame(frame);
  };
  const close = () => {
    alive = false; if (rec && rec.state !== 'inactive') { rec.onstop = null; rec.stop(); }
    ov.remove(); R.setPixelRatio(saved.pr); cam.position.copy(saved.pos); S.controls.target.copy(saved.tgt); S.controls.enabled = true; S.paused = false; S.resize(); S.dirty = true;
  };
  ov.addEventListener('click', (e) => {
    const b = e.target.closest('[data-t]'); if (!b) return; const a = b.dataset.t;
    if (a === 'x') close();
    if (a === 'play' && !rec) { if (t >= DUR) t = 0; playing = !playing; last = performance.now(); upd(); }
    if (a === 'rec' && !rec) {
      if (!window.MediaRecorder || !cv.captureStream) { toast('تسجيل الفيديو غير مدعوم على هذا الجهاز'); return; }
      const types = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
      const type = types.find((y) => { try { return MediaRecorder.isTypeSupported(y); } catch (er) { return false; } });
      if (!type) { toast('تسجيل الفيديو غير مدعوم على هذا الجهاز'); return; }
      rec = new MediaRecorder(cv.captureStream(30), { mimeType: type, videoBitsPerSecond: 8e6 }); chunks = [];
      rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) chunks.push(ev.data); };
      rec.onstop = async () => { const ty = rec.mimeType || type, blob = new Blob(chunks, { type: ty.split(';')[0] }); rec = null; ui.rec.disabled = false; ui.st.textContent = ''; ui.rg.disabled = false; if (blob.size) await shareFile(blob, `جولة ${String(P.name).replace(/[^\p{L}\p{N} _-]/gu, '')}.${ty.includes('mp4') ? 'mp4' : 'webm'}`, P.name); };
      t = 0; playing = true; last = performance.now(); upd(); rec.start(500); ui.rec.disabled = true; ui.rg.disabled = true; ui.st.textContent = 'جارٍ التسجيل… اترك الشاشة مفتوحة حتى النهاية';
    }
  });
  ui.rg.addEventListener('input', () => { if (rec) return; seeking = true; t = (ui.rg.value / 1000) * DUR; });
  ui.rg.addEventListener('change', () => (seeking = false));
  upd(); requestAnimationFrame(frame);
}
