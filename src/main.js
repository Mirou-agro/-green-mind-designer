// نقطة البداية والتنقل بين الشاشات (زر الرجوع في أندرويد مدعوم)
import '@fontsource/cairo/400.css';
import '@fontsource/cairo/600.css';
import '@fontsource/cairo/700.css';
import '@fontsource/cairo/800.css';
import './styles.css';
import { loadCatalog } from './lib/catalog.js';
import { Home } from './screens/home.js';
import { Library } from './screens/library.js';
import { Credits } from './screens/credits.js';

const app = document.getElementById('app');
let current = null, currentName = '';
const routes = {
  home: Home, library: Library, credits: Credits,
  garden: async (r, a) => (await import('./garden3d/designer.js')).Garden3D(r, a),
  photo: async (r, a) => (await import('./photo/photo.js')).PhotoDesigner(r, a),
};
async function show(name, params, push) {
  try { current && current.destroy && current.destroy(); } catch (e) { /* */ }
  app.innerHTML = ''; currentName = name;
  if (push) history.pushState({ name }, '', '#' + name);
  current = await routes[name](app, Object.assign({ go }, params || {}));
}
export function go(name, params) {
  if (name === 'home') { if (history.state && history.state.name && history.state.name !== 'home') { history.back(); return; } show('home', null, false); return; }
  show(name, params, true);
}
window.addEventListener('popstate', async () => {
  if (currentName === 'home') return;
  if (current && current.leave) { try { await current.leave(); } catch (e) { /* */ } }
  show('home', null, false);
});
(async () => {
  app.innerHTML = '<div class="splash"><img src="logo.png" alt=""><div class="bar"><i></i></div></div>';
  await loadCatalog();
  history.replaceState({ name: 'home' }, '', '#home');
  show('home', null, false);
})();
