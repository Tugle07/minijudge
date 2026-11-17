# MiniJudge P1b: Tách 3 Workspace Quản trị (`Admin` · `Giảng viên` · `Trợ giảng`) & Chuẩn hóa Design System Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild `/admin.html` from a single database-table dump into 3 dedicated role-driven workspaces (`Admin Console`, `Teacher Studio` with unified 3-tab `Học liệu giảng dạy` + 2-column classroom layout, and sidebar-free `TA Helpdesk` with a struggling-student Support Queue), remove `.no-*` CSS permission hacks, harmonize remaining inline styles into Design Tokens, and delete dead login-scene files.

**Architecture:** Introduce `web/public/js/admin/workspaces.js` to resolve active persona (`admin` | `teacher` | `ta`) from `state.me` and configure distinct navigation groups, default routes, headers, and mobile access rules in `admin/main.js`. Split `teacher` course/set/problem UX into `web/public/js/admin/materials.js`, refactor `classes.js` detail view into a 2-column layout with a backend-powered TA Support Queue endpoint (`GET /api/classes/:id/support-queue`), and purge all `.no-create` / `.no-assist` CSS rules and dead legacy files.

**Tech Stack:** Node.js (`>=22.13`, `node --test`, Express, SQLite), Vanilla ES Modules (`web/public/js/admin/`), Pure CSS custom properties (`tokens.css`, `theme.css`, `admin.css`).

**Spec:** [2026-11-18-ui-rbac-restructure-design.md](../specs/2026-11-18-ui-rbac-restructure-design.md)  
**Prerequisite:** Complete [P0 Bugfix & RBAC Hardening](./2026-11-18-p0-bugfix-and-rbac-hardening.md) first so backend ownership rules (`admin-problem-routes.js`, `admin-routes.js`) are enforced.

## Global Constraints

- Implement **Phương án A (`Role-First Studio`)** inside `/admin.html`—do not duplicate 3 separate HTML files.
- Never hide privileged buttons via CSS (`.no-create`, `.no-assist`, `.no-grades`, `.no-manage`, `.no-delete` must be deleted completely from `admin.css` & `classes.js`); render controls strictly from role/capability flags.
- Preserve backwards compatibility for deep links like `/admin.html#/classes/:id`, `/admin.html#/dash`, `/admin.html#/probs`, `/admin.html#/courses`, `/admin.html#/sets` (redirecting `teacher` from `#/courses|sets|probs` smoothly into `#/materials?tab=...` and redirecting `ta` away from admin-only hashes).
- Delete unused `login-scene.js`, `login-scene.css`, `book-reader.js`, `content/books.json` only after confirming zero active references anywhere in `web/public/`.
- Test on Windows via `cmd /c "cd web && node --test test/<file>.test.js"`.

## Review Focus

- A user whose system role is `'teacher'` AND who is also assigned `'ta'` in a colleague's class views `Teacher Studio`: class cards and 2-column class detail must clearly tag per-class role (`Chủ nhiệm` / `Đồng quản lý` / `Trợ giảng`) and downgrade actions cleanly on the TA-only class without losing `Teacher Studio` sidebar.
- A `'student'` with `taClasses > 0` enters `/admin.html` -> sees `TA Helpdesk` directly (no Admin sidebar, no `"Tạo lớp"` CTA, defaults into `Hàng đợi hỗ trợ`), and cannot access `#/users`, `#/settings`, `#/materials`, or `#/dash` even by typing the hash manually.
- An `'admin'` opens `#/classes` or `#/classes/:id` -> clearly framed as `"Giám sát lớp học (Chỉ đọc)"`, no `"Vào quản lý lớp"` wording or edit/create/sync buttons rendered.
- In `Teacher Studio` (`#/materials?tab=probs`), dividing `"Bài tôi tạo"` vs `"Thư viện đề dùng chung"` must render ZERO `"Xóa"` or `"Thư viện"` buttons on library/repo problems so teachers never trigger 403 errors.
- Mobile (`<900px`) for `'teacher'` and `'ta'` must stay functional for approving student join requests, inspecting the TA support queue, resetting class student passwords, and viewing live contest monitoring instead of locking the entire panel behind `"Trên điện thoại chỉ xem Tổng quan"`.

---

### Task 1: Backend Support for 3 Workspaces (Class Role Metadata + TA Support Queue + Teacher Hub Stats)

