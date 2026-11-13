# Kế Hoạch Triển Khai: Tích Hợp Google Classroom & Sao Lưu Mã Nguồn Sinh Viên

> **Mục tiêu:** Xây dựng hệ thống liên kết hai chiều giữa MiniJudge và Google Classroom:
> 1. Cho phép sinh viên tải trực tiếp mã nguồn (.cpp / .zip) về máy tính làm bản sao lưu an toàn (nút mũi tên xuống $\downarrow$).
> 2. Giảng viên kết nối lớp Google Classroom (chọn Lớp & Bài tập tương ứng).
> 3. Tự động chuyển trạng thái bài tập sang **ĐÃ NỘP (Turned In)** trên Google Classroom kèm đính kèm minh chứng khi sinh viên hoàn thành bài tập/kỳ thi.
> 4. Giảng viên trích xuất 1-click toàn bộ Hồ sơ Minh chứng (Bảng điểm Excel + File mã nguồn ZIP của cả lớp).

---

## 1. Ràng buộc toàn cục (Global Constraints)
* **Bảo mật tuyệt đối:** File `web/config/google-oauth.json` và mọi mã bí mật (`client_secret`, `refresh_token`) không bao giờ được commit lên GitHub.
* **Không phụ thuộc thư viện nặng:** Sử dụng native `fetch` của Node.js 22 để giao tiếp với Google Classroom REST API, giữ hệ thống nhẹ và không phát sinh lỗi dependency trong Docker.
* **Nguyên tắc bảo vệ dữ liệu:** Sinh viên chỉ xem và tải mã nguồn của chính mình. Quyền xem mã nguồn cả lớp và xuất hồ sơ thuộc về tài khoản `admin` / `teacher`.
* **Khả năng chạy offline / fallback:** Nếu Google API bị lỗi mạng hoặc token hết hạn, bài nộp trên MiniJudge vẫn được chấm và lưu trữ bình thường; hệ thống xếp hàng để đồng bộ lại sau (retry queue).

---

## 2. Phân rã công việc (Task Decomposition)

### Task 1: Nút Tải Mã Nguồn ($\downarrow$) & Sao Lưu Cho Sinh Viên
* **File sửa đổi:**
  * `web/public/js/views/problem.js`
  * `web/public/js/views/contest.js`
  * `web/public/css/problem.css`
* **Mô tả chi tiết:**
  - [ ] Thêm nút bấm `<button class="file-btn" data-download-btn>` ngay cạnh nút tải file lên (với icon mũi tên hướng xuống $\downarrow$).
  - [ ] Xử lý sự kiện click: Lấy nội dung hiện tại từ trình soạn thảo CodeMirror, tạo Blob và tải về máy với tên file: `${problem.id}_${username}.${ext}` (ví dụ: `K13_01_5951071001.cpp`).
  - [ ] Bổ sung mục tải mã nguồn trong Modal kết quả chấm (`AC`): hiển thị nút `[ 📥 Tải file bài làm này ]`.
  - [ ] Trong giao diện Kỳ thi (`contest.js`): Khi hết giờ thi hoặc bấm nộp bài thi, hiển thị nút `[ 📦 Tải toàn bộ mã nguồn bài thi (.zip) ]`.
* **Kiểm thử nghiệm thu:**
  - Mở bài `K13_01` trên trình duyệt.
  - Bấm nút $\downarrow$: File `.cpp` được tải về máy với đúng nội dung đang gõ.
  - Nộp bài AC: Xuất hiện nút tải lại mã nguồn.

---

### Task 2: Cơ Sở Dữ Liệu & Google OAuth2 Authentication Service
* **File tạo mới / sửa đổi:**
  * `web/lib/database.js` (Thêm bảng lưu token và bảng ánh xạ lớp học)
  * `web/lib/google-classroom.js` (Service xử lý OAuth2 và gọi REST API Google)
  * `web/routes/classroom-routes.js` (Các endpoint xác thực và kết nối)
  * `web/server.js` (Gắn route vào Express app)
* **Thiết kế Schema Database:**
  ```sql
  CREATE TABLE IF NOT EXISTS google_tokens (
    user_id       INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    email         TEXT NOT NULL,
    access_token  TEXT NOT NULL,
    refresh_token TEXT,
    expires_at    INTEGER NOT NULL,
    scope         TEXT NOT NULL,
    created_at    INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS classroom_mappings (
    id                    INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id               INTEGER NOT NULL REFERENCES users(id),
    minijudge_type        TEXT NOT NULL, -- 'set' hoặc 'contest'
    minijudge_id          TEXT NOT NULL, -- ID của Bộ bài tập hoặc Kỳ thi
    google_course_id      TEXT NOT NULL, -- ID lớp trên Classroom (VD: Test MINIJUDGE)
    google_course_name    TEXT NOT NULL,
    google_coursework_id  TEXT NOT NULL, -- ID bài tập trên Classroom
    google_coursework_title TEXT NOT NULL,
    created_at            INTEGER NOT NULL
  );
  ```
