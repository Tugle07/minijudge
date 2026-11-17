# MiniJudge P0 Bugfix & RBAC Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix all P0 runtime/DOM/SQL bugs and close backend RBAC privilege-escalation gaps discovered in the full-site audit before refactoring the UI shells.

**Architecture:** Harden existing Express route handlers (`admin-problem-routes.js`, `admin-routes.js`, `auth-routes.js`, `profile-routes.js`, `classroom-routes.js`) with explicit role and ownership checks, fix client-side DOM/timer/state defects in `problem.js`, `classes.js`, `main.js`, and `profile.js`, and add focused `node --test` integration tests for every permission boundary and bug fix.

**Tech Stack:** Node.js (`>=22.13`, `node --test`, Express `^4.21.2`, SQLite), Vanilla ES Modules frontend (`web/public/js/`).

**Spec:** [2026-11-18-ui-rbac-restructure-design.md](../specs/2026-11-18-ui-rbac-restructure-design.md)

## Global Constraints

- Keep Vanilla ESM (`"type": "module"`) with zero new runtime npm dependencies.
- Preserve existing student routes (`#/course/:name`, `#/set/:id`, `#/problem/:id`, `#/contest/:id`, `#/class/:id`) and database schema compatibility.
- On Windows PowerShell where `npm.ps1` script execution is blocked, run tests via `cmd /c "cd web && node --test test/<file>.test.js"` (baseline `node --test test/*.test.js` currently reports 27 pass / 10 pre-existing fails in `admin.test.js` & `api.test.js` on Windows; verify all new P0 suites cleanly via targeted `test/rbac-p0.test.js`).
- Maintain strict RBAC parity: never trust client UI hiding alone; enforce `admin` vs `teacher` vs `student` (TA) ownership on every mutation and read endpoint.

## Review Focus

- A `teacher` sends direct `POST /api/admin/problems/batch` (`toggle-library`, `publish`, `draft`, `visibility`, `set_add`) or `PUT /api/admin/problems/:id` against a repo/admin/other-teacher problem -> must receive HTTP `403`, never mutate state.
- A `teacher` views `GET /api/admin/problems` -> must receive only public/library problems plus problems owned by that teacher, never drafts owned by Admin or other teachers.
- A `student` with `taClasses > 0` logs in via `POST /api/login` (without page refresh) -> `app.user.taClasses` must immediately match their active TA class count.
- Clicking `[data-sync-google-students]` in `admin.html#/classes/:id` must resolve the active route class ID cleanly instead of throwing `ReferenceError: currentClassId is not defined`.
- Opening a timed classroom assignment in `problem.js`, typing code in CodeMirror, and navigating away must render the countdown banner on initial load, keep the timer ticking while typing, and clear `examTimerInterval` on view teardown.

---

### Task 1: Harden Problem & Set RBAC + Fix `upsertMeta.run` SQL Parameter Crash

**Files:**
- Modify: `web/routes/admin-problem-routes.js:82-155,385-450`
- Modify: `web/routes/admin-routes.js:160-190`
- Create: `web/test/rbac-p0.test.js`

**Interfaces:**
- Consumes: `req.user` (`{ id, username, role }`) attached by `requireUser` / staff middleware in `web/lib/auth.js`.
- Produces: Ownership-enforced `GET /api/admin/problems`, `PUT /api/admin/problems/:id`, `POST /api/admin/problems/batch`, `POST /api/admin/problems/:id/revert`, fixed 7-arg `upsertMeta.run(...)`, and `admin`-only `PUT /api/admin/sets-order`.

- [ ] **Step 1: Write the failing RBAC and delete/restore integration tests in `web/test/rbac-p0.test.js`**

```js
// Assert in web/test/rbac-p0.test.js using isolated server + node:test:
// 1. Admin creates prob 'ADM_DRAFT' (draft) and 'ADM_PUB' (pub, non-library); Teacher A creates 'TCH_A1' (draft).
// 2. Teacher B calling GET /api/admin/problems sees neither 'ADM_DRAFT' nor 'TCH_A1'.
// 3. Teacher A calling PUT /api/admin/problems/P01 (repo), PUT /api/admin/problems/ADM_PUB,
//    POST /api/admin/problems/ADM_PUB/revert, or PUT /api/admin/sets-order receives status 403.
// 4. Teacher A calling POST /api/admin/problems/batch with action 'toggle-library' on ['TCH_A1']
//    or action 'publish' on ['ADM_DRAFT'] receives status 403.
// 5. Admin calling DELETE /api/admin/problems/TCH_A1 followed by POST /api/admin/problems/TCH_A1/restore succeeds (200) without SQLite parameter count error.
```

- [ ] **Step 2: Run the new test file to confirm it fails before backend fixes**

Run: `cmd /c "cd web && node --test test/rbac-p0.test.js"`
Expected: FAIL (Teacher receives 200 on unauthorized batch/update/sets-order or sees foreign drafts; delete/restore triggers SQLite `upsertMeta.run` error).

- [ ] **Step 3: Implement problem ownership helpers, 7-arg `upsertMeta.run`, and `sets-order` guard**

