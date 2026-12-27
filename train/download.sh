#!/bin/bash
# usage: download.sh actor
mkdir -p data/rav
a=$1; d=data/rav; f=$d/a$a.zip
[ -f $d/$a.done ] && exit 0
for i in 1 2 3 4 5 6; do
 curl -sSL -C - -o $f "https://zenodo.org/records/1188976/files/Video_Speech_Actor_$a.zip?download=1" && break; sleep 5
done
mkdir -p $d/$a && unzip -qjo $f '*/02-*.mp4' -d $d/$a && rm $f && touch $d/$a.done
