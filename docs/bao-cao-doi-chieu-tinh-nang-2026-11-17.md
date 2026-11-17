# Báo cáo đối chiếu tính năng MiniJudge với mô hình phân quyền

*Ngày 17/11/2026. Đối chiếu bản đang chạy trên oj.tuxstudy.site (commit `e543b61`) với mô hình 5 vai trò bạn mô tả. Các mục ghi "đang làm" là phần code đang sửa dở trong thư mục làm việc: chưa commit, chưa có trên demo hay bản thật.*

---

## 1. Tóm tắt

| Vai trò | Mức khớp hiện tại | Việc chính còn thiếu |
|---|---|---|
| Admin | ⚠️ Lệch | Admin vẫn **sửa được mọi lớp** (duyệt SV, giao bài, nhập danh sách, xóa lớp, phân quyền); theo mô hình chỉ được xem. |
| Giảng viên | ✅ Gần đủ | Thiếu: chuyển giao lớp, gỡ sinh viên khỏi lớp, sửa/xóa bài đã giao, buộc SV đổi mật khẩu mặc định. |
| Đồng quản trị | ⚠️ Lệch | Đang **thêm thẳng** (chưa có mời + đồng ý); đồng quản trị **xóa được lớp**. |
| Trợ giảng | ❌ Lệch nhiều | **Xem được điểm**; **chưa có chỗ xem bài nộp** cho SV trợ giảng; **lớp trưởng không làm trợ giảng lớp mình được**. |
| Sinh viên | ✅ Khớp | Vãng lai tự đăng ký + Lớp Cộng Đồng; SV lớp được nhập danh sách hoặc xin vào bằng mã. |

Ba lệch về Admin, Đồng quản trị và Trợ giảng **đang được sửa** (mục 4).

---

## 2. Đối chiếu chi tiết từng vai trò

### 2.1 Admin — tổng quản trị web

| Yêu cầu | Hiện tại | Đánh giá |
|---|---|---|
| Xem được tình trạng cả web | Trang Tổng quan (thống kê, judge, bài nộp), Người dùng, Bài nộp, mọi lớp | ✅ |
| Ban / reset mật khẩu bất kỳ tài khoản | Khóa/mở khóa và đặt lại mật khẩu ở trang Người dùng | ✅ |
| Không can thiệp vào lớp | Admin hiện làm được mọi thao tác trong lớp: duyệt SV, giao bài, nhập DS, đặt lại MK qua lớp, Google, xóa lớp, phân quyền | ❌ đang sửa |
| Không tạo lớp | Admin đang tạo được lớp | ⚠️ đang sửa (chỉ Giảng viên tạo lớp) |
| "Chỉ ban / reset mật khẩu" | Admin còn **đổi vai trò tài khoản** (SV ↔ Giảng viên ↔ Admin) | ❓ Cần bạn chốt (xem mục 6, câu 1) |

Admin hiện cũng quản lý **nội dung toàn web**: Khóa học, Khối bài tập, Bài tập, Cuộc thi, Cài đặt (đăng ký, ngôn ngữ, thông báo). Mô hình không nhắc tới, nhưng đây là việc của tổng quản trị nên mình đề xuất giữ.

### 2.2 Giảng viên — đối tượng chính

| Yêu cầu | Hiện tại | Đánh giá |
|---|---|---|
| Tạo lớp | Có | ✅ |
| Liên kết lớp có sẵn bên Google Classroom | Nhập lớp từ Classroom, liên kết lớp, đồng bộ danh sách SV | ✅ (cần app Google đã xác minh; hiện đăng nhập Google chỉ xin quyền cơ bản) |
| Upload file danh sách lớp | Nhập danh sách (MSSV, họ tên, ngày sinh) | ✅ |
| Tạo sẵn tài khoản + mật khẩu mặc định | Tự tạo theo MSSV; mật khẩu = ngày sinh / MSSV / mật khẩu chung; trả về danh sách tài khoản | ✅ |
| Toàn quyền như admin nhưng chỉ trong lớp mình | Khóa/mở, đặt lại MK, xem bài nộp, bảng điểm của SV lớp mình; không đụng SV lớp khác, không nâng quyền ai | ✅ |
| Gỡ sinh viên khỏi lớp | **Chưa có** | ❌ thiếu |
| Sửa / xóa bài đã giao | **Chưa có** (chỉ tạo mới) | ❌ thiếu |
| Chuyển giao lớp cho giảng viên khác | **Chưa có**. Nay Admin không can thiệp lớp được, nên nếu giảng viên chính nghỉ thì lớp sẽ "mồ côi" | ❌ thiếu, quan trọng |
| SV đổi mật khẩu mặc định | **Không bắt buộc**. Mật khẩu = ngày sinh nên dễ đoán | ❌ thiếu, rủi ro bảo mật |

### 2.3 Đồng quản trị

