// شعار Green Mind DZ على كل صورة أو فيديو يُصدَّر
const LOGO = new Image(); LOGO.src = 'logo.png';
export const logoReady = () => (LOGO.complete && LOGO.naturalWidth ? Promise.resolve(LOGO) : new Promise((r) => { LOGO.onload = () => r(LOGO); LOGO.onerror = () => r(null); }));
export function rr(x, X, Y, W, H, R) { x.beginPath(); x.moveTo(X + R, Y); x.arcTo(X + W, Y, X + W, Y + H, R); x.arcTo(X + W, Y + H, X, Y + H, R); x.arcTo(X, Y + H, X, Y, R); x.arcTo(X, Y, X + W, Y, R); x.closePath(); }
export async function watermark(x, W, H, title) {
  await logoReady(); const k = Math.max(1, W / 1300), lh = 70 * k, lw = LOGO.naturalWidth ? (LOGO.naturalWidth / LOGO.naturalHeight) * lh : 0;
  x.save(); x.direction = 'rtl'; x.font = `800 ${22 * k}px Cairo, sans-serif`; const tw = title ? Math.min(W * 0.45, x.measureText(title).width) : 0;
  const bw = lw + (title ? tw + 34 * k : 0) + 20 * k, bx = W - bw - 22 * k, by = H - lh - 34 * k;
  x.fillStyle = 'rgba(255,255,255,.94)'; rr(x, bx, by, bw, lh + 14 * k, 16 * k); x.fill();
  if (lw) x.drawImage(LOGO, bx + bw - lw - 10 * k, by + 7 * k, lw, lh);
  if (title) { x.fillStyle = '#0B4A1E'; x.textAlign = 'right'; x.textBaseline = 'middle'; x.fillText(title, bx + bw - lw - 24 * k, by + (lh + 14 * k) / 2, tw); }
  x.restore();
}
export { LOGO };
