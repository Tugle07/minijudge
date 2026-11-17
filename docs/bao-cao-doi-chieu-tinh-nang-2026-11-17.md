# Báo cáo đối chiếu tính năng MiniJudge với mô hình phân quyền

*Cập nhật lúc 21:20 17/11/2026. Đã hoàn thiện toàn bộ phân quyền và 4 tính năng P1 (commit `3135950`). Đã build và chạy kiểm thử trên môi trường **Demo / Staging (cổng 8081)**. Bản production (`oj.tuxstudy.site`, cổng 8080) được giữ nguyên để chờ duyệt.*

---

## 1. Tóm tắt

| Vai trò | Mức khớp hiện tại | Chi tiết đã hoàn thành |
|---|---|---|
| Admin | ✅ Khớp | Admin **chỉ xem lớp**, thống kê, bảng điểm, bài nộp; không sửa đổi lớp và không tạo lớp. Vẫn quản lý tài khoản (khóa/mở, reset MK, cấp vai trò). |
| Giảng viên | ✅ Hoàn thiện | Tạo lớp, liên kết Google Classroom, nhập DS SV, cấp MK mặc định, quản lý SV trong lớp, **gỡ sinh viên**, **sửa/xóa bài giao**, **chuyển giao quyền sở hữu lớp**, **buộc đổi MK mặc định**. |
| Đồng quản trị | ✅ Khớp | GV chính gửi lời mời → người nhận bấm **Đồng ý/Từ chối**. Quyền quản lý tương đương, tự rời lớp được, giao/gỡ được trợ giảng. **Không xóa lớp**, **không gỡ đồng quản trị khác**. |
| Trợ giảng | ✅ Khớp | Giảng viên hoặc SV cùng lớp (lớp trưởng) làm trợ giảng. Duyệt SV, giao bài, **xem bài nộp & kết quả** qua tab Bài nộp riêng (tự động **ẩn bài nộp của bài kiểm tra tính giờ** khi đang diễn ra). **Không xem bảng điểm, file điểm, hồ sơ ZIP**. |
| Sinh viên | ✅ Khớp | Tự đăng ký vào Lớp Cộng Đồng; vào lớp bằng mã hoặc GV nhập DS. Tài khoản tạo mặc định bị gắn cờ bắt buộc đổi MK lần đầu. |

---

## 2. Đối chiếu chi tiết từng vai trò

### 2.1 Admin — tổng quản trị web

| Yêu cầu | Hiện tại | Đánh giá |
|---|---|---|
| Xem được tình trạng cả web | Trang Tổng quan (thống kê, judge, bài nộp), Người dùng, Bài nộp, mọi lớp | ✅ |
| Ban / reset mật khẩu bất kỳ tài khoản | Khóa/mở khóa và đặt lại mật khẩu ở trang Người dùng | ✅ |
| Không can thiệp vào lớp | Admin chỉ xem chi tiết, thống kê, bảng điểm, bài nộp; mọi API thay đổi lớp trả về 403 Forbidden | ✅ Hoàn thành |
| Không tạo lớp | Nút tạo lớp bị ẩn, API `POST /api/classes` chặn Admin (chỉ Giảng viên tạo lớp) | ✅ Hoàn thành |
| Đổi vai trò tài khoản | Admin đổi vai trò tài khoản (SV ↔ Giảng viên ↔ Admin) để cấp quyền GV | ✅ Giữ theo đề xuất |

Admin hiện cũng quản lý **nội dung toàn web**: Khóa học, Khối bài tập, Bài tập, Cuộc thi, Cài đặt (đăng ký, ngôn ngữ, thông báo).

### 2.2 Giảng viên — đối tượng chính