| Yêu cầu | Hiện tại | Đánh giá |
|---|---|---|
| GV chính mời GV thứ 2 | Thêm thẳng, không cần đồng ý | ❌ đang sửa: mời → người kia bấm Đồng ý / Từ chối |
| Quyền tương đương | Có | ✅ |
| GV chính gỡ được đồng quản trị | Có | ✅ |
| Không xóa lớp | Đồng quản trị **đang xóa được lớp** | ❌ đang sửa |
| Giao / gỡ trợ giảng | Chỉ GV chính và Admin | ⚠️ đang sửa: GV chính + đồng quản trị |
| Thông báo khi được mời | Không có hệ thống thông báo | ⚠️ đang làm: hiện lời mời ở trang Quản lý lớp; chưa có email / chuông |

### 2.4 Trợ giảng

| Yêu cầu | Hiện tại | Đánh giá |
|---|---|---|
| Giáo viên giao cho 1 sinh viên | Có (GV chính / Admin) | ✅ (đang mở cho cả đồng quản trị) |
| Có thể là SV **cùng lớp** (lớp trưởng) | **Đang bị chặn** (bản vá hôm nay) | ❌ đang sửa: cho phép |
| Hỗ trợ quản lý lớp | Duyệt SV, giao bài | ✅ |
| **Không xem điểm số** | **Xem được** tab Bảng điểm, file điểm, hồ sơ ZIP | ❌ đang sửa |
| **Xem bài nộp và kết quả** | SV trợ giảng **không có chỗ xem** (trang Bài nộp chỉ cho giảng viên) | ❌ đang làm: tab "Bài nộp" trong lớp — verdict, số test qua, code; không có điểm |

### 2.5 Học sinh / sinh viên

| Yêu cầu | Hiện tại | Đánh giá |
|---|---|---|
| Vãng lai | Tự đăng ký (đang bật), luyện ở Lớp Cộng Đồng / kho bài / cuộc thi | ✅ |
| SV thuộc lớp | Nhập DS hoặc xin vào bằng mã lớp; làm bài giao, bài kiểm tra tính giờ | ✅ |

---

## 3. Tính năng thừa / cần dọn

| # | Mục | Vấn đề | Đề xuất |
|---|---|---|---|
| T1 | Menu "Lớp học" trên trang chính | Trước là "Khóa học", nay đổi tên thành "Lớp học" nhưng **vẫn mở trang khóa học**; lớp thật của SV nằm ở menu tài khoản › "Lớp học của tôi". Dễ nhầm. | Tách 2 mục: **Khóa học** (nội dung tự học) và **Lớp học** (lớp SV tham gia), hoặc gộp "Lớp học của tôi" vào trang Lớp học. |
| T2 | Sao "4.8 (Đề cương chính thức)" trên thẻ khóa học | Giống điểm đánh giá nhưng không phải đánh giá thật. | Bỏ, hoặc thay bằng số SV / tiến độ thật. |
| T3 | Lớp "Test MINIJUDGE" (KTLT-1222) | Lớp thử trên bản thật. | Xóa (giảng viên chính bấm xóa) sau khi bạn xác nhận không cần. |
| T4 | Tài khoản thử trên bản thật: `teacher` (sở hữu lớp LTCB-K68), `teacher_lan`, `sv_tuan_k67`, `sv_lan_k68`, `Hehehe` | Do playtest tạo; mật khẩu `teacher`/`admin` ghi dạng chữ trong file playtest. | Bạn xác nhận rồi khóa / xóa; đổi mật khẩu `admin`. |
| T5 | Admin đổi vai trò tài khoản | Lệch với "chỉ ban / reset". | Tùy câu trả lời mục 6, câu 1. |
| T6 | Hộp mời liên kết Google Classroom hiện cho mọi SV | Bật khi lớp có liên kết Google; khó chịu nếu trường chưa dùng Classroom. | Chỉ hiện cho SV thuộc lớp có liên kết Google. |
| T7 | File rác trong repo: `enable_register.js`, file playtest có mật khẩu | Không nên nằm trong repo. | Xóa / chuyển ra ngoài (bạn quyết). |

Các tính năng **không có trong mô hình nhưng nên giữ** (không phải thừa):
- **Cuộc thi:** phòng thi, chấm theo subtask.
- **Khóa học / Khối bài:** ngân hàng đề.
- **Đọc sách:** book reader.
- **Chế độ ngày / đêm.**

Đây là phần lõi của một hệ thống chấm bài.

---

## 4. Đang làm (chưa commit)

1. **Admin chỉ xem lớp:** xem chi tiết, thống kê, bảng điểm, bài nộp; mọi thao tác thay đổi trong lớp bị chặn ở máy chủ; Admin không tạo lớp.
2. **Đồng quản trị qua lời mời:** GV chính mời; người được mời thấy lời mời ở trang Quản lý lớp, bấm Đồng ý / Từ chối; chưa đồng ý thì không có quyền. GV chính hủy được lời mời / gỡ; đồng quản trị tự "Rời lớp" được.
3. **Chỉ GV chính xóa lớp.**
4. **Trợ giảng:**
   - Cho phép SV cùng lớp làm trợ giảng.
   - Ẩn và chặn tab Bảng điểm, file điểm, hồ sơ ZIP.
   - Thêm tab **Bài nộp** cho người xem được lớp.
   - Đồng quản trị cũng giao / gỡ được trợ giảng.

