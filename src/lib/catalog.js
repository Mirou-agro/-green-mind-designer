// كتالوج النباتات: البيانات الوصفية من plants.src.json + الصور الحقيقية المولّدة (plants/plants.json)
import SRC from '../../assets-pipeline/plants.src.json';

export const CATS = [
  { k: 'all', n: 'الكل' }, { k: 'tree', n: 'أشجار زينة' }, { k: 'fruit', n: 'أشجار مثمرة' }, { k: 'palm', n: 'نخيل' },
  { k: 'conifer', n: 'سرو وتويا' }, { k: 'shrub', n: 'شجيرات' }, { k: 'hedge', n: 'أسيجة' }, { k: 'flower', n: 'أزهار' },
  { k: 'bulb', n: 'بصليات' }, { k: 'climber', n: 'متسلقات' }, { k: 'succulent', n: 'صباريات' }, { k: 'grass', n: 'أعشاب زينة' },
  { k: 'veg', n: 'خضروات' }, { k: 'decor', n: 'ديكور' },
];
export const SUN = { full: 'شمس كاملة', half: 'نصف ظل', shade: 'ظل' };
export const WATER = { low: 'ري قليل', med: 'ري متوسط', high: 'ري كثير' };

let PLANTS = [], BY = {};
export const plants = () => PLANTS;
export const plant = (id) => BY[id];

export async function loadCatalog() {
  let gen = [];
  try { const r = await fetch('plants/plants.json', { cache: 'no-cache' }); if (r.ok) gen = await r.json(); } catch (e) { /* لا صور بعد */ }
  const G = {}; gen.forEach((g) => (G[g.id] = g));
  PLANTS = SRC.map((p) => {
    const g = G[p.id];
    return Object.assign({}, p, g ? { img: g.img, thumb: g.thumb, iw: g.iw, ih: g.ih, credit: g.credit, real: true } : { real: false });
  });
  BY = {}; PLANTS.forEach((p) => (BY[p.id] = p));
  return PLANTS;
}
export const realCount = () => PLANTS.filter((p) => p.real && !p.hide).length;

