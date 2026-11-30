# My EdgeEver: build & deploy cheat sheet

Server: https://edgeever.roscaywood.workers.dev (Cloudflare auto-deploys every push to `main`).

## 1. Run locally (try changes)

```bash
cd ~/Documents/edgeever/edgeever
bun install
bun run dev
```

Open http://127.0.0.1:5173. Local data only, not your real notes.
Against your real server instead: `EDGE_EVER_INSTANCE=<name> bun run dev:remote`.

## 2. Check before deploy

```bash
bun run typecheck && bun run lint && bun run test:bulk && bun run build:web
```

Stop if any fail.

## 3. Deploy web + phone + server

```bash
git add -A && git commit -m "describe change"
git push origin main
```

Wait ~5 min, then check it is live: `build` must equal the commit.

```bash
curl -s https://edgeever.roscaywood.workers.dev/api/health
git rev-parse --short=12 HEAD
```

Push rejected → `git pull --rebase origin main`, push again.
Push asks for a password → remote must be SSH: `git remote set-url origin git@github.com:roscaywood/edgeever.git`.

## 4. Phone (Home Screen web app)

After a deploy: open app online, wait ~15 s, close, reopen online once more.
Then it works offline; edits sync when back online.

## 5. Desktop app (Mac)

```bash
CSC_IDENTITY_AUTO_DISCOVERY=false bun run build:desktop:custom
```

Quit EdgeEver → open `release/desktop/EdgeEver-*-mac-arm64.dmg` → drag to Applications → Replace.
Always use `:custom` (auto-update off). Never click "Restart to Update" — the official release would replace your build.
Quit the app before running `bun run dev:desktop` (they share data).

## 6. Re-import from Evernote

```bash
cd ~/Documents/edgeever/evernoteBackup_old
evernote-backup sync
evernote-backup export --overwrite ../evernoteBackup
cd ~/Documents/edgeever/edgeever
bun scripts/evernote-import-dry-run.mjs ~/Documents/edgeever/evernoteBackup
```

Dry run writes nothing; check its report. Then in the app: Settings → Backup & Import → Evernote, pick the .enex files.

## 7. iPhone native app (optional)

Needs Xcode. See `apps/ios/README-custom.md`.

## 8. Code map (for Claude)

After code changes: `graphify update .`

More detail: `AGENTS.md` (Codebase Map), `docs/release.md`.
