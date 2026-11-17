# MiniJudge P1a: Navbar, Kết bạn, Chuông thông báo, Lọc Bài tập & Hồ sơ Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign the student topbar/mobile navigation to surface `Lớp học`, `Bài tập`, `Hồ sơ`, the `🔔` Notification Bell, and role-specific portal buttons; implement the Friends system (search by Name or ID/MSSV) and Notification polling; upgrade `#/problems` with 3-tier filtering (scopes, multi-tag, friends-solved, `% AC` sort, URL sync) and Neo-Brutalist styling; and upgrade `#/profile` + `#/home` + `editor.js` + `contests.js`.

**Architecture:** Add `friendships` and `notifications` SQLite tables in `web/lib/database.js` and REST endpoints in `web/routes/friend-routes.js` mounted in `web/server.js` (plus `unreadNotifications` count returned alongside `/api/me` / polled via `/api/notifications`). Replace `.topnav` absolute centering with Flexbox in `base.css`/`theme.css`, wire friend/bell/filter modules cleanly in `main.js`, `problems.js`, and `profile.js`, and keep legacy endpoints (`/api/submissions` array format and `/api/me/profile` 182-day `activity` array) 100% intact.

**Tech Stack:** Node.js (`>=22.13`, `node --test`, Express, SQLite), Vanilla ES Modules (`web/public/js/`), Pure CSS custom properties (`tokens.css`, `base.css`, `theme.css`, `pages.css`).

**Spec:** [2026-11-18-ui-rbac-restructure-design.md](../specs/2026-11-18-ui-rbac-restructure-design.md)  
**Prerequisite:** Complete [P0 Bugfix & RBAC Hardening](./2026-11-18-p0-bugfix-and-rbac-hardening.md) first so `taClasses`, `#/classes` routing, and teacher profile visibility are live.

## Global Constraints

- Follow existing Neo-Brutalist design tokens (`--ink`, `--hard`, `--ac`, `--wa`, `--accent`, `--bg2`, `--bg3`) in `tokens.css` & `theme.css`—no Tailwind hardcoded hexes or third design language on `.probset*` / `.pf-*`.
- Zero overlap between `.brand`, `.topnav`, and `.user-menu` at `820px–1360px` desktop/tablet viewports even with 5 nav links, notification bell, role button, and long names.
- Never hardcode problem totals (`|| 352` removed in `problems.js`).
- Keep `GET /api/submissions` returning an array and `GET /api/me/profile` returning 182-day `activity` so existing `web/test/api.test.js` contracts stay unbroken.
- Test on Windows via `cmd /c "cd web && node --test test/<file>.test.js"`.

## Review Focus

- Friend search (`GET /api/users/search?q=`) queries with Vietnamese diacritics, ASCII substrings, or MSSV IDs when mutual pending requests exist -> must never create duplicate directional rows `(B->A)` if `(A->B)` is already `'pending'` or `'accepted'`.
- Clicking `Đồng ý` / `Từ chối` inside the Navbar Notification Bell popover updates unread badge count, friendship state, and `#/profile` Friends tab cleanly without a page reload, and stops polling cleanly when logged out or tab is hidden.
- Logging out of User A with `#/problems?tags=Mang,Chuoi&scope=friends` active and logging in as User B in the same browser session must drop User A's stale problem filters and refresh friend-solved problem IDs.
- Selecting multiple tags in `#/problems` combined with `scope=friends` or `difficulty` must filter using predictable intersection logic, show active filter chips, and clear all filters cleanly in 1 click.
- Opening a Python problem (`py`/`pypy3`) in `problem.js` / `editor.js` must not load C `stdio.h` autocomplete snippets or display `"Gợi ý từ khóa và hàm C khi gõ"`.

---

### Task 1: Database Schema & Backend API for Friends (Name/ID) + Notification Bell

