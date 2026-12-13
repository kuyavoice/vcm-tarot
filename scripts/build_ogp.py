# -*- coding: utf-8 -*-
"""
札ごとの OGP 画像（ogp/NN.jpg, 1200x630）とサイト全体の OGP（ogp.jpg）を一括生成する。
札ごとに、向きの表示が無い版（NN.jpg）と、正位置（NN-u.jpg）・逆位置（NN-r.jpg）の版を作る。

使い方（リポジトリ直下で）:
    node scripts/build-share.mjs      # 先にマニフェストを更新
    python scripts/build_ogp.py       # 画像を生成（--only 05 で1枚だけ）

- 夜空の紺の背景に、札を左寄せ・右側に札名とキャラ名（仕様書§6）
- 札画像（cards/NN_xxx.webp）が無い札は、番号と札名だけのプレースホルダー札で描く
- フォント: 和文は Windows 同梱の Noto Sans JP、英字は Cinzel / Oswald
  （scripts/fonts/ に無ければ Google Fonts の GitHub から自動取得。失敗時は Noto で代用）
"""
import io
import json
import os
import random
import sys
import urllib.request
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
FONT_DIR = ROOT / "scripts" / "fonts"
W, H = 1200, 630
NIGHT, MIDNIGHT, DEEPBLUE = (6, 9, 19), (11, 16, 38), (17, 26, 58)
GOLD, ACCENT, WHITE = (212, 175, 106), (135, 206, 235), (255, 255, 255)

FONT_SOURCES = {
    "Cinzel": "https://github.com/google/fonts/raw/main/ofl/cinzel/Cinzel%5Bwght%5D.ttf",
    "Oswald": "https://github.com/google/fonts/raw/main/ofl/oswald/Oswald%5Bwght%5D.ttf",
}
NOTO_CANDIDATES = [
    Path(os.environ.get("WINDIR", r"C:\Windows")) / "Fonts" / "NotoSansJP-VF.ttf",
    FONT_DIR / "NotoSansJP[wght].ttf",
    Path(os.environ.get("WINDIR", r"C:\Windows")) / "Fonts" / "meiryo.ttc",
]


def ensure_font(name: str) -> Path | None:
    FONT_DIR.mkdir(parents=True, exist_ok=True)
    path = FONT_DIR / f"{name}.ttf"
    if path.exists():
        return path
    url = FONT_SOURCES[name]
    try:
        print(f"  フォント {name} を取得中… {url}")
        with urllib.request.urlopen(url, timeout=30) as r:
            path.write_bytes(r.read())
        return path
    except Exception as e:  # noqa: BLE001
        print(f"  ! {name} の取得に失敗（{e}）。Noto で代用します。")
        return None


def font(path: Path | None, size: int, weight: int | None = None, fallback: Path | None = None):
    p = path or fallback
    f = ImageFont.truetype(str(p), size)
    if weight is not None:
        try:
            f.set_variation_by_axes([weight])
        except Exception:  # 可変フォントでない場合など
            pass
    return f


def starfield(img: Image.Image, seed: int, count: int = 140):
    rnd = random.Random(seed)
    d = ImageDraw.Draw(img, "RGBA")
    for _ in range(count):
        x, y = rnd.uniform(0, W), rnd.uniform(0, H)
        r = rnd.uniform(0.6, 2.2)
        a = int(rnd.uniform(60, 230))
        d.ellipse((x - r, y - r, x + r, y + r), fill=(255, 255, 255, a))


def background(seed: int) -> Image.Image:
    # 上が深い藍、下が夜の紺のグラデーション
    base = Image.new("RGB", (W, H), NIGHT)
    grad = Image.new("RGB", (1, H))
    for y in range(H):
        t = y / (H - 1)
        c = tuple(int(DEEPBLUE[i] * (1 - t) + NIGHT[i] * t) for i in range(3))
        grad.putpixel((0, y), c)
    base.paste(grad.resize((W, H)))
    # 左上の柔らかい光
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse((-200, -300, 700, 500), fill=(17, 26, 58, 255))
    glow = glow.filter(ImageFilter.GaussianBlur(120))
    base = Image.alpha_composite(base.convert("RGBA"), glow).convert("RGB")
    starfield(base, seed)
    # 細い金の枠
    d = ImageDraw.Draw(base)
    d.rectangle((18, 18, W - 19, H - 19), outline=GOLD, width=1)
    return base


def rounded_mask(size, radius):
    m = Image.new("L", size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, size[0] - 1, size[1] - 1), radius=radius, fill=255)
    return m


