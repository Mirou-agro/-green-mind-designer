// الشاشة الرئيسية
import { h, esc, I, toast, dialog, promptDlg, confirmDlg } from '../lib/ui.js';
import { plants, plant as plantDef, thumbSrc, realCount } from '../lib/catalog.js';
import { listProjects, loadProject, deleteProject, saveProject, uid } from '../lib/store.js';
import { TEMPLATES, blank } from '../data/templates.js';

export async function Home(root, { go }) {
  const hero = ['washingtonia', 'olive', 'lavender', 'rose', 'bougainvillea', 'cypress', 'agave', 'lemon'].map(plantDef).filter(Boolean);
  const el = h(`<div class="home">
    <header class="hero">
      <div class="hero-top"><span class="logo-card"><img src="logo.png" alt="Green Mind DZ"></span><div><h1>Green Mind Designer</h1><p>تصميم الحدائق المنزلية والمزارع بنباتات حقيقية</p></div></div>
      <div class="collage">${hero.map((p, i) => `<img src="${thumbSrc(p)}" alt="" style="--i:${i}">`).join('')}</div>
    </header>
    <section class="modes">
      <button class="mode m1" data-new="garden"><span class="mi">${I.cube}</span><b>حديقة ثلاثية الأبعاد</b><small>صمّم الحديقة كاملة وتجوّل فيها مجسّمة</small></button>
      <button class="mode m2" data-new="photo"><span class="mi">${I.camera}</span><b>على صورة حقيقية</b><small>صوّر حديقة الزبون وضع عليها النباتات</small></button>
      <button class="mode m3" data-new="farm"><span class="mi">${I.farm}</span><b>مزرعة ثلاثية الأبعاد</b><small>بيوت بلاستيكية، بساتين، منشآت</small></button>
    </section>
    <section><div class="sec-h"><h2>قوالب جاهزة</h2><small>ابدأ من تصميم مكتمل وعدّله</small></div>
      <div class="hscroll">${TEMPLATES.map((t) => { const ps = [...new Set(t.f().items.filter((i) => i.t === 'plant').map((i) => i.key))].slice(0, 4).map(plantDef).filter(Boolean); return `<button class="tcard" data-tpl="${t.k}"><span class="tpics">${ps.map((p) => `<img src="${thumbSrc(p)}" alt="">`).join('')}</span><b>${esc(t.n)}</b><small>${esc(t.s)}</small><i class="tag">${t.kind === 'farm' ? 'مزرعة' : 'حديقة'}</i></button>`; }).join('')}</div></section>
    <section><div class="sec-h"><h2>مشاريعي</h2></div><div class="plist"></div></section>
    <section><button class="libcard" data-go="library"><span class="lpics">${['olive', 'tulip', 'strelitzia'].map(plantDef).filter(Boolean).map((p) => `<img src="${thumbSrc(p)}" alt="">`).join('')}</span><span><b>موسوعة النباتات</b><small>${plants().filter((p) => p.cat !== 'decor' && !p.hide).length} نبتة بصور حقيقية ومعلومات الزراعة</small></span>${I.back}</button></section>
    <footer><button class="link" data-go="credits">حقوق الصور والقوام</button><span>Green Mind DZ — الجزائر</span></footer>
  </div>`);
  root.appendChild(el);
  if (!realCount()) el.querySelector('.hero').insertAdjacentHTML('beforeend', '<p class="warn">تظهر الآن صور نباتات مؤقتة؛ الصور الحقيقية تُضاف تلقائياً في نسخة البناء على GitHub.</p>');

  async function renderProjects() {
    const L = await listProjects(), box = el.querySelector('.plist');
    if (!L.length) { box.innerHTML = '<div class="empty-card">لا توجد مشاريع بعد. اختر نوع التصميم أعلاه أو قالباً جاهزاً.</div>'; return; }
    const kn = { garden: 'حديقة 3D', farm: 'مزرعة 3D', photo: 'على صورة' };
    box.innerHTML = L.map((p) => `<div class="pcard2" data-id="${esc(p.id)}"><span class="pth" style="${p.thumb ? `background-image:url(${p.thumb})` : ''}">${p.thumb ? '' : I[p.kind === 'photo' ? 'image' : p.kind === 'farm' ? 'farm' : 'cube']}</span><span class="pmeta"><b>${esc(p.name)}</b><small>${kn[p.kind] || ''} · ${new Date(p.updated).toLocaleDateString('ar-DZ', { day: 'numeric', month: 'short' })}</small></span><button class="icon-btn" data-more="${esc(p.id)}" aria-label="خيارات">${I.more}</button></div>`).join('');
  }
  el.addEventListener('click', async (e) => {
    const more = e.target.closest('[data-more]');
    if (more) {
      e.stopPropagation(); const id = more.dataset.more, p = await loadProject(id);
      const r = await dialog({ title: p.name, body: '', actions: [{ label: 'حذف', value: 'del', danger: true }, { label: 'نسخة', value: 'dup' }, { label: 'إعادة تسمية', value: 'ren', primary: true }] });
      if (r === 'ren') { const n = await promptDlg('اسم المشروع', p.name, 'الاسم'); if (n) { p.name = n; await saveProject(p); } }
      if (r === 'dup') { const c = Object.assign({}, p, { id: uid('p'), name: p.name + ' (نسخة)' }); await saveProject(c); }
      if (r === 'del' && (await confirmDlg('حذف المشروع', 'لا يمكن استرجاعه بعد الحذف.', 'حذف', true))) await deleteProject(id);
      renderProjects(); return;
    }
    const card = e.target.closest('[data-id]'); if (card) { const p = await loadProject(card.dataset.id); if (p) go(p.kind === 'photo' ? 'photo' : 'garden', { project: p }); return; }
    const nw = e.target.closest('[data-new]');
    if (nw) { const k = nw.dataset.new; const p = k === 'photo' ? { id: uid('p'), name: 'تصميم على صورة', kind: 'photo', items: [], horizon: 0.42, updated: Date.now() } : blank(k); await saveProject(p); go(k === 'photo' ? 'photo' : 'garden', { project: p }); return; }
    const tp = e.target.closest('[data-tpl]'); if (tp) { const t = TEMPLATES.find((x) => x.k === tp.dataset.tpl); const p = t.f(); await saveProject(p); go('garden', { project: p }); return; }
    const g = e.target.closest('[data-go]'); if (g) go(g.dataset.go);
  });
  renderProjects();
  return {};
}
