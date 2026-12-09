#!/bin/sh
# Builds a repo in $1 with: "plain", not signed; "forged", whose gpgsig header holds a PGP
# signature that matches nothing; and, when ssh-keygen can sign, "ssh signed", signed with an SSH
# key listed in the repo's allowed signers file (the file `ssh-signed` then exists in $1/.git).
set -eu
dir="$1"
mkdir -p "$dir"
cd "$dir"
git init -q -b main
git config user.name "Fixture"
git config user.email "fixture@example.com"
git config commit.gpgsign false

echo one > a.txt && git add a.txt && git commit -q -m "plain"

tree=$(git rev-parse HEAD^{tree})
parent=$(git rev-parse HEAD)
forged=$(printf '%s\n' \
  "tree $tree" \
  "parent $parent" \
  "author Fixture <fixture@example.com> 1700000000 +0000" \
  "committer Fixture <fixture@example.com> 1700000000 +0000" \
  "gpgsig -----BEGIN PGP SIGNATURE-----" \
  " " \
  " iQEzBAABCAAdFiEEAAAAAAAAAAAAAAAAAAAAAAAAAAAFAmVcAAAACgkQAAAAAAAA" \
  " =AAAA" \
  " -----END PGP SIGNATURE-----" \
  "" \
  "forged" | git hash-object -t commit -w --stdin)
git update-ref refs/heads/main "$forged"

if command -v ssh-keygen >/dev/null 2>&1; then
  key="$dir/.git/fixture-key"
  if ssh-keygen -q -t ed25519 -N "" -C fixture -f "$key" >/dev/null 2>&1; then
    printf 'fixture@example.com %s\n' "$(cat "$key.pub")" > "$dir/.git/allowed-signers"
    git config gpg.format ssh
    # The ssh-keygen found above, not a signing program set in the global config.
    git config gpg.ssh.program ssh-keygen
    git config user.signingkey "$key"
    git config gpg.ssh.allowedSignersFile "$dir/.git/allowed-signers"
    echo two > a.txt
    if git commit -q -S -am "ssh signed" 2>/dev/null; then
      touch "$dir/.git/ssh-signed"
    fi
  fi
fi
