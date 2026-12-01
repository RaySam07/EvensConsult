#!/bin/bash
# card.sh <src> <start> <end> <out> <gain_db>: the clip as a rounded card on the matte background, fading in and out
src=$1; s=$2; e=$3; out=$4; g=${5:-0}
dur=$(python -c "print(round($e-$s,3))"); fo=$(python -c "print(round($e-$s-0.5,3))")
ffmpeg -v error -y -loop 1 -framerate 30 -i bg.png -loop 1 -framerate 30 -i shadow.png -i "$src" -loop 1 -framerate 30 -i mask.png -filter_complex "\
[2:v]trim=start=$s:end=$e,setpts=PTS-STARTPTS,fps=30,scale=1728:972:force_original_aspect_ratio=increase,crop=1728:972,format=rgba[c];\
[3:v]format=gray[m];[c][m]alphamerge,fade=t=in:st=0:d=0.6:alpha=1,fade=t=out:st=$fo:d=0.5:alpha=1[ca];\
[1:v]format=rgba,fade=t=in:st=0:d=0.6:alpha=1,fade=t=out:st=$fo:d=0.5:alpha=1[sh];\
[0:v][sh]overlay=0:0[b];[b][ca]overlay=96:54:shortest=1,format=yuv420p[v];\
[2:a]atrim=start=$s:end=$e,asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,volume=${g}dB,afade=t=in:d=0.4,afade=t=out:st=$fo:d=0.5[a]" \
-map "[v]" -map "[a]" -t $dur -r 30 -c:v libx264 -preset fast -crf 18 -pix_fmt yuv420p -c:a aac -b:a 192k -ar 48000 -ac 2 "$out"
echo "$out $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$out")"
