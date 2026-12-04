#!/bin/sh
# Builds a repo in $1 whose HEAD reflog holds a ghost: a commit dropped by `git reset --hard`,
# reachable from no ref any more.
set -eu
dir="$1"
mkdir -p "$dir"
cd "$dir"
git init -q -b main
git config user.name "Fixture"
git config user.email "fixture@example.com"
git config commit.gpgsign false

echo one > a.txt && git add a.txt && git commit -q -m "base"
echo two > a.txt && git commit -q -am "dropped work"
git reset -q --hard HEAD~1
git checkout -q -b feature
echo three > b.txt && git add b.txt && git commit -q -m "feature work"
git checkout -q main