def card_image(card: dict, fonts: dict, size: tuple[int, int]) -> Image.Image:
    """札画像を読み込む。無ければプレースホルダー札を描く。"""
    cw, ch = size
    path = ROOT / card["image"]
    if path.exists():
        im = Image.open(path).convert("RGB")
        # 9:16 に合わせて中央トリミング（絵の加工はしない。比率合わせのみ）
        target = cw / ch
        w, h = im.size
        if w / h > target:
            nw = int(h * target); im = im.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
        else:
            nh = int(w / target); im = im.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))
        return im.resize((cw, ch), Image.LANCZOS)

    im = Image.new("RGB", (cw, ch), DEEPBLUE)
    d = ImageDraw.Draw(im, "RGBA")
    for y in range(ch):
        t = y / ch
        d.line((0, y, cw, y), fill=tuple(int(DEEPBLUE[i] * (1 - t) + NIGHT[i] * t) for i in range(3)))
    d.rounded_rectangle((10, 10, cw - 11, ch - 11), radius=10, outline=GOLD, width=2)
    d.rounded_rectangle((22, 22, cw - 23, ch - 23), radius=6, outline=(212, 175, 106, 90), width=1)
    num_f = fonts["cinzel"](72, 700)
    en_f = fonts["cinzel"](20, 500)
    ja_f = fonts["noto"](26, 700)
    cx = cw / 2
    d.text((cx, ch * 0.40), card["numeral"], font=num_f, fill=GOLD, anchor="mm")
    d.text((cx, ch * 0.40 + 70), card["nameEn"], font=en_f, fill=GOLD, anchor="mm")
    d.text((cx, ch * 0.40 + 110), card["nameJa"], font=ja_f, fill=WHITE, anchor="mm")
    return im


def draw_text_fit(d: ImageDraw.ImageDraw, xy, text, make_font, max_width, start_size, min_size=18, **kw):
    size = start_size
    while size > min_size:
        f = make_font(size)
        if d.textlength(text, font=f) <= max_width:
            break
        size -= 2
    f = make_font(size)
    d.text(xy, text, font=f, **kw)
    return f.size if hasattr(f, "size") else size


def build_card_ogp(card: dict, fonts: dict, out: Path, pos: str | None = None):
    """pos: None＝向きの表示なし（以前からの版）／"u"＝正位置／"r"＝逆位置（札を上下逆さにして「逆位置」の札を付ける）"""
    img = background(seed=int(card["id"]) + 7)
    # 札（左寄せ・高さ 540）
    ch = 540
    cw = int(ch * 9 / 16)
    cx, cy = 90, (H - ch) // 2
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(glow).rounded_rectangle((cx - 18, cy - 18, cx + cw + 18, cy + ch + 18), radius=28, fill=GOLD + (120,))
    glow = glow.filter(ImageFilter.GaussianBlur(26))
    img = Image.alpha_composite(img.convert("RGBA"), glow)
    card_im = card_image(card, fonts, (cw, ch))
    if pos == "r":
        card_im = card_im.rotate(180)
    img.paste(card_im, (cx, cy), rounded_mask((cw, ch), 14))
    img = img.convert("RGB")

    d = ImageDraw.Draw(img, "RGBA")
    tx = cx + cw + 70
    maxw = W - tx - 60
    d.text((tx, 92), fonts["site"], font=fonts["noto"](22, 700), fill=GOLD)
    d.text((tx + d.textlength(fonts["site"], font=fonts["noto"](22, 700)) + 18, 96), "TODAY'S CARD", font=fonts["oswald"](18, 500), fill=ACCENT)
    d.line((tx, 134, W - 60, 134), fill=(212, 175, 106, 120), width=1)

    d.text((tx, 168), card["numeral"], font=fonts["cinzel"](40, 700), fill=GOLD)
    draw_text_fit(d, (tx, 222), card["nameEn"], lambda s: fonts["cinzel"](s, 700), maxw, 72, 40, fill=WHITE)
    d.text((tx, 318), card["nameJa"], font=fonts["noto"](40, 900), fill=WHITE)

    wy = 400
    if pos:
        # 正位置・逆位置の札（サイトのシェア画像と同じ見た目: 正位置は金、逆位置は藍に水色の縁）
        label = "逆位置  REVERSED" if pos == "r" else "正位置  UPRIGHT"
        bf = fonts["noto"](21, 700)
        bw, by, bh = int(d.textlength(label, font=bf)) + 44, 380, 36
        poly = [(tx, by), (tx + bw, by), (tx + bw - 12, by + bh), (tx, by + bh)]
        if pos == "r":
            d.polygon(poly, fill=DEEPBLUE, outline=ACCENT)
            d.line(poly + [poly[0]], fill=ACCENT, width=2)
        else:
            d.polygon(poly, fill=GOLD)
        d.text((tx + 16, by + bh / 2), label, font=bf, fill=ACCENT if pos == "r" else NIGHT, anchor="lm")
        wy = 430   # 札のぶん、キャラ名と CV を下へ送る（行の間隔は少し詰める）
    draw_text_fit(d, (tx, wy), card["who"], lambda s: fonts["noto"](s, 700), maxw, 32, 20, fill=(235, 235, 245))
    d.text((tx, wy + (46 if pos else 48)), f"CV. {card['cv']}", font=fonts["noto"](20, 400), fill=(255, 255, 255, 160))

    d.text((tx, H - 92), "VOICE CONNECT MEMORIAL", font=fonts["oswald"](22, 600), fill=ACCENT)
    d.text((tx, H - 62), "kuyavoice.github.io/vcm-tarot", font=fonts["oswald"](16, 400), fill=(255, 255, 255, 110))

    out.parent.mkdir(parents=True, exist_ok=True)
    img.save(out, "JPEG", quality=88, optimize=True, progressive=True)


