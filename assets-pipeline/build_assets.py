#!/usr/bin/env python3
"""Green Mind Designer — asset pipeline v2 (runs in GitHub Actions).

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

def log(*a):
    s = " ".join(str(x) for x in a); print(s, flush=True); LOG.append(s)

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
NEG = re.compile(r"(herbari|drawing|illustra|\bmap\b|diagram|phylogen|tree of life|seeds?\b|macro|insect|\bbee\b|butterfly|logo|stamp|painting|plate|köhler|kohler|sketch|scan|section|market|food|dish|juice|sliced|museum|postcard|aerial|satellite|church|chapel|castle|cathedral|street|\bcity\b|town|village|wood ?cut|lithograph|engraving)", re.I)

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

def to_cand(p, rank, qi):
    if not p.get("imageinfo"): return None
    ii = p["imageinfo"][0]; em = ii.get("extmetadata", {})
    lic = (em.get("LicenseShortName", {}) or {}).get("value", "").strip()
    t = p.get("title", "")
    if ii.get("mime") not in ("image/jpeg", "image/png", "image/webp"): return None
    if ii.get("width", 0) < 700 or ii.get("height", 0) < 600: return None
    if not OK_LIC.match(lic) or re.search(r"\b(nc|nd)\b", lic, re.I): return None
    if NEG.search(t): return None
    return {"title": t, "thumb": ii.get("thumburl") or ii.get("url"), "page": ii.get("descriptionurl"),
            "license": lic, "author": strip_html((em.get("Artist", {}) or {}).get("value", "")) or "Wikimedia Commons",
            "rank": rank + qi * 3}

def gather(p, cap=42):
    seen, out = set(), []
    if p.get("pick"):
        for pg in commons_file(p["pick"]):
            c = to_cand(pg, 0, 0)
            if c: c["pinned"] = True; out.append(c); seen.add(c["title"])
    for qi, q in enumerate(p.get("q") or [p["sci"]]):
        for pg in sorted(commons_search(q), key=lambda x: x.get("index", 99)):
            if pg.get("title") in seen: continue
            c = to_cand(pg, pg.get("index", 20), qi)
            if c: seen.add(c["title"]); out.append(c)
        if len(out) >= cap: break
        time.sleep(0.3)
    return out[:cap]

# ---------------- CLIP ----------------
CLIP = None
def clip():
    global CLIP
    if CLIP is None:
        try:
            import torch, open_clip
            torch.set_num_threads(max(1, os.cpu_count() or 2))
            m, _, pre = open_clip.create_model_and_transforms("ViT-B-32", pretrained="laion2b_s34b_b79k")
            m.eval(); CLIP = (torch, m, pre, open_clip.get_tokenizer("ViT-B-32"))
            log("[clip] model ready")
        except Exception as e:
            log("[clip] unavailable:", e); CLIP = False
    return CLIP

NEG_PROMPTS = ["a close-up photo of a single flower", "a close-up photo of fruit", "a photo of fruits on a table",
               "a close-up photo of leaves", "a photo of seeds", "a diagram or chart", "a drawing or illustration",
               "a photo of a building", "a photo of an insect", "a photo of an animal", "a photo of a forest with many trees",
               "a botanical herbarium specimen", "a photo of a street", "a photo of food", "a photo of tree bark",
               "a photo of a person"]

def pos_prompts(p):
    en = p["en"]; cat = p["cat"]
    base = [f"a photo of a whole {en}", f"a {en} standing alone, full view from the ground to the top",
            f"a {en} isolated on a plain background"]
    if cat in ("flower", "bulb", "veg", "succulent", "grass"):
        base += [f"a {en} in a pot", f"a {en} growing in a garden bed, whole plant"]
    if cat in ("shrub", "hedge", "climber"):
        base += [f"a {en} in a garden, whole plant", f"a potted {en}"]
    if cat == "decor":
        base = [f"a photo of a {en}", f"a {en} isolated on a white background"]
    return base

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
        _session = new_session(os.environ.get("REMBG_MODEL", "isnet-general-use"))
    rgba = remove(img.convert("RGB"), session=_session, post_process_mask=True)
    rgba.putalpha(rgba.getchannel("A").point(lambda v: 0 if v < 24 else v))
    return rgba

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
    cell = 210; im = Image.new("RGB", (cell * max(1, len(rows)), cell + 46), (238, 242, 234)); d = ImageDraw.Draw(im)
    for i, (cut, label) in enumerate(rows):
        c = cut.copy(); c.thumbnail((cell - 12, cell - 12)); x = i * cell
        im.paste(c, (x + (cell - c.width) // 2, cell - c.height - 4), c); d.text((x + 6, cell + 4), label[:34], fill=(20, 40, 20)); d.text((x + 6, cell + 22), f"#{i}", fill=(120, 30, 30))
    im.save(CAND / f"{pid}.jpg", quality=80)

def build_plants(only=None):
    if not clip():
        log("!! CLIP unavailable — keeping existing plant photos (no regeneration)")
        pj0 = OUT_P / "plants.json"
        return json.loads(pj0.read_text("utf-8")) if pj0.exists() else []
    src = json.loads((ROOT / "assets-pipeline" / "plants.src.json").read_text("utf-8"))
    pj = OUT_P / "plants.json"; prev = {}
    if pj.exists():
        try: prev = {p["id"]: p for p in json.loads(pj.read_text("utf-8"))}
        except Exception: prev = {}
    out, candlog = [], {}
    for p in src:
        pid = p["id"]; img_path = OUT_P / f"{pid}.webp"
        keep = pid in prev and img_path.exists()
        if keep and ((only and pid not in only) or (not only and not p.get("refresh"))):
            out.append(prev[pid]); continue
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
        pos = pos_prompts(p)
        sc = clip_rank([t[1] for t in thumbs], pos, NEG_PROMPTS)
        for (c, _), s in zip(thumbs, sc):
            c["clip"] = s + (5 if c.get("pinned") else 0) - c["rank"] * 0.004
        ranked = sorted([t[0] for t in thumbs], key=lambda c: -c["clip"])[:5]
        rows, best = [], None
        for c in ranked:
            try:
                big = Image.open(io.BytesIO(get(thumb_at(c["thumb"], 1280)).content)); big.load()
                rgba = cutout(big); q, bbox = quality(rgba)
                if not bbox: continue
                cut = finish(rgba, bbox)
                c2 = clip_rank([on_white(cut)], [f"a {p['en']} on a white background", f"a whole {p['en']}"], NEG_PROMPTS + ["a blurry fragment", "an empty white image"])[0]
                total = 0.45 * c2 + 0.3 * min(1, c["clip"]) + 0.25 * q + (10 if c.get("pinned") else 0)
                log(f"   clip={c['clip']:.2f} cut={c2:.2f} q={q:.2f} total={total:.2f} {c['title'][:70]}")
                rows.append((cut, f"{total:.2f} {c['title'][5:30]}"))
                c.update({"q": q, "clip2": c2, "total": total})
                if q >= 0.35 and (best is None or total > best[0]): best = (total, cut, c)
            except Exception as e:
                log("   cand failed", c["title"][:60], e)
        candlog[pid] = [{"i": i, "title": c["title"], "clip": round(c.get("clip", 0), 3), "cut": round(c.get("clip2", 0), 3), "q": round(c.get("q", 0), 2), "total": round(c.get("total", 0), 3)} for i, c in enumerate(ranked)]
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
    only = [s.strip() for s in os.environ.get("ONLY_PLANTS", "").split(",") if s.strip()]
    retex = [s.strip() for s in os.environ.get("RETEX", "").split(",") if s.strip()]
    try:
        build_hdri()
        if retex:
            tj = OUT_T / "textures.json"; rec = json.loads(tj.read_text("utf-8")) if tj.exists() else {}
            for k in retex: rec.pop(k, None)
            tj.write_text(json.dumps(rec, indent=1), "utf-8")
        rec = build_textures(); texture_sheet(rec)
        plants = build_plants(only or None); contact_sheet(plants)
    except Exception:
        log(traceback.format_exc())
    (REVIEW / "assets-log.txt").write_text("\n".join(LOG), "utf-8")
    log("done")
