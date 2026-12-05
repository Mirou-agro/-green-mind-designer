// التصميم على صورة الحديقة الحقيقية: صوّر الحديقة ثم ضع عليها نباتات حقيقية
import { h, esc, I, toast, sheet, dialog, promptDlg } from '../lib/ui.js';
import { plant as plantDef, search, CATS, thumbSrc, imageOf } from '../lib/catalog.js';
import { saveProject, uid } from '../lib/store.js';
import { shareFile, canvasBlob } from '../lib/share.js';
import { watermark } from '../lib/brand.js';

export async function PhotoDesigner(root, { project, go }) {
  const P = project; P.items = P.items || []; if (P.horizon == null) P.horizon = 0.42;
  const el = h(`<div class="ph">
    <div class="ph-top glass">
      <button class="icon-btn" data-a="back" aria-label="رجوع">${I.back}</button>
      <button class="d3-title" data-a="rename"></button>
      <button class="icon-btn" data-a="undo" aria-label="تراجع">${I.undo}</button>
      <button class="icon-btn" data-a="redo" aria-label="إعادة">${I.redo}</button>
      <button class="icon-btn" data-a="compare" aria-label="قبل وبعد" title="اضغط مطولاً: قبل/بعد">${I.compare}</button>
      <button class="icon-btn" data-a="share" aria-label="حفظ ومشاركة">${I.share}</button>
    </div>
    <div class="ph-stage"><canvas></canvas>
      <div class="ph-empty"><img src="logo.png" alt="" class="ph-logo"><h2>صوّر حديقة الزبون</h2><p>التقط صورة للحديقة أو الواجهة، ثم أضف عليها نباتات حقيقية واعرض النتيجة قبل التنفيذ.</p>
        <label class="btn pri lg">${I.camera}<span>التقاط صورة</span><input type="file" accept="image/*" capture="environment" hidden></label>
        <label class="btn lg">${I.image}<span>اختيار من المعرض</span><input type="file" accept="image/*" hidden></label></div>
      <div class="ph-horizon" hidden><span>خط الأفق — اسحبه إلى مستوى نظر الكاميرا</span></div>
    </div>
    <div class="ph-sel glass" hidden></div>
    <div class="ph-dock glass">
      <button data-a="add">${I.plant}<span>إضافة نبتة</span></button>
      <button data-a="persp">${I.layers}<span>منظور تلقائي</span></button>
      <button data-a="newphoto">${I.camera}<span>تغيير الصورة</span></button>
      <button data-a="share2">${I.share}<span>حفظ ومشاركة</span></button>
    </div>
  </div>`);
  root.appendChild(el);
  const $ = (s) => el.querySelector(s), cv = $('canvas'), ctx = cv.getContext('2d'), stage = $('.ph-stage');
  $('.d3-title').textContent = P.name;
  let photo = null, IR = { x: 0, y: 0, w: 1, h: 1 }, sel = null, persp = !!P.persp, compare = false, saveT = 0;
  const imgs = {};

  async function loadPhoto() {
    if (!P.photo) { $('.ph-empty').hidden = false; return; }
    const url = URL.createObjectURL(P.photo); photo = new Image(); photo.src = url; await photo.decode().catch(() => {});
    $('.ph-empty').hidden = true; layout(); render();
  }
  async function importFile(f) {
    if (!f) return;
    const im = new Image(); im.src = URL.createObjectURL(f); try { await im.decode(); } catch (e) { toast('تعذّر فتح الصورة'); return; }
    const k = Math.min(1, 2400 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    P.photo = await canvasBlob(c, 'image/jpeg', 0.9); await loadPhoto(); commit(); toast('أضف الآن نباتات من الزر «إضافة نبتة»');
  }
  el.querySelectorAll('input[type=file]').forEach((i) => (i.onchange = () => { importFile(i.files[0]); i.value = ''; }));

  /* ---------- الرسم ---------- */
  function layout() {
    const r = stage.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); cv.style.width = r.width + 'px'; cv.style.height = r.height + 'px';
    if (!photo) return; const s = Math.min(cv.width / photo.naturalWidth, cv.height / photo.naturalHeight);
    IR = { w: photo.naturalWidth * s, h: photo.naturalHeight * s }; IR.x = (cv.width - IR.w) / 2; IR.y = (cv.height - IR.h) / 2; IR.dpr = dpr;
    const hz = $('.ph-horizon'); hz.style.top = (IR.y + IR.h * P.horizon) / dpr + 'px';
  }
  new ResizeObserver(() => { layout(); render(); }).observe(stage);
  function img(key) { if (imgs[key]) return imgs[key]; imgs[key] = null; const p = plantDef(key); if (p) imageOf(p).then((im) => { imgs[key] = im; render(); }); return null; }
  const order = () => P.items.slice().sort((a, b) => a.y + (a.zo || 0) - (b.y + (b.zo || 0)));
  function geom(it, R) { const im = imgs[it.key]; const hpx = it.s * R.h, wpx = im ? (hpx * im.naturalWidth) / im.naturalHeight : hpx * 0.8; return { x: R.x + it.x * R.w, y: R.y + it.y * R.h, w: wpx, h: hpx }; }
  function drawItems(x, R, all) {
    order().forEach((it) => {
      const im = imgs[it.key] || img(it.key); if (!im) return; const g = geom(it, R);
      if (it.shadow !== false) { x.save(); x.translate(g.x, g.y); x.scale(1, 0.22); const r = g.w * 0.48, gr = x.createRadialGradient(0, 0, 0, 0, 0, r); gr.addColorStop(0, `rgba(0,0,0,${0.42 * (it.so || 1)})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.beginPath(); x.arc(0, 0, r, 0, Math.PI * 2); x.fill(); x.restore(); }
      x.save(); x.translate(g.x, g.y); x.rotate(((it.r || 0) * Math.PI) / 180); x.scale(it.flip ? -1 : 1, 1);
      if ((it.b || 1) !== 1 || (it.warm || 0) !== 0) x.filter = `brightness(${it.b || 1}) sepia(${Math.max(0, it.warm || 0)}) saturate(${1 + (it.warm || 0) * 0.5})`;
      x.drawImage(im, -g.w / 2, -g.h, g.w, g.h); x.restore();
      if (!all && it.id === sel) { x.save(); x.translate(g.x, g.y); x.rotate(((it.r || 0) * Math.PI) / 180); x.strokeStyle = '#9ccc65'; x.lineWidth = 2.5 * (R.dpr || 1); x.setLineDash([8, 6]); x.strokeRect(-g.w / 2, -g.h, g.w, g.h); x.restore(); }
    });
  }
  function render() {
    ctx.fillStyle = '#0d1a12'; ctx.fillRect(0, 0, cv.width, cv.height); if (!photo) return;
    ctx.drawImage(photo, IR.x, IR.y, IR.w, IR.h); if (compare) return;
    drawItems(ctx, IR, false);
  }

  /* ---------- اللمس ---------- */
  const ptr = new Map(); let G = null;
  const local = (e) => { const r = cv.getBoundingClientRect(), d = IR.dpr || 1; return [(e.clientX - r.left) * d, (e.clientY - r.top) * d]; };
  function hit(px, py) {
    const L = order().reverse();
    for (const it of L) { const g = geom(it, IR), a = (-(it.r || 0) * Math.PI) / 180, dx = px - g.x, dy = py - g.y, lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a); if (Math.abs(lx) < g.w / 2 && ly < 0 && ly > -g.h) return it; }
    return null;
  }
  cv.addEventListener('pointerdown', (e) => {
    if (!photo) return; cv.setPointerCapture(e.pointerId); ptr.set(e.pointerId, local(e));
    const it = sel && P.items.find((i) => i.id === sel);
    if (ptr.size === 2 && it) { const a = [...ptr.values()]; G = { type: 'pinch', d0: Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]), a0: Math.atan2(a[1][1] - a[0][1], a[1][0] - a[0][0]), s0: it.s, r0: it.r || 0, it }; return; }
    if (ptr.size > 1) return;
    const [px, py] = local(e), h2 = hit(px, py);
    if (h2) { sel = h2.id; G = { type: 'move', it: h2, sx: px, sy: py, x0: h2.x, y0: h2.y, s0: h2.s, moved: false }; updSel(); render(); }
    else G = { type: 'empty', sx: px, sy: py, moved: false };
  });
  cv.addEventListener('pointermove', (e) => {
    if (!ptr.has(e.pointerId) || !G) return; ptr.set(e.pointerId, local(e));
    if (G.type === 'pinch' && ptr.size >= 2) { const a = [...ptr.values()]; const d = Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]), an = Math.atan2(a[1][1] - a[0][1], a[1][0] - a[0][0]); G.it.s = Math.max(0.03, Math.min(1.6, (G.s0 * d) / G.d0)); G.it.r = Math.round((G.r0 + ((an - G.a0) * 180) / Math.PI) * 10) / 10; render(); return; }
    const [px, py] = local(e); if (!G.moved && Math.hypot(px - G.sx, py - G.sy) > 6) G.moved = true;
    if (G.type === 'move' && G.moved) {
      G.it.x = G.x0 + (px - G.sx) / IR.w; G.it.y = Math.max(0.02, Math.min(1.15, G.y0 + (py - G.sy) / IR.h));
      if (persp && G.y0 > P.horizon + 0.02 && G.it.y > P.horizon + 0.02) G.it.s = Math.max(0.02, G.s0 * ((G.it.y - P.horizon) / (G.y0 - P.horizon)));
      render();
    }
  });
  const end = (e) => { if (!ptr.delete(e.pointerId)) return; if (G && (G.type === 'move' && G.moved || G.type === 'pinch')) commit(); else if (G && G.type === 'empty' && !G.moved) { sel = null; updSel(); render(); } if (ptr.size === 0) G = null; };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  // خط الأفق
  const hz = $('.ph-horizon'); let hzDrag = false;
  hz.addEventListener('pointerdown', (e) => { hzDrag = true; hz.setPointerCapture(e.pointerId); });
  hz.addEventListener('pointermove', (e) => { if (!hzDrag) return; const r = cv.getBoundingClientRect(), d = IR.dpr || 1; P.horizon = Math.max(0.05, Math.min(0.95, ((e.clientY - r.top) * d - IR.y) / IR.h)); layout(); });
  hz.addEventListener('pointerup', () => { hzDrag = false; commit(); });

  /* ---------- شريط التحديد ---------- */
  function updSel() {
    const box = $('.ph-sel'), it = sel && P.items.find((i) => i.id === sel);
    if (!it) { box.hidden = true; return; }
    const p = plantDef(it.key), B = (a, ic, t, on) => `<button class="icon-btn ${on ? 'on' : ''}" data-s="${a}" title="${t}" aria-label="${t}">${ic}</button>`;
    box.innerHTML = `<span class="txt">${esc(p ? p.ar : '')}</span><div class="row">${B('flip', I.flip, 'قلب')}${B('shadow', I.shadow, 'ظل', it.shadow !== false)}${B('smaller', I.minus, 'تصغير')}${B('bigger', I.plus, 'تكبير')}${B('front', I.up, 'إلى الأمام')}${B('back', I.down, 'إلى الخلف')}${B('dup', I.copy, 'نسخ')}${B('del', I.trash, 'حذف')}</div>
      <div class="row sl"><label>إضاءة<input type="range" min="50" max="150" value="${Math.round((it.b || 1) * 100)}" data-r="b"></label><label>دفء<input type="range" min="0" max="60" value="${Math.round((it.warm || 0) * 100)}" data-r="warm"></label></div>`;
    box.hidden = false;
    box.querySelectorAll('input[data-r]').forEach((r) => { r.oninput = () => { it[r.dataset.r] = r.value / 100; render(); }; r.onchange = commit; });
  }
  $('.ph-sel').addEventListener('click', (e) => {
    const b = e.target.closest('[data-s]'); if (!b) return; const it = P.items.find((i) => i.id === sel); if (!it) return; const a = b.dataset.s;
    if (a === 'del') { P.items = P.items.filter((x) => x.id !== it.id); sel = null; }
    if (a === 'flip') it.flip = !it.flip;
    if (a === 'shadow') it.shadow = it.shadow === false;
    if (a === 'bigger') it.s = Math.min(1.6, it.s * 1.1);
    if (a === 'smaller') it.s = Math.max(0.02, it.s / 1.1);
    if (a === 'front') it.zo = (it.zo || 0) + 0.2;
    if (a === 'back') it.zo = (it.zo || 0) - 0.2;
    if (a === 'dup') { const c = JSON.parse(JSON.stringify(it)); c.id = uid('i'); c.x += 0.06; P.items.push(c); sel = c.id; }
    commit(); updSel(); render();
  });

  /* ---------- مكتبة ---------- */
  function addSheet() {
    let cat = 'all';
    const body = h(`<div><div class="searchbar">${I.search}<input type="search" placeholder="ابحث عن نبتة أو ديكور…"></div><div class="chips">${CATS.map((c) => `<button class="chip ${c.k === cat ? 'on' : ''}" data-c="${c.k}">${c.n}</button>`).join('')}</div><div class="pgrid"></div></div>`);
    const draw2 = () => { body.querySelector('.pgrid').innerHTML = search(body.querySelector('input').value, cat, 'photo').map((p) => `<button class="pcard" data-p="${p.id}"><span class="pimg"><img loading="lazy" src="${thumbSrc(p)}" alt=""></span><b>${esc(p.ar)}</b><small>${p.h} م${p.real ? '' : ' · مؤقتة'}</small></button>`).join(''); };
    body.querySelector('input').oninput = draw2;
    body.querySelector('.chips').onclick = (e) => { const c = e.target.closest('[data-c]'); if (!c) return; cat = c.dataset.c; body.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === c)); draw2(); };
    const sh = sheet(el, { title: 'نباتات حقيقية', content: body, tall: true });
    body.querySelector('.pgrid').onclick = (e) => { const c = e.target.closest('[data-p]'); if (!c) return; sh.close(); const p = plantDef(c.dataset.p); const it = { id: uid('i'), key: p.id, x: 0.5 + (Math.random() - 0.5) * 0.2, y: 0.86, s: Math.max(0.08, Math.min(0.6, p.h / 7)), r: 0, flip: Math.random() > 0.5, shadow: true }; P.items.push(it); sel = it.id; img(p.id); commit(); updSel(); render(); toast('اسحب النبتة · إصبعان للتكبير والتدوير'); };
    draw2();
  }

  /* ---------- حفظ ومشاركة ---------- */
  async function exportImg() {
    if (!photo) { toast('اختر صورة أولاً'); return; }
    toast('جارٍ تجهيز الصورة…');
    const W = photo.naturalWidth, H = photo.naturalHeight, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
    x.drawImage(photo, 0, 0); drawItems(x, { x: 0, y: 0, w: W, h: H, dpr: W / IR.w }, true); await watermark(x, W, H, P.name);
    const b = await canvasBlob(c, 'image/jpeg', 0.93); await shareFile(b, `${String(P.name).replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 40) || 'تصميم'}.jpg`, P.name);
  }

  /* ---------- السجل والحفظ ---------- */
  let hist = [JSON.stringify(P.items)], hi = 0;
  function commit() { const s = JSON.stringify(P.items); if (s !== hist[hi]) { hist = hist.slice(0, hi + 1); hist.push(s); hi = hist.length - 1; } updUndo(); clearTimeout(saveT); saveT = setTimeout(() => saveProject(P), 1000); }
  const updUndo = () => { $('[data-a=undo]').disabled = hi <= 0; $('[data-a=redo]').disabled = hi >= hist.length - 1; };
  let left = false;
  const exit = () => go('home');
  async function leave() {
    if (left) return; left = true; clearTimeout(saveT);
    if (photo) { const c = document.createElement('canvas'); c.width = 360; c.height = 240; const x = c.getContext('2d'); const s = Math.max(360 / photo.naturalWidth, 240 / photo.naturalHeight); const R = { w: photo.naturalWidth * s, h: photo.naturalHeight * s }; R.x = (360 - R.w) / 2; R.y = (240 - R.h) / 2; x.drawImage(photo, R.x, R.y, R.w, R.h); drawItems(x, R, true); P.thumb = c.toDataURL('image/jpeg', 0.7); }
    await saveProject(P);
  }
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
    if (a === 'back') exit();
    if (a === 'rename') { const n = await promptDlg('اسم المشروع', P.name, 'الاسم'); if (n) { P.name = n; $('.d3-title').textContent = n; commit(); } }
    if (a === 'undo' && hi > 0) { hi--; P.items = JSON.parse(hist[hi]); sel = null; updSel(); updUndo(); render(); }
    if (a === 'redo' && hi < hist.length - 1) { hi++; P.items = JSON.parse(hist[hi]); sel = null; updSel(); updUndo(); render(); }
    if (a === 'add') { if (!photo) { toast('اختر صورة الحديقة أولاً'); return; } addSheet(); }
    if (a === 'persp') { persp = !persp; P.persp = persp; $('.ph-horizon').hidden = !persp; b.classList.toggle('on', persp); toast(persp ? 'المنظور التلقائي: النبتة تكبر كلما اقتربت من أسفل الصورة' : 'المنظور التلقائي متوقف'); }
    if (a === 'newphoto') { const r = await dialog({ title: 'تغيير الصورة', body: '<p>تبقى النباتات في أماكنها.</p>', actions: [{ label: 'إلغاء', value: null }, { label: 'المعرض', value: 'g' }, { label: 'الكاميرا', value: 'c', primary: true }] }); if (r) el.querySelectorAll('input[type=file]')[r === 'c' ? 0 : 1].click(); }
    if (a === 'share' || a === 'share2') exportImg();
  });
  const cmp = $('[data-a=compare]');
  const cOn = () => { compare = true; render(); }, cOff = () => { compare = false; render(); };
  cmp.addEventListener('pointerdown', cOn); cmp.addEventListener('pointerup', cOff); cmp.addEventListener('pointerleave', cOff);
  if (persp) { $('.ph-horizon').hidden = false; el.querySelector('[data-a=persp]').classList.add('on'); }
  P.items.forEach((it) => img(it.key));
  updUndo(); await loadPhoto(); layout(); render();
  return { destroy() { if (left) return; left = true; clearTimeout(saveT); saveProject(P); }, leave };
}