* **Endpoints API:**
  - `GET /api/classroom/auth-url`: Tạo link Google Consent Screen với quyền Classroom.
  - `GET /api/auth/google/callback`: Nhận mã ủy quyền `code`, đổi lấy `access_token` & `refresh_token`, lưu vào DB.
  - `GET /api/classroom/status`: Kiểm tra trạng thái đã kết nối tài khoản Google nào.
  - `GET /api/classroom/courses`: Lấy danh sách các lớp học của Giảng viên.
  - `GET /api/classroom/courses/:courseId/coursework`: Lấy danh sách bài tập của lớp đó.
* **Kiểm thử nghiệm thu:**
  - Bấm "Kết nối Google" $\rightarrow$ Đăng nhập Gmail $\rightarrow$ Callback thành công.
  - Gọi `/api/classroom/courses` trả về danh sách lớp (chứa lớp `Test MINIJUDGE`).

---

### Task 3: Cơ Chế Tự Động Đẩy Minh Chứng & Bấm "ĐÃ NỘP" (Turn In)
* **File tạo mới / sửa đổi:**
  * `web/lib/google-classroom.js`
  * `web/routes/submission-routes.js`
  * `web/routes/contest-routes.js`
* **Mô tả chi tiết luồng tự động:**
  - [ ] Khi sinh viên nộp bài tập và đạt `AC` (hoặc hoàn thành buổi thực hành/kỳ thi):
  - [ ] Kiểm tra xem Bộ bài tập / Kỳ thi này có nằm trong bảng `classroom_mappings` hay không.
  - [ ] Nếu có liên kết:
    1. Tìm bài nộp của sinh viên trên Classroom: Gọi API `GET /v1/courses/{courseId}/courseWork/{courseWorkId}/studentSubmissions`.
    2. Đính kèm liên kết minh chứng bài làm bảo mật: Gọi API `modifyAttachments` để gắn link xem bài làm của sinh viên đó.
    3. Đánh dấu nộp bài: Gọi API `POST /v1/courses/{courseId}/courseWork/{courseWorkId}/studentSubmissions/{id}:turnIn` $\rightarrow$ Trạng thái chuyển sang **`TURNED_IN`**.
    4. Thêm nhận xét riêng tư (Private Comment): *"MiniJudge: Sinh viên đã hoàn thành bài nộp đạt 100/100 lúc [thời gian]."*
* **Kiểm thử nghiệm thu:**
  - Sinh viên làm bài trên MiniJudge đạt AC.
  - Mở trang Google Classroom của sinh viên: Bài tập tự động nhảy từ `Đã giao` $\rightarrow$ `ĐÃ NỘP`.
  - Mở trang Google Classroom của Giảng viên: Thấy bài nộp của sinh viên xuất hiện kèm nhận xét và link minh chứng.

---

### Task 4: Giao Diện Quản Lý Giảng Viên & Ánh Xạ Bài Tập
* **File tạo mới / sửa đổi:**
  * `web/public/admin.html` (Thêm tab "Google Classroom" trong bảng quản trị)
  * `web/public/js/admin/classroom.js` (Module điều khiển giao diện kết nối Classroom)
  * `web/public/css/admin.css`
* **Mô tả chi tiết:**
  - [ ] Hiển thị thẻ Trạng thái kết nối Google: Đã kết nối với email nào, nút `Đổi tài khoản` / `Ngắt kết nối`.
  - [ ] Form tạo liên kết mới:
    * Dropdown 1: Chọn Khối bài tập hoặc Kỳ thi trên MiniJudge.
    * Dropdown 2: Chọn Lớp Google Classroom (tự tải từ API).
    * Dropdown 3: Chọn Bài tập tương ứng trên Classroom.
    * Nút: `Tạo Liên Kết Đồng Bộ`.
  - [ ] Bảng danh sách các liên kết đang kích hoạt kèm nút: `Xóa liên kết` và `Kiểm tra đồng bộ thủ công`.
* **Kiểm thử nghiệm thu:**
  - Giảng viên chọn Lớp `Test MINIJUDGE`, chọn bài tập `Thực Hành Buổi 1`, gán với Bộ bài tập `C01`.
  - Bảng hiển thị liên kết thành công.

---

### Task 5: Xuất Trọn Gói Hồ Sơ Minh Chứng (Excel + Mã Nguồn ZIP)
* **File tạo mới / sửa đổi:**
  * `web/lib/dossier-exporter.js` (Đóng gói thư mục zip và bảng điểm)
  * `web/routes/admin-routes.js`
* **Mô tả chi tiết:**
  - [ ] Endpoint `GET /api/admin/classroom/export-dossier/:mappingId`:
  - [ ] Truy vấn toàn bộ sinh viên đã nộp bài trong Khối bài tập/Kỳ thi đó:
    * Tạo file `Bang_Diem.csv` (STT, MSSV, Họ tên, Điểm tổng, Trạng thái nộp).
    * Tạo từng thư mục cho mỗi sinh viên: `${MSSV}_${HoTen}/Bai_1.cpp`, `Bai_2.cpp`, `log_cham_diem.txt`.
  - [ ] Đóng gói toàn bộ thành file `.zip` gửi về cho trình duyệt của Giảng viên tải về máy.
* **Kiểm thử nghiệm thu:**
  - Giảng viên bấm nút `Tải Hồ Sơ Minh Chứng (ZIP)`.
  - File zip tải về mở ra đầy đủ bảng điểm Excel và từng thư mục code của sinh viên.
