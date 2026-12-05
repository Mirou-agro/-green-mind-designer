// موسوعة النباتات بصور حقيقية
import { h, esc, I, dialog } from '../lib/ui.js';
import { search, CATS, thumbSrc, plant as plantDef, SUN, WATER } from '../lib/catalog.js';

export function plantDialog(p) {
  const c = p.credit;
  return dialog({ title: p.ar, body: `<div class="pinfo-card"><div class="pinfo-img"><img src="${p.real ? p.img : thumbSrc(p)}" alt=""></div><p class="sci">${esc(p.sci)}${p.fr ? ' · ' + esc(p.fr) : ''}</p>
    <div class="facts"><span>الارتفاع <b>${p.h} م</b></span><span>العرض <b>${p.w} م</b></span>${p.sun ? `<span>${SUN[p.sun]}</span>` : ''}${p.water ? `<span>${WATER[p.water]}</span>` : ''}</div>
    ${c ? `<p class="credit">الصورة: ${esc(c.author)} — ${esc(c.license)} — Wikimedia Commons</p>` : '<p class="credit">صورة مؤقتة.</p>'}</div>`, actions: [{ label: 'إغلاق', value: true, primary: true }] });
}
export function Library(root, { go }) {
  let cat = 'all';
  const el = h(`<div class="page"><div class="page-top"><button class="icon-btn" data-a="back" aria-label="رجوع">${I.back}</button><h1>موسوعة النباتات</h1></div>
    <div class="searchbar">${I.search}<input type="search" placeholder="ابحث بالعربية أو الفرنسية أو الاسم العلمي"></div>
    <div class="chips">${CATS.filter((c) => c.k !== 'decor').map((c) => `<button class="chip ${c.k === cat ? 'on' : ''}" data-c="${c.k}">${c.n}</button>`).join('')}</div><div class="pgrid big"></div></div>`);
  root.appendChild(el);
  const render = () => { el.querySelector('.pgrid').innerHTML = search(el.querySelector('input').value, cat, 'garden').map((p) => `<button class="pcard" data-p="${p.id}"><span class="pimg"><img loading="lazy" src="${thumbSrc(p)}" alt=""></span><b>${esc(p.ar)}</b><small>${esc(p.sci)}</small></button>`).join(''); };
  el.querySelector('input').oninput = render;
  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-a=back]')) return go('home');
    const c = e.target.closest('[data-c]'); if (c) { cat = c.dataset.c; el.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === c)); render(); return; }
    const p = e.target.closest('[data-p]'); if (p) plantDialog(plantDef(p.dataset.p));
  });
  render(); return {};
}
