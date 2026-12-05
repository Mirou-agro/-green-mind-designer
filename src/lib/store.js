// حفظ المشاريع على الجهاز (IndexedDB)
import { get, set, del, keys } from 'idb-keyval';
const K = (id) => 'proj:' + id;
export const uid = (p) => (p || 'p') + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export async function saveProject(p) { p.updated = Date.now(); await set(K(p.id), p); return p; }
export const loadProject = (id) => get(K(id));
export const deleteProject = (id) => del(K(id));
export async function listProjects() {
  const ks = (await keys()).filter((k) => String(k).startsWith('proj:'));
  const all = await Promise.all(ks.map((k) => get(k)));
  return all.filter(Boolean).map((p) => ({ id: p.id, name: p.name, kind: p.kind, updated: p.updated, thumb: p.thumb })).sort((a, b) => b.updated - a.updated);
}
