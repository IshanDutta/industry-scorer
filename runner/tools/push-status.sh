#!/usr/bin/env bash
# Copy one file into the "status" branch (for the admin panel), retrying when another job pushed first.
# Usage: push-status.sh <file> <path in the status branch> <commit message>
set -u
src="$1"; dest="$2"; msg="$3"
[ -f "$src" ] || exit 0
src=$(realpath "$src")
git config user.name >/dev/null || git config user.name "github-actions"
git config user.email >/dev/null || git config user.email "github-actions@users.noreply.github.com"
for i in 1 2 3 4 5 6; do
  wt=$(mktemp -d)
  if git fetch -q origin status 2>/dev/null; then git worktree add -q "$wt" FETCH_HEAD 2>/dev/null || { rm -rf "$wt"; sleep 3; continue; }
  else git worktree add -q --detach "$wt" 2>/dev/null && (cd "$wt" && git checkout -q --orphan status-new && git rm -rqf . >/dev/null 2>&1); fi
  mkdir -p "$wt/$(dirname "$dest")" && cp "$src" "$wt/$dest"
  ok=0
  (cd "$wt" && git add "$dest" && { git diff --cached --quiet || git commit -qm "$msg"; } && git push -q origin HEAD:refs/heads/status) && ok=1
  git worktree remove --force "$wt" >/dev/null 2>&1; rm -rf "$wt"
  [ $ok = 1 ] && exit 0
  sleep $((RANDOM % 10 + 3))
done
echo "Couldn't push $dest to the status branch" >&2; exit 1