const norm = (s) => String(s || '').replace(/[ً-ٟـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase();
export function search(q, cat, use) {
  const n = norm(q);
  const list = PLANTS.filter((p) => !p.hide && (use === 'photo' || p.cat !== 'decor') && (cat === 'all' || !cat || p.cat === cat) && (!n || norm(p.ar).includes(n) || norm(p.fr).includes(n) || norm(p.sci).includes(n)));
  if (use === 'farm') list.sort((a, b) => (b.use.includes('farm') ? 1 : 0) - (a.use.includes('farm') ? 1 : 0));
  return list;
}

/* ---------- الصور: حقيقية أو بديل مرسوم مؤقتاً ---------- */
const IMG = {};
export function imageOf(p) {
  if (IMG[p.id]) return IMG[p.id];
  IMG[p.id] = new Promise((res) => {
    const done = (src, ph) => { const im = new Image(); im.decoding = 'async'; im.onload = () => { im._ph = ph; res(im); }; im.onerror = () => { if (!ph) done(placeholder(p), true); else res(im); }; im.src = src; };
    if (p.real && p.img) done(p.img, false); else done(placeholder(p), true);
  });
  return IMG[p.id];
}
export const thumbSrc = (p) => (p.real && p.thumb ? p.thumb : placeholder(p));

const PH = {};
function placeholder(p) {
  if (PH[p.id]) return PH[p.id];
  const W = 256, H = Math.round((256 * Math.max(0.5, p.h)) / Math.max(0.4, p.w)), h = Math.min(512, Math.max(160, H));
  const c = document.createElement('canvas'); c.width = W; c.height = h; const x = c.getContext('2d');
  let s = 0; for (const ch of p.id) s = (s * 31 + ch.charCodeAt(0)) >>> 0; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const green = ['#4f7f3a', '#5d9244', '#3f6b30', '#6fa052'];
  const blob = (cx, cy, r, col) => { x.fillStyle = col; x.beginPath(); for (let i = 0; i <= 18; i++) { const a = (i / 18) * Math.PI * 2, rr = r * (0.82 + rnd() * 0.3); x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } x.fill(); };
  const trunk = (w2, top) => { x.fillStyle = '#6b4f33'; x.fillRect(W / 2 - w2 / 2, top, w2, h - top); };
  if (p.cat === 'palm') { trunk(16, h * 0.25); for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; x.strokeStyle = green[i % 4]; x.lineWidth = 10; x.beginPath(); x.moveTo(W / 2, h * 0.25); x.quadraticCurveTo(W / 2 + Math.cos(a) * 70, h * 0.25 - 40 + Math.abs(Math.sin(a)) * 10, W / 2 + Math.cos(a) * 120, h * 0.25 + 40); x.stroke(); } }
  else if (p.cat === 'conifer') { trunk(12, h * 0.85); x.fillStyle = '#2f5a34'; x.beginPath(); x.moveTo(W / 2, 4); x.quadraticCurveTo(W / 2 + 70, h * 0.55, W / 2 + 30, h * 0.88); x.lineTo(W / 2 - 30, h * 0.88); x.quadraticCurveTo(W / 2 - 70, h * 0.55, W / 2, 4); x.fill(); }
  else if (['tree', 'fruit'].includes(p.cat)) { trunk(18, h * 0.45); for (let i = 0; i < 9; i++) blob(W / 2 + (rnd() - 0.5) * 120, h * 0.32 + (rnd() - 0.5) * h * 0.25, 46 + rnd() * 26, green[i % 4]); if (p.cat === 'fruit') for (let i = 0; i < 14; i++) { x.fillStyle = '#e8902b'; x.beginPath(); x.arc(W / 2 + (rnd() - 0.5) * 160, h * 0.3 + (rnd() - 0.5) * h * 0.3, 6, 0, 7); x.fill(); } }
  else if (p.cat === 'succulent') { for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI - Math.PI; x.fillStyle = green[i % 4]; x.beginPath(); x.moveTo(W / 2, h - 6); x.lineTo(W / 2 + Math.cos(a) * 120 - 8, h - 6 + Math.sin(a) * (h - 20)); x.lineTo(W / 2 + Math.cos(a) * 120 + 8, h - 6 + Math.sin(a) * (h - 20)); x.fill(); } }
  else if (p.cat === 'grass') { for (let i = 0; i < 60; i++) { x.strokeStyle = green[i % 4]; x.lineWidth = 3; const a = Math.PI + 0.3 + rnd() * (Math.PI - 0.6); x.beginPath(); x.moveTo(W / 2, h); x.lineTo(W / 2 + Math.cos(a) * 120, h + Math.sin(a) * (h - 10)); x.stroke(); } }
  else if (p.cat === 'decor') { x.fillStyle = '#b5653a'; x.beginPath(); x.moveTo(40, 30); x.lineTo(W - 40, 30); x.lineTo(W - 70, h - 4); x.lineTo(70, h - 4); x.fill(); }
  else { for (let i = 0; i < 7; i++) blob(W / 2 + (rnd() - 0.5) * 140, h * 0.55 + (rnd() - 0.5) * h * 0.4, 44 + rnd() * 22, green[i % 4]); const fl = { flower: '#e0457b', bulb: '#e23b3b', shrub: p.id === 'lavender' ? '#8e6bc1' : '#d6336c', climber: '#c2185b', veg: '#d7332a', hedge: null }[p.cat]; if (fl) for (let i = 0; i < 26; i++) { x.fillStyle = fl; x.beginPath(); x.arc(W / 2 + (rnd() - 0.5) * 170, h * 0.5 + (rnd() - 0.5) * h * 0.6, 6, 0, 7); x.fill(); } }
  return (PH[p.id] = c.toDataURL('image/png'));
}

/* لون متوسط للنبتة (لرموز المخطط العلوي) */
const AVG = {};
export async function avgColor(p) {
  if (AVG[p.id]) return AVG[p.id];
  const im = await imageOf(p), c = document.createElement('canvas'); c.width = c.height = 24;
  const x = c.getContext('2d'); x.drawImage(im, 0, 0, 24, 24); const d = x.getImageData(0, 0, 24, 24).data;
  let r = 0, g = 0, b = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
  return (AVG[p.id] = n ? [r / n, g / n, b / n].map(Math.round) : [80, 120, 60]);
}
