#!/bin/sh
# Builds in $1 a repository "lib" with commits l1..l4 and a superproject "super" that uses it as
# the submodule "deps/lib" (named "libmod", so its repository is .git/modules/libmod):
#   "add lib"     adds the submodule at l1
#   "bump lib"    moves it forward to l3 (l2 and l3 come in)
#   "rewind lib"  moves it back to l2 (l3 goes out)
#   "add vendor"  adds a pointer at "vendor" to a commit no repository here has
#   "drop lib"    removes the submodule, on the branch "dropped"; main keeps it checked out
set -eu
dir="$1"
mkdir -p "$dir"
cd "$dir"

git init -q -b main lib
cd lib
git config user.name "Fixture"
git config user.email "fixture@example.com"
git config commit.gpgsign false
for n in 1 2 3 4; do
  echo "$n" > f.txt && git add f.txt
  GIT_COMMITTER_DATE="2024-01-0${n}T10:00:00Z" GIT_AUTHOR_DATE="2024-01-0${n}T10:00:00Z" \
    git commit -q -m "l$n"
done
l1=$(git rev-parse HEAD~3)
l2=$(git rev-parse HEAD~2)
l3=$(git rev-parse HEAD~1)
cd ..

git init -q -b main super
cd super
git config user.name "Fixture"
git config user.email "fixture@example.com"
git config commit.gpgsign false
echo root > README && git add README && git commit -q -m "root"
git -c protocol.file.allow=always submodule add -q --name libmod ../lib deps/lib
git -C deps/lib checkout -q "$l1"
git add deps/lib && git commit -q -m "add lib"
git -C deps/lib checkout -q "$l3"
git add deps/lib && git commit -q -m "bump lib"
git -C deps/lib checkout -q "$l2"
git add deps/lib && git commit -q -m "rewind lib"
git update-index --add --cacheinfo 160000,1111111111111111111111111111111111111111,vendor
git commit -q -m "add vendor"
git checkout -q -b dropped
git rm -q deps/lib && git commit -q -m "drop lib"
git checkout -q main
git -c protocol.file.allow=always submodule update -q
