#!/usr/bin/env bash
# The exports branch, read and written without downloading it.
# The branch keeps every sector's runs (about 400 MB at its tip) and a new copy of them on every save (almost 1,000
# saves by Dec 2026), so a plain `git fetch origin exports` pulls gigabytes and took 13 minutes a step. This fetches
# only the tip's folders and names (no file contents, no history); `get` then downloads just the files asked for, and
# `put` commits on top of the tip without checking anything out.
#   exports.sh get <path in branch> <local file>          (exit 1 when the branch or the file isn't there)
#   exports.sh get-dir <folder in branch> <local folder>   (every file of that folder; nothing when it isn't there)
#   exports.sh runs <dir>                                  (a plan's sector files; only ONLY's file when it names one)
#   exports.sh put <local file> <path in branch> <message> (retries when another job saved first)
set -euo pipefail
REF=refs/remotes/origin/exports-tip
tip() { git fetch -q --depth=1 --filter=blob:none origin "+exports:$REF" 2>/dev/null; }
case "${1:-}" in
  get)
    tip || exit 1
    mkdir -p "$(dirname "$3")"
    git cat-file -e "$REF:$2" 2>/dev/null || exit 1
    git show "$REF:$2" > "$3" ;;
  get-dir)
    tip || exit 0
    mkdir -p "$3"
    for f in $(git ls-tree --name-only "$REF" "$2/" 2>/dev/null); do git show "$REF:$f" > "$3/$(basename "$f")"; done ;;
  runs) # exports.sh runs <dir>: the sector files a plan reads into <dir>/runs; with ONLY set to one sector, just its file
    if [ -n "${ONLY:-}" ] && [ "${ONLY#*,}" = "$ONLY" ]; then
      s=$(echo "$ONLY" | tr '[:upper:]' '[:lower:]' | sed -e 's/&/and/g' -e 's/[^a-z0-9]\+/-/g' -e 's/^-//' -e 's/-$//')
      bash "$0" get "runs/$s.json.gz" "$2/runs/$s.json.gz" || mkdir -p "$2/runs"
    else bash "$0" get-dir runs "$2/runs"; fi ;;
  put)
    src=$2 path=$3 msg=$4
    git config user.name >/dev/null || git config user.name "github-actions"
    git config user.email >/dev/null || git config user.email "github-actions@users.noreply.github.com"
    blob=$(git hash-object -w "$src")
    idx=$(mktemp)
    for i in 1 2 3 4 5 6; do
      if tip; then
        parent=$(git rev-parse "$REF")
        rm -f "$idx"; GIT_INDEX_FILE=$idx git read-tree "$parent"
        if [ "$(git rev-parse -q --verify "$parent:$path" || true)" = "$blob" ]; then echo "exports: $path unchanged"; rm -f "$idx"; exit 0; fi
        GIT_INDEX_FILE=$idx git update-index --add --cacheinfo "100644,$blob,$path"
        tree=$(GIT_INDEX_FILE=$idx git write-tree --missing-ok)
        commit=$(git commit-tree "$tree" -p "$parent" -m "$msg")
      else # no exports branch yet: its first save
        rm -f "$idx"; GIT_INDEX_FILE=$idx git update-index --add --cacheinfo "100644,$blob,$path"
        tree=$(GIT_INDEX_FILE=$idx git write-tree)
        commit=$(git commit-tree "$tree" -m "$msg")
      fi
      if git push -q origin "$commit:refs/heads/exports"; then echo "exports: saved $path"; rm -f "$idx"; exit 0; fi
      sleep $((RANDOM % 20 + 5))
    done
    rm -f "$idx"; echo "exports: couldn't save $path" >&2; exit 1 ;;
  *) echo "usage: exports.sh get|get-dir|put ..." >&2; exit 2 ;;
esac
