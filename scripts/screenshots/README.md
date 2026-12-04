# Screenshots

The screenshots in `docs/` and `site/screenshots/` come from the real UI on a demo repository, through the dev page `app.html`.

```sh
python3 scripts/screenshots/demo_repo.py /tmp/demo-repo          # a repository with feature branches, merges and tags
cd src-tauri && cargo run --release --example bench_walk -- /tmp/demo-repo - ../public/dev-data/demo.json && cd ..
pnpm dev &                                                        # Vite on port 1420
NOSIDE=1 node scripts/screenshots/shoot.cjs graph /tmp/graph.png dark 2 9   # view, output, scheme, scale, zoom steps
NOSIDE=1 node scripts/screenshots/shoot.cjs stats /tmp/stats.png dark 2
```

`shoot.cjs` needs Playwright with Chromium. `NOSIDE=1` hides the sidebar, whose pull requests and CI are fake on the dev page.