**Files:**
- Modify: `web/lib/database.js` (create `friendships` & `notifications` tables + indexes)
- Create: `web/routes/friend-routes.js`
- Modify: `web/server.js` (mount friend & notification routes)
- Modify: `web/routes/auth-routes.js` (`GET /api/me` and `POST /api/login` include `unreadNotifications`)
- Create: `web/test/friends-notifications.test.js`

**Interfaces:**
- Consumes: `db` and `requireUser` auth middleware in `web/lib/auth.js`.
- Produces:
  - `GET /api/users/search?q=` -> `{ users: [{ id, username, fullName, role, taClasses, solved, friendStatus, friendshipId }] }`
  - `GET /api/friends` -> `{ friends: [...], incoming: [...], outgoing: [...] }`
  - `POST /api/friends/request` (`{ targetUserId }` or `{ username }`) -> `{ status: 'pending'|'accepted', friendshipId }`
  - `POST /api/friends/:id/accept`, `POST /api/friends/:id/reject`, `DELETE /api/friends/:userId`
  - `GET /api/notifications` -> `{ unreadCount, items: [{ id, type, actorId, actorUsername, actorName, refId, title, body, linkHash, readAt, createdAt }] }`
  - `POST /api/notifications/read` and `POST /api/notifications/:id/read`

- [ ] **Step 1: Write failing API tests in `web/test/friends-notifications.test.js`**

```js
// Assert in isolated server suite:
// 1. User A searches by fullName substring AND by username/ID via GET /api/users/search?q=...;
//    self is excluded, never exposes passwords/private tokens.
// 2. Self-friend request -> 400. A sends request to B -> 201 ('pending'); duplicate A->B -> 409/idempotent.
// 3. B checks GET /api/notifications -> unreadCount === 1 with type 'friend_request' referencing A.
// 4. Non-recipient C calling POST /api/friends/:id/accept receives 403/404.
// 5. B accepts -> status 'accepted'; A receives 'friend_accepted' notification; A & B appear in each other's GET /api/friends.
// 6. Post-accept unfriend DELETE /api/friends/:bId removes both sides cleanly.
// 7. Mark read (POST /api/notifications/:id/read and POST /api/notifications/read) sets unreadCount === 0.
```

- [ ] **Step 2: Run the test file to confirm it fails**

Run: `cmd /c "cd web && node --test test/friends-notifications.test.js"`
Expected: FAIL (404 endpoints / missing tables).

- [ ] **Step 3: Add `friendships` & `notifications` schema in `web/lib/database.js`**

Add idempotent `CREATE TABLE IF NOT EXISTS` statements following existing integer timestamp (`created_at INTEGER NOT NULL`) and `REFERENCES users(id) ON DELETE CASCADE` patterns:
- `friendships(id INTEGER PRIMARY KEY AUTOINCREMENT, requester_id INTEGER NOT NULL, addressee_id INTEGER NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending','accepted')), created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, UNIQUE(requester_id, addressee_id))`
- `notifications(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, type TEXT NOT NULL, actor_id INTEGER, ref_id TEXT, title TEXT NOT NULL, body TEXT, link_hash TEXT, read_at INTEGER, created_at INTEGER NOT NULL)` + `CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, read_at, created_at DESC);`

- [ ] **Step 4: Implement `web/routes/friend-routes.js`, mount in `web/server.js`, and expose `unreadNotifications` in `auth-routes.js`**

1. Match the route-module signature and error/field formatting style in `web/server.js` and sibling `web/routes/*-routes.js`.
2. In `/api/friends/request`: reject self-request (`400`); check bidirectional rows (`(requester_id=me AND addressee_id=other) OR (requester_id=other AND addressee_id=me)`): if `other->me` is already `'pending'`, auto-accept cleanly and notify `other` with `'friend_accepted'`; otherwise insert `'pending'` and create notification `'friend_request'` for `other`.
3. Only `addressee_id === req.user.id` may accept/reject a pending friendship; mark matching `friend_request` notifications as read when accepted/rejected.
4. Include `unreadNotifications` count on `GET /api/me` and `POST /api/login` user payload in `web/routes/auth-routes.js`.

