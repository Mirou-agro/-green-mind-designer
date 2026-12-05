#!/usr/bin/env python3
"""Green Mind Designer — asset pipeline (runs in GitHub Actions).

1. Real plant photos: searches Wikimedia Commons for freely licensed photos of each
   plant in plants.src.json, removes the background automatically (rembg), scores the
   cut-outs and keeps the best one. Writes public/plants/<id>.webp (+ thumbs) and
   public/plants/plants.json with full credits (author, licence, source URL).
2. CC0 PBR textures from ambientCG (grass, gravel, pavers ...) -> public/textures/.
3. CC0 sky HDRI from Poly Haven -> public/hdri/sky.hdr.
4. Review sheets in review/ so the results can be checked by eye.
"""
import html, io, json, os, re, sys, time, zipfile, traceback
from pathlib import Path

import requests
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
PUB = ROOT / "public"
OUT_P = PUB / "plants"
OUT_T = PUB / "textures"
OUT_H = PUB / "hdri"
REVIEW = ROOT / "review"
for p in (OUT_P / "thumbs", OUT_T, OUT_H, REVIEW):
    p.mkdir(parents=True, exist_ok=True)

UA = {"User-Agent": "GreenMindDesigner/1.0 (https://github.com/Mirou-agro/green-mind-designer) python-requests"}
API = "https://commons.wikimedia.org/w/api.php"
LOG = []

def log(*a):
    s = " ".join(str(x) for x in a)
    print(s, flush=True)
    LOG.append(s)

def get(url, **kw):
    for i in range(4):
        try:
            r = requests.get(url, headers=UA, timeout=60, **kw)
            if r.status_code == 429:
                time.sleep(5 * (i + 1)); continue
            r.raise_for_status()
            return r
        except Exception as e:
            if i == 3:
                raise
            time.sleep(2 * (i + 1))

OK_LIC = re.compile(r"^(cc0|cc-zero|public domain|pd|cc[- ]?by(-sa)?([- ]?\d(\.\d)?)?)", re.I)
NEG = re.compile(r"(herbari|drawing|illustra|\bmap\b|diagram|seeds?\b|close-?up|macro|leaf|leaves|bark|trunk|insect|\bbee\b|butterfly|logo|stamp|painting|plate|köhler|kohler|sketch|scan|section|\broot|market|food|dish|juice|sliced|cut fruit|bonsai|museum|postcard|aerial|satellite)", re.I)
POS = re.compile(r"(habit|tree|whole|plant|shrub|bush|garden|park|isolated|single|solitary|potted|\bpot\b|clump|hedge)", re.I)

def strip_html(s):
    s = re.sub(r"<[^>]+>", "", s or "")
    return html.unescape(s).strip()[:120]

def commons_candidates(queries, want=8):
    seen, out = set(), []
    for qi, q in enumerate(queries):
        params = {
            "action": "query", "format": "json", "formatversion": "2",
            "generator": "search", "gsrsearch": q + " filetype:bitmap", "gsrnamespace": "6", "gsrlimit": "15",
            "prop": "imageinfo", "iiprop": "url|size|mime|extmetadata", "iiurlwidth": "1280",
        }
        try:
            js = get(API, params=params).json()
        except Exception as e:
            log("  search failed", q, e); continue
        pages = sorted(js.get("query", {}).get("pages", []), key=lambda p: p.get("index", 99))
        for p in pages:
            t = p.get("title", "")
            if t in seen or not p.get("imageinfo"):
                continue
            seen.add(t)
            ii = p["imageinfo"][0]
            em = ii.get("extmetadata", {})
            lic = (em.get("LicenseShortName", {}) or {}).get("value", "")
            if ii.get("mime") not in ("image/jpeg", "image/png", "image/webp"):
                continue
            if ii.get("width", 0) < 700 or ii.get("height", 0) < 700:
                continue
            if not OK_LIC.match(lic.strip()) or re.search(r"\b(nc|nd)\b", lic, re.I):
                continue
            if NEG.search(t):
                continue
            score = 10 - p.get("index", 15) * 0.35 - qi * 1.2 + (3 if POS.search(t) else 0)
            out.append({
                "title": t, "thumb": ii.get("thumburl") or ii.get("url"), "page": ii.get("descriptionurl"),
                "license": lic, "author": strip_html((em.get("Artist", {}) or {}).get("value", "")) or "Wikimedia Commons",
                "score": score,
            })
        time.sleep(0.4)
    out.sort(key=lambda c: -c["score"])
    return out[:want]

