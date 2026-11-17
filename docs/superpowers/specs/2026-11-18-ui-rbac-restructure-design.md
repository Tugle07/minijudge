# Đặc tả Thiết kế: Quy hoạch Giao diện, Tính năng Mới & Phân quyền 3 Vai trò MiniJudge

> **Ngày lập:** 2026-11-18 (Đã chốt phương án A cho 3 Workspace, Học liệu 3 tab, Kết bạn Tên/ID, Chuông polling nhẹ & Lọc Bài tập 3 tầng)  
> **Phạm vi:** Toàn bộ giao diện Sinh viên (`web/public/index.html`), Khu vực Quản trị/Giảng dạy/Trợ giảng (`web/public/admin.html`), hệ thống CSS Design Tokens, DB & API mới (`friendships`, `notifications`) và endpoint RBAC (`web/routes/`).  
> **Tài liệu đối chiếu:** [bao-cao-doi-chieu-tinh-nang-2026-11-17.md](../../bao-cao-doi-chieu-tinh-nang-2026-11-17.md)

---

## 1. Mục tiêu, Phi mục tiêu & Nguyên tắc quy hoạch

### Mục tiêu (Goals)
1. **Đập bỏ cấu trúc quản trị dàn trải kiểu bảng DB — tách 3 Workspace theo Vai trò (`Admin Console`, `Teacher Studio`, `TA Helpdesk`):** Khác hẳn nhau về menu, quy trình công việc, wording và màn hình mặc định; bỏ hoàn toàn kiểu giấu nút bằng CSS (`.no-create`, `.no-assist`).
2. **Bổ sung mạng lưới học tập nhẹ cho sinh viên:** Tính năng **Kết bạn** (tìm theo Tên hoặc ID/MSSV), **Chuông thông báo (`🔔`)** trên Navbar (polling nhẹ mỗi `30–45s` + khi chuyển trang) xử lý lời mời trực tiếp và sẵn sàng mở rộng thông báo lớp học, kết nối bộ lọc **"Bạn bè đã giải"** sang Kho bài tập.
3. **Nâng cấp Navbar + `Bài tập` (3 tầng lọc đa chiều) + `Hồ sơ cá nhân`:** Đưa `Lớp học`, `Bài tập`, `Hồ sơ`, `Chuông 🔔`, và `Nút chuyển Workspace theo Role` ra topbar Flexbox không overlap; đồng bộ chuẩn Neo-Brutalist.
4. **Chốt bảo mật Backend ↔ Frontend & vá toàn bộ bug P0** (timer/banner kiểm tra ở `problem.js`, `currentClassId` ở `classes.js`, `upsertMeta.run` SQL ở `admin-problem-routes.js`, `.py` extension ở `export-dossier`, `taClasses` khi login, `#/classes` tab).

### Phi mục tiêu (Non-goals)
- Không viết lại bằng React/Vue hay sửa lõi chấm bài C (`core/`).
- Không triển khai WebSocket/SSE phức tạp ở giai đoạn này (dùng HTTP polling nhẹ `30–45s` cho Chuông thông báo).
- Không cho xem mã nguồn lời giải của bạn bè khi chính người xem chưa AC bài đó (tránh tiếp tay gian lận bài tập lớp).

---

## 2. Các quyết định đã chốt (Approved Architecture Decisions)

1. **Kiến trúc Quản trị — Phương án A (`Role-First Studio` trên `/admin.html`):**
   - Dùng 1 shell `/admin.html` nhưng chuyển sang `workspaces.js` điều phối **3 Persona độc lập** (`admin` | `teacher` | `ta`). Xử lý mượt trường hợp 1 Giảng viên vừa dạy lớp mình vừa làm Trợ giảng ở lớp khác, không nhân bản HTML/CSS.
2. **Tổ chức `Teacher Studio`:**
   - Sidebar gọn còn **4 mục cốt lõi**: `Việc cần làm & Lớp của tôi`, **`Học liệu giảng dạy`** *(gộp 1 trang gồm 3 tab: Khóa học · Khối bài · Đề tôi tạo vs Thư viện chung)*, `Kiểm tra & Thi lớp`, `Bài nộp sinh viên`.
   - Chi tiết từng lớp học dùng **bố cục 2 cột** (Left Rail `220px` danh mục lớp + Right Workspace rộng rãi) thay cho 7 tab ngang chật hẹp trong file `classes.js` 1.700 dòng.