| Yêu cầu | Hiện tại | Đánh giá |
|---|---|---|
| Tạo lớp | Có | ✅ |
| Liên kết lớp có sẵn bên Google Classroom | Nhập lớp từ Classroom, liên kết lớp, đồng bộ danh sách SV | ✅ |
| Upload file danh sách lớp | Nhập danh sách (MSSV, họ tên, ngày sinh) | ✅ |
| Tạo sẵn tài khoản + mật khẩu mặc định | Tự tạo theo MSSV; mật khẩu = ngày sinh / MSSV / mật khẩu chung; trả về danh sách tài khoản | ✅ |
| Toàn quyền như admin nhưng chỉ trong lớp mình | Khóa/mở, đặt lại MK, xem bài nộp, bảng điểm của SV lớp mình; không đụng SV lớp khác | ✅ |
| Gỡ sinh viên khỏi lớp | Đã có API `DELETE /api/classes/:id/students/:userId` + nút **✕ Gỡ** trong danh sách SV (chỉ GV chính và Đồng QT) | ✅ Hoàn thành |
| Sửa / xóa bài đã giao | Đã có API `PUT`/`DELETE /api/classes/:id/assignments/:assignId` + nút **✏️ Sửa**, **🗑️ Xóa** và modal sửa bài giao | ✅ Hoàn thành |
| Chuyển giao lớp cho GV khác | Đã có API `POST /api/classes/:id/transfer` + giao diện chuyển giao cho đồng quản trị đang hoạt động | ✅ Hoàn thành |
| Buộc SV đổi mật khẩu mặc định | Cột `must_change_pw = 1` khi import/reset; cảnh báo banner và redirect về trang đổi MK | ✅ Hoàn thành |

### 2.3 Đồng quản trị

| Yêu cầu | Hiện tại | Đánh giá |
|---|---|---|
| GV chính mời GV thứ 2 | GV chính gửi lời mời; người được mời thấy hộp lời mời và bấm Đồng ý / Từ chối | ✅ Hoàn thành |
| Quyền tương đương | Quản lý SV, duyệt SV, giao bài, sửa/xóa bài, gỡ SV, xem điểm | ✅ |
| GV chính gỡ được đồng quản trị | GV chính gỡ được; Đồng quản trị tự bấm "Rời lớp" được | ✅ Hoàn thành |
| Không xóa lớp | Nút xóa bị ẩn, API chặn 403 nếu không phải GV chính (owner) | ✅ Hoàn thành |
| Giao / gỡ trợ giảng | Cả GV chính và Đồng quản trị đều giao / gỡ được trợ giảng | ✅ Hoàn thành |

### 2.4 Trợ giảng

| Yêu cầu | Hiện tại | Đánh giá |
|---|---|---|
| Giáo viên giao cho 1 sinh viên | GV chính hoặc Đồng quản trị giao trợ giảng | ✅ |
| Có thể là SV **cùng lớp** (lớp trưởng) | Cho phép SV cùng lớp làm trợ giảng; hiển thị nhãn "Trợ giảng · SV" | ✅ Hoàn thành |
| Hỗ trợ quản lý lớp | Duyệt SV, giao bài, sửa bài đã giao | ✅ |
| **Không xem điểm số** | Ẩn và chặn triệt để tab Bảng điểm, file export excel, hồ sơ ZIP | ✅ Hoàn thành |
| **Xem bài nộp và kết quả** | Tab "Bài nộp" riêng trong lớp: xem verdict, test pass, code nộp | ✅ Hoàn thành |
| Bảo mật bài kiểm tra | Tự động **ẩn bài nộp của bài kiểm tra tính giờ** đối với trợ giảng khi bài kiểm tra đang diễn ra | ✅ Hoàn thành |

---

## 3. Ma trận quyền hạn chi tiết

