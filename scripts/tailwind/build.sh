#!/usr/bin/env bash
# index.html / app.js / tarot-data.js で使っている Tailwind のクラスから tailwind.css を作り直し、
# index.html の tailwind.css?v= も内容のハッシュで更新する。
#   bash scripts/tailwind/build.sh
# クラス（HTML でも JS の文字列でも）を足した・変えたら必ず実行し、tailwind.css もコミットする。
# 忘れると、新しく足したクラスだけ効かない（ローカルでも効かないので、表示確認で気づける）。
set -e
cd "$(dirname "$0")/../.."
# --minify は付けない: 圧縮が半透明の色を hsla() に書き換え、金色（gold/30 など）が 1/255 ずれる。
# 圧縮なしでも 32KB（通信時 gzip 約7KB）で、差は約2KB。
npx --yes tailwindcss@3.4.17 -c scripts/tailwind/tailwind.config.js -i scripts/tailwind/input.css -o tailwind.css
h=$(md5sum tailwind.css | cut -c1-8)
sed -i -E "s#tailwind\.css\?v=[0-9a-f]+#tailwind.css?v=$h#" index.html
echo "tailwind.css $(stat -c %s tailwind.css) bytes  v=$h"
