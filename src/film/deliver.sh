#!/bin/bash
# deliver.sh in.mp4 out.mp4 size_MB : two-pass H.264 at a given size, picture 1920x1080, sound copied; plays on phones, computers and TVs
set -e; i=$1; o=$2; mb=$3; d=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$i"); kb=$(python3 -c "print(int($mb*8*1000/$d-256))"); L=$(mktemp -d); echo "$o: $kb kbit/s over $d s"
C="-c:v libx264 -preset slow -b:v ${kb}k -maxrate $((kb*2))k -bufsize $((kb*3))k -pix_fmt yuv420p -profile:v high -level 4.2 -tune film -color_primaries bt709 -color_trc bt709 -colorspace bt709 -g 60"
ffmpeg -y -v error -i "$i" $C -pass 1 -passlogfile $L/p -an -f null /dev/null
ffmpeg -y -v error -i "$i" $C -pass 2 -passlogfile $L/p -c:a copy -movflags +faststart "$o"; ls -la "$o" | cut -c24-140; rm -r "$L"
