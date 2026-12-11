#!/usr/bin/env bash
# Gera o vídeo provisório da VSL (9:16, 30 s, áudio silencioso) em public/vsl.
# O ffmpeg local não traz o filtro drawtext, por isso o texto é desenhado num PNG
# com Chrome headless (Space Grotesk de @fontsource) e sobreposto com ffmpeg.
# Re-executável; nenhum tipo de letra nem PNG intermédio vai para o git.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/public/vsl"
FONTS="$ROOT/node_modules/@fontsource/space-grotesk/files"
TMP="$(mktemp -d "${TMPDIR:-/tmp}/vsl.XXXXXX")"
trap 'rm -rf "$TMP"' EXIT
FFMPEG="${FFMPEG:-$(command -v ffmpeg || echo /opt/homebrew/bin/ffmpeg)}"

CHROME=""
for c in "${CHROME_BIN:-}" \
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  $(ls -d "$HOME"/.cache/hyperframes/chrome/chrome-headless-shell/*/*/chrome-headless-shell 2>/dev/null | tail -1); do
  if [ -n "$c" ] && [ -x "$c" ]; then CHROME="$c"; break; fi
done
[ -n "$CHROME" ] || { echo "Chrome não encontrado (define CHROME_BIN)" >&2; exit 1; }

cat > "$TMP/slide.html" <<HTML
<!doctype html><html lang="pt"><meta charset="utf-8"><style>
@font-face{font-family:SG;font-weight:500;src:url("file://$FONTS/space-grotesk-latin-500-normal.woff2")}
@font-face{font-family:SG;font-weight:700;src:url("file://$FONTS/space-grotesk-latin-700-normal.woff2")}
html,body{margin:0;width:720px;height:1280px;background:#030806;overflow:hidden}
body{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:72px;
  padding:0 72px;box-sizing:border-box;font-family:SG,sans-serif;text-align:center}
.l{color:#ebfff3;font-weight:500;font-size:28px;letter-spacing:.14em;text-transform:uppercase;margin:0}
.p{color:#20e67e;font-weight:700;font-size:48px;line-height:1.28;margin:0;text-wrap:balance}
</style><body><p class="l">Mensagem em produção</p>
<p class="p">Riqueza Oculta: o método definitivo para parar de perder o dinheiro que já ganhas e pô-lo a render, em 30 dias, com o salário que tens hoje.</p>
</body></html>
HTML

"$CHROME" --headless --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
  --window-size=720,1280 --virtual-time-budget=3000 \
  --screenshot="$TMP/slide.png" "file://$TMP/slide.html" >/dev/null 2>&1
[ -s "$TMP/slide.png" ] || { echo "Falhou a gerar o slide" >&2; exit 1; }

mkdir -p "$OUT"
"$FFMPEG" -y -loglevel error -loop 1 -framerate 24 -i "$TMP/slide.png" \
  -f lavfi -i "anullsrc=r=44100:cl=stereo" -t 30 \
  -vf "scale=720:1280,format=yuv420p" \
  -c:v libx264 -crf 30 -preset slow -profile:v main -r 24 \
  -c:a aac -b:a 32k -movflags +faststart "$OUT/vsl-720.mp4"

"$FFMPEG" -y -loglevel error -i "$OUT/vsl-720.mp4" \
  -vf "scale=480:854,format=yuv420p" \
  -c:v libx264 -crf 30 -preset slow -profile:v main \
  -c:a copy -movflags +faststart "$OUT/vsl-480.mp4"

"$FFMPEG" -y -loglevel error -i "$OUT/vsl-720.mp4" -frames:v 1 -q:v 3 "$OUT/poster.jpg"
echo "OK: $OUT"
