#!/usr/bin/env python3
"""Green Mind Designer — asset pipeline v3 (runs in GitHub Actions).

Real plant photos
  1. Collects ~40 freely licensed candidate photos per plant from Wikimedia Commons.
  2. A vision model (CLIP) ranks them: keeps photos that show the WHOLE plant and
     rejects fruit/flower close-ups, diagrams, buildings, insects, drawings…
  3. The best candidates get their background removed (rembg) and are ranked again
     (CLIP on the cut-out over white + mask quality). The best one is kept.
  4. A field "pick" in plants.src.json can force an exact Commons file.
Writes public/plants/<id>.webp, thumbs and plants.json (with full credits), plus
review/candidates/*.jpg sheets so a human can check and pin the right photo.

Textures: CC0 ambientCG materials chosen by query + target colour.  Sky: Poly Haven HDRI.
"""
import html, io, json, os, re, sys, time, zipfile, traceback
from pathlib import Path

import requests
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
PUB = ROOT / "public"; OUT_P = PUB / "plants"; OUT_T = PUB / "textures"; OUT_H = PUB / "hdri"
REVIEW = ROOT / "review"; CAND = REVIEW / "candidates"
for p in (OUT_P / "thumbs", OUT_T, OUT_H, REVIEW, CAND):
    p.mkdir(parents=True, exist_ok=True)

UA = {"User-Agent": "GreenMindDesigner/2.0 (https://github.com/Mirou-agro/-green-mind-designer) python-requests"}
API = "https://commons.wikimedia.org/w/api.php"
S = requests.Session(); S.headers.update(UA)
LOG = []

T0 = time.time()
def log(*a):
    s = f"[{int(time.time() - T0):>5}s] " + " ".join(str(x) for x in a); print(s, flush=True); LOG.append(s)

def get(url, **kw):
    for i in range(4):
        try:
            r = S.get(url, timeout=60, **kw)
            if r.status_code == 429:
                time.sleep(4 * (i + 1)); continue
            r.raise_for_status(); return r
        except Exception:
            if i == 3: raise
            time.sleep(2 * (i + 1))

OK_LIC = re.compile(r"^(cc0|cc-zero|public domain|pd|cc[- ]?by(-sa)?([- ]?\d(\.\d)?)?)", re.I)
NEG = re.compile(r"(herbari|drawing|illustra|\bmap\b|diagram|phylogen|tree of life|seeds?\b|macro|insect|\bbee\b|butterfly|logo|stamp|painting|plate|köhler|kohler|sketch|scan|section|market|food|dish|juice|sliced|museum|postcard|aerial|satellite|church|chapel|castle|cathedral|street|\bcity\b|town|village|wood ?cut|lithograph|engraving|\(PSF\)|clip ?art|icon|silhouette|vector|cartoon|emoji|coat of arms)", re.I)

def strip_html(s):
    return html.unescape(re.sub(r"<[^>]+>", "", s or "")).strip()[:120]

def thumb_at(url, w):
    return re.sub(r"/(\d+)px-", f"/{w}px-", url) if url and "/thumb/" in url else url

def commons_search(q, limit=20, width=360):
    params = {"action": "query", "format": "json", "formatversion": "2", "generator": "search",
              "gsrsearch": q + " filetype:bitmap", "gsrnamespace": "6", "gsrlimit": str(limit),
              "prop": "imageinfo", "iiprop": "url|size|mime|extmetadata", "iiurlwidth": str(width)}
    try:
        return get(API, params=params).json().get("query", {}).get("pages", [])
    except Exception as e:
        log("  search failed", q, e); return []

def commons_file(title, width=360):
    params = {"action": "query", "format": "json", "formatversion": "2", "titles": title, "prop": "imageinfo",
              "iiprop": "url|size|mime|extmetadata", "iiurlwidth": str(width)}
    try:
        return get(API, params=params).json().get("query", {}).get("pages", [])
    except Exception as e:
        log("  file lookup failed", title, e); return []

def to_cand(p, rank, qi, tier="habit"):
    if not p.get("imageinfo"): return None
    ii = p["imageinfo"][0]; em = ii.get("extmetadata", {})
    lic = (em.get("LicenseShortName", {}) or {}).get("value", "").strip()
    t = p.get("title", "")
    if ii.get("mime") not in ("image/jpeg", "image/png", "image/webp"): return None
    mw, mh = (380, 380) if ii.get("mime") == "image/png" else (700, 600)
    if ii.get("width", 0) < mw or ii.get("height", 0) < mh: return None
    if not OK_LIC.match(lic) or re.search(r"\b(nc|nd)\b", lic, re.I): return None
    if NEG.search(t): return None
    return {"title": t, "thumb": ii.get("thumburl") or ii.get("url"), "page": ii.get("descriptionurl"),
            "license": lic, "author": strip_html((em.get("Artist", {}) or {}).get("value", "")) or "Wikimedia Commons",
            "rank": rank + qi * 3, "tier": tier, "mime": ii.get("mime"), "w": ii.get("width", 0)}

