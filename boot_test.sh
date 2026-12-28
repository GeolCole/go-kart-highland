#!/bin/bash
# boot_test.sh <number> <repository folder>: set up a test machine for the kart game (no Blender). Safe to run again.
W=$1; R=/tmp/claude-0/s/193920598711/scratchpad; mkdir -p $R/film $R/ship; cd $R
if [ ! -x venv_bpy/bin/python ]; then PY=$(command -v python3.13 || command -v python3.12 || command -v python3); $PY -m venv venv_bpy 2>/dev/null || { apt-get update -qq; apt-get install -y -qq python3-venv; $PY -m venv venv_bpy; } >/dev/null 2>&1; venv_bpy/bin/python -m pip install -q numpy zstandard 2>&1 | grep -v notice; fi
venv_bpy/bin/python -c "import zstandard,numpy; print('tools ready')" || { echo "SETUP FAILED"; exit 1; }
git -C "$2" show FETCH_HEAD:worker.py > $R/worker.py
pkill -f "worker.py --id" 2>/dev/null; sleep 1
nohup venv_bpy/bin/python -u worker.py --id $W --repo "$2" > worker.log 2>&1 &
sleep 5; tail -3 worker.log; nproc; free -m | sed -n 2p; echo "WORKER $W STARTED"