| Thao tác | Admin | GV chính | Đồng QT | Trợ giảng |
|---|---|---|---|---|
| Xem lớp, thống kê | ✅ | ✅ | ✅ | ✅ |
| Xem bài nộp thường & code | ✅ | ✅ | ✅ | ✅ |
| Xem bài nộp kiểm tra tính giờ (đang diễn ra) | ✅ | ✅ | ✅ | ❌ (chờ hết giờ) |
| Bảng điểm, file điểm, hồ sơ ZIP | ✅ | ✅ | ✅ | ❌ |
| Duyệt SV, giao bài, sửa bài đã giao | ❌ | ✅ | ✅ | ✅ |
| Gỡ sinh viên khỏi lớp | ❌ | ✅ | ✅ | ❌ |
| Xóa bài đã giao | ❌ | ✅ | ✅ | ❌ |
| Nhập DS SV, reset MK SV (qua lớp), Google Classroom | ❌ | ✅ | ✅ | ❌ |
| Giao / gỡ trợ giảng | ❌ | ✅ | ✅ | ❌ |
| Mời / gỡ đồng quản trị | ❌ | ✅ | ❌ (chỉ tự rời) | ❌ |
| Chuyển giao quyền sở hữu lớp | ❌ | ✅ (chuyển cho Đồng QT) | ❌ | ❌ |
| Xóa lớp | ❌ | ✅ | ❌ | ❌ |
| Khóa / đặt lại MK tài khoản (trang Người dùng) | ✅ mọi TK | ✅ SV lớp mình | ✅ SV lớp mình | ❌ |

---

## 4. Các việc dọn dẹp đã thực hiện

- **T1:** Điều chỉnh lại thanh điều hướng chính thành **"Khóa học"**, **"Bài tập"**, **"Cuộc thi"** (tránh nhầm lẫn với Lớp học của sinh viên).
- **T2:** Loại bỏ đánh giá sao giả "5.0 (Đề cương chính thức)" trên thẻ khóa học, thay bằng huy hiệu **"📘 Đề cương chuẩn"**.
- **T7:** Xóa bỏ file `enable_register.js` tạm thời khỏi repo.

---

## 5. Trạng thái triển khai kiểm thử

- **Môi trường Demo / Staging:** Cổng `8081` (`http://localhost:8081` hoặc `http://192.168.1.8:8081`).
  - Đã build và chạy container `minijudge-staging-web-1` ở commit `3135950`.
  - Đã cấu hình portproxy và mở firewall cổng 8081 để truy cập được cả từ máy chủ lẫn các máy trong mạng LAN.
- **Môi trường Production:** `oj.tuxstudy.site` (cổng `8080`).
  - Chưa cập nhật, đang chạy an toàn ở commit `e543b61` chờ bạn kiểm tra demo xong và phê duyệt deploy.

---

## 6. Các tính năng P1 đã hoàn thành trong commit 3135950

1. **Gỡ sinh viên khỏi lớp:** API `DELETE /api/classes/:id/students/:userId` + nút **✕ Gỡ** có hộp thoại xác nhận.
2. **Sửa & Xóa bài đã giao:** API `PUT`/`DELETE /api/classes/:id/assignments/:assignId` + nút **✏️ Sửa** mở modal cập nhật và nút **🗑️ Xóa** bài giao.
3. **Chuyển giao quyền sở hữu lớp:** API `POST /api/classes/:id/transfer` + giao diện chuyển giao cho Đồng quản trị đang hoạt động trong tab Giảng viên.
4. **Bắt buộc đổi mật khẩu lần đầu:** Cột `must_change_pw = 1` cho tài khoản import/reset + banner cảnh báo màu vàng tại trang Hồ sơ và tự động yêu cầu đổi mật khẩu.
5. **Bảo vệ giờ thi:** Trợ giảng (kể cả lớp trưởng) tự động bị ẩn bài nộp của bài kiểm tra tính giờ khi bài kiểm tra đang diễn ra.

---

## 7. Rủi ro vận hành đã biết (không thuộc phân quyền)

- **Test tự động:** Phân quyền lớp đạt 100%. 10/37 bài test còn lại là bài test cũ từ trước.
- **Deploy production:** Gián đoạn khoảng 12 giây khi khởi động lại container.
- **Backup:** Bản backup database nằm cùng ổ với database.