- [ ] **Step 5: Run tests to verify pass, then commit**

Run: `cmd /c "cd web && node --test test/friends-notifications.test.js"`
Expected: PASS on all 7 assertions.

```bash
git add web/lib/database.js web/routes/friend-routes.js web/routes/auth-routes.js web/server.js web/test/friends-notifications.test.js
git commit -m "feat(social): add friendships & notifications DB schema and REST API"
```

---

### Task 2: Flexbox Navbar, Notification Bell Popover (Polling 35s), Mobile Tabbar & Role Pill

**Files:**
- Modify: `web/public/css/base.css:155-205,315-345`
- Modify: `web/public/css/theme.css:150-170` (plus `.notif-bell`, `.notif-popover`, `.notif-badge` Neo-Brutalist styles)
- Modify: `web/public/js/main.js:20-55,90-175,265-351`
- Create: `web/public/js/notifications.js` (bell popover + polling manager)

**Interfaces:**
- Consumes: `GET /api/notifications`, `POST /api/notifications/read`, `POST /api/notifications/:id/read`, `POST /api/friends/:id/accept`, `POST /api/friends/:id/reject`.
- Produces: `mountNotificationBell(container, { onFriendChanged })` exporting lightweight lifecycle control (`refresh()`, `destroy()`) wired into `main.js` login/logout/route events.

- [ ] **Step 1: Replace absolute `.topnav` & fixed `repeat(4, 1fr)` in `base.css` and unify `.logo-mark` in `theme.css`**

1. In `web/public/css/base.css` around line 167: convert `.topbar-inner` to 3-zone Flexbox (`display: flex; align-items: center; justify-content: space-between; gap: 16px`), remove `position: absolute; left: 50%; transform: translateX(-50%)` from `.topnav` (`flex: 1; display: flex; justify-content: center; gap: 6px; min-width: 0;`), and keep `.avatar-btn span` safely truncated on narrow/tablet screens.
2. Around line 325: replace `grid-template-columns: repeat(4, 1fr)` on `.has-tabbar .tabbar` with `display: grid; grid-auto-flow: column; grid-auto-columns: 1fr;`.
3. In `web/public/css/theme.css`: standardize `.logo-mark` to `width: 36px; height: 36px` and add styles for `.notif-wrap`, `.notif-btn`, `.notif-badge`, and `.notif-popover` with `border: 1.5px solid var(--ink)` and `box-shadow: var(--hard)`.

- [ ] **Step 2: Create `web/public/js/notifications.js` polling bell widget**

Implement `mountNotificationBell(hostEl, { initialUnread, onChanged })`:
- Poll `GET /api/notifications` every `35_000` ms ONLY while `document.visibilityState === 'visible'` and authenticated; refresh immediately when tab becomes visible or bell opens, and clear interval on `destroy()` (on logout).
- Render friend request notifications with inline `[Đồng ý]` and `[Từ chối]` buttons that call `POST /api/friends/:refId/accept|reject`, decrement badge immediately, toast feedback, and trigger `onChanged?.()`.
- Support `"Đánh dấu tất cả đã đọc"` and click-outside / Escape close.

- [ ] **Step 3: Wire 5-item Navbar, Bell widget, and explicit Role Switcher button in `main.js`**

In `web/public/js/main.js`:
1. Update `NAV` (`Khóa học`, `Lớp học` for students/staff, `Bài tập`, `Cuộc thi`, `Hồ sơ`) and mobile `TABS`; ensure `#/classes` highlights `Lớp học` and `#/profile` highlights `Hồ sơ`.
2. Mount `🔔` Notification Bell in `.user-menu` actions alongside theme button and distinct role switcher pill (`⚙ Quản trị hệ thống`, `🎓 Không gian Giảng dạy`, or `🤝 Trợ giảng (${app.user.taClasses})`), updating `roleText` (line 94) to show `Sinh viên · Trợ giảng` when `taClasses > 0`.
3. Remove inline `style="width:30px;height:30px"` at line 273; destroy notification polling cleanly on logout.

