#!/usr/bin/env bash
# 仅用于 Issue / Discussion 自动上下架。其他条目可以并发更新，但同一真源必须重新体检。
set -euo pipefail
base=$(git rev-parse HEAD^)
mapfile -d '' sources < <(git diff --name-only -z "$base" HEAD -- launches/)
(( ${#sources[@]} > 0 )) || exit 1
for attempt in 1 2 3; do
  git fetch origin main
  if ! git diff --quiet "$base" FETCH_HEAD -- "${sources[@]}"; then
    echo '体检后条目已更改，请重新执行上下架检查。' >&2
    exit 1
  fi
  git rebase FETCH_HEAD
  if git push origin HEAD:main; then exit 0; fi
  if (( attempt < 3 )); then sleep 5; fi
done
exit 1
