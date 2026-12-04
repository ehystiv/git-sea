# Security policy

## Supported versions

Only the latest release gets fixes. The app updates itself, so most users run it.

## Reporting a vulnerability

Please don't open a public issue. Report it privately through
[GitHub's private vulnerability reporting](https://github.com/ehystiv/git-sea/security/advisories/new).

Include the version, your operating system and the steps to reproduce it. You will get an answer
within 7 days.

## What git-sea touches

- It reads repositories and never writes to them, except for the background `git fetch`, which
  updates remote branches and tags. It can be turned off in Settings.
- `git fetch` runs the system `git` with your own configuration and credentials. A repository's
  `.git/config` can make git run commands (for example `core.sshCommand`), so turn the background
  fetch off before opening a repository you don't trust.
- CI and pull request data is read from GitHub and GitLab with the token of the `gh` or `glab`
  CLI, or one you save in the app. A saved token is kept in the system keychain (Keychain, Secret
  Service or Credential Manager).
- Updates are downloaded from GitHub releases and installed only if their signature matches the
  public key built into the app.
- The app sends no telemetry.
