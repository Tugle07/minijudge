# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

MiniJudge is a Codeforces-style automatic grader for C/C++/Python. A single **C grading core** (`core/`) is shared by two front ends: a **console app** (`console/` → `build/minijudge`, the submitted coursework artifact) and a **web app** (`web/`, the production site `oj.tuxstudy.site`). The web server never links the core directly — it shells out to `build/judge-cli` (a thin JSON wrapper around the core) or, in Docker, to a separate `judge` container over HTTP.

The authoritative, detailed docs are `README.md` (Vietnamese) and `docs/trien-khai-server.md` (deployment). Read those before large changes.

## Build & run

```bash
mingw32-make          # Windows (MinGW-w64); produces build/minijudge.exe + build/judge-cli.exe
make                  # Linux/macOS
```

The core compiles clean under `-std=c11 -O2 -Wall -Wextra`; keep it that way. Platform-specific sandboxing lives in `core/src/run-windows.c` (Job Object) and `core/src/run-posix.c` (`fork` + `setrlimit`).

```bash
build/minijudge                              # console grader
cd web && npm install && npm start           # web app on http://127.0.0.1:3000 (needs judge-cli built)
```

The web server binds `127.0.0.1` only by default. Key env vars: `PORT`, `HOST`, `DATA_DIR`, `PROBLEMS_DIR`, `CUSTOM_PROBLEMS_DIR`, `JUDGE_BIN`, `JUDGE_URL` (when set, grading goes to the judge container instead of the local binary), `ADMIN_USERS`, `REGISTER_CODE`, `COOKIE_SECURE`, `TRUST_CLOUDFLARE`.

## Tests

```bash
bash scripts/test-samples.sh     # grades known-good sample submissions against expected verdicts (run on Linux)
cd web && npm test               # node --test integration suite: real server + real judge (8 student + 5 admin flows)
```

There is no linter; correctness is gated by the integration tests and clean C compilation. Run a single web test with `node --test web/test/<name>.test.js` from the repo root.

## Web architecture (the part that needs reading several files)

- **Engine:** Node ≥22.13 using the built-in `node:sqlite` (`DatabaseSync`), no external DB. Schema + migrations live in `web/lib/database.js` (WAL mode; `CREATE TABLE IF NOT EXISTS` + additive `ALTER` migrations — never destructive). `server.js` wires every `lib/*` service into the `routes/*` routers.
- **Problems live in the database, not the repo.** On startup `problem-db.js` ingests `problems/` (repo bank) and the custom-problem dir into SQLite, then *writes them back out* to `PROBLEMS_DIR` / `CUSTOM_PROBLEMS_DIR` so the judge (which has no DB access) can read `.in`/`.out` files. `problems/sets.json` and `index.txt` are first-run seed only; edits made in the Admin UI are the source of truth thereafter.
- **Grading queue:** `lib/judge-queue.js` runs up to `JUDGE_CONCURRENCY` submissions at once; CPU-time limited. In dev it calls `judge-cli` locally; in prod it `fetch`es the isolated `judge` container.
- **Admin bootstrap:** usernames in `ADMIN_USERS` are promoted to `admin` **only when no admin exists yet** (so manually demoting an admin is not reverted on the next deploy). After that, roles are managed in the Users page.
- **Classroom permission model** (`routes/classroom-routes.js`): roles are `admin`, `owner` (class creator), `co` (co-teacher, must be a `teacher` and have accepted an invite), `ta` (teaching assistant, can be a student of that same class). Capabilities are declared in the `CAN` object and checked via `can(cap, cls, user)`; the `classroom_teachers` table carries `kind` ('co'/'ta') + `status` ('active'/'pending'). **Admin is read-only on classes** — admins view/stat everything but cannot modify class membership or assignments; they may only ban/reset passwords on accounts. Preserve this boundary.
- **Front end** is plain HTML + ES modules under `web/public/` (no framework). The code editor is a pre-bundled CodeMirror 6 at `web/public/vendor/codemirror.js`; rebuild only when bumping the library: `cd web && npm run build:editor` (source in `web/editor-src/`).

## Deploy (do not run casually)

Production runs **only** on the secondary PC (`192.168.1.8`) via Docker, never on this (main) machine — the judge executes untrusted student code, so the Windows build is never exposed to a network. Three containers: `web` (SQLite, port `127.0.0.1:8080`), `judge` (read-only, no network, `cap_drop: ALL`), `tunnel` (Cloudflare). Users reach it only through the tunnel.

- **Staging** (port 8081, separate volumes `minijudge-staging`): `bash scripts/deploy-staging.sh` bundles the current committed branch, ships it over SSH→WSL, and rebuilds. It refuses to run with uncommitted changes. View via `ssh -N -L 8081:127.0.0.1:8081 acc5k@192.168.1.8`.
- **Production** is a similar git-bundle → scp → WSL → `docker compose build/up web` flow. Always deploy when the judge queue is empty; back up the DB first (`VACUUM INTO` to `/root/backups/`); expect ~12s downtime.
- **Cloudflare caches static assets for a day, including the `?v=` query string.** When you change a file under `web/public/`, bump its `?v=N` in the referencing HTML (`index.html`, `admin.html`, …) to a number never used before, or users keep the stale asset.

## Repo conventions & hard rules

- Commit messages: conventional commits (`feat:`, `fix:`, `docs:`, …), no AI references in the message body.
- `main` tracks `dev/main` (private). The public GitHub repo is **submission-only** — never push to it. (See memory: MiniJudge repos & deploy layout.)
- **Testing against a live DB is forbidden.** Never test with existing accounts on staging or production. Create throwaway `zz_test_*` accounts, then delete them plus their sessions/memberships/created rows afterward. (See memory: Test with throwaway accounts only.)
- Never delete, overwrite, or print secrets: `minijudge.env`, `token_utc2.json`, `bot_config.json`, `.env*`, Google OAuth json, SSH keys.
- Update `SYSTEM_REGISTRY.md` on handover / structural changes.

## Problem authoring

Each problem is a folder under `problems/<ID>/`: `problem.txt` (title, `time_ms`, `memory_mb`, `tests=N`, `difficulty`, `samples=`), `statement.md`, optional `hint.md`, and `tests/<n>.in` / `<n>.out`. Tests listed in `samples=` are revealed as examples; on a WA at a sample test the web UI shows the student their failing line, hidden tests never leak. Most banks are generated by seeded Python scripts in `scripts/` (e.g. `generate-problems.py`) — add problems by extending the script's problem list, not by hand.
