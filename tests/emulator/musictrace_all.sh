#!/bin/sh
# Builds the music test projects with the symbols (the dev server has to be running) into OUTDIR and records each one's sound for 1500 frames
# (OUTDIR/name.trace.txt, emulator/audiotrace.cjs) with the cycles of the music player and the DPC+ chip routine (OUTDIR/name.cycles.txt,
# the ranges from emulator/musicranges.cjs), one line a project. Two runs (before and after a change to the music generator) are compared by
# their trace files: the same files, the same sound. The projects: the shared player (music_, lanes*_), the player of each channel
# (musicfb_: a volume limit, tests/projects/mkmusicfb.cjs) on standard, DPC+ and PXE (PXE's player is ARM code: no cycles counted).
# The symbol hook is put in for the run when it is not in, and taken out again (tests/hooks/unhook.cjs takes every hook out).
# usage (from the repo): sh tests/emulator/musictrace_all.sh OUTDIR [name ...]
cd "$(dirname "$0")/.." || exit 1
out="$1"; shift
[ -z "$out" ] && { echo "usage: musictrace_all.sh OUTDIR [name ...]"; exit 1; }
mkdir -p "$out"
out="$(cd "$out" && (pwd -W 2>/dev/null || pwd))"
names="$*"
[ -z "$names" ] && names="music_std music_dpc music_pxe musicfb_std musicfb_dpc musicfb_pxe lanes_std lanes_dpc lanes2_std lanes2_dpc lanes3_std lanes3_dpc lanes4_std"
projects="$(cd projects && (pwd -W 2>/dev/null || pwd))"
hooked=
if ! grep -q "__vcsSymText" ../src/hooks/bb-compiler.js; then node hooks/hook_symtext.cjs > /dev/null; hooked=1; fi
for n in $names; do
  rm -f "$out/$n.bin"
  (cd browser && VCSGM_PATH="$projects/$n.vcsgm" ROMOUT="$out/$n.bin" STEPS=./loadsym.cjs timeout 300 node cdp2c.cjs > "$out/$n.build.log" 2>&1)
  if [ ! -s "$out/$n.bin" ]; then echo "$n: BUILD FAILED"; continue; fi
  kind=std; case $n in *dpc*) kind=dpc;; esac
  ranges=$(cd emulator && node musicranges.cjs "$out/$n.bin" 2>/dev/null)
  (cd emulator && RANGES="$ranges" KIND=$kind node audiotrace.cjs "$out/$n.bin" 1500 "$out/$n.trace.txt" > "$out/$n.cycles.txt" 2>&1)
  echo "$n: $(wc -c < "$out/$n.bin") bytes; $(tr '\n' ' ' < "$out/$n.cycles.txt")"
done
[ -n "$hooked" ] && node hooks/unhook.cjs > /dev/null
