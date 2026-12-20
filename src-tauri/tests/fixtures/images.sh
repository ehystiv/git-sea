#!/bin/sh
# Builds a repo in $1 with images, over two commits, and an image changed in the working copy:
#   first    logo.png (a tiny PNG), icon.svg, notes.txt
#   second   changes logo.png and icon.svg, renames notes.txt to photo.jpg with JPEG bytes
#   on disk  logo.png changed again, not staged
# The images are only their format's first bytes: the app recognises them by those bytes, and
# never decodes them.
set -eu
dir="$1"
mkdir -p "$dir"
cd "$dir"
git init -q -b main
git config user.name "Fixture"
git config user.email "fixture@example.com"
git config commit.gpgsign false
git config core.autocrlf false

printf '\211PNG\r\n\032\n\000\000\000\015IHDR' > logo.png
printf '<svg xmlns="http://www.w3.org/2000/svg">\n<rect width="1" height="1"/>\n</svg>\n' > icon.svg
printf 'not an image\n' > notes.txt
git add . && git commit -q -m "first"

printf '\211PNG\r\n\032\n\000\000\000\015IHDR\000\001' > logo.png
printf '<svg xmlns="http://www.w3.org/2000/svg">\n<circle r="1"/>\n</svg>\n' > icon.svg
git rm -q notes.txt
printf '\377\330\377\340\000\020JFIF\000' > photo.jpg
git add . && git commit -q -m "second"

printf '\211PNG\r\n\032\n\000\000\000\015IHDR\000\001\002' > logo.png
