#!/usr/bin/env bash
# Render one narration version: bash scripts/render_version.sh am_michael male
set -e
cd "$(dirname "$0")/.."
cp "src/matte/cues-$1.json" src/matte/cues.json
python scripts/score_matte.py public/score-matte.wav
npx remotion render Launch "out/even-consult-launch-$2.mp4" --log=error
ffmpeg -v error -y -i "out/even-consult-launch-$2.mp4" -c:v libx264 -preset slow -crf 22 -maxrate 12M -bufsize 24M -pix_fmt yuv420p -c:a aac -b:a 256k -movflags +faststart "out/even-consult-launch-$2-web.mp4"