In `web/routes/admin-problem-routes.js`:
1. Add helper `canEditProblem(user, problem)` returning `true` only when `user.role === 'admin'` OR (`user.role === 'teacher'` && `problem.origin === 'custom'` && `problem.ownerId === user.id` — matching the schema owner column verified in `web/lib/database.js`).
2. Scope `GET /api/admin/problems` (around line 82) when `req.user.role === 'teacher'` so only problems owned by `req.user.id` or published library problems (`isLibrary === 1` / `status === 'pub'` per teacher visibility spec) are returned, omitting other users' drafts.
3. Enforce `if (req.user.role !== 'admin')` -> `403` on `POST /api/admin/problems/batch` when `action === 'toggle-library'` (line 140+), and validate `canEditProblem(req.user, prob)` for every target ID in `batch`, `PUT /api/admin/problems/:id`, and `POST /api/admin/problems/:id/revert` (`admin` only for repo overrides/reverts).
4. Inspect `upsertMeta` prepared statement above lines 406 and 415 and pass all 7 arguments cleanly in both the soft-delete and restore branches.

In `web/routes/admin-routes.js`:
5. Guard `PUT /api/admin/sets-order` (line 160+) with `if (req.user.role !== 'admin') return res.status(403).json({ error: 'Chỉ Admin mới có quyền sắp xếp thứ tự khối bài hệ thống' });`.

- [ ] **Step 4: Run `rbac-p0.test.js` and `admin.test.js` to verify pass**

Run: `cmd /c "cd web && node --test test/rbac-p0.test.js test/admin.test.js"`
Expected: PASS on all `rbac-p0.test.js` assertions; delete/restore and permission checks pass.

- [ ] **Step 5: Commit**

```bash
git add web/routes/admin-problem-routes.js web/routes/admin-routes.js web/test/rbac-p0.test.js
git commit -m "fix(rbac): enforce teacher problem ownership and fix upsertMeta params"
```

---

### Task 2: Sync `taClasses` on Login & Grant Teachers Student-Profile Visibility

**Files:**
- Modify: `web/routes/auth-routes.js:50-75`
- Modify: `web/public/js/main.js:160-180`
- Modify: `web/routes/profile-routes.js:15-120`
- Modify: `web/test/rbac-p0.test.js`

**Interfaces:**
- Consumes: `class_staff` database view in `web/lib/database.js`.
- Produces: `POST /api/login` returning `{ ..., taClasses }` matching `/api/me`; `GET /api/users/:username/profile` exposing full academic info when `viewer` manages/assists a class containing target student.

- [ ] **Step 1: Add failing integration tests for `login` `taClasses` and teacher profile access in `web/test/rbac-p0.test.js`**

```js
// Assert:
// 1. After assigning student 'sv_ta' as TA of a class, fresh POST /api/login returns data.user.taClasses === 1.
// 2. Normal student 'sv_other' calling GET /api/users/sv_a/profile still receives privateHidden === true (hidden email/private fields).
// 3. Teacher 'tch_a' who owns a class containing 'sv_a' calling GET /api/users/sv_a/profile receives privateHidden === false and full student details.
// 4. Teacher 'tch_b' who has NO shared class with 'sv_a' still receives privateHidden === true.
```

- [ ] **Step 2: Run the test file to verify the new cases fail**

Run: `cmd /c "cd web && node --test test/rbac-p0.test.js"`
Expected: FAIL on `taClasses === 1` after `/api/login` and teacher profile visibility assertions.

- [ ] **Step 3: Update `auth-routes.js`, `main.js`, and `profile-routes.js`**

1. In `web/routes/auth-routes.js` around line 59 (`/login`), reuse the same `taClasses` count query used by `/me` and include `taClasses` in the JSON `user` payload.
2. In `web/public/js/main.js` inside `onLoggedIn(user)` (lines 166–175), assign `taClasses: Number(user.taClasses || 0)` onto `app.user` so `"Lớp tôi trợ giảng"` appears immediately after login.
3. In `web/routes/profile-routes.js` (lines 18 & 102), replace strict `isAdmin = viewer.role === 'admin'` privacy bypass with `canInspectPrivate`: `true` if `viewer.role === 'admin'` OR if `viewer.role === 'teacher'` and the target user is enrolled in at least one class where `viewer.id` is in `class_staff` (or `classes.teacher_id`).

- [ ] **Step 4: Run tests to verify pass**

Run: `cmd /c "cd web && node --test test/rbac-p0.test.js test/api.test.js"`
Expected: New `taClasses` and teacher-profile cases PASS.

- [ ] **Step 5: Commit**

```bash
git add web/routes/auth-routes.js web/public/js/main.js web/routes/profile-routes.js web/test/rbac-p0.test.js
git commit -m "fix(auth,profile): return taClasses on login and grant class teacher profile visibility"
```

---

### Task 3: Fix Python Extension on `/export-dossier` & `currentClassId` Crash in `classes.js`

