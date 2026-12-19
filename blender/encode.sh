#!/bin/sh
# frames/frame_0001..0084.png (12fps) -> 6秒シームレスループ sea.mp4 + poster.jpg
# 出力72フレーム: 先頭12枚は末尾12枚から先頭12枚へクロスフェードし、
# 残りは通常再生。継ぎ目は frame_0072 -> frame_0073 の自然な続きになる。
set -e
cd "$(dirname "$0")/.."
python3 - <<'PY'
from PIL import Image
import os
os.makedirs('frames_loop', exist_ok=True)
for i in range(72):
    if i < 12:
        tail = Image.open(f'frames/frame_{73+i:04d}.png').convert('RGB')
        head = Image.open(f'frames/frame_{1+i:04d}.png').convert('RGB')
        out = Image.blend(tail, head, (i + 1) / 13)
    else:
        out = Image.open(f'frames/frame_{1+i:04d}.png').convert('RGB')
    out.save(f'frames_loop/loop_{i+1:04d}.png')
print('loop frames done')
PY
ffmpeg -y -loglevel error -framerate 12 -i frames_loop/loop_%04d.png \
  -vf format=yuv420p -c:v libx264 -profile:v high -level 4.0 -crf 20 -preset slow \
  -movflags +faststart -r 12 web/public/sea.mp4
ffmpeg -y -loglevel error -i frames/frame_0001.png -q:v 4 web/public/poster.jpg
ls -lh web/public/sea.mp4 web/public/poster.jpg
