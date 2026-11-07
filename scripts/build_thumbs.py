# -*- coding: utf-8 -*-
"""
札画像のサムネ（cards/thumb/*.webp）を一括生成する。図鑑のマスと扇の裏面で使う軽量版。

使い方（リポジトリ直下で）:
    python scripts/build_thumbs.py          # cards/*.webp すべて
    python scripts/build_thumbs.py 05 back  # 一部だけ（番号 or ファイル名の先頭一致）

- 幅 320px・品質 72（1枚 50〜70KB）。元の cards/*.webp は触らない
- 札を差し替えたら再実行する
"""
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "cards"
DST = SRC / "thumb"
WIDTH = 320
QUALITY = 72


def main():
    DST.mkdir(exist_ok=True)
    targets = [p for p in sorted(SRC.glob("*.webp"))]
    if len(sys.argv) > 1:
        keys = sys.argv[1:]
        targets = [p for p in targets if any(p.name.startswith(k) for k in keys)]
    if not targets:
        sys.exit("対象の札画像がありません。")
    for src in targets:
        dst = DST / src.name
        subprocess.run([
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(src),
            "-vf", f"scale={WIDTH}:-2", "-c:v", "libwebp", "-q:v", str(QUALITY), str(dst),
        ], check=True)
        print(f"{dst.relative_to(ROOT)}  {dst.stat().st_size // 1024} KB")
    print(f"{len(targets)} 枚のサムネを生成。")


if __name__ == "__main__":
    main()