**Files:**
- Modify: `web/routes/classroom-routes.js` (enrich `GET /api/classes` with `myKind`, `teacherName`, `pendingRequests`, `stuckCount`; add `GET /api/classes/:id/support-queue`)
- Modify: `web/lib/admin-stats.js` (return teacher-scoped `pendingRequests`, `upcomingDeadlines`, `strugglingStudents` when `teacher`)
- Create: `web/test/workspaces-rbac.test.js`

**Interfaces:**
- Consumes: `CAN` permission matrix & `class_staff` view in `classroom-routes.js` and `web/lib/database.js`.
- Produces:
  - `GET /api/classes` rows include `{ ..., myKind: 'owner'|'co'|'ta'|'admin_readonly', teacherName, pendingRequests, stuckCount }`
  - `GET /api/classes/:id/support-queue` -> `{ items: [{ userId, username, fullName, problemId, problemTitle, failCount, lastVerdict, lastSubId, lastAt }] }` accessible to class owner, co-manager, TA, and admin (read-only).

- [ ] **Step 1: Write failing integration tests in `web/test/workspaces-rbac.test.js`**

```js
// Assert:
// 1. Class has Owner Teacher A, Co-manager Teacher B, TA Student S1, Student S2, outsider Student S3.
// 2. S2 submits 3 consecutive WA/CE attempts on a class assignment problem ->
//    GET /api/classes/:id/support-queue called by S1 (TA) and Teacher A returns 200 containing S2 with failCount >= 3.
// 3. Outsider S3 calling GET /api/classes/:id/support-queue receives 403.
// 4. GET /api/classes called by Admin returns myKind === 'admin_readonly'; Teacher A gets 'owner'; Teacher B gets 'co'; S1 gets 'ta'.
// 5. Teacher dashboard GET /api/admin/dashboard includes scoped `pendingRequests` and `strugglingStudents` for Teacher A's classes only.
```

- [ ] **Step 2: Run the test file to verify failure**

Run: `cmd /c "cd web && node --test test/workspaces-rbac.test.js"`
Expected: FAIL (404 on `/support-queue`, missing `myKind`).

- [ ] **Step 3: Implement `support-queue`, `myKind`, and teacher dashboard aggregates**

1. In `web/routes/classroom-routes.js`: compute `myKind`, `teacherName`, `pendingRequests`, and `stuckCount` on `GET /api/classes`, and implement `GET /api/classes/:id/support-queue` aggregating enrolled students with recent non-AC streaks (`>= 2` consecutive or `>= 3` total unresolved attempts in last 14 days on active assignments) ordered by latest attempt.
2. In `web/lib/admin-stats.js`: include teacher-scoped `pendingRequests` count and `strugglingStudents` list in `teacher` dashboard stats (kept scoped strictly to classes where `user.id` is owner/co-manager).

- [ ] **Step 4: Run tests to verify pass and commit**

Run: `cmd /c "cd web && node --test test/workspaces-rbac.test.js"`
Expected: PASS on all assertions.

```bash
git add web/routes/classroom-routes.js web/lib/admin-stats.js web/test/workspaces-rbac.test.js
git commit -m "feat(workspaces): add per-class role metadata, teacher hub metrics & TA support-queue API"
```

---

### Task 2: Persona Workspace Router (`workspaces.js`), New Shells & Mobile Unlock (`admin/main.js`, `admin.css`)

**Files:**
- Create: `web/public/js/admin/workspaces.js`
- Modify: `web/public/js/admin/main.js:14-203`
- Modify: `web/public/css/admin.css:1-426`
- Modify: `web/public/admin.html` (bump version/layout support if needed)

**Interfaces:**
- Produces: Pure helper `resolveWorkspace(user, hash)` returning `{ mode: 'admin'|'teacher'|'ta', roleLabel, defaultRoute, allowedRoutes, navGroups, mobileAllowedRoutes, redirectHash }`.

- [ ] **Step 1: Write unit tests for `resolveWorkspace` route guards in `web/test/workspaces-rbac.test.js`**

