# Kế Hoạch Playtest Toàn Diện Hệ Thống MiniJudge (oj.tuxstudy.site) Với 3 Cấp Tài Khoản

## Mục tiêu
Kiểm thử toàn diện (Playtest & Security Audit) hệ thống MiniJudge đang vận hành tại `https://oj.tuxstudy.site` với đầy đủ 3 cấp độ tài khoản (Role-Based Access Control - RBAC):
1. **Học sinh (`student`)**: Tài khoản `6751071084` (`Congtuan7@`) / `sv_tuan_k67`.
2. **Giảng viên (`teacher`)**: Tài khoản `teacher` (`teacher123`).
3. **Quản trị viên (`admin`)**: Tài khoản `admin` (`Admin123456@`).

Xác minh tính đúng đắn về mặt chức năng, giao diện người dùng (UI/UX), quy trình chấm bài trực tiếp (real-time judge), bảng xếp hạng, quản lý lớp học, phân quyền quản trị và các ranh giới bảo mật (security boundaries).

---

## Global Constraints & Spec
- **Môi trường mục tiêu:** Live Production `https://oj.tuxstudy.site` (đồng thời kiểm tra container `minijudge-web-1` trên server).
- **Ngôn ngữ báo cáo:** Tiếng Việt.
- **Minh chứng:** Mỗi tác vụ phải có ảnh chụp màn hình (screenshot) headless Selenium/Browser và kết quả gọi API thực tế.
- **Bảo toàn dữ liệu:** Không xóa tài khoản thật, không xóa bài nộp hay các cấu hình thực tế của người dùng khác. Mọi tài khoản thử nghiệm phải giữ nguyên tính toàn vẹn.

---

## Danh sách Task (Tasks)

### Task 1: Playtest Cấp Độ Học Sinh (Student Tier)
- **Tài khoản:** `6751071084` / `Congtuan7@`
- **Mục tiêu kiểm thử:**
  1. Đăng nhập qua giao diện Modal Login tại `https://oj.tuxstudy.site/#/login`.
  2. Kiểm tra thông tin hiển thị ở thanh điều hướng: Tên sinh viên "Trần Công Tuấn", vai trò, avatar.
  3. Duyệt danh sách bài tập (Problems catalog), kiểm tra phân trang, bộ lọc tag/độ khó, tìm kiếm.
  4. Mở chi tiết 1 bài tập (ví dụ `28T_C01_01`), kiểm tra đề bài, giới hạn thời gian/bộ nhớ, ví dụ I/O.
  5. Thao tác Monaco Code Editor, nộp code C hợp lệ, kiểm tra quá trình chấm bài thời gian thực qua WebSocket/SSE/polling. Xác nhận trạng thái `ACCEPTED`.
  6. Xem lịch sử nộp bài (Submissions), bảng xếp hạng (Leaderboard/Rank).
  7. Kiểm tra ranh giới bảo mật (Security boundary): Học sinh truy cập trực tiếp URL `/admin.html` hoặc gọi API `/api/admin/dashboard` -> Phải nhận HTTP 403 Forbidden hoặc thông báo từ chối quyền.
- **Bằng chứng cần nộp:** Ảnh chụp màn hình trang bài tập, nộp bài thành công, màn hình từ chối 403 khi vào admin.

### Task 2: Playtest Cấp Độ Giảng Viên (Teacher Tier)
- **Tài khoản:** `teacher` / `teacher123`
- **Mục tiêu kiểm thử:**
  1. Đăng nhập qua giao diện `https://oj.tuxstudy.site/#/login`.
  2. Điều hướng vào Cổng Giảng viên tại `https://oj.tuxstudy.site/admin.html`.
  3. Kiểm tra Dashboard giảng viên: số lượng bài nộp được lọc theo học sinh thuộc lớp của giảng viên, biểu đồ hoạt động.
  4. Quản lý Lớp học (Classrooms): xem danh sách lớp được phân công, danh sách sinh viên trong lớp, duyệt/từ chối sinh viên.
  5. Quản lý Khối bài & Khóa học (Sets/Courses): kiểm tra quyền xem các đề thi/khối bài tập.
  6. Kiểm tra ranh giới bảo mật (Security boundary): Giảng viên KHÔNG được phép truy cập các chức năng root admin (như chỉnh sửa cài đặt hệ thống toàn cục, xóa các template quản trị cấp cao, khóa tài khoản người dùng khác trái thẩm quyền) -> Xác nhận trả về 403 hoặc bị ẩn.
- **Bằng chứng cần nộp:** Ảnh chụp màn hình Teacher Dashboard, trang quản lý lớp học, kiểm tra ranh giới quyền hạn.

### Task 3: Playtest Cấp Độ Quản Trị Viên (Admin Tier)
- **Tài khoản:** `admin` / `Admin123456@`
- **Mục tiêu kiểm thử:**
  1. Đăng nhập qua giao diện `https://oj.tuxstudy.site/#/login` với quyền Quản Trị Viên Hệ Thống.
  2. Truy cập Cổng Quản Trị toàn quyền `https://oj.tuxstudy.site/admin.html`.
  3. Kiểm tra System Metrics & Health: trạng thái Judge Worker, hàng đợi chấm (Judge Queue), tổng số bài nộp, số lượng người dùng active.
  4. Quản lý Người dùng (User Management): xem toàn bộ danh sách sinh viên, giảng viên, admin; kiểm tra tính năng khóa/mở khóa tài khoản (toggle lock).
  5. Quản lý Kho đề & Khối bài (Problem & Sets Catalog): xem toàn bộ bài tập, trạng thái công khai (Published/Unlisted/Restricted/Draft).
  6. Quản lý Cài đặt hệ thống (System Settings): cấu hình đăng ký, banner thông báo, ngôn ngữ lập trình cho phép.
- **Bằng chứng cần nộp:** Ảnh chụp màn hình System Dashboard, Quản lý tài khoản người dùng, Quản lý kho đề toàn hệ thống.

### Task 4: Tổng Hợp Báo Cáo Playtest & Đánh Giá An Ninh RBAC
- **Mục tiêu kiểm thử:**
  1. Tổng hợp ma trận phân quyền (RBAC Matrix) đối chiếu cả 3 cấp tài khoản trên các tài nguyên: Problems, Submissions, Classrooms, Admin Portal, System Settings.
  2. Báo cáo hiệu năng và độ ổn định (Response time, Judge latency, UX transitions).
  3. Lập hồ sơ bằng chứng đầy đủ kèm đường dẫn file ảnh minh chứng cho từng bước.
- **Bằng chứng cần nộp:** Báo cáo tổng kết Playtest hoàn chỉnh bằng tiếng Việt.
