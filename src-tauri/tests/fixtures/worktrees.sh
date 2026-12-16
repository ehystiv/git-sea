#!/bin/sh
# Builds in $1 a repo `main` (on branch main) with linked worktrees next to it:
#   feature   on branch feature
#   detached  HEAD detached on the first commit, locked
#   gone      on branch gone, whose folder was deleted
set -eu
dir="$1"
mkdir -p "$dir/main"
cd "$dir/main"
git init -q -b main
git config user.name "Fixture"
git config user.email "fixture@example.com"
git config commit.gpgsign false

echo one > a.txt && git add a.txt && git commit -q -m "first"
echo two > a.txt && git commit -q -am "second"

git worktree add -q -b feature ../feature
git worktree add -q --detach ../detached HEAD~1
git worktree lock ../detached
git worktree add -q -b gone ../gone
rm -rf ../gone
