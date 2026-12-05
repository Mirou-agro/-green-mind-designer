// حفظ ومشاركة الملفات: على أندرويد عبر نافذة المشاركة، وفي المتصفح كتنزيل
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { toast } from './ui.js';

const b64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });
export async function shareFile(blob, filename, title) {
  try {
    if (Capacitor.isNativePlatform()) {
      const data = await b64(blob);
      const w = await Filesystem.writeFile({ path: filename, data, directory: Directory.Cache });
      try { await Filesystem.writeFile({ path: 'GreenMind/' + filename, data, directory: Directory.Documents, recursive: true }); } catch (e) { /* اختياري */ }
      await Share.share({ title: title || filename, text: 'صُمّم بواسطة Green Mind DZ', files: [w.uri], dialogTitle: 'حفظ أو مشاركة' });
      return true;
    }
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000); toast('تم التنزيل: ' + filename); return true;
  } catch (e) {
    if (String(e && e.message).includes('cancel')) return false;
    toast('تعذّر الحفظ: ' + (e && e.message ? e.message : e)); return false;
  }
}
export const canvasBlob = (c, type, q) => new Promise((res) => c.toBlob(res, type || 'image/jpeg', q || 0.92));