```js
// Assert pure workspace routing matrix:
// - admin -> mode 'admin', 3 sidebar groups, default '#/dash', allowed includes 'users' & 'settings'.
// - teacher -> mode 'teacher', 4 nav items (dash+classes hub, materials, contests, subs), default '#/dash',
//   hashes '#/courses'|'#/sets'|'#/probs' resolve to redirectHash '#/materials?tab=...', '#/users'|'#/settings' blocked -> '#/dash'.
// - student with taClasses > 0 -> mode 'ta', no sidebar groups (topbar class workspace), default '#/classes',
//   '#/dash'|'#/users'|'#/materials'|'#/contests'|'#/subs'|'#/settings' blocked -> '#/classes'.
// - mobile (width < 900) allows teacher & ta on classes/requests/support-queue/monitor instead of trapping on dash notice.
```

- [ ] **Step 2: Run unit test to confirm failure before module creation**

Run: `cmd /c "cd web && node --test test/workspaces-rbac.test.js"`
Expected: FAIL (`workspaces.js` missing).

- [ ] **Step 3: Create `web/public/js/admin/workspaces.js` & refactor `web/public/js/admin/main.js`**

1. Export pure `resolveWorkspace(user, hash)` and `navMarkupForWorkspace(...)` from `workspaces.js` (DOM-free helpers testable directly in Node).
2. In `web/public/js/admin/main.js`:
   - Replace `ALL_PAGES`, `getPages`, and unused `roleLabel` (L47–51) with `resolveWorkspace`.
   - Render visible Role Badge in header/sidebar (`⚙ Quản trị hệ thống` · `🎓 Không gian Giảng dạy` · `🤝 Không gian Trợ giảng`) + `"← Về trang học tập"` button.
   - Render 3 grouped nav sections for `admin`, 4 streamlined links for `teacher`, and **clean topbar-only shell (no redundant sidebar)** for `ta`.
   - Replace the `<900px` mobile block (L99, L129) so `teacher` and `ta` can operate classroom join approvals, support queue, student password reset, and live contest monitoring seamlessly on tablet/mobile (only blocking heavy desktop editors like `materials`/`prob-editor` with a clear hint card).
3. In `web/public/css/admin.css`: remove `.no-create`, `.no-assist`, `.no-grades`, `.no-manage`, `.no-delete` (L418–422) and add styles for `.ws-badge`, `.side-group-label`, `.ta-shell` (sidebar-less top workspace), and `.class-2col` layout.

- [ ] **Step 4: Run tests & syntax checks, then commit**

Run: `cmd /c "cd web && node --test test/workspaces-rbac.test.js && node --check public/js/admin/workspaces.js && node --check public/js/admin/main.js"`
Expected: PASS and exit 0.

```bash
git add web/public/js/admin/workspaces.js web/public/js/admin/main.js web/public/css/admin.css web/public/admin.html web/test/workspaces-rbac.test.js
git commit -m "feat(admin-shell): separate Admin Console, Teacher Studio & TA Helpdesk shells"
```

---

### Task 3: `Teacher Studio` — Teaching Hub (`dash.js`), Student Reset Entry & 3-Tab `Học liệu giảng dạy` (`materials.js`)

**Files:**
- Create: `web/public/js/admin/materials.js`
- Modify: `web/public/js/admin/dash.js:1-296`
- Modify: `web/public/js/admin/courses.js` (expose composable mount/tab renderers + role-aware titles for `Khóa học mẫu` vs `Khóa học của tôi`)
- Modify: `web/public/js/admin/sets.js` (suppress system `sets-order` drag/save when `teacher`, reuse inside Materials tab)
- Modify: `web/public/js/admin/probs.js:1-296` (split `Bài tôi soạn` vs `Thư viện đề dùng chung`; zero `toggle-library` or `Xóa` buttons for `teacher`)
- Modify: `web/public/js/admin/prob-editor.js:90-105` (hide `Xóa bài` / read-only guard when `teacher` previews shared library problem)

**Interfaces:**
- Consumes: `/api/admin/dashboard`, `/api/admin/courses`, `/api/admin/sets`, `/api/admin/problems`, `workspaces` context (`ctx.workspace.mode`).
- Produces: `#/materials?tab=courses|sets|probs` rendering unified 3-tab teaching content workspace for `teacher`; `Teaching Hub` dashboard in `dash.js` when `teacher`; role-accurate headings for `admin` (`Khóa học mẫu`, `Khối bài chuẩn`, `Thư viện đề`).

- [ ] **Step 1: Refactor `probs.js`, `prob-editor.js`, `courses.js`, and `sets.js` to accept role-aware sub-mounting**