def build_site_ogp(site: dict, fonts: dict, out: Path):
    kv = ROOT / "kv.webp"
    if kv.exists():
        im = Image.open(kv).convert("RGB")
        w, h = im.size
        target = W / H
        if w / h > target:
            nw = int(h * target); im = im.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
        else:
            nh = int(w / target); im = im.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))
        img = im.resize((W, H), Image.LANCZOS)
        shade = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        sd = ImageDraw.Draw(shade)
        for y in range(H):
            a = int(200 * max(0.0, (y - H * 0.35) / (H * 0.65)))
            sd.line((0, y, W, y), fill=(6, 9, 19, a))
        img = Image.alpha_composite(img.convert("RGBA"), shade).convert("RGB")
    else:
        img = background(seed=99)
    d = ImageDraw.Draw(img, "RGBA")
    d.text((W / 2, H - 214), site["titleEn"], font=fonts["cinzel"](26, 500), fill=GOLD, anchor="mm")
    d.text((W / 2, H - 146), site["title"], font=fonts["noto"](84, 900), fill=WHITE, anchor="mm")
    sub = site.get("subtitle") or "宵月空夜が引く、今日の一枚"
    d.text((W / 2, H - 92), sub, font=fonts["noto"](28, 500), fill=(235, 235, 245), anchor="mm")
    d.text((W / 2, H - 50), "VOICE CONNECT MEMORIAL", font=fonts["oswald"](20, 600), fill=ACCENT, anchor="mm")
    img.save(out, "JPEG", quality=88, optimize=True, progressive=True)


def main():
    manifest_path = ROOT / "ogp" / "_manifest.json"
    if not manifest_path.exists():
        sys.exit("ogp/_manifest.json がありません。先に node scripts/build-share.mjs を実行してください。")
    manifest = json.loads(manifest_path.read_text("utf-8"))
    only = None
    if "--only" in sys.argv:
        only = sys.argv[sys.argv.index("--only") + 1]

    noto = next((p for p in NOTO_CANDIDATES if p.exists()), None)
    if not noto:
        sys.exit("Noto Sans JP（または代替の和文フォント）が見つかりません。scripts/fonts/NotoSansJP[wght].ttf を置いてください。")
    cinzel = ensure_font("Cinzel")
    oswald = ensure_font("Oswald")
    fonts = {
        "noto":   lambda s, w=None: font(noto, s, w),
        "cinzel": lambda s, w=None: font(cinzel, s, w, fallback=noto),
        "oswald": lambda s, w=None: font(oswald, s, w, fallback=noto),
        "site":   manifest["site"]["title"],
    }

    n = 0
    for card in manifest["cards"]:
        if only and card["id"] != only:
            continue
        base = ROOT / card["ogImage"]
        build_card_ogp(card, fonts, base)
        build_card_ogp(card, fonts, base.with_name(f"{base.stem}-u.jpg"), "u")
        build_card_ogp(card, fonts, base.with_name(f"{base.stem}-r.jpg"), "r")
        n += 3
    if not only:
        build_site_ogp(manifest["site"], fonts, ROOT / "ogp.jpg")
    print(f"OGP画像を {n} 枚生成（ogp/）。{'' if only else 'サイト全体の ogp.jpg も更新。'}")


if __name__ == "__main__":
    main()