CAND_KEYS = ("title", "thumb", "page", "license", "author", "w", "mime", "tier", "ovid")
def known_cand(pid, title):
    cj = CAND / "candidates.json"
    if not cj.exists(): return None
    for c in json.loads(cj.read_text("utf-8")).get(pid, []):
        if c.get("title") == title and c.get("thumb"):
            d = {k: c.get(k) for k in CAND_KEYS}; d.update({"rank": 0, "tier": "pick"}); return d
    return None

SMALL = ("flower", "bulb", "veg", "succulent", "grass")
def tier_queries(p):
    sci, en = p["sci"], p["en"]
    png = [f'"{sci}" filemime:image/png', f'{en} filemime:image/png']
    white = [f'{sci} "white background"', f'{en} "white background"', f'{en} isolated', f'{sci} isolated']
    if p["cat"] in SMALL or p["cat"] in ("shrub", "climber", "hedge"): white += [f'{en} pot', f'{sci} pot']
    if p["cat"] in ("tree", "fruit", "palm", "conifer"): white += [f'young {en}', f'{en} in a pot', f'{sci} sapling', f'{en} nursery']
    if p["cat"] == "decor": png, white = [f'{en} filemime:image/png'], [f'{en} isolated', f'{en} "white background"']
    return [("png", q) for q in png] + [("white", q) for q in white] + [("habit", q) for q in (p.get("q") or [sci])]

def gather(p, cap=60):
    seen, out = set(), []
    if p.get("pick"):
        picks = p["pick"] if isinstance(p["pick"], list) else [p["pick"]]
        for t in picks:
            t, _, meth = t.partition("|")
            if not t.startswith(("File:", "ov:")):
                c = known_cand(p["id"], t)
                if c: c.update({"pinned": True, "pmeth": meth or None}); out.append(c); seen.add(c["title"])
                else: log("   !! pinned candidate not found in candidates.json:", t[:70])
                continue
            if t.startswith("ov:"):
                c = ov_cand(ov_one(t), 0)
                if c: c.update({"pinned": True, "tier": "pick", "pmeth": meth or None}); out.append(c); seen.add(c["title"])
                continue
            for pg in commons_file(t):
                c = to_cand(pg, 0, 0, "pick")
                if c: c.update({"pinned": True, "pmeth": meth or None}); out.append(c); seen.add(c["title"])
        if out and not p.get("explore"):
            log(f"   pinned only: {[c['title'][:50] for c in out]}"); return out
    per = {"png": 0, "white": 0, "habit": 0}
    for qi, (tier, q) in enumerate(tier_queries(p)):
        if per[tier] >= {"png": 14, "white": 22, "habit": 30}[tier]: continue
        for pg in sorted(commons_search(q, limit=16), key=lambda x: x.get("index", 99)):
            if pg.get("title") in seen: continue
            c = to_cand(pg, pg.get("index", 20), 0, tier)
            if c: seen.add(c["title"]); out.append(c); per[tier] += 1
        time.sleep(0.25)
        if len(out) >= cap: break
    out = out[:cap]; per["ov"] = 0
    for q in p.get("ovq") or ov_queries(p):
        for i, r in enumerate(ov_search(q)):
            c = ov_cand(r, i)
            if c and c["title"] not in seen: seen.add(c["title"]); out.append(c); per["ov"] += 1
        time.sleep(1.5)
    if p.get("avoid"):
        rx = re.compile(p["avoid"], re.I); n0 = len(out)
        out = [c for c in out if c.get("pinned") or not rx.search(c["title"])]; log(f"   avoid filter removed {n0 - len(out)}")
    log(f"   candidates: {per} (+pick {sum(1 for c in out if c.get('pinned'))})")
    return out

# ---------------- Openverse (Flickr CC photos) ----------------
OV = "https://api.openverse.org/v1/images/"
OV_OK = True
def ov_lic(r):
    l = (r.get("license") or "").lower(); v = r.get("license_version") or ""
    return "CC0" if l == "cc0" else "Public domain" if l == "pdm" else f"CC {l.upper()} {v}".strip()
def ov_cand(r, rank):
    if not r or r.get("source") == "wikimedia" or (r.get("width") or 0) < 700 or (r.get("height") or 0) < 600: return None
    if (r.get("license") or "").lower() not in ("cc0", "pdm", "by", "by-sa"): return None
    t = strip_html(r.get("title") or "untitled")
    if NEG.search(t): return None
    return {"title": f"Openverse/{r.get('source', '?')}: {t}", "thumb": r.get("url"), "page": r.get("foreign_landing_url") or r.get("url"),
            "license": ov_lic(r), "author": strip_html(r.get("creator") or "") or r.get("source", "Flickr"), "rank": rank,
            "tier": "ov", "mime": "image/jpeg", "w": r.get("width") or 1024, "ovid": r.get("id")}
def ov_search(q, n=20):
    global OV_OK
    if not OV_OK: return []
    for i in range(3):
        try:
            r = S.get(OV, params={"q": q, "license": "cc0,pdm,by,by-sa", "category": "photograph", "page_size": n, "mature": "false"}, timeout=40)
            if r.status_code == 429:
                log("   openverse rate-limited", r.headers.get("Retry-After")); time.sleep(20 * (i + 1)); continue
            if r.status_code in (401, 403): log("   openverse refused", r.status_code); OV_OK = False; return []
            r.raise_for_status(); return r.json().get("results", [])
        except Exception as e:
            log("   openverse failed", q, e); time.sleep(3)
    return []
