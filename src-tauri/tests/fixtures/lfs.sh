#!/bin/sh
# Builds a repo in $1 with a Git LFS pointer file, without needing Git LFS installed:
#   add      model.bin, a pointer to 1048576 bytes, and notes.txt
#   grow     model.bin now points to 2097152 bytes
set -eu
dir="$1"
mkdir -p "$dir"
cd "$dir"
git init -q -b main
git config user.name "Fixture"
git config user.email "fixture@example.com"
git config commit.gpgsign false

pointer() {
  printf 'version https://git-lfs.github.com/spec/v1\noid sha256:%s\nsize %s\n' "$1" "$2"
}

pointer 4d7a214614ab2935c943f9e0ff69d22eadbb8f32b1258daaa5e2ca24d17e2393 1048576 > model.bin
printf 'plain text\n' > notes.txt
git add . && git commit -q -m "add"

pointer 1f2ec50a4cbd4c3b8a1e2f0e6f4b9a0c3d6e8f7a5b4c3d2e1f0a9b8c7d6e5f4a 2097152 > model.bin
git add . && git commit -q -m "grow"