- [ ] **Step 4: Verify ESM syntax cleanly and commit**

Run: `cmd /c "cd web && node --check public/js/main.js && node --check public/js/notifications.js"`
Expected: Exit 0.

```bash
git add web/public/css/base.css web/public/css/theme.css web/public/js/main.js web/public/js/notifications.js
git commit -m "feat(nav): flex navbar, role portal button & notification bell with 35s polling"
```

---

### Task 3: 3-Tier Problemset Filtering (`#/problems`) + `"Bạn bè đã giải"` + Neo-Brutalist UI

**Files:**
- Modify: `web/routes/catalog-routes.js` (`/problems` payload includes `friendSolved: true|false` and `friendSolvedCount` for authenticated user's accepted friends)
- Modify: `web/public/js/views/problems.js:1-265`
- Modify: `web/public/css/pages.css:2088-2095`
- Modify: `web/test/friends-notifications.test.js`

**Interfaces:**
- Consumes: `GET /api/problems`.
- Produces: Pure URL-sync helpers `parseProblemFilters(hash)` / `serializeProblemFilters(state)` exported from `problems.js`; multi-tag intersection filtering (`tags: string[]`), `scope` (`'all'|'enrolled'|'library'|'friends'`), `% AC` sort key `'acRate'`, active filter chips + 1-click reset, and `friendSolved` problem annotation in `/api/problems`.

- [ ] **Step 1: Add failing tests for `friendSolved` in `/api/problems` and `parseProblemFilters` round-trip**

Add tests in `web/test/friends-notifications.test.js`:
1. Integration case: Student B solves `P01` AC -> Student A (not yet friend) sees `friendSolved === false` on `GET /api/problems`; once A & B become accepted friends, Student A sees `friendSolved === true` and `friendSolvedCount >= 1` on `P01` (`problems` response).
2. Unit test: import pure filter serialization helpers (`parseProblemFilters('#/problems?scope=friends&tags=Mang,Chuoi&diff=2&sort=acRate:desc&hide=1&page=2')`) without needing DOM.

- [ ] **Step 2: Run the test file to verify failure**

Run: `cmd /c "cd web && node --test test/friends-notifications.test.js"`
Expected: FAIL (`friendSolved` missing, filter parser helper missing).

- [ ] **Step 3: Annotate `friendSolved` in `web/routes/catalog-routes.js` (`/problems`)**

In `web/routes/catalog-routes.js` inside `/problems`: query `DISTINCT problem_id` + `COUNT(DISTINCT s.user_id)` across accepted friends of `req.user.id` (`submissions WHERE verdict = 'AC' AND contest_id IS NULL`) and attach `friendSolved` (`boolean`) and `friendSolvedCount` (`number`) to each returned problem object (preserving all existing fields).

- [ ] **Step 4: Implement 3-tier filtering, multi-tag chips with counts, random pick & Neo-Brutalist styles in `problems.js` + `pages.css`**

In `web/public/js/views/problems.js`:
1. Guard pure helper exports cleanly so importing them in Node unit tests doesn't assume `window`/`document` at module load time!
2. Track `ownerUsername` on module state so switching accounts clears stale filter values; sync `scope`, `query`, `course`, `difficulty`, `status`, `tags` (array), `hideSolved`, `sort`, `page`, `pageSize` to hash URL (`history.replaceState`).
3. Replace hardcoded `|| 352` at line 163 with actual counts (`0` while empty).
4. Render **3 filter tiers**:
   - Tier 1 Scope pills: `Tất cả`, `Lớp & Khóa học của tôi`, `Thư viện đề 🏛️`, `Bạn bè đã giải`.
   - Tier 2 Main controls: Search `/`, Difficulty, Status, Course, `Ẩn bài đã AC`, `🎲 Gợi ý 1 bài`.
   - Tier 3 Multi-tag grid showing `(count)` per tag + Active Filter summary chips (`Đang lọc: ...`) + `Xóa bộ lọc`, plus sortable `% AC` column.
5. In `web/public/css/pages.css` (L2088–2095): restyle `.probset*` using `--ink` borders, `--hard` shadows, `Bricolage Grotesque` headings, and display `% AC` + compact solve link inside `<640px` mobile rows.

- [ ] **Step 5: Run tests & syntax check, then commit**

Run: `cmd /c "cd web && node --test test/friends-notifications.test.js && node --check public/js/views/problems.js"`
Expected: PASS and exit 0.

```bash
git add web/routes/catalog-routes.js web/public/js/views/problems.js web/public/css/pages.css web/test/friends-notifications.test.js
git commit -m "feat(problems): 3-tier filtering, multi-tag, friends-solved scope, URL sync & Neo-Brutalist UI"
```

---

### Task 4: Upgrade `Hồ sơ cá nhân (#/profile)` with Friends Tab, Display-Name Edit, Language Breakdown & History Tab

**Files:**
- Modify: `web/routes/profile-routes.js:15-192`
- Modify: `web/public/js/views/profile.js:1-888`
- Modify: `web/public/css/pages.css` (`.pf-*` styles for Friends tab, lang breakdown, submission history table)
- Modify: `web/test/friends-notifications.test.js`

**Interfaces:**
- Consumes: `/api/me/profile`, `/api/users/:username/profile`, `/api/friends`, `/api/users/search`, `/api/friends/request`.
- Produces: `PATCH /api/me/profile` (`{ fullName }`), `GET /api/me/submissions` (`page`, `limit`, `verdict`, `lang`, `q`), `byLang` + `friendStatus` in profile payload (preserving existing `activity` array of length 182!).

- [ ] **Step 1: Add failing API tests for `PATCH /api/me/profile`, `byLang`, `friendStatus`, and `GET /api/me/submissions`**

```js
// Assert in web/test/friends-notifications.test.js:
// 1. PATCH /api/me/profile validates fullName (2..60 chars, 400 on invalid, 200 on valid) and persists on /api/me.
// 2. GET /api/me/profile retains `activity.length === 182` AND returns `byLang` object/array + `friendsCount`.
// 3. GET /api/users/:otherUsername/profile returns `friendStatus` ('none'|'pending_sent'|'pending_received'|'accepted') and `friendshipId`.
// 4. GET /api/me/submissions?page=1&limit=10&verdict=AC returns `{ total, page, pages, rows }` scoped strictly to req.user.
// 5. GET /api/submissions continues returning an Array (api.test.js backwards compatibility).
```

- [ ] **Step 2: Run test suite to confirm failure**

Run: `cmd /c "cd web && node --test test/friends-notifications.test.js"`
Expected: FAIL.

- [ ] **Step 3: Implement backend extensions in `web/routes/profile-routes.js`**

1. Add `PATCH /api/me/profile` updating `full_name` safely.
2. Enrich profile responses with `byLang` counts, `friendsCount`, and (for non-self target profiles) `friendStatus` + `friendshipId`, while keeping `activity` (182 days) untouched.
3. Add paginated `GET /api/me/submissions` supporting `verdict`, `lang`, `q`, `page`, `limit`.

- [ ] **Step 4: Upgrade `web/public/js/views/profile.js` UI**

1. **Header & Role Copy:** Show role-accurate badges (`Quản trị viên`, `Giảng viên`, `Sinh viên · Trợ giảng N lớp`); suppress student-only flavor labels (`"Tân thủ C"`, `"Mẹo: nhập MSSV..."`) on GV/Admin profiles; add `"Đổi tên hiển thị"` modal action and contextual Friend action button (`+ Kết bạn` / `Đã gửi` / `Đồng ý` / `Bạn bè`) when viewing another user's profile; move student lookup into the dedicated `Bạn bè` tab/search modal.
2. **Tab `Tổng quan`:** Render existing `activity` 182-day heatmap clearly alongside `byLang` language breakdown bars.
3. **Tab `Bạn bè` (New, self-profile):** Search input by **Tên hoặc ID/MSSV** (`GET /api/users/search?q=`), Pending incoming/outgoing requests with Accept/Reject/Cancel buttons, and Friends grid comparing `solved`, `activeDays`, and quick link to view profile.
4. **Tab `Lịch sử nộp bài` (New, self-profile):** Paginated table backed by `GET /api/me/submissions` with Verdict/Language/Search filters and code-view modal.
5. Respect `#/classes` opening `classes` tab cleanly (`?tab=` support for `friends` / `history` / `classes`).

- [ ] **Step 5: Verify tests & syntax, then commit**

Run: `cmd /c "cd web && node --test test/friends-notifications.test.js && node --check public/js/views/profile.js"`
Expected: PASS and exit 0.

```bash
git add web/routes/profile-routes.js web/public/js/views/profile.js web/public/css/pages.css web/test/friends-notifications.test.js
git commit -m "feat(profile): friends tab (search name/ID), name edit, lang stats & full history tab"
```

---

### Task 5: Polish `home.js` Resume Strip, `editor.js` Multi-lang, `contests.js` Filters & Light Auth Box

**Files:**
- Modify: `web/routes/catalog-routes.js` (`/home` adds `resume: { lastAttempt, upcomingDeadlines }`)
- Modify: `web/public/js/views/home.js:1-278`
- Modify: `web/public/js/editor.js:55-225`
- Modify: `web/public/js/views/problem.js:195-230`
- Modify: `web/public/js/views/contests.js:1-131`
- Modify: `web/public/js/views/contest.js` (header draft/sync status pill)
- Modify: `web/public/css/pages.css` (`.auth-box` light theme)
- Modify: `web/public/css/theme.css` (`mjpop` vs JS counter fix)

- [ ] **Step 1: Add `/api/home` `resume` contract assertion in `web/test/friends-notifications.test.js` and verify fail**

Run: `cmd /c "cd web && node --test test/friends-notifications.test.js"`
Expected: FAIL (`resume` undefined on `/api/home`).

- [ ] **Step 2: Implement `/home` `resume` data & `home.js` `"Tiếp tục ngay"` banner**

In `web/routes/catalog-routes.js` (`/home`), attach `resume: { lastAttempt, upcomingDeadlines }` (latest unsolved `problem_attempts` row + up to 2 enrolled class assignments due within 48h). In `web/public/js/views/home.js`, render the compact `"Tiếp tục ngay"` strip above the course grid and remove the CSS `mjpop` collision against line-142 counter animation in `theme.css`.

- [ ] **Step 3: Parameterize `lang` in `editor.js`, add contest status filters & fix `.auth-box` light theme**

1. Pass `lang` into `mountEditor` (`editor.js` & `problem.js:210`): disable C-specific `cSource` snippets and GCC live linting when language is `py` or `pypy3`, update `<textarea aria-label>` and `.assist-toggle` text dynamically.
2. Add status pills (`Tất cả`, `Đang diễn ra`, `Sắp mở`, `Đã kết thúc`) in `contests.js` and a subtle `"Lưu nháp cục bộ"` / sync pill in `contest.js` exam room header.
3. Replace hardcoded `#0d121e` on `.auth-box` in `pages.css` with theme tokens (`var(--bg2)`) working cleanly in both `[data-theme="light"]` and `[data-theme="dark"]`.

- [ ] **Step 4: Run tests and syntax checks, then commit**

Run: `cmd /c "cd web && node --test test/friends-notifications.test.js && node --check public/js/views/home.js && node --check public/js/editor.js && node --check public/js/views/problem.js && node --check public/js/views/contests.js && node --check public/js/views/contest.js"`
Expected: PASS and exit 0.

```bash
git add web/routes/catalog-routes.js web/public/js/views/home.js web/public/js/editor.js web/public/js/views/problem.js web/public/js/views/contests.js web/public/js/views/contest.js web/public/css/pages.css web/public/css/theme.css web/test/friends-notifications.test.js
git commit -m "feat(student-ux): home quick-resume, multi-lang editor, contest filters & light auth box"
```