def ov_one(oid):
    try: return S.get(OV + oid.split(":", 1)[1] + "/", timeout=40).json()
    except Exception as e: log("   openverse pick failed", oid, e); return None
def ov_queries(p):
    en, b = p["en"], base_name(p)
    if p["cat"] == "decor": return [f"garden {en}"]
    if p["cat"] in ("tree", "fruit", "palm", "conifer"): return [en, f"young {en}"]
    return [en, f"{b} plant in a pot"]

# ---------------- CLIP ----------------
CLIP = None
def clip():
    global CLIP
    if CLIP is None:
        try:
            import torch, open_clip
            torch.set_num_threads(max(1, os.cpu_count() or 2))
            arch, tag = os.environ.get("CLIP_MODEL", "ViT-L-14:laion2b_s32b_b82k").split(":")
            m, _, pre = open_clip.create_model_and_transforms(arch, pretrained=tag)
            m.eval(); CLIP = (torch, m, pre, open_clip.get_tokenizer(arch)); log("[clip]", arch, tag)
            log("[clip] model ready")
        except Exception as e:
            log("[clip] unavailable:", e); CLIP = False
    return CLIP

NEG_PROMPTS = ["a close-up photo of a single flower", "a close-up photo of fruit", "a photo of fruits on a table",
               "a close-up photo of leaves", "a photo of seeds", "a diagram or chart", "a drawing or illustration",
               "a photo of a building", "a photo of an insect", "a photo of an animal", "a photo of a forest with many trees",
               "a botanical herbarium specimen", "a photo of a street", "a photo of food", "a photo of tree bark",
               "a photo of a person", "a cartoon or clip art", "a 3D computer render", "a photo of a garden with many different plants"]

import re as _re
def base_name(p):
    b = _re.sub(r"\b(tree|trees|plant|plants|bush|shrub|with (blue |purple )?flowers|clump of|conifer|cactus)\b", "", p["en"])
    return _re.sub(r"\s+", " ", b).strip() or p["en"]
def species_negs(p):
    b = base_name(p)
    return [f"a close-up photo of {b} flowers", f"a close-up photo of {b} fruit", f"a close-up photo of {b} leaves",
            f"a single {b} flower", f"a cut branch of {b}", f"a pile of {b} fruits", f"a bouquet of {b} in a vase"]
def pos_prompts(p, stage=1):
    en, cat, b = p["en"], p["cat"], base_name(p)
    if cat == "decor":
        return [f"a photo of a {en}", f"a {en} isolated on a white background"]
    if stage == 2:
        ps = [f"an entire {en} on a white background", f"a whole {en}, nothing cut off"]
        if cat in SMALL: ps += [f"{b} plants with stems and leaves", f"a potted {b} plant"]
        return ps
    ps = [f"a photo of an entire {en}, from the ground to the top", f"a single {en} standing alone in an open space"]
    if cat in ("tree", "fruit", "palm", "conifer"): ps += [f"a {en} isolated against the sky", f"a young {en} in a garden"]
    elif cat in SMALL: ps += [f"a potted {b} plant", f"a clump of {b} plants growing in a garden bed"]
    else: ps += [f"a {en} in a garden, whole plant visible", f"a potted {en}"]
    return ps

def clip_rank(images, pos, neg):
    C = clip()
    if not C: return [0.5] * len(images)
    torch, m, pre, tok = C
    with torch.no_grad():
        tf = m.encode_text(tok(pos + neg)); tf = tf / tf.norm(dim=-1, keepdim=True)
        out = []
        for i in range(0, len(images), 16):
            batch = torch.stack([pre(im.convert("RGB")) for im in images[i:i + 16]])
            f = m.encode_image(batch); f = f / f.norm(dim=-1, keepdim=True)
            pr = (100.0 * f @ tf.T).softmax(dim=-1)
            out += pr[:, :len(pos)].sum(dim=1).tolist()
    return out

# ---------------- rembg ----------------
_session = None
def cutout(img):
    global _session
    from rembg import remove, new_session
    if _session is None:
        for name in (os.environ.get("REMBG_MODEL", "isnet-general-use"), "u2net"):
            try:
                _session = new_session(name); log("[rembg] model", name); break
            except Exception as e:
                log("[rembg] cannot load", name, e)
    rgba = remove(img.convert("RGB"), session=_session, post_process_mask=True)
    rgba.putalpha(rgba.getchannel("A").point(lambda v: 0 if v < 24 else v))
    return rgba

# ---------------- CLIPSeg (text-guided mask: where is the plant?) ----------------
SEG = None
def seg_model():
    global SEG
    if SEG is None:
        try:
            import torch
            from transformers import CLIPSegProcessor, CLIPSegForImageSegmentation
            name = "CIDAS/clipseg-rd64-refined"
            SEG = (torch, CLIPSegProcessor.from_pretrained(name), CLIPSegForImageSegmentation.from_pretrained(name).eval())
            log("[clipseg] model ready")
        except Exception as e:
            log("[clipseg] unavailable:", e); SEG = False
    return SEG