1. In `probs.js`: when `mode === 'teacher'`, split into two clear sub-tabs (`Bài tôi soạn` — full CRUD; `Thư viện đề dùng chung` — read-only preview + copy/add-to-set action ONLY, removing `toggle-library` [L65] and `Xóa (Thùng rác)` [L78]). Keep full library & trash management for `admin`.
2. In `prob-editor.js` (around L94): hide `Xóa bài` unless `admin` or custom problem owner, and render read-only view cleanly when `teacher` opens a shared library problem.
3. In `sets.js` & `courses.js`: export renderers callable both standalone (`admin`) and inside `materials.js` tabs (`teacher`), disabling global `PUT /api/admin/sets-order` UI for `teacher`.

- [ ] **Step 2: Create `web/public/js/admin/materials.js` (`Học liệu giảng dạy` 3-tab hub)**

Render top segmented tabs: `📘 Khóa học của tôi` · `🗂️ Khối bài tập` · `📝 Ngân hàng bài tập` (`?tab=courses|sets|probs`), preserving filter/sub-route URL state seamlessly.

- [ ] **Step 3: Upgrade `web/public/js/admin/dash.js` for `Teacher Teaching Hub` vs `Admin System Overview`**

When `teacher`: lead with actionable today cards (`Yêu cầu chờ duyệt vào lớp`, `Bài kiểm tra sắp mở/đóng`, `Sinh viên cần chú ý`) + class quick-cards (`Sinh viên`, `Giao bài`, `Bảng điểm`) + shortcut button `"Quản lý SV & Reset MK trong lớp"` (no broken link to admin `#/users`). Keep Admin view focused on system-wide Judge stats, 24/7 punch card, and hardest problems.

- [ ] **Step 4: Syntax-check all modified admin modules & commit**

Run: `cmd /c "cd web && node --check public/js/admin/materials.js && node --check public/js/admin/dash.js && node --check public/js/admin/courses.js && node --check public/js/admin/sets.js && node --check public/js/admin/probs.js && node --check public/js/admin/prob-editor.js"`
Expected: Exit 0 across all 6 files.

```bash
git add web/public/js/admin/materials.js web/public/js/admin/dash.js web/public/js/admin/courses.js web/public/js/admin/sets.js web/public/js/admin/probs.js web/public/js/admin/prob-editor.js
git commit -m "feat(teacher-studio): add 3-tab Học liệu giảng dạy hub, Teaching Hub & split problem library"
```

---

### Task 4: Refactor `classes.js` into 2-Column Layout + Explicit `TA Helpdesk` (`Hàng đợi hỗ trợ`) & `Admin Read-Only Inspector`

**Files:**
- Modify: `web/public/js/admin/classes.js:1-1731` (or extract helper modules `classes-detail.js` / `ta-helpdesk.js` to break up the 1,731-line monolith cleanly)
- Modify: `web/public/js/admin/subs.js` (ensure `teacher` sees scoped class filter & clickable code preview; support jumping from TA queue)
- Modify: `web/public/js/admin/users.js` (add role-tab filters `Admin / Giảng viên / Trợ giảng / Sinh viên` cleanly for `admin`)

**Interfaces:**
- Consumes: `GET /api/classes`, `GET /api/classes/:id/support-queue`, `GET /api/admin/users`.
- Produces: 2-column classroom detail workspace (`220px` left nav rail + right content pane); `TA Helpdesk` landing on `Hàng đợi hỗ trợ`; strict conditional rendering (zero `.no-*` class dependencies); Admin read-only inspector with teacher filter & `"Xem giám sát (Chỉ đọc)"`.

- [ ] **Step 1: Modularize & redesign `classes.js` for the 3 distinct personas**

1. Remove ALL `.no-grades`, `.no-manage`, `.no-assist`, `.no-delete`, `.no-create` class toggles (L83–84, L221–224). Every button (Create Class, Import Students, Edit/Delete Assignment, Export ZIP/Grades, Manage Co-Managers/TAs, Google Classroom Sync) renders ONLY when the underlying JS permission boolean (`isOwnerOrCo`, `perms.assist`, `perms.grades`, `isAdminReadOnly`) allows it.
2. **List view:**
   - **Admin:** Shows filter by Teacher + `"Giám sát lớp học (Chỉ đọc)"` banner + card CTA `"Xem giám sát (Chỉ đọc)"`.
   - **Teacher:** Shows role badge per card (`Chủ nhiệm` / `Đồng quản lý` / `Trợ giảng lớp này`), pending count pill, and 3 quick buttons (`Sinh viên`, `Giao bài`, `Bảng điểm`).
   - **TA (`mode === 'ta'`):** Shows class switcher cards with supervising Teacher name, granted capability pills (`✓ Duyệt SV`, `✓ Giao bài`, `👁 Bảng điểm`), and `stuckCount` support alerts.
