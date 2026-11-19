# Repository Guidelines

## Project Structure & Module Organization

MiniJudge combines a C11 judging core with a Node.js web application. Shared judging logic is in `core/include/` and `core/src/`; the interactive console is in `console/`, and the JSON command-line bridge is in `cli/`. The Express/SQLite application, browser assets, and integration tests are under `web/` (`web/test/` for tests). The isolated worker is in `judge/`. Problem statements and test data use `problems/<ID>/`; reusable submissions are in `samples/`. Build and data-generation helpers live in `scripts/`, deployment and architecture material in `docs/`, and container definitions in `docker/`.

## Build, Test, and Development Commands

- `mingw32-make` on Windows or `make` on Linux/macOS builds `build/minijudge` and `build/judge-cli`.
- `make clean` removes generated binaries.
- `cd web && npm install && npm start` installs dependencies and runs the web server at `127.0.0.1:3000`. Build the C binaries first.
- `bash scripts/test-samples.sh` checks known verdicts against sample submissions.
- `cd web && npm test` runs the Node integration suite; run one file with `node --test test/api.test.js`.
- `cd web && npm run build:editor` rebuilds the bundled CodeMirror editor after dependency changes.

## Coding Style & Naming Conventions

Use C11 with four-space indentation and keep GCC `-Wall -Wextra` clean. Use snake_case for C symbols and filenames. Web code is ES modules with two-space indentation, semicolons, and single-quoted strings; use kebab-case for route filenames and descriptive camelCase for JavaScript variables/functions. Match surrounding code and avoid introducing a formatter or framework without discussion.

## Testing Guidelines

Name web tests `*.test.js` and keep fixtures in `web/test/fixtures/`. Integration tests use temporary databases and the real judge binary, so build before running them. There is no separate coverage threshold or linter; passing tests, syntax checks, and warning-free C compilation are the project gates.

## Commit & Pull Request Guidelines

Use concise Conventional Commits with an optional scope, such as `feat(web): add contest filter`, `fix(ui): correct empty output`, or `docs: update deployment steps`. Pull requests should explain user-visible behavior, identify affected areas, list validation commands, and include screenshots for UI changes. Keep unrelated generated files, local databases, credentials, and build output out of commits.

## Security & Configuration

The judge executes untrusted submissions. Never expose a Windows judge to the Internet; use the Linux Docker deployment described in `docs/trien-khai-server.md`. Keep `.env`, OAuth credentials, databases, and student data local, and use temporary accounts/data for integration work.