3. **Kết bạn (Tìm theo Tên hoặc ID/MSSV):**
   - Sinh viên kết bạn tự do với SV/TA (và mọi tài khoản); xem tiến độ, chuỗi ngày, tổng AC của bạn bè và lọc **"Bạn bè đã giải"** trong `#/problems`.
4. **Chuông thông báo (`🔔`) & Bộ lọc Bài tập 3 tầng:**
   - Chuông polling nhẹ mỗi `30–45s` (+ mỗi lần chuyển route / tab visible),Popover xử lý `Đồng ý`/`Từ chối` inline, bảng `notifications` mở rộng sẵn sàng cho thông báo lớp học.
   - Kho bài tập (`#/problems`) có **3 tầng lọc**: Phạm vi (`Tất cả` / `Lớp & Khóa học` / `Thư viện đề` / `Bạn bè đã giải`), Thanh lọc chính + Multi-tag kèm `(số bài)` + Sort `% AC` + Chip đang lọc + Sync URL hash.

---

## 3. Quy hoạch chi tiết theo từng phân hệ

### 3.1. Hệ thống Thiết kế (Design Tokens & CSS)
1. **Chuẩn Neo-Brutalist thống nhất:** Mọi card, filter bar, badge, nút ở `.probset*`, `.pf-*`, `.class-card`, `/admin.html` dùng chung biến trong [tokens.css](../../../web/public/css/tokens.css) & [theme.css](../../../web/public/css/theme.css) (`--bg`, `--bg2`, `--bg3`, `--ink`, `--hard`, `--ac`, `--wa`, `--accent`), loại bỏ dần màu Tailwind hardcode trong JS inline styles (`#16a34a`, `#0284c7`, `#ef4444`, `#f59e0b`).
2. **Light/Dark Theme & Logo & Animation:** Sửa `.auth-box` hết nền cứng `#0d121e` khi `[data-theme="light"]`; chuẩn hóa `.logo-mark` `36px × 36px`; bỏ xung đột animation `mjpop` với JS counter trên `.ov-stat`.
3. **Dọn Dead Code:** Xóa `login-scene.js`, `login-scene.css`, `book-reader.js`, `content/books.json` sau khi xác nhận không còn import hoạt động.

---

