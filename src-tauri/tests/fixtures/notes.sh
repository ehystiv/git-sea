#!/bin/sh
# Builds a repo in $1 with notes: "noted" has a note in refs/notes/commits, "plain" has none,
# and "fanned" has a note stored under a fan-out directory (ab/cdef…) like git writes when a
# notes tree grows large. "custom" has a note only in refs/notes/review.
set -eu
dir="$1"
mkdir -p "$dir"
cd "$dir"
git init -q -b main
git config user.name "Fixture"
git config user.email "fixture@example.com"
git config commit.gpgsign false

echo one > a.txt && git add a.txt && git commit -q -m "noted"
git notes add -m "Reviewed by Ada.

Deployed on Friday." HEAD
echo two > a.txt && git commit -q -am "plain"
echo three > a.txt && git commit -q -am "fanned"
echo four > a.txt && git commit -q -am "custom"
git notes --ref=review add -m "Only in review" HEAD

# Rewrite refs/notes/commits with a fan-out tree for "fanned".
fanned=$(git rev-parse HEAD~1)
prefix=$(echo "$fanned" | cut -c1-2)
rest=$(echo "$fanned" | cut -c3-)
blob=$(printf 'Fan-out note\n' | git hash-object -w --stdin)
sub=$(printf '100644 blob %s\t%s\n' "$blob" "$rest" | git mktree)
existing=$(git ls-tree refs/notes/commits)
tree=$(printf '%s\n040000 tree %s\t%s\n' "$existing" "$sub" "$prefix" | git mktree)
commit=$(echo "fan-out" | git commit-tree "$tree" -p refs/notes/commits)
git update-ref refs/notes/commits "$commit"
