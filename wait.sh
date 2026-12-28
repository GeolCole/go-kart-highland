#!/bin/bash
# waits (at most about 9 minutes) and prints one status line; prints STOP when all work is finished
R=/tmp/claude-0/s/193920598711/scratchpad; cd $R; a=$(grep -c "^PUSHED" worker.log); for i in $(seq 1 54); do sleep 10; grep -q "^STOP" worker.log && { echo STOP; exit 0; }; pgrep -f "worker.py --id" >/dev/null || { echo "WORKER NOT RUNNING"; tail -15 worker.log; exit 0; }; done; echo "running, chunks pushed: $(grep -c '^PUSHED' worker.log)"; tail -2 worker.log | cut -c1-200