**Files:**
- Modify: `web/routes/classroom-routes.js:1397-1462`
- Modify: `web/public/js/admin/classes.js:180-195,930-945`
- Modify: `web/test/rbac-p0.test.js`

**Interfaces:**
- Produces: Language-accurate extensions (`py`/`pypy3` -> `.py`, `c` -> `.c`, `cpp`/`cpp14` -> `.cpp`) inside ZIP dossier export; working `[data-sync-google-students]` handler reading `getClassId(ctx)` and re-rendering the current detail route.

- [ ] **Step 1: Add failing test for dossier ZIP file extensions in `web/test/rbac-p0.test.js`**

```js
// Assert: When student 'sv_a' in teacher class has an AC submission with lang='py',
// GET /api/classes/:id/export-dossier returns 200 (application/zip) and the central directory / entry filenames contain '.py' and NOT '.cpp' for that problem.
```

- [ ] **Step 2: Run the dossier test to observe failure**

Run: `cmd /c "cd web && node --test test/rbac-p0.test.js"`
Expected: FAIL (`ext` was `'cpp'` for `lang === 'py'`).

- [ ] **Step 3: Fix extension map in `classroom-routes.js` and `currentClassId` + empty CTA in `classes.js`**

1. In `web/routes/classroom-routes.js` line 1445, extract `extOfLang(lang)` helper mapping `{ c: 'c', py: 'py', pypy3: 'py', cpp: 'cpp', cpp14: 'cpp' }` (fallback `'txt'`/`'cpp'`), replacing `sub.lang === 'c' ? 'c' : 'cpp'`.
2. In `web/public/js/admin/classes.js` lines 937–939, replace undefined `currentClassId` and `loadClassDetail(currentClassId)` with the class ID parsed via `getClassId()` (lines 25–28) and the active route reload helper.
3. In `web/public/js/admin/classes.js` line 188, render the `[data-new-class]` button in the empty state only when `!studentTA && !readOnlyAdmin`, and provide role-accurate empty state text for Admin (`"Chưa có lớp học nào trong hệ thống"`) and TA (`"Bạn chưa được phân công trợ giảng lớp nào"`).

- [ ] **Step 4: Run tests and syntax check**

Run: `cmd /c "cd web && node --test test/rbac-p0.test.js && node --check public/js/admin/classes.js"`
Expected: PASS and exit code 0.

- [ ] **Step 5: Commit**

```bash
git add web/routes/classroom-routes.js web/public/js/admin/classes.js web/test/rbac-p0.test.js
git commit -m "fix(classroom): map python extensions in dossier export and fix sync classId crash"
```

---

### Task 4: Fix Exam Banner Mount, Timer Leak, Breadcrumb (`problem.js`) & `#/classes` Tab (`profile.js`)

**Files:**
- Modify: `web/public/js/views/problem.js:105-115,255-268,310-325,770-785`
- Modify: `web/public/js/views/profile.js:355-370`

**Interfaces:**
- Produces: Visible `.exam-assignment-banner` on timed problems; clean timer teardown on route exit; `"Khóa học"` breadcrumb label; `#/classes` landing directly on `classes` tab in `profile.js`.

- [ ] **Step 1: Verify the DOM selector & timer placement bugs in `problem.js` and tab init in `profile.js`**

Inspect lines around `problem.js:108,261,314,777` and `profile.js:362` right before editing so exact line context matches.

- [ ] **Step 2: Fix `problem.js` timer lifecycle, banner target, and breadcrumb**

In `web/public/js/views/problem.js`:
1. Line 314: Prepend `banner` to `ctx.view` (or wrap the rendered `.set-rail` + `.split` container with `.problem-view` so `.problem-view` actually exists in the DOM) instead of querying a non-existent `.problem-view` class.
2. Line 261 → Line 777: Remove `clearInterval(examTimerInterval);` from the editor's `onChange` callback and place `if (examTimerInterval) clearInterval(examTimerInterval);` inside the view's returned cleanup function (`return () => { ... }`).
3. Line 108: Update `<button class="link-btn" data-go="#/home">Lớp học</button>` to `Khóa học`.

- [ ] **Step 3: Fix `#/classes` initial tab in `profile.js`**

In `web/public/js/views/profile.js` around line 362, detect whether `location.hash` targets `#/classes` (or `?tab=classes` / `?tab=unsolved` / `?tab=contests`) and initialize `active = 'classes'` instead of unconditionally defaulting to `'overview'`.

- [ ] **Step 4: Syntax-check modified frontend modules & verify in headless/local server if available**

Run: `cmd /c "cd web && node --check public/js/views/problem.js && node --check public/js/views/profile.js && node --check public/js/main.js"`
Expected: All three files pass ESM syntax validation with exit code 0. (Manual browser smoke check in `localhost`: open a timed assignment problem -> countdown banner visible while typing; navigate away -> no orphan timer errors; click `"Lớp học của tôi"` -> `#/classes` opens Tab 2 directly.)

- [ ] **Step 5: Commit**

```bash
git add web/public/js/views/problem.js web/public/js/views/profile.js
git commit -m "fix(views): mount exam timer banner, clean interval on exit, route #/classes tab"
```