_session = None
def cutout(img):
    global _session
    from rembg import remove, new_session
    if _session is None:
        _session = new_session(os.environ.get("REMBG_MODEL", "isnet-general-use"))
    rgba = remove(img.convert("RGB"), session=_session, post_process_mask=True)
    a = rgba.getchannel("A").point(lambda v: 0 if v < 24 else v)
    rgba.putalpha(a)
    return rgba

def quality(rgba):
    """Returns (score 0..1, bbox) — penalises cut subjects, noise and empty masks."""
    w, h = rgba.size
    a = rgba.getchannel("A")
    bbox = a.point(lambda v: 255 if v > 60 else 0).getbbox()
    if not bbox:
        return 0, None
    small = a.resize((200, int(200 * h / w)))
    sw, sh = small.size
    px = small.load()
    opaque = sum(1 for y in range(sh) for x in range(sw) if px[x, y] > 60)
    cover = opaque / (sw * sh)
    def edge(coords):
        return sum(1 for (x, y) in coords if px[x, y] > 60) / max(1, len(coords))
    left = edge([(0, y) for y in range(sh)]); right = edge([(sw - 1, y) for y in range(sh)]); top = edge([(x, 0) for x in range(sw)])
    bx = [int(bbox[0] * sw / w), int(bbox[1] * sh / h), int(bbox[2] * sw / w), int(bbox[3] * sh / h)]
    barea = max(1, (bx[2] - bx[0]) * (bx[3] - bx[1]))
    fill = opaque / barea
    s = 1.0
    if cover < 0.06: s -= 0.6
    elif cover < 0.12: s -= 0.25
    if cover > 0.8: s -= 0.5
    s -= min(0.6, (left + right) * 1.6 + top * 1.2)
    if fill < 0.22: s -= 0.3
    return max(0.0, s), bbox

def finish(rgba, bbox, max_h=720):
    w, h = rgba.size
    m = int(0.01 * max(w, h))
    box = (max(0, bbox[0] - m), max(0, bbox[1] - m), min(w, bbox[2] + m), min(h, bbox[3] + 1))
    im = rgba.crop(box)
    if im.height > max_h:
        im = im.resize((max(1, int(im.width * max_h / im.height)), max_h), Image.LANCZOS)
    # soften the matte edge a little
    a = im.getchannel("A").filter(ImageFilter.GaussianBlur(0.6))
    im.putalpha(a)
    return im

def build_plants(only=None):
    src = json.loads((ROOT / "assets-pipeline" / "plants.src.json").read_text("utf-8"))
    prev = {}
    pj = OUT_P / "plants.json"
    if pj.exists():
        try:
            prev = {p["id"]: p for p in json.loads(pj.read_text("utf-8"))}
        except Exception:
            prev = {}
    out = []
    for p in src:
        pid = p["id"]
        img_path = OUT_P / f"{pid}.webp"
        if only and pid not in only and pid in prev and img_path.exists():
            out.append(prev[pid]); continue
        if not only and pid in prev and img_path.exists() and not p.get("refresh"):
            out.append(prev[pid]); continue
        log(f"[plant] {pid} — {p['sci'] or p['ar']}")
        queries = p.get("q") or [p["sci"]]
        cands = []
        if p.get("file"):
            cands = commons_candidates([p["file"]], 1)
        cands += commons_candidates(queries, 7)
        best = None
        for c in cands:
            try:
                im = Image.open(io.BytesIO(get(c["thumb"]).content))
                im.load()
                rgba = cutout(im)
                q, bbox = quality(rgba)
                total = q * 10 + c["score"] * 0.15
                log(f"   cand q={q:.2f} total={total:.2f} {c['title'][:80]}")
                if bbox and q >= 0.45 and (best is None or total > best[0]):
                    best = (total, rgba, bbox, c)
                if best and best[0] > 11:
                    break
            except Exception as e:
                log("   cand failed", c.get("title"), e)
        if not best:
            log("   !! no usable photo for", pid)
            if pid in prev and img_path.exists():
                out.append(prev[pid])
            continue
        _, rgba, bbox, c = best
        im = finish(rgba, bbox)
        im.save(img_path, "WEBP", quality=84, method=6)
        th = im.copy(); th.thumbnail((180, 180), Image.LANCZOS)
        th.save(OUT_P / "thumbs" / f"{pid}.webp", "WEBP", quality=80)
        rec = {k: p[k] for k in ("id", "ar", "fr", "sci", "cat", "h", "w", "sun", "water", "use")}
        rec.update({"img": f"plants/{pid}.webp", "thumb": f"plants/thumbs/{pid}.webp", "iw": im.width, "ih": im.height,
                    "credit": {"title": c["title"], "author": c["author"], "license": c["license"], "url": c["page"]}})
        out.append(rec)
        log(f"   -> saved {im.width}x{im.height} from {c['title']} ({c['license']}, {c['author']})")
    pj.write_text(json.dumps(out, ensure_ascii=False, indent=1), "utf-8")
    return out

