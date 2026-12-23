#!/bin/sh
# Builds in $1 a repo `full` with five commits on main that each add a line to f.txt, and `clone`,
# a shallow clone of it with the last two.
set -eu
dir="$1"
mkdir -p "$dir/full"
cd "$dir/full"
git init -q -b main
git config user.name "Fixture"
git config user.email "fixture@example.com"
git config commit.gpgsign false

for n in 1 2 3 4 5; do
  echo "line $n" >> f.txt
  git add f.txt
  git commit -q -m "commit $n"
done
git clone -q --depth 2 "file://$PWD" ../clone
