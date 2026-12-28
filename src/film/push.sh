#!/bin/bash
# commit + push in steps of about 150 MB so that no single upload is huge
cd "$(dirname "$0")"; MSG=$'Temporary film assets (deleted when the film is finished)'
n=0; sz=0
for f in $(ls -S parts | head -400); do git ls-files --error-unmatch parts/$f >/dev/null 2>&1 && continue; git add parts/$f; s=$(stat -c %s parts/$f); sz=$((sz+s)); if [ $sz -gt 140000000 ]; then git commit -qm "$MSG"; t=$(date +%s); git push -q origin claude/film-assets 2>&1 | tail -3; echo "pushed $((sz/1000000)) MB in $(( $(date +%s)-t )) s"; sz=0; fi; done
git add -A parts manifest.json jobs.json boot.sh wait.sh worker.py; git commit -qm "$MSG"; t=$(date +%s); git push -q origin claude/film-assets 2>&1 | tail -3; echo "last push $((sz/1000000)) MB in $(( $(date +%s)-t )) s"; git rev-parse HEAD
