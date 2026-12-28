#!/bin/bash
# collect finished chunks from the render machines into film/in
cd /work/film/ship; mkdir -p ../in
for b in $(git ls-remote --heads origin 'claude/film-out-*' | awk '{print $2}' | sed 's#refs/heads/##'); do git fetch -q origin "$b:refs/remotes/origin/$b" 2>/dev/null; for f in $(git ls-tree --name-only refs/remotes/origin/$b); do [ -e ../in/$f ] && [ "$(git rev-parse refs/remotes/origin/$b:$f)" = "$(cat ../in/.$f.id 2>/dev/null)" ] && continue; git show refs/remotes/origin/$b:$f > ../in/$f; git rev-parse refs/remotes/origin/$b:$f > ../in/.$f.id; echo "new $f $(stat -c %s ../in/$f)"; done; done
