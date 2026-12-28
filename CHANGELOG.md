# Changelog

Every release of git-sea, generated from the commit messages.

## 1.0.1 (2026-12-28)

### Dependencies

- **deps:** Update notify to 9.0.1 (#68)
- **deps:** Update Shiki, TanStack Virtual, TanStack Query, Zustand and the build tools (#69)

## 1.0.0 (2026-12-24)

### Fixes

- Open shallow clones, compare local changes as git stores them, keep tokens to their server; a token saved for a self-hosted GitHub or GitLab must be entered again (#66)

## 0.10.1 (2026-12-21)

### Dependencies

- **deps:** Update Tauri to 2.13.1, serde and tracing (#58)
- **deps:** Update the Tauri CLI, Vite and TanStack Virtual (#59)

## 0.10.0 (2026-12-21)

### Features

- **search:** Save searches and branch filters per repository (#57)
- **notifications:** Notify new commits on followed branches and failed CI (#60)
- **files:** Preview images in the diff and the file browser (#61)
- **a11y:** Read the selected commit aloud and add a high-contrast theme (#62)

## 0.9.0 (2026-12-17)

### Features

- **diff:** Mark moved lines (#52)
- **details:** List a moved submodule's commits and open it in a tab (#53)
- **sidebar:** List the other worktrees and open them in a tab (#54)
- **files:** Open a file or line in the editor (#55)

### Dependencies

- **deps:** Bump ureq in /src-tauri in the rust group (#48)
- **deps:** Bump the frontend group with 7 updates (#49)

## 0.8.0 (2026-12-12)

### Features

- **details:** Show whether a commit is signed (GPG, SSH, X.509) (#45)
- **details:** Release notes between two tags in the comparison (#46)
- **details:** History of a range of lines from the blame (#47)
- **graph:** First-parent view with merges that open (#50)

## 0.7.0 (2026-12-08)

### Features

- **files:** Recognise Git LFS pointer files (#41)
- **details:** Show Git notes of the commit (#42)
- **files:** Copy a permanent link to a file or line (#43)

### Documentation

- **readme:** Add shields.io badges (#39)

### Dependencies

- **deps:** Apply the Dependabot updates together (#40)

## 0.6.0 (2026-12-05)

### Features

- **reflog:** List where HEAD has been, with the ghost commits
- **i18n:** Accept community translations (#4)
- **onboarding:** A welcome tour at the first launch (#3)
- **details:** Link issue references and tracker keys in commit messages (#1)
- **settings:** Turn the background fetch off and copy diagnostics for a bug report (#6)

### Fixes

- **replay:** Space and Escape only in the tab in use, outside other dialogs (#37)

### Documentation

- **proposte:** The reflog view is done
- The proposals move to GitHub issues (#35)
- **site:** Support the project on Ko-fi (#36)

## 0.5.0 (2026-10-23)

### Features

- **authors:** Read co-authors from Co-authored-by trailers
- **files:** Browse every file of the selected commit
- **compare:** Compare from the common base, like git diff a...b
- **stats:** Most changed files and directories
- **graph:** Conventional Commits types, colours and filters
- **stats:** Heatmap of the changes over time
- **stats:** Releases, their rhythm and what is not released yet
- **sidebar:** List the refs worth cleaning up
- **stats:** Rank the most changed files by lines

### Documentation

- List the proposals still to evaluate
- Keep only the proposals still to do
- **site:** A guide to every view, shortcut and hidden command

## 0.4.5 (2026-10-22)

### Fixes

- **stats:** Use the whole width for the statistics

## 0.4.4 (2026-10-22)

### Fixes

- **stats:** Keep the details panel closed in the statistics view

## 0.4.3 (2026-10-21)

### Features

- **authors:** Name authors as .mailmap says
- **stats:** A statistics view with activity, hours and commits by author
- **cli:** Open repositories from a terminal with `git-sea`

### Documentation

- **site:** The statistics view, the terminal command and the view keys

## 0.4.2 (2026-10-19)

### Features

- **details:** Blame a file and follow renames in its history
- **details:** Show the branches and the first tag that hold a commit
- **graph:** Show pull and merge requests on their commits
- **replay:** Replay the history as it grew, and save it as a GIF or a video
- **replay:** Bring each commit in with the graph's arrival animation
- **replay:** Pick where the replay starts and ends, and how fast it goes
- **replay:** Record videos at 60 fps

### Fixes

- **details:** Show that the panel's link buttons can be clicked
- **replay:** Follow the size of the view when the window is resized
- **replay:** Draw a commit only once it is reached, with its links

## 0.4.1 (2026-10-19)

### Features

- **graph:** Follow HEAD and new commits after a reload
- **sidebar:** Collapse the sidebar to give the views the whole width
- **settings:** Keep animations running without the window's focus
- **app:** Show two repositories at once in a split view
- **titlebar:** Close a tab with a middle click

### Fixes

- **graph:** Show a commit's details when it is clicked again after its CI

## 0.4.0 (2026-10-17)

### Features

- **tabs:** Reopen the tabs at launch and reorder them by dragging
- **diff:** Highlight the changed words inside modified lines
- Compare two commits, show ahead/behind of the upstreams and file history
- Go back and forward through the selected commits
- Right-click menu on commits
- Bookmark commits
- **search:** Find the commits that add or remove a text
- **search:** Combine terms, filter by date and match regular expressions
- **search:** Search among the ancestors of a commit
- **cache:** Remove unused graph files and show the cache in the settings
- Say when a partial clone lacks the objects a command needs
- Update the app from GitHub releases
- **timeline:** Add the minimap
- Export the visible view as a PNG
- **sidebar:** Resize the sidebar to read long branch names
- Drag the zoom controls and the minimap to any corner
- **graph:** A clicked node bobs like a float pushed into the water
- **graph:** Ripples on the water around a clicked node
- **tabs:** Show the drag of a tab while it happens

### Fixes

- **details:** Keep a long parent summary from widening the panel
- **sidebar:** Keep the ahead/behind badges inside the sidebar
- No empty frame while a view is resized
- **i18n:** Call the graph's rows branches, not lanes
- **status:** Drop the lane count from the status bar

### Documentation

- List proposed features and improvements
- Remove the old project plan
- Mark the navigation and search proposals as done
- Mark the distribution and quality proposals as done
- Mark the view proposals as done

## 0.3.0 (2026-10-17)

### Features

- Support Windows
- English and Italian UI, with a settings dialog

### Fixes

- **windows:** Embed the app manifest in test binaries too

### Documentation

- Mention Windows on the site and in the README

## 0.2.0 (2026-10-17)

### Features

- Support Linux

### Fixes

- **watcher:** Ignore file opens and reads, which inotify reports on Linux

### Documentation

- **site:** Mirror the real app in the hero preview and fix mobile overflow
- Mention Linux on the site and in the README

## 0.1.0 (2026-10-16)

### Features

- Add read-only git graph viewer
- Add minimap, topology, timeline, command palette, search and filters
- **topology:** Animate opening and closing a run
- Local changes, background fetch and animated arrival of new commits
- Float the details panel above the views as a drawer
- Fish in the background and flow dots on their own canvas
- **ci:** Show workflows, their runs and where they would start
- Add app logo and icons

### Documentation

- Add project README
- Add CLAUDE.md with commands and architecture notes
- Add project site and GitHub Pages deploy