def contact_sheet(plants):
    cell, cols = 220, 8
    rows = (len(plants) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * cell, rows * (cell + 30)), (236, 240, 232))
    d = ImageDraw.Draw(sheet)
    for i, p in enumerate(plants):
        try:
            im = Image.open(OUT_P / f"{p['id']}.webp").convert("RGBA")
        except Exception:
            continue
        im.thumbnail((cell - 16, cell - 16))
        x, y = (i % cols) * cell, (i // cols) * (cell + 30)
        sheet.paste(im, (x + (cell - im.width) // 2, y + cell - im.height - 6), im)
        d.text((x + 6, y + cell + 4), p["id"], fill=(20, 40, 20))
    sheet.save(REVIEW / "plants-sheet.jpg", quality=82)

# ---------------- textures (ambientCG, CC0) ----------------
TEX = [
    ("grass", ["Grass004", "Grass005", "Grass001"], "grass"),
    ("gravel", ["Gravel022", "Gravel040", "Gravel023"], "gravel"),
    ("pavers", ["PavingStones070", "PavingStones130", "PavingStones138"], "paving stones"),
    ("tiles", ["Tiles074", "Tiles101", "Tiles087"], "tiles terracotta"),
    ("soil", ["Ground037", "Ground054", "Ground048"], "ground soil"),
    ("mulch", ["Ground080", "Bark012", "Ground067"], "mulch"),
    ("deck", ["WoodFloor041", "Planks021", "WoodFloor044"], "wood planks"),
    ("wood", ["Wood049", "Wood066", "Wood051"], "wood"),
    ("bricks", ["Bricks076", "Bricks090", "Bricks059"], "bricks"),
    ("stone", ["Rock030", "PavingStones115", "Rocks011"], "stone wall"),
    ("plaster", ["Plaster003", "Plaster001", "PaintedPlaster017"], "plaster"),
    ("roof", ["RoofingTiles013", "RoofingTiles006", "RoofingTiles012"], "roofing tiles"),
    ("concrete", ["Concrete034", "Concrete042", "Concrete031"], "concrete"),
    ("sand", ["Ground054", "Sand001"], "sand"),
    ("hedge", ["Leaves006", "Foliage001", "Hedge001"], "hedge leaves"),
    ("metal", ["Metal032", "CorrugatedSteel007", "Metal046"], "corrugated metal"),
    ("fabric", ["Fabric030", "Fabric026"], "fabric"),
]

def acg_download(asset_id):
    url = f"https://ambientcg.com/get?file={asset_id}_1K-JPG.zip"
    r = get(url)
    if not r.content[:2] == b"PK":
        raise RuntimeError("not a zip")
    return zipfile.ZipFile(io.BytesIO(r.content))

def acg_search(q):
    js = get("https://ambientcg.com/api/v2/full_json", params={"type": "Material", "q": q, "sort": "Popular", "limit": 5, "include": "downloadData"}).json()
    ids = []
    for a in js.get("foundAssets", []):
        ids.append(a.get("assetId"))
    return [i for i in ids if i]

def build_textures():
    rec = {}
    old = OUT_T / "textures.json"
    if old.exists():
        try: rec = json.loads(old.read_text("utf-8"))
        except Exception: rec = {}
    for key, ids, q in TEX:
        if key in rec and (OUT_T / f"{key}_color.jpg").exists():
            continue
        tried = list(ids)
        try:
            tried += [i for i in acg_search(q) if i not in tried]
        except Exception as e:
            log("  acg search failed", q, e)
        ok = False
        for aid in tried:
            try:
                z = acg_download(aid)
                names = z.namelist()
                def pick(suffixes):
                    for s in suffixes:
                        for n in names:
                            if n.lower().endswith(s):
                                return n
                    return None
                col = pick(["_color.jpg", "_basecolor.jpg", "_diffuse.jpg"])
                if not col:
                    raise RuntimeError("no color map")
                Image.open(z.open(col)).convert("RGB").resize((1024, 1024)).save(OUT_T / f"{key}_color.jpg", quality=85)
                nor = pick(["_normalgl.jpg", "_normal.jpg"])
                if nor:
                    Image.open(z.open(nor)).convert("RGB").resize((1024, 1024)).save(OUT_T / f"{key}_normal.jpg", quality=85)
                rou = pick(["_roughness.jpg"])
                if rou:
                    Image.open(z.open(rou)).convert("L").resize((512, 512)).save(OUT_T / f"{key}_rough.jpg", quality=85)
                op = pick(["_opacity.jpg"])
                if op:
                    Image.open(z.open(op)).convert("L").resize((1024, 1024)).save(OUT_T / f"{key}_alpha.jpg", quality=85)
                rec[key] = {"id": aid, "normal": bool(nor), "rough": bool(rou), "alpha": bool(op), "source": f"https://ambientcg.com/view?id={aid}", "license": "CC0"}
                log(f"[texture] {key} <- {aid}")
                ok = True
                break
            except Exception as e:
                log(f"  texture {key} {aid} failed: {e}")
        if not ok:
            log(f"  !! texture {key} unavailable — app uses its fallback")
    (OUT_T / "textures.json").write_text(json.dumps(rec, indent=1), "utf-8")
    return rec

def build_hdri():
    dst = OUT_H / "sky.hdr"
    if dst.exists():
        return
    for name in ["kloofendal_48d_partly_cloudy_puresky", "kloppenheim_06_puresky", "qwantani_puresky"]:
        try:
            js = get(f"https://api.polyhaven.com/files/{name}").json()
            url = js["hdri"]["2k"]["hdr"]["url"]
            dst.write_bytes(get(url).content)
            (OUT_H / "hdri.json").write_text(json.dumps({"id": name, "source": f"https://polyhaven.com/a/{name}", "license": "CC0"}), "utf-8")
            log("[hdri]", name)
            return
        except Exception as e:
            log("  hdri failed", name, e)

def texture_sheet(rec):
    keys = list(rec.keys())
    if not keys:
        return
    sheet = Image.new("RGB", (6 * 200, ((len(keys) + 5) // 6) * 224), (240, 240, 240))
    d = ImageDraw.Draw(sheet)
    for i, k in enumerate(keys):
        try:
            im = Image.open(OUT_T / f"{k}_color.jpg").resize((190, 190))
            x, y = (i % 6) * 200, (i // 6) * 224
            sheet.paste(im, (x + 5, y + 5)); d.text((x + 8, y + 200), f"{k} ({rec[k]['id']})", fill=(0, 0, 0))
        except Exception:
            pass
    sheet.save(REVIEW / "textures-sheet.jpg", quality=80)

if __name__ == "__main__":
    only = [s for s in os.environ.get("ONLY_PLANTS", "").split(",") if s.strip()]
    try:
        build_hdri()
        rec = build_textures(); texture_sheet(rec)
        plants = build_plants(only or None); contact_sheet(plants)
    except Exception:
        log(traceback.format_exc())
    (REVIEW / "assets-log.txt").write_text("\n".join(LOG), "utf-8")
    log("done")