Ma trận quyền sau khi xong:

| Thao tác | Admin | GV chính | Đồng QT | Trợ giảng |
|---|---|---|---|---|
| Xem lớp, thống kê, bài nộp & kết quả | ✅ | ✅ | ✅ | ✅ |
| Bảng điểm, file điểm, hồ sơ ZIP | ✅ | ✅ | ✅ | ❌ |
| Duyệt SV, giao bài | ❌ | ✅ | ✅ | ✅ |
| Nhập DS, đặt lại MK SV (qua lớp), Google Classroom | ❌ | ✅ | ✅ | ❌ |
| Giao / gỡ trợ giảng | ❌ | ✅ | ✅ | ❌ |
| Mời / gỡ đồng quản trị | ❌ | ✅ | ❌ (chỉ tự rời) | ❌ |
| Xóa lớp | ❌ | ✅ | ❌ | ❌ |
| Khóa / đặt lại MK tài khoản (trang Người dùng) | ✅ mọi TK | ✅ SV lớp mình | ✅ SV lớp mình | ❌ |

---

## 5. Đề xuất tính năng cần thêm (theo ưu tiên)

| Ưu tiên | Tính năng | Lý do |
|---|---|---|
| **P1** | Chuyển giao lớp (GV chính → đồng quản trị / GV khác, người nhận đồng ý) | Admin không còn can thiệp lớp; tránh lớp mồ côi khi GV nghỉ. |
| **P1** | Bắt đổi mật khẩu lần đầu cho tài khoản tạo từ danh sách | Mật khẩu mặc định = ngày sinh / MSSV, rất dễ đoán. |
| **P1** | Gỡ sinh viên khỏi lớp | Hiện chỉ thêm được, không bớt được (trừ từ chối yêu cầu). |
| **P1** | Sửa / xóa bài đã giao | Giao nhầm thì không sửa được. |
| P2 | Chấm lại / tự chấm tiếp bài kẹt khi web khởi động lại | Mỗi lần deploy, bài đang chờ chấm có thể kẹt "đang chấm". |
| P2 | Thông báo trong web (chuông): lời mời đồng quản trị, được giao trợ giảng, SV xin vào lớp, bài mới được giao | Hiện không có kênh báo tin nào. |
| P2 | Nhật ký thao tác lớp (ai duyệt, ai giao bài, ai đặt lại MK) cho GV chính xem | Có nhiều người cùng quản lý một lớp thì cần truy vết; database đã có bảng `audit_logs` nhưng chưa có giao diện. |
| P2 | Admin quản lý vai trò có kiểm soát: đơn xin làm giảng viên → Admin duyệt | Nếu Admin không còn tự đổi vai trò thì cần cách tạo tài khoản giảng viên. |
| P3 | Trợ giảng nhận xét bài nộp (comment) | Đúng vai trò "hỗ trợ lớp" mà không đụng điểm. |
| P3 | Bảng điểm có cột trọng số / xuất theo mẫu trường | Phục vụ giảng viên chấm điểm học phần. |

---

## 6. Câu hỏi cần bạn chốt

1. **Admin còn đổi vai trò tài khoản không?** Nếu không thì ai cấp tài khoản Giảng viên? Đề xuất: Admin vẫn cấp vai trò Giảng viên (việc cấp tài khoản, không phải can thiệp lớp), nhưng không cấp quyền trong lớp.
2. **Trợ giảng là SV cùng lớp thì có xem bài nộp của bạn cùng lớp không?** Theo mô hình là có (xem bài nộp và kết quả). Nhưng trong giờ kiểm tra tính giờ, lớp trưởng có thể xem code của bạn khác. Đề xuất: ẩn bài nộp của bài kiểm tra cho tới khi hết giờ.
3. **Có xóa lớp "Test MINIJUDGE" và các tài khoản thử (mục T3, T4) không?**

---

## 7. Rủi ro vận hành đã biết (không thuộc phân quyền)

- **Test tự động:** 10/37 bài test đang lỗi từ trước.
- **Deploy:** mỗi lần deploy trang gián đoạn khoảng 12 giây, bài đang chờ chấm có thể kẹt (P2 ở trên).
- **Backup:** bản backup database (khoảng 500 MB mỗi bản) nằm cùng ổ với database.
- **Lỗi CSP:** một số nút có hiệu ứng rê chuột viết dạng inline bị trình duyệt chặn (chỉ mất hiệu ứng).
- **Repo public `Tugle07/minijudge`:** vẫn công khai đề và 6.883 đáp án cũ.