### 3.2. Thanh điều hướng (Navbar), Chuông thông báo & Mobile Tabbar
```text
Desktop (>= 900px) — Flexbox 3 cụm không position:absolute:
┌─────────────────────────────────────────────────────────────────────────────────────────────┐
│ [Logo]   Khóa học · Lớp học* · Bài tập · Cuộc thi · Hồ sơ     [☀/🌙] [🔔(2)] [🎓 Giảng dạy] [Avatar▾] │
└─────────────────────────────────────────────────────────────────────────────────────────────┘
Mobile (< 900px) — Topbar giữ [Logo] [🔔] [☀/🌙] [Avatar▾]; Bottom Tabbar (grid-auto-flow: column):
┌────────────┬────────────┬────────────┬────────────┬────────────┐
│  Khóa học  │  Lớp học   │  Bài tập   │  Cuộc thi  │   Hồ sơ    │
└────────────┴────────────┴────────────┴────────────┴────────────┘
```
- **Sửa đè chữ Tablet:** Bỏ `position: absolute; left: 50%` trên `.topnav` ([base.css](../../../web/public/css/base.css#L167)) → dùng Flexbox 3 vùng để `820px–1024px` co giãn an toàn.
- **Nhận diện Role ngay sau Login:** `POST /api/login` trả `taClasses`; nút workspace trên Navbar hiện rõ `⚙ Quản trị hệ thống` / `🎓 Không gian Giảng dạy` / `🤝 Trợ giảng (N lớp)`.
- **Popover Chuông (`🔔`):** Liệt kê thông báo mới nhất; riêng loại `friend_request` có nút `Đồng ý` / `Từ chối` ngay trên popup; hỗ trợ `Đánh dấu tất cả đã đọc`.

---

### 3.3. Hệ thống Kết bạn & Bảng DB mới
- **Bảng `friendships`:** `(id, requester_id, addressee_id, status ['pending'|'accepted'], created_at, updated_at)` với `UNIQUE(requester_id, addressee_id)` + check không tự kết bạn, chuẩn hóa kiểm tra 2 chiều `(A->B || B->A)` khi gửi/chấp nhận lời mời.
- **Bảng `notifications`:** `(id, user_id, type ['friend_request'|'friend_accepted'|...], actor_id, ref_id, title, body, link_hash, read_at, created_at)` tạo chỉ mục `(user_id, read_at, created_at DESC)`.
- **API Endpoints (`web/routes/friend-routes.js`):**
  - `GET /api/users/search?q=` — tìm theo `username` hoặc `full_name` (`LIKE`, limit 20, trả kèm trạng thái quan hệ & `solved` count).
  - `GET /api/friends` — danh sách bạn bè (kèm `solved`, `streak` / `activeDays`), lời mời đến (`incoming`), lời mời đã gửi (`outgoing`).
  - `POST /api/friends/request` (`{ targetUserId }` hoặc `{ username }`) — nếu đối phương đã gửi trước đó thì tự đồng bộ hoặc trả lời rõ; tạo record notification `friend_request`.
  - `POST /api/friends/:id/accept`, `POST /api/friends/:id/reject`, `DELETE /api/friends/:userId`.
  - `GET /api/notifications`, `POST /api/notifications/read`, `POST /api/notifications/:id/read`.

---

### 3.4. Kho bài tập (`#/problems`) với Bộ lọc 3 tầng
- **Tầng 1 (Phạm vi):** `Tất cả bài mở` · `Trong lớp / Khóa học của tôi` · `Thư viện đề (🏛️)` · **`Bạn bè đã giải`**.
- **Tầng 2 (Thanh lọc chính):** Tìm kiếm (`/`), Độ khó, Trạng thái (`Chưa làm` / `Đang thử` / `Đã AC`), Khóa học, `Ẩn bài đã giải`, nút **`🎲 Gợi ý 1 bài`**.
- **Tầng 3 (Multi-tag & Trạng thái đang lọc):** Chọn nhiều tag chủ đề cùng lúc (mỗi chip hiện `(số bài)`), dải chip `"Đang lọc: ..."` + nút `Xóa tất cả bộ lọc`, bảng sắp xếp được theo `#`, `Tên`, `Độ khó`, `Đã giải`, **`% AC`**.
- **Ổn định & Responsive:** Bỏ `|| 352` ở [problems.js](../../../web/public/js/views/problems.js#L163); đồng bộ toàn bộ filter vào hash URL (`#/problems?...`); reset filter khi đổi tài khoản; hiện lại `% AC` & nút `Làm bài` ở `<640px`.

---

### 3.5. Hồ sơ cá nhân (`#/profile`)
- **Role-aware & Fix quyền:**
  - Sửa `#/classes` mở thẳng Tab `Lớp học phần`; cho phép Giảng viên xem chi tiết hồ sơ **sinh viên thuộc lớp mình quản lý** ([profile-routes.js](../../../web/routes/profile-routes.js#L18)).
  - Badge chuẩn cho `Quản trị viên`, `Giảng viên`, `Sinh viên · Trợ giảng N lớp`; bỏ copy sinh viên cho tài khoản GV/Admin.
- **Nâng cấp nội dung:**
  - Nút `Sửa tên hiển thị` (`PATCH /api/me/profile`), tách tra cứu vào **Tab `Bạn bè`** (tìm theo Tên hoặc ID/MSSV, quản lý bạn bè & lời mời) + nút kết bạn ngay trên header khi xem hồ sơ người khác.
  - **Tab `Tổng quan`:** Giữ Heatmap `activity` 182 ngày có sẵn + bổ sung phân bổ theo ngôn ngữ (`byLang`).
  - **Tab `Lịch sử nộp bài` (Mới):** Phân trang qua `GET /api/me/submissions` (giữ nguyên mảng ở `GET /api/submissions` để không phá API cũ), lọc theo Verdict / Ngôn ngữ / Mã bài.

---

### 3.6. Thiết kế 3 Workspace Quản trị (`/admin.html` — Phương án A)

#### A. `Admin Console` (Quản trị Hệ thống & Học liệu chuẩn)
- **Sidebar 3 nhóm nghiệp vụ:**
  1. `Hệ thống`: `Tổng quan Server & Judge` (`#/dash`) · `Người dùng & Vai trò` (`#/users`) · `Cài đặt hệ thống` (`#/settings`)
  2. `Học liệu chuẩn`: `Khóa học mẫu` (`#/courses`) · `Khối bài chuẩn` (`#/sets`) · `Thư viện đề` (`#/probs`) · `Kỳ thi trường` (`#/contests`)
  3. `Giám sát (Chỉ đọc)`: `Lớp học toàn hệ thống` (`#/classes`) · `Nhật ký bài nộp` (`#/subs`)
- **Lớp học chế độ Giám sát:** Nút `"Xem giám sát (Chỉ đọc)"`, ẩn hoàn toàn CTA tạo lớp/giao bài, thêm bộ lọc theo Giảng viên.

#### B. `Teacher Studio` (Không gian Giảng viên — 4 mục Sidebar tinh gọn)
- **Sidebar 4 mục:**
  1. `🏠 Việc cần làm & Lớp của tôi` (`#/dash` + `#/classes` Teaching Hub: card lớp kèm badge *Chủ nhiệm / Đồng quản lý / Trợ giảng*, hiển thị số đơn chờ duyệt & hạn nộp gần, phím tắt `Sinh viên` / `Giao bài` / `Bảng điểm`).
  2. `📚 Học liệu giảng dạy` (`#/materials` — 1 trang gồm **3 tab**: `Khóa học của tôi` · `Khối bài` · `Bài tập` tách 2 phân khu **Bài tôi tạo (CRUD)** vs **Thư viện dùng chung (Chỉ đọc/Gắn bài)**).
  3. `🏆 Kiểm tra & Thi lớp` (`#/contests` — thi lớp, giám sát, so code).
  4. `📝 Bài nộp sinh viên` (`#/subs` — phạm vi lớp mình + reset mật khẩu SV qua API teacher-scoped đã có).
- **Chi tiết Lớp học Bố cục 2 Cột (mô-đun hóa khỏi `classes.js`):**
  - *Left Rail (`220px`):* Tên lớp, mã mời, Google Sync badge + Nav dọc 6 mục (*Tổng quan · Bài tập & Kiểm tra · Sinh viên & Duyệt · Bài nộp · Bảng điểm & Dossier · Đội ngũ GV/TA*).
  - *Right Content:* Rộng rãi, không bị chật tab ngang; trên mobile (`<900px`) cho phép duyệt yêu cầu vào lớp, reset MK SV và xem giám sát thi.

#### C. `TA Helpdesk` (Không gian Trợ giảng — Không Sidebar Admin)
- **Layout:** Top Class Switcher Bar (`Lớp: K67-CNTT1 ▾`) + Badge quyền được GV cấp (`✓ Duyệt SV`, `✓ Giao bài`, `👁 Bảng điểm`) + nút `← Về góc học tập`.
- **4 tab tác nghiệp (Mở trên cả Desktop & Mobile):**
  1. `🆘 Hàng đợi hỗ trợ` *(Mặc định)*: Liệt kê SV vừa nộp sai liên tiếp (`WA`/`CE`/`TLE` >= 3 lần) hoặc bài nộp mới nhất trong lớp -> click 1 phát mở Drawer xem code & test sai để hỗ trợ.
  2. `👥 Sinh viên & Duyệt vào lớp`: Xử lý đơn xin vào lớp (khi có quyền).
  3. `📚 Bài tập & Kiểm tra`: Theo dõi tiến độ lớp (nút Giao bài chỉ render khi `perms.assist === true`).
  4. `📊 Bảng điểm`: Chỉ xem khi `perms.grades === true` (không hiện Export/Google/Xóa lớp/Đội ngũ GV).

---

## 4. Bộ 3 Kế hoạch Triển khai
1. **Plan 1 (`P0`):** [2026-11-18-p0-bugfix-and-rbac-hardening.md](../plans/2026-11-18-p0-bugfix-and-rbac-hardening.md) — Vá bug runtime/SQL/DOM + chốt bảo mật RBAC backend.
2. **Plan 2 (`P1a`):** [2026-11-18-p1-navbar-profile-problems.md](../plans/2026-11-18-p1-navbar-profile-problems.md) — Navbar Flexbox, Chuông thông báo (`🔔`), Kết bạn (Tên/ID), Lọc Bài tập 3 tầng, Hồ sơ nâng cao, Trang chủ & Đa ngôn ngữ Editor.
3. **Plan 3 (`P1b`):** [2026-11-18-p1-3role-management-workspaces.md](../plans/2026-11-18-p1-3role-management-workspaces.md) — Tái thiết kế `/admin.html` tách 3 Workspace (`Admin Console` · `Teacher Studio` · `TA Helpdesk`), Bố cục Lớp 2 cột, Học liệu 3 tab, đồng bộ Token & dọn Dead Code.
