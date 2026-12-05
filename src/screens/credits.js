// حقوق الصور والقوام
import { h, esc, I } from '../lib/ui.js';
import { plants } from '../lib/catalog.js';
export async function Credits(root, { go }) {
  let tex = {}, hdri = null; try { tex = await (await fetch('textures/textures.json')).json(); } catch (e) { /* */ } try { hdri = await (await fetch('hdri/hdri.json')).json(); } catch (e) { /* */ }
  const L = plants().filter((p) => p.credit && !p.hide);
  const el = h(`<div class="page"><div class="page-top"><button class="icon-btn" data-a="back" aria-label="رجوع">${I.back}</button><h1>حقوق الصور</h1></div>
    <p class="note">صور النباتات من Wikimedia Commons بتراخيص حرّة (CC BY، CC BY-SA، CC0، ملك عام)، وقد أُزيلت خلفيتها آلياً. القوام من ambientCG والسماء من Poly Haven بترخيص CC0.</p>
    <div class="credits">${L.map((p) => `<div><b>${esc(p.ar)}</b><small>${esc(p.credit.author)} — ${esc(p.credit.license)}</small><a href="${esc(p.credit.url)}" target="_blank" rel="noopener">${esc(p.credit.title)}</a></div>`).join('') || '<p class="empty">ستظهر هنا مصادر الصور بعد توليدها.</p>'}</div>
    <h3>القوام</h3><div class="credits">${Object.keys(tex).map((k) => `<div><b>${esc(k)}</b><small>ambientCG — CC0</small><a href="${esc(tex[k].source)}" target="_blank" rel="noopener">${esc(tex[k].id)}</a></div>`).join('')}</div>
    ${hdri ? `<h3>السماء</h3><div class="credits"><div><b>${esc(hdri.id)}</b><small>Poly Haven — CC0</small><a href="${esc(hdri.source)}" target="_blank" rel="noopener">polyhaven.com</a></div></div>` : ''}</div>`);
  root.appendChild(el);
  el.querySelector('[data-a=back]').onclick = () => go('home');
  return {};
}
