// قوالب جاهزة: حدائق منزلية ومزارع (الإحداثيات بالمتر، الشمال أعلى المخطط)
import { uid } from '../lib/store.js';
const P = (key, x, z, ex) => Object.assign({ id: uid('i'), t: 'plant', key, x, z, s: 1, flip: Math.random() > 0.5 }, ex || {});
const O = (key, x, z, ex) => Object.assign({ id: uid('i'), t: 'obj', key, x, z, r: 0, s: 1 }, ex || {});
const A = (key, x0, z0, x1, z1) => ({ id: uid('i'), t: 'area', key, pts: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]] });
const L = (key, pts, ex) => Object.assign({ id: uid('i'), t: 'line', key, pts }, ex || {});
const proj = (name, kind, w, d, items) => ({ id: uid('p'), name, kind, plot: { w, d }, items, sun: 0.42, updated: Date.now() });

export const TEMPLATES = [
  { k: 'villa', n: 'حديقة فيلا عصرية', s: '24×20 م · مسبح، تراس خشبي، برجولا، نخيل', kind: 'garden', f: () => {
    const I = [A('lawn', 1, 9.7, 23, 19.3), A('deck', 6, 9.7, 18, 12.6), A('pool', 7.5, 13.6, 14.5, 17.2), A('gravel', 0.4, 0.4, 5.6, 9.6), A('gravel', 18.4, 0.4, 23.6, 9.6)];
    I.push(O('villa', 12, 5.2));
    I.push(L('wall_plaster', [[0, 0], [0, 20], [20.2, 20]]), L('wall_plaster', [[21.8, 20], [24, 20], [24, 0]]));
    I.push(L('path_pavers', [[18.6, 11.2], [21, 14.5], [21, 20]]));
    I.push(O('pergola', 3.5, 12, { plant: 'wisteria' }), O('table_set', 3.5, 12));
    I.push(O('lounger', 16.6, 14.2, { r: 90 }), O('lounger', 16.6, 15.9, { r: 90 }), O('umbrella', 16.8, 17.6));
    I.push(O('lamp', 19.6, 12.6), O('lamp', 20, 17.2), O('pot', 6.4, 13.1), O('pot', 17.6, 13.1));
    I.push(P('washingtonia', 2.2, 18), P('washingtonia', 22.3, 11.3), P('olive', 4.2, 16.8), P('canary_palm', 11, 18.6, { s: 0.75 }));
    for (let x = 7.8; x <= 14.3; x += 0.9) I.push(P('lavender', x, 17.9));
    [1.4, 3.6, 5.8, 8].forEach((z) => I.push(P('cypress', 1.5, z, { s: 0.75 })));
    [1.4, 3.6, 5.8, 8].forEach((z) => I.push(P('cypress', 22.5, z, { s: 0.75 })));
    I.push(P('bougainvillea', 0.7, 14.2), P('bougainvillea', 23.3, 15.6), P('agapanthus', 6.3, 9.3), P('agapanthus', 17.7, 9.3), P('strelitzia', 19.4, 10.2), P('hibiscus', 13.4, 19.2), P('oleander', 8.6, 19.2));
    return proj('حديقة فيلا عصرية', 'garden', 24, 20, I);
  } },
  { k: 'med', n: 'حديقة متوسطية', s: '16×12 م · حصى، زيتون، نافورة، أصص فخارية', kind: 'garden', f: () => {
    const I = [A('gravel', 0.3, 7.6, 15.7, 11.7), A('lawn', 0.3, 0.3, 2.8, 7.5), A('lawn', 13.2, 0.3, 15.7, 7.5)];
    I.push(O('house', 8, 4));
    I.push(L('wall_stone', [[0, 7.5], [0, 12], [16, 12], [16, 7.5]], { h: 1.1 }), L('stepping', [[9.4, 7.9], [11, 9.6], [12.2, 11.8]]));
    I.push(O('fountain', 7, 9.8), O('bench', 13.7, 10.6), O('pot', 4.6, 8.3, { plant: 'geranium' }), O('pot', 11.6, 8.2, { plant: 'lemon', s: 1.4 }), O('rock', 1.6, 10.6));
    I.push(P('olive', 3.2, 9.8), P('cypress', 0.9, 1), P('cypress', 15.1, 1), P('cypress', 0.9, 4.2, { s: 0.8 }), P('cypress', 15.1, 4.2, { s: 0.8 }));
    [5.2, 6.1, 7.9, 8.8].forEach((x) => I.push(P('rosemary', x, 11.3)));
    I.push(P('lavender', 9.8, 11.2), P('lavender', 10.5, 11.4), P('agave', 14.6, 8.6), P('dwarf_palm', 1.6, 8.4), P('boxwood', 6, 8.1, { s: 0.8 }), P('oleander', 15.2, 11.2));
    return proj('حديقة متوسطية', 'garden', 16, 12, I);
  } },
  { k: 'patio', n: 'فناء صغير (حوش)', s: '9×7 م · بلاط فخاري، أصص، جهنمية، جلسة', kind: 'garden', f: () => {
    const I = [A('tiles', 0.2, 0.2, 8.8, 6.8), A('soil', 0.25, 0.25, 8.75, 0.95)];
    I.push(L('wall_plaster', [[0, 0], [9, 0], [9, 7], [5.4, 7]], { h: 2.4 }), L('wall_plaster', [[3.6, 7], [0, 7], [0, 0]], { h: 2.4 }));
    I.push(O('table_set', 4.5, 3.8), O('fountain', 7.6, 5.6, { s: 0.7 }), O('pot', 1.1, 6, { plant: 'lemon', s: 1.5 }), O('pot', 7.9, 1.8, { plant: 'geranium' }), O('pot', 1.1, 1.9, { plant: 'aloe' }), O('lamp', 3.4, 6.4, { s: 0.8 }));
    I.push(P('bougainvillea', 2, 0.6), P('jasmine', 6.6, 0.6), P('ivy', 4.3, 0.6), P('strelitzia', 8.3, 3.5), P('cycas', 0.9, 4));
    return proj('فناء صغير', 'garden', 9, 7, I);
  } },
  { k: 'front', n: 'حديقة أمامية', s: '14×9 م · عشب، ممر، أسيجة فوتينيا، ورود', kind: 'garden', f: () => {
    const I = [A('lawn', 0.3, 3.2, 13.7, 8.7), A('soil', 0.4, 7.4, 6, 8.6), A('soil', 8, 7.4, 13.6, 8.6)];
    I.push(O('house', 7, 1.6, { s: 0.9 }));
    I.push(L('path_pavers', [[7, 4.1], [7, 9]], { }), L('fence_metal', [[0, 9], [6.2, 9]]), L('fence_metal', [[7.8, 9], [14, 9]]));
    I.push(L('hedge', [[0.4, 3.4], [0.4, 7.2]]), L('hedge', [[13.6, 3.4], [13.6, 7.2]]));
    for (let x = 1; x <= 5.4; x += 0.9) I.push(P('rose', x, 8));
    for (let x = 8.6; x <= 13; x += 0.9) I.push(P('rose', x, 8));
    I.push(P('date_palm', 3.2, 5.3, { s: 0.7 }), P('magnolia', 11.3, 5.2, { s: 0.7 }), O('bollard', 6.4, 6), O('bollard', 7.6, 6), O('bench', 10.8, 3.9, { r: 180 }));
    return proj('حديقة أمامية', 'garden', 14, 9, I);
  } },
  { k: 'roses', n: 'مزرعة ورود', s: '70×45 م · بيوت نفقية، مصدات رياح، خزان', kind: 'farm', f: () => {
    const I = [A('field', 52, 29, 68, 37)];
    [10, 22, 34, 46].forEach((x) => I.push(O('tunnel', x, 21)));
    for (let x = 3; x <= 67; x += 4) I.push(P('cypress', x, 2.5, { s: 0.85 }));
    I.push(L('track', [[0, 41], [70, 41]]), L('track', [[50, 41], [50, 8]]), L('fence_metal', [[0, 0], [70, 0], [70, 45], [0, 45], [0, 0]], { h: 1.8 }));
    I.push(O('house', 60, 12), O('tank', 57, 24), O('well', 63, 24), O('barn', 60, 4.5 + 2, { s: 0.6 }), O('tractor', 54, 39, { r: 90 }));
    for (let x = 53; x <= 67; x += 1.2) for (let z = 30; z <= 36; z += 2) I.push(P('rose', x, z));
    return proj('مزرعة ورود', 'farm', 70, 45, I);
  } },
  { k: 'olives', n: 'بستان زيتون', s: '50×36 م · 30 شجرة زيتون، بئر، مخزن', kind: 'farm', f: () => {
    const I = [];
    for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) I.push(P('olive', 6 + i * 6.5, 5 + j * 6.2, { s: 0.85 + Math.random() * 0.2 }));
    I.push(L('track', [[0, 34], [50, 34]]), O('well', 45, 8), O('shed', 45, 15), O('tank', 45, 22, { s: 0.7 }));
    for (let z = 2; z <= 32; z += 3.5) I.push(P('cypress', 49, z, { s: 0.8 }));
    return proj('بستان زيتون', 'farm', 50, 36, I);
  } },
];
export const blank = (kind) => kind === 'farm' ? proj('مزرعة جديدة', 'farm', 60, 40, []) : proj('حديقة جديدة', 'garden', 16, 12, [A('lawn', 0, 0, 16, 12)]);
