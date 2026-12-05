// أدوات الواجهة: عناصر، إشعارات، نوافذ، لوحة سفلية، أيقونات
export const $ = (s, el) => (el || document).querySelector(s);
export const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
export const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function h(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
let tT = 0;
export function toast(msg, ms) { const el = document.getElementById('toast'); el.textContent = msg; el.classList.add('show'); clearTimeout(tT); tT = setTimeout(() => el.classList.remove('show'), ms || 2600); }

export function dialog({ title, body, actions }) {
  return new Promise((resolve) => {
    const d = h(`<div class="dlg-wrap"><div class="dlg" role="dialog" aria-modal="true"><h3>${esc(title || '')}</h3><div class="dlg-body"></div><div class="dlg-act"></div></div></div>`);
    if (typeof body === 'string') d.querySelector('.dlg-body').innerHTML = body; else if (body) d.querySelector('.dlg-body').appendChild(body);
    const close = (v) => { d.classList.remove('in'); setTimeout(() => d.remove(), 180); resolve(v); };
    (actions || [{ label: 'حسناً', value: true, primary: true }]).forEach((a) => {
      const b = h(`<button class="btn ${a.primary ? 'pri' : ''} ${a.danger ? 'danger' : ''}">${esc(a.label)}</button>`);
      b.onclick = () => close(typeof a.value === 'function' ? a.value(d) : a.value); d.querySelector('.dlg-act').appendChild(b);
    });
    d.addEventListener('click', (e) => { if (e.target === d) close(null); });
    document.body.appendChild(d); requestAnimationFrame(() => d.classList.add('in'));
  });
}
export const confirmDlg = (title, text, ok, danger) => dialog({ title, body: `<p>${esc(text)}</p>`, actions: [{ label: 'إلغاء', value: false }, { label: ok || 'تأكيد', value: true, primary: !danger, danger }] });
export async function promptDlg(title, value, label) {
  const body = h(`<label class="fld"><span>${esc(label || '')}</span><input value="${esc(value || '')}" maxlength="60"></label>`);
  setTimeout(() => body.querySelector('input').focus(), 200);
  return dialog({ title, body, actions: [{ label: 'إلغاء', value: null }, { label: 'حفظ', value: () => body.querySelector('input').value.trim(), primary: true }] });
}

/* لوحة سفلية قابلة للسحب */
export function sheet(parent, { title, content, onClose, tall }) {
  const s = h(`<div class="sheet ${tall ? 'tall' : ''}"><div class="sheet-grab"><i></i></div><div class="sheet-head"><b>${esc(title || '')}</b><button class="icon-btn" aria-label="إغلاق">${I.close}</button></div><div class="sheet-body"></div></div>`);
  if (typeof content === 'string') s.querySelector('.sheet-body').innerHTML = content; else if (content) s.querySelector('.sheet-body').appendChild(content);
  const close = () => { s.classList.remove('in'); setTimeout(() => s.remove(), 220); onClose && onClose(); };
  s.querySelector('.sheet-head button').onclick = close;
  let y0 = null; const g = s.querySelector('.sheet-grab');
  g.addEventListener('pointerdown', (e) => { y0 = e.clientY; g.setPointerCapture(e.pointerId); });
  g.addEventListener('pointermove', (e) => { if (y0 != null) s.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`; });
  g.addEventListener('pointerup', (e) => { if (y0 != null && e.clientY - y0 > 80) close(); else s.style.transform = ''; y0 = null; });
  parent.appendChild(s); requestAnimationFrame(() => s.classList.add('in'));
  return { el: s, body: s.querySelector('.sheet-body'), close };
}

const sv = (p) => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
export const I = {
  close: sv('<path d="M6 6l12 12M18 6L6 18"/>'), back: sv('<path d="M9 5l7 7-7 7"/>'), undo: sv('<path d="M14 7H7V3"/><path d="M7 7a8 8 0 1 1-1.5 9"/>'), redo: sv('<path d="M10 7h7V3"/><path d="M17 7a8 8 0 1 0 1.5 9"/>'),
  save: sv('<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v6h8V3M8 21v-7h8v7"/>'), more: sv('<circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/>'),
  plant: sv('<path d="M12 21v-9"/><path d="M12 12c0-4 3-7 8-7 0 5-3 8-8 7z"/><path d="M12 14c0-3-2-6-7-6 0 4 2 7 7 6z"/>'), ground: sv('<path d="M3 17l5-9 4 6 3-4 6 7z"/><path d="M3 21h18"/>'),
  chair: sv('<path d="M6 21v-8h12v8M6 13V4h12v9M4 13h16"/>'), fence: sv('<path d="M4 21V7l2-3 2 3v14M10 21V7l2-3 2 3v14M16 21V7l2-3 2 3v14M3 11h18M3 17h18"/>'), house: sv('<path d="M3 11l9-7 9 7"/><path d="M5 10v11h14V10"/><path d="M10 21v-6h4v6"/>'),
  rotate: sv('<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>'), plus: sv('<path d="M12 5v14M5 12h14"/>'), minus: sv('<path d="M5 12h14"/>'), copy: sv('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>'),
  trash: sv('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'), info: sv('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>'), flip: sv('<path d="M12 3v18M8 7l-5 5 5 5V7zM16 7l5 5-5 5V7z"/>'),
  camera: sv('<path d="M4 8h3l2-3h6l2 3h3v12H4z"/><circle cx="12" cy="13.5" r="3.5"/>'), image: sv('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 17l-5-5-9 8"/>'), cube: sv('<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>'),
  plan: sv('<rect x="3" y="3" width="18" height="18" rx="1"/><path d="M3 12h9V3M12 12v9"/>'), video: sv('<rect x="2.5" y="6" width="13" height="12" rx="2"/><path d="M15.5 10l6-3.5v11l-6-3.5z"/>'), share: sv('<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.6M8.2 13.2l7.6 4.6"/>'),
  sun: sv('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'), layers: sv('<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>'), up: sv('<path d="M12 19V5M6 11l6-6 6 6"/>'), down: sv('<path d="M12 5v14M6 13l6 6 6-6"/>'),
  shadow: sv('<ellipse cx="12" cy="18" rx="8" ry="2.5"/><path d="M12 15V5"/><circle cx="12" cy="5" r="2"/>'), compare: sv('<path d="M12 3v18"/><rect x="3" y="5" width="18" height="14" rx="2"/>'), check: sv('<path d="M5 12l5 5 9-10"/>'), search: sv('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>'),
  grid: sv('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'), farm: sv('<path d="M3 21V10l5-4 5 4v11"/><path d="M13 21h8V13l-4-3"/><path d="M6 21v-5h4v5"/>'), brush: sv('<path d="M14 4l6 6-9 9H5v-6z"/>'), line: sv('<path d="M4 19L20 5"/><circle cx="4" cy="19" r="2"/><circle cx="20" cy="5" r="2"/>'),
  play: '<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z" fill="currentColor" stroke="none"/></svg>', pause: '<svg viewBox="0 0 24 24"><path d="M7 5h3v14H7zM14 5h3v14h-3z" fill="currentColor" stroke="none"/></svg>', repeat: sv('<path d="M4 12a8 8 0 0 1 14-5l2 2M20 12a8 8 0 0 1-14 5l-2-2"/><path d="M20 4v5h-5M4 20v-5h5"/>'),
};
