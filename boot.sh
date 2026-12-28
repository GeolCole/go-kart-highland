#!/bin/bash
# boot.sh <worker number>: set up a render machine for the kart film. Safe to run again.
W=$1; R=/tmp/claude-0/s/193920598711/scratchpad; mkdir -p $R/film $R/ship; cd $R
command -v ffmpeg >/dev/null || (apt-get update -qq && apt-get install -y -qq ffmpeg) >/dev/null 2>&1
if [ ! -x venv_bpy/bin/python ]; then
  PY=$(command -v python3.13 || true)
  if [ -z "$PY" ]; then command -v uv >/dev/null || pip install -q uv 2>/dev/null || pip3 install -q --break-system-packages uv; uv python install 3.13 >/dev/null 2>&1; PY=$(uv python find 3.13); fi
  $PY -m venv venv_bpy && venv_bpy/bin/python -m pip install -q bpy==5.3.1 numpy zstandard OpenEXR 2>&1 | grep -v notice
fi
venv_bpy/bin/python -c "import bpy,numpy,OpenEXR,zstandard; print('bpy',bpy.app.version_string)" || { echo "SETUP FAILED"; exit 1; }
git -C "$2" show FETCH_HEAD:worker.py > $R/worker.py
pkill -f "worker.py --id" 2>/dev/null; sleep 1
nohup venv_bpy/bin/python -u worker.py --id $W --repo "$2" > worker.log 2>&1 &
sleep 5; tail -3 worker.log; nproc; free -m | sed -n 2p; echo "WORKER $W STARTED"