def seg_prompts(p):
    if p["cat"] == "decor": return [f"a {p['en']}"]
    if p["cat"] in ("tree", "fruit", "palm", "conifer"): return [f"a {p['en']}", "a tree"]
    return [f"a {p['en']}", f"{base_name(p)} plant"]

def heatmap(img, prompts):
    M = seg_model()
    if not M: return None
    import numpy as np
    torch, proc, model = M
    rgb = img.convert("RGB")
    with torch.no_grad():
        inp = proc(text=prompts, images=[rgb] * len(prompts), padding=True, return_tensors="pt")
        lg = model(**inp).logits
    if lg.ndim == 2: lg = lg[None]
    h = torch.sigmoid(lg).mean(0).numpy()
    hm = Image.fromarray((h * 255).clip(0, 255).astype("uint8")).resize(rgb.size, Image.BILINEAR)
    return np.asarray(hm, dtype="float32") / 255.0

def _thr(H): return max(0.06, 0.45 * float(H.max()))

def seg_agree(rgba, H):
    """F1 between the cut-out alpha and the CLIPSeg 'plant' region (1 = the cut is exactly the plant)."""
    if H is None: return 0.5
    import numpy as np
    A = np.asarray(rgba.getchannel("A"), dtype="float32") / 255.0
    Hb = (H >= _thr(H)).astype("float32"); inter = (A * Hb).sum()
    prec = inter / (A.sum() + 1e-6); rec = inter / (Hb.sum() + 1e-6)
    return float(2 * prec * rec / (prec + rec + 1e-6))

def seg_box(H, size):
    import numpy as np
    from scipy import ndimage
    m = H >= _thr(H); lab, n = ndimage.label(m)
    if n == 0: return None
    sizes = ndimage.sum(m, lab, range(1, n + 1)); k = int(np.argmax(sizes)) + 1
    ys, xs = np.where(lab == k); w, h = size
    x0, x1, y0, y1 = int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())
    px, py = int(0.1 * (x1 - x0)) + 10, int(0.08 * (y1 - y0)) + 10
    box = (max(0, x0 - px), max(0, y0 - py), min(w, x1 + px), min(h, y1 + py))
    if (box[2] - box[0]) * (box[3] - box[1]) > 0.9 * w * h or (box[2] - box[0]) < 120 or (box[3] - box[1]) < 120: return None
    return box

