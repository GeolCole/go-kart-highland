#!/bin/bash
# push only the job list
cd "$(dirname "$0")"; git add jobs.json; git commit -qm $'[CF-Pages-Skip] Temporary film jobs'; for i in 1 2 3 4; do git push -q origin claude/film-assets 2>&1 | grep -v remote; [ "$(git rev-parse HEAD)" = "$(git ls-remote origin claude/film-assets | cut -f1)" ] && { echo "jobs pushed $(git log -1 --format=%h)"; exit 0; }; sleep 3; done; echo "PUSH FAILED"