3. **Class detail 2-column layout (Teacher & Admin) + `TA Helpdesk` tabs:**
   - Replace cramped 7 horizontal tabs with Left Rail (`220px`: class card, invite code copy, Google Sync status, vertical section links) + wide Right Pane.
   - Add **`Hàng đợi hỗ trợ` (Support Queue)** tab powered by `GET /api/classes/:id/support-queue` (default tab when a TA opens a class, also visible to Teacher) showing struggling students (`failCount >= 2/3`), last verdict badge, and 1-click code drawer inspection.
   - Keep `Teacher` password-reset trigger accessible inside the Class Students tab via the teacher-scoped endpoint.

- [ ] **Step 2: Add Role Filter Tabs to `web/public/js/admin/users.js`**

For `Admin Console`, add quick role filter tabs (`Tất cả`, `Quản trị`, `Giảng viên`, `Trợ giảng đang gán`, `Sinh viên`) on `#/users` so Admin can audit teaching staff cleanly.

- [ ] **Step 3: Syntax-check & verify integration test suite, then commit**

Run: `cmd /c "cd web && node --test test/workspaces-rbac.test.js && node --check public/js/admin/classes.js && node --check public/js/admin/subs.js && node --check public/js/admin/users.js"`
Expected: PASS and exit 0.

```bash
git add web/public/js/admin/classes.js web/public/js/admin/subs.js web/public/js/admin/users.js
git commit -m "feat(classes,ta): 2-column class detail, TA Support Queue, role tabs & remove CSS RBAC hacks"
```

---

### Task 5: Design Token Harmonization & Dead Code Cleanup (`login-scene.*`, `book-reader.js`, `books.json`)

**Files:**
- Modify: `web/public/js/views/class.js` (replace inline Tailwind hexes/radii with theme classes/tokens)
- Modify: `web/public/js/views/course.js` (replace inline hexes/radii with theme classes/tokens)
- Modify: `web/public/js/admin/classes.js` (replace remaining inline hexes/radii with `admin.css` classes/tokens)
- Delete: `web/public/js/views/login-scene.js`, `web/public/css/login-scene.css`, `web/public/js/views/book-reader.js`, `web/public/content/books.json`

- [ ] **Step 1: Verify zero active imports remain for the 4 dead login-scene/book-reader files**

Run PowerShell search confirming no `<script>`, `<link>`, or ES `import` outside those 4 files references them:

Run: `Get-ChildItem -Path web/public -Recurse -File | Select-String -Pattern "login-scene|book-reader|books\.json" | ForEach-Object { "$($_.Path):$($_.LineNumber)" }`
Expected: Only self-references inside `login-scene.js`, `login-scene.css`, `book-reader.js`.

- [ ] **Step 2: Replace inline hardcoded colors (`#16a34a`, `#0284c7`, `#ef4444`, `#f59e0b`) and ad-hoc `border-radius: 12px/14px` with CSS token classes in `class.js`, `course.js`, and `classes.js`**

Consolidate repeated badge/card status styles into reusable classes inside `theme.css` / `admin.css` using `var(--ac)`, `var(--wa)`, `var(--accent)`, `var(--ink)`, and `var(--bg2)`.

- [ ] **Step 3: Delete the 4 dead files & run final verification checks**

Remove `login-scene.js`, `login-scene.css`, `book-reader.js`, `content/books.json`, then run syntax checks + all new/unit test suites (`rbac-p0.test.js`, `friends-notifications.test.js`, `workspaces-rbac.test.js`, `contest.test.js`, `problem-db.test.js`).

Run: `cmd /c "cd web && node --test test/rbac-p0.test.js test/friends-notifications.test.js test/workspaces-rbac.test.js test/contest.test.js test/problem-db.test.js && node --check public/js/views/class.js && node --check public/js/views/course.js && node --check public/js/admin/classes.js"`
Expected: PASS and exit 0.

- [ ] **Step 4: Commit**

```bash
git add -A web/public/
git commit -m "chore(ui): harmonize design tokens across class/course views & prune dead login-scene files"
```