def seg_gate(rgba, H):
    """Keep only the parts of the cut-out that lie inside (a generous margin around) the plant region."""
    if H is None or float(H.max()) < 0.12: return rgba
    import numpy as np
    from scipy import ndimage
    g = H >= _thr(H) * 0.6
    it = max(4, int(0.035 * max(rgba.size)))
    g = ndimage.binary_dilation(g, iterations=it)
    gate = Image.fromarray((g * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(it / 3))
    out = rgba.copy(); a = Image.fromarray((np.asarray(rgba.getchannel("A"), dtype="float32") * np.asarray(gate, dtype="float32") / 255.0).astype("uint8"))
    out.putalpha(a.point(lambda v: 0 if v < 24 else v)); return out

def alpha_cut(im):
    """A PNG that is already a cut-out (transparent background)."""
    if im.mode not in ("RGBA", "LA") and not (im.mode == "P" and "transparency" in im.info): return None
    rgba = im.convert("RGBA"); hist = rgba.getchannel("A").histogram(); n = float(sum(hist))
    clear, solid = sum(hist[:16]) / n, sum(hist[240:]) / n
    if 0.12 <= clear <= 0.93 and solid >= 0.05:
        rgba.putalpha(rgba.getchannel("A").point(lambda v: 0 if v < 16 else v)); return rgba
    return None

def colourfulness(rgba):
    import numpy as np
    sm = rgba.copy(); sm.thumbnail((160, 160)); a = np.asarray(sm.getchannel("A")) > 128
    if a.sum() < 50: return 0.0
    hsv = np.asarray(sm.convert("RGB").convert("HSV"), dtype="float32") / 255.0
    return float(hsv[..., 1][a].mean())

def flat(im):
    return on_white(im.convert("RGBA")) if im.mode in ("RGBA", "LA", "P") else im.convert("RGB")

def quality(rgba):
    w, h = rgba.size; a = rgba.getchannel("A")
    bbox = a.point(lambda v: 255 if v > 60 else 0).getbbox()
    if not bbox: return 0, None
    small = a.resize((200, max(1, int(200 * h / w)))); sw, sh = small.size; px = small.load()
    opaque = sum(1 for y in range(sh) for x in range(sw) if px[x, y] > 60); cover = opaque / (sw * sh)
    edge = lambda cs: sum(1 for (x, y) in cs if px[x, y] > 60) / max(1, len(cs))
    left = edge([(0, y) for y in range(sh)]); right = edge([(sw - 1, y) for y in range(sh)]); top = edge([(x, 0) for x in range(sw)])
    bx = [int(bbox[0] * sw / w), int(bbox[1] * sh / h), int(bbox[2] * sw / w), int(bbox[3] * sh / h)]
    fill = opaque / max(1, (bx[2] - bx[0]) * (bx[3] - bx[1]))
    s = 1.0
    if cover < 0.06: s -= 0.6
    elif cover < 0.12: s -= 0.25
    if cover > 0.85: s -= 0.5
    s -= min(0.6, (left + right) * 1.6 + top * 1.2)
    if fill < 0.2: s -= 0.3
    return max(0.0, s), bbox

def finish(rgba, bbox, max_h=760):
    w, h = rgba.size; m = int(0.01 * max(w, h))
    im = rgba.crop((max(0, bbox[0] - m), max(0, bbox[1] - m), min(w, bbox[2] + m), min(h, bbox[3] + 1)))
    if im.height > max_h: im = im.resize((max(1, int(im.width * max_h / im.height)), max_h), Image.LANCZOS)
    im.putalpha(im.getchannel("A").filter(ImageFilter.GaussianBlur(0.6)))
    return im

def on_white(rgba):
    bg = Image.new("RGB", rgba.size, (255, 255, 255)); bg.paste(rgba, (0, 0), rgba); return bg

def sheet(pid, rows):
    cell, cols = 210, 6; nr = (len(rows) + cols - 1) // cols
    im = Image.new("RGB", (cell * min(cols, max(1, len(rows))), nr * (cell + 46)), (238, 242, 234)); d = ImageDraw.Draw(im)
    for i, (cut, label) in enumerate(rows):
        c = cut.copy(); c.thumbnail((cell - 12, cell - 12)); x, y = (i % cols) * cell, (i // cols) * (cell + 46)
        im.paste(c, (x + (cell - c.width) // 2, y + cell - c.height - 4), c); d.text((x + 6, y + cell + 4), label[:34], fill=(20, 40, 20)); d.text((x + 6, y + cell + 22), f"#{i}", fill=(120, 30, 30))
    im.save(CAND / f"{pid}.jpg", quality=80)

def todo_ids(src, only):
    pj = OUT_P / "plants.json"; prev = {}
    if pj.exists():
        try: prev = {p["id"]: p for p in json.loads(pj.read_text("utf-8"))}
        except Exception: prev = {}
    ids = []
    for p in src:
        keep = p["id"] in prev and (OUT_P / f"{p['id']}.webp").exists()
        if only: (p["id"] in only) and ids.append(p["id"])
        elif not keep or p.get("refresh"): ids.append(p["id"])
    return ids, prev

def build_plants(only=None, shard=None):
    if not clip():
        log("!! CLIP unavailable — keeping existing plant photos (no regeneration)")
        pj0 = OUT_P / "plants.json"
        return json.loads(pj0.read_text("utf-8")) if pj0.exists() else []
    src = json.loads((ROOT / "assets-pipeline" / "plants.src.json").read_text("utf-8"))
    pj = OUT_P / "plants.json"
    todo, prev = todo_ids(src, only)
    if shard:
        i, n = shard; todo = todo[i::n]
    log(f"[plants] to process: {todo}")
    out, candlog = [], {}
    for p in src:
        pid = p["id"]; img_path = OUT_P / f"{pid}.webp"
        keep = pid in prev and img_path.exists()
        if pid not in todo:
            if keep: out.append(prev[pid])
            continue
        log(f"[plant] {pid} — {p['en']}")
        cands = gather(p)
        thumbs = []
        for c in cands:
            try:
                im = Image.open(io.BytesIO(get(c["thumb"]).content)); im.load(); thumbs.append((c, im))
            except Exception as e:
                log("   thumb failed", c["title"][:60], e)
        if not thumbs:
            log("   !! no candidates for", pid)
            if keep: out.append(prev[pid])
            continue
        negs = species_negs(p) + NEG_PROMPTS if p["cat"] != "decor" else NEG_PROMPTS
        sc = clip_rank([flat(t[1]) for t in thumbs], pos_prompts(p, 1), negs)
        for (c, _), s_ in zip(thumbs, sc):
            c["clip"] = s_ + (5 if c.get("pinned") else 0) - c["rank"] * 0.002
        allc = sorted([t[0] for t in thumbs], key=lambda c: -c["clip"])
        deep = 1 if p.get("deep") else 0
        ranked = [c for c in allc if c.get("pinned")] + [c for c in allc if not c.get("pinned")][:6 + 3 * deep]
        ranked += [c for c in allc if c["tier"] in ("png", "white") and c not in ranked and c["clip"] >= 0.35][:2 + deep]
        ranked += [c for c in allc if c["tier"] == "ov" and c not in ranked and c["clip"] >= 0.35][:3 + 3 * deep]
        rows, best, sheet_titles = [], None, []
        neg2 = negs + ["a blurry fragment", "an empty white image", "a cut-out of a landscape", "a cut-out of a chair or a lamp post"]
        for c in ranked:
            try:
                w = min(1280, c.get("w") or 1280)
                big = Image.open(io.BytesIO(get(thumb_at(c["thumb"], w)).content)); big.load()
                variants = []
                direct = alpha_cut(big)
                if direct is not None:
                    variants.append(("alpha", direct, None))
                else:
                    rgb = big.convert("RGB"); H = heatmap(rgb, seg_prompts(p))
                    raw = cutout(rgb); full = seg_gate(raw, H); g_full = seg_agree(full, H)
                    variants.append(("full", full, H))
                    import numpy as np
                    ma, mf = float(np.asarray(raw.getchannel("A")).sum()), float(np.asarray(full.getchannel("A")).sum())
                    if ma > 0 and mf < 0.5 * ma: variants.append(("raw", raw, H))
                    if H is not None and (g_full < 0.62 or c.get("pmeth") == "crop"):
                        box = seg_box(H, rgb.size)
                        if box:
                            crop = seg_gate(cutout(rgb.crop(box)), H[box[1]:box[3], box[0]:box[2]])
                            variants.append(("crop", crop, H[box[1]:box[3], box[0]:box[2]]))
                for meth, rgba, Hm in variants:
                    q, bbox = quality(rgba)
                    if not bbox: continue
                    if (bbox[3] - bbox[1]) < 360 and p["cat"] != "decor" and not c.get("pinned"):
                        log(f"   [{c['tier']}/{meth}] skipped: low resolution ({bbox[2] - bbox[0]}x{bbox[3] - bbox[1]}) {c['title'][:60]}"); continue
                    sat = colourfulness(rgba)
                    if p["cat"] != "decor" and sat < 0.12:
                        log(f"   [{c['tier']}/{meth}] skipped: grey or empty cut sat={sat:.2f} {c['title'][:60]}"); continue
                    g = seg_agree(rgba, Hm) if Hm is not None else (0.75 if meth == "alpha" else 0.5)
                    cut = finish(rgba, bbox)
                    c2 = clip_rank([on_white(cut)], pos_prompts(p, 2), neg2)[0]
                    bonus = {"alpha": 0.08, "png": 0.06, "white": 0.04}.get(meth if meth == "alpha" else c["tier"], 0)
                    total = 0.38 * c2 + 0.17 * min(1, c["clip"]) + 0.2 * q + 0.25 * g + bonus + (10 if c.get("pinned") else 0)
                    log(f"   [{c['tier']}/{meth}] clip={c['clip']:.2f} cut={c2:.2f} q={q:.2f} seg={g:.2f} total={total:.2f} {c['title'][:64]}")
                    rows.append((cut, f"{total:.2f} {meth} {c['title'][5:26]}")); sheet_titles.append(f"{meth} | {c['title']}")
                    if total > c.get("total", -1): c.update({"q": q, "clip2": c2, "seg": g, "total": total, "meth": meth})
                    ok = (c.get("pinned") and (not c.get("pmeth") or c["pmeth"] == meth)) or (not c.get("pinned") and q >= 0.3 and c2 >= 0.5 and g >= 0.3)
                    if ok and (best is None or total > best[0]): best = (total, cut, c)
            except Exception as e:
                log("   cand failed", c["title"][:60], e)
        candlog[pid] = [{**{k: c.get(k) for k in CAND_KEYS}, "meth": c.get("meth"), "clip": round(c.get("clip", 0), 3), "cut": round(c.get("clip2", 0), 3), "q": round(c.get("q", 0), 2), "seg": round(c.get("seg", 0), 2), "total": round(c.get("total", 0), 3)} for c in ranked] + [{"sheet": sheet_titles}]
        if rows: sheet(pid, rows)
        if not best:
            log("   !! no usable photo for", pid)
            if keep: out.append(prev[pid])
            continue
        _, im, c = best
        im.save(img_path, "WEBP", quality=84, method=6)
        th = im.copy(); th.thumbnail((200, 200), Image.LANCZOS); th.save(OUT_P / "thumbs" / f"{pid}.webp", "WEBP", quality=80)
        rec = {k: p[k] for k in ("id", "ar", "fr", "sci", "cat", "h", "w", "sun", "water", "use")}
        rec.update({"img": f"plants/{pid}.webp", "thumb": f"plants/thumbs/{pid}.webp", "iw": im.width, "ih": im.height,
                    "credit": {"title": c["title"], "author": c["author"], "license": c["license"], "url": c["page"]}})
        out.append(rec)
        log(f"   -> {c['title']} ({c['license']}, {c['author']})")
    if shard:
        part = [r for r in out if r["id"] in todo]
        (REVIEW / f"plants.part-{shard[0]}.json").write_text(json.dumps({"done": part, "todo": todo, "cand": candlog}, ensure_ascii=False), "utf-8")
        return out
    pj.write_text(json.dumps(out, ensure_ascii=False, indent=1), "utf-8")
    old = {}
    cj = CAND / "candidates.json"
    if cj.exists():
        try: old = json.loads(cj.read_text("utf-8"))
        except Exception: old = {}
    old.update(candlog); cj.write_text(json.dumps(old, ensure_ascii=False, indent=1), "utf-8")
    return out

def contact_sheet(plants):
    cell, cols = 220, 8; rows = (len(plants) + cols - 1) // cols
    sh = Image.new("RGB", (cols * cell, rows * (cell + 30)), (236, 240, 232)); d = ImageDraw.Draw(sh)
    for i, p in enumerate(plants):
        try: im = Image.open(OUT_P / f"{p['id']}.webp").convert("RGBA")
        except Exception: continue
        im.thumbnail((cell - 16, cell - 16)); x, y = (i % cols) * cell, (i // cols) * (cell + 30)
        sh.paste(im, (x + (cell - im.width) // 2, y + cell - im.height - 6), im); d.text((x + 6, y + cell + 4), p["id"], fill=(20, 40, 20))
    sh.save(REVIEW / "plants-sheet.jpg", quality=82)

def merge_parts():
    src = json.loads((ROOT / "assets-pipeline" / "plants.src.json").read_text("utf-8"))
    pj = OUT_P / "plants.json"; prev = {}
    if pj.exists():
        try: prev = {p["id"]: p for p in json.loads(pj.read_text("utf-8"))}
        except Exception: prev = {}
    done, cand = {}, {}
    for f in sorted(REVIEW.glob("plants.part-*.json")):
        d = json.loads(f.read_text("utf-8"))
        for r in d["done"]: done[r["id"]] = r
        cand.update(d.get("cand", {})); f.unlink()
    out = []
    for p in src:
        r = done.get(p["id"]) or prev.get(p["id"])
        if r and (OUT_P / f"{p['id']}.webp").exists():
            for k in ("ar", "fr", "sci", "cat", "h", "w", "sun", "water", "use"): r[k] = p[k]
            out.append(r)
        else: log("   !! missing photo for", p["id"])
    pj.write_text(json.dumps(out, ensure_ascii=False, indent=1), "utf-8")
    cj = CAND / "candidates.json"; old = {}
    if cj.exists():
        try: old = json.loads(cj.read_text("utf-8"))
        except Exception: old = {}
    old.update(cand); cj.write_text(json.dumps(old, ensure_ascii=False, indent=1), "utf-8")
    log(f"[merge] {len(done)} new/updated, {len(out)}/{len(src)} plants with photos")
    return out

# ---------------- textures (ambientCG, CC0) ----------------
# key, preferred ids, search queries, target colour (None = keep first), forbid opacity map
PREFIX = {"stone": ("Rock", "Rocks", "PavingStones", "Bricks", "Cobblestone", "Stone"), "hedge": ("Moss", "Leaves", "Foliage", "Hedge", "Ivy", "Grass"), "deck": ("Planks", "WoodFloor", "WoodSiding")}
TEX = [
    ("grass", ["Grass004"], ["grass"], None, True),
    ("gravel", ["Gravel022"], ["gravel"], None, True),
    ("pavers", ["PavingStones070"], ["paving stones"], None, True),
    ("tiles", [], ["terracotta tiles", "tiles", "floor tiles"], (178, 98, 62), True),
    ("soil", [], ["soil", "ground dirt", "ground"], (92, 66, 48), True),
    ("mulch", [], ["bark mulch", "wood chips", "forest ground"], (88, 60, 38), True),
    ("deck", [], ["planks", "wood planks", "wood siding"], (150, 108, 72), True),
    ("wood", ["Wood049"], ["wood"], None, True),
    ("bricks", ["Bricks090"], ["bricks"], None, True),
    ("stone", [], ["stone wall", "rocks", "cobblestone", "rock"], (170, 160, 146), True),
    ("plaster", ["Plaster003"], ["plaster"], None, True),
    ("roof", ["RoofingTiles006"], ["roofing tiles"], None, True),
    ("concrete", ["Concrete034"], ["concrete"], None, True),
    ("sand", ["Ground054"], ["sand"], None, True),
    ("hedge", [], ["moss", "hedge", "leaves", "ivy", "grass"], (58, 92, 44), True),
    ("metal", ["Metal032"], ["corrugated metal"], None, True),
    ("fabric", [], ["fabric", "canvas fabric", "linen"], (226, 218, 200), True),
]
def acg_search(q):
    try:
        js = get("https://ambientcg.com/api/v2/full_json", params={"type": "Material", "q": q, "sort": "Popular", "limit": 12, "include": "imageData,downloadData"}).json()
        return js.get("foundAssets", [])
    except Exception as e:
        log("  acg search failed", q, e); return []
def preview_url(a):
    for k, v in (a.get("previewImage") or {}).items():
        if "128" in k or "256" in k: return v
    for k, v in (a.get("previewImage") or {}).items(): return v
    return None
def mean_rgb(img):
    s = img.convert("RGB").resize((16, 16)); px = list(s.getdata()); n = len(px)
    return tuple(sum(c[i] for c in px) / n for i in range(3))
def dist(a, b): return sum((a[i] - b[i]) ** 2 for i in range(3)) ** 0.5
def acg_zip(aid):
    r = get(f"https://ambientcg.com/get?file={aid}_1K-JPG.zip")
    if r.content[:2] != b"PK": raise RuntimeError("not a zip")
    return zipfile.ZipFile(io.BytesIO(r.content))
def save_tex(key, aid, z, forbid_alpha):
    names = z.namelist()
    pick = lambda suf: next((n for s in suf for n in names if n.lower().endswith(s)), None)
    col = pick(["_color.jpg", "_basecolor.jpg", "_diffuse.jpg"])
    if not col: raise RuntimeError("no color map")
    op = pick(["_opacity.jpg"])
    if op and forbid_alpha: raise RuntimeError("has opacity map")
    Image.open(z.open(col)).convert("RGB").resize((1024, 1024)).save(OUT_T / f"{key}_color.jpg", quality=86)
    nor = pick(["_normalgl.jpg", "_normal.jpg"]); rou = pick(["_roughness.jpg"])
    if nor: Image.open(z.open(nor)).convert("RGB").resize((1024, 1024)).save(OUT_T / f"{key}_normal.jpg", quality=85)
    if rou: Image.open(z.open(rou)).convert("L").resize((512, 512)).save(OUT_T / f"{key}_rough.jpg", quality=85)
    for suf in ("normal", "rough", "alpha"):
        f = OUT_T / f"{key}_{suf}.jpg"
        if suf == "normal" and not nor and f.exists(): f.unlink()
        if suf == "rough" and not rou and f.exists(): f.unlink()
        if suf == "alpha" and f.exists(): f.unlink()
    return {"id": aid, "normal": bool(nor), "rough": bool(rou), "alpha": False, "source": f"https://ambientcg.com/view?id={aid}", "license": "CC0"}

def build_textures(force=False):
    rec = {}
    tj = OUT_T / "textures.json"
    if tj.exists() and not force:
        try: rec = json.loads(tj.read_text("utf-8"))
        except Exception: rec = {}
    for key, ids, qs, target, forbid in TEX:
        if key in rec and (OUT_T / f"{key}_color.jpg").exists() and not force: continue
        cands = [(aid, None) for aid in ids]
        pre = PREFIX.get(key)
        for q in qs:
            for a in acg_search(q):
                aid = a.get("assetId")
                if not aid or aid in [c[0] for c in cands]: continue
                if pre and not aid.startswith(pre): continue
                cands.append((aid, preview_url(a)))
        if target:
            scored = []
            for aid, pv in cands[:30]:
                try:
                    if pv: scored.append((dist(mean_rgb(Image.open(io.BytesIO(get(pv).content))), target), aid))
                except Exception: pass
            if scored: cands = [(aid, None) for _, aid in sorted(scored)] + cands
        done = set()
        for aid, _ in cands:
            if aid in done: continue
            done.add(aid)
            try:
                rec[key] = save_tex(key, aid, acg_zip(aid), forbid); log(f"[texture] {key} <- {aid}"); break
            except Exception as e:
                log(f"  texture {key} {aid} skipped: {e}")
            if len(done) > 8: break
    tj.write_text(json.dumps(rec, indent=1), "utf-8"); return rec

def build_hdri():
    dst = OUT_H / "sky.hdr"
    if dst.exists(): return
    for name in ["kloofendal_48d_partly_cloudy_puresky", "kloppenheim_06_puresky", "qwantani_puresky"]:
        try:
            js = get(f"https://api.polyhaven.com/files/{name}").json(); dst.write_bytes(get(js["hdri"]["2k"]["hdr"]["url"]).content)
            (OUT_H / "hdri.json").write_text(json.dumps({"id": name, "source": f"https://polyhaven.com/a/{name}", "license": "CC0"}), "utf-8")
            log("[hdri]", name); return
        except Exception as e:
            log("  hdri failed", name, e)

def texture_sheet(rec):
    keys = list(rec.keys())
    if not keys: return
    sh = Image.new("RGB", (6 * 200, ((len(keys) + 5) // 6) * 224), (240, 240, 240)); d = ImageDraw.Draw(sh)
    for i, k in enumerate(keys):
        try:
            im = Image.open(OUT_T / f"{k}_color.jpg").resize((190, 190)); x, y = (i % 6) * 200, (i // 6) * 224
            sh.paste(im, (x + 5, y + 5)); d.text((x + 8, y + 200), f"{k} ({rec[k]['id']})", fill=(0, 0, 0))
        except Exception: pass
    sh.save(REVIEW / "textures-sheet.jpg", quality=80)

if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "all"
    only = [x.strip() for x in os.environ.get("ONLY_PLANTS", "").split(",") if x.strip()]
    retex = [x.strip() for x in os.environ.get("RETEX", "").split(",") if x.strip()]
    logname = "assets-log.txt"
    try:
        if mode == "list":
            src = json.loads((ROOT / "assets-pipeline" / "plants.src.json").read_text("utf-8"))
            print(json.dumps(todo_ids(src, only or None)[0])); sys.exit(0)
        if mode == "plants":
            i, n = (int(x) for x in os.environ.get("SHARD", "0/1").split("/"))
            logname = f"assets-log-{i}.txt"
            build_plants(only or None, (i, n))
        else:
            build_hdri()
            if retex:
                tj = OUT_T / "textures.json"; rec = json.loads(tj.read_text("utf-8")) if tj.exists() else {}
                for k in retex: rec.pop(k, None)
                tj.write_text(json.dumps(rec, indent=1), "utf-8")
            rec = build_textures(); texture_sheet(rec)
            plants = merge_parts() if mode == "merge" else build_plants(only or None)
            contact_sheet(plants)
    except SystemExit:
        raise
    except Exception:
        log(traceback.format_exc())
    if mode == "merge":
        parts = sorted(REVIEW.glob("assets-log-*.txt"))
        LOG[:0] = sum([f.read_text("utf-8").splitlines() + [""] for f in parts], [])
        for f in parts: f.unlink()
    (REVIEW / logname).write_text("\n".join(LOG), "utf-8")
    log("done")
