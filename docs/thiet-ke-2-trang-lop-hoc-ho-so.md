# Thiết kế 2 trang: "Lớp học của tôi" và "Hồ sơ"

*Tách trang `profileView` (đang gộp tabs: overview, classes, friends, history, unsolved, contests) thành 2 trang có mục đích rõ ràng. Ký hiệu: ✅ đã có · ➕ thêm mới · ↪️ chuyển từ chỗ khác.*

---

## 1. Trang "Lớp học của tôi" — quản lý lớp + làm bài tập

> Mục đích: nơi sinh viên **theo học, làm bài tập, theo dõi hạn nộp** trong các lớp của mình. Trọng tâm là *việc cần làm*, không phải thành tích cá nhân.

### Khối chính
| Chức năng | Mô tả | TT |
|---|---|---|
| Danh sách lớp đang học | Thẻ mỗi lớp: tên lớp, giảng viên, mã lớp, sĩ số, trạng thái (đã duyệt / chờ duyệt) | ✅ (tab classes) |
| Vào lớp bằng mã | Ô nhập mã lớp để tự ghi danh | ✅ |
| **Bài tập được giao** | Theo từng lớp: tên bài giao, khối bài, **hạn nộp**, tiến độ (đã AC mấy/mấy), trạng thái (còn hạn / sắp hết / trễ) | ➕ gom rõ ràng |
| Nhắc hạn nộp sắp tới | Dải "sắp đến hạn" nổi ở đầu trang (gộp từ mọi lớp) | ✅ (reminder của agent kia) |
| Tiến độ trong lớp | Thanh % hoàn thành bài giao của từng lớp | ➕ |
| Bảng xếp hạng lớp | Vị trí của mình trong lớp + link tới BXH đầy đủ | ↪️ (đang ở trang khóa học) |
| Liên kết Google Classroom | Khi lớp yêu cầu, nút liên kết để tự nộp/đính kèm minh chứng | ✅ |
| Rời lớp | Nút rời khỏi lớp cộng đồng | ✅/➕ |
| Lối vào vai trò đặc biệt | Nếu là lớp trưởng/trợ giảng: nút "Trợ giảng" tới khu quản lý | ✅ (role portal) |
| Cảnh báo đổi mật khẩu lần đầu | Banner nếu tài khoản bị gắn cờ `must_change_pw` | ✅ |

### Điểm nhấn trải nghiệm
- Mở trang là thấy ngay **"hôm nay/ tuần này cần nộp gì"** → hành động.
- Mỗi lớp là một thẻ gọn; bấm vào xem chi tiết bài giao của lớp đó.

---

## 2. Trang "Hồ sơ" — thành tích, thông số, thông tin cá nhân

> Mục đích: **chân dung năng lực** của sinh viên. Trọng tâm là *mình đã làm được gì*, không lẫn việc lớp.

### Khối chính
| Chức năng | Mô tả | TT |
|---|---|---|
| Thông tin cá nhân | Avatar (mẫu + tải lên), tên hiển thị, MSSV/username, vai trò, ngày tham gia | ✅ (avatar, đổi tên) |
| Cài đặt tài khoản | Đổi mật khẩu, đổi tên hiển thị | ✅ |
| Thống kê tổng quan | Số bài đã giải, tỉ lệ AC, tổng lần nộp, ngôn ngữ hay dùng, chuỗi ngày (streak) | ✅ (tab overview) |
| Lịch hoạt động (heatmap) | Biểu đồ đóng góp theo ngày (kiểu GitHub) | ✅ |
| Xếp hạng tổng | Thứ hạng trong toàn hệ thống | ✅ |
| Lịch sử nộp bài | Toàn bộ bài đã nộp + verdict, lọc/tìm | ✅ (tab history) |
| Cuộc thi đã tham gia | Lịch sử thi + điểm + thứ hạng | ✅ (tab contests) |
| Bạn bè | Danh sách bạn, so sánh, xem hồ sơ nhau | ✅ (tab friends) |
| **Huy hiệu / thành tích** | Badge: AC đầu tiên, mốc 10/50/100 bài, streak 7/30 ngày, top cuộc thi, "trùm" một chủ đề… | ➕ gamification |
| **Thống kê theo chủ đề** | Biểu đồ mạnh/yếu: đã giải bao nhiêu ở mỗi chủ đề (Mảng, Chuỗi, Đệ quy…) | ➕ |

### Chuyển chỗ
- **"Bài chưa giải" (tab unsolved)** → nên chuyển sang trang **Bài tập / Khám phá** (đúng ngữ cảnh luyện tập hơn là hồ sơ). Giữ ở hồ sơ chỉ như "gợi ý luyện tiếp" ngắn gọn nếu muốn.

---

## 3. Phân chia nhanh (ai về đâu)

| Nội dung hiện có | Về trang |
|---|---|
| tab classes, hạn nộp, bài giao | 🎒 Lớp học |
| tab overview, heatmap, rank, history, contests, friends, avatar, đổi MK | 👤 Hồ sơ |
| tab unsolved | ➡️ Khám phá/Bài tập |

## 4. Thêm mới đáng giá nhất (đề xuất ưu tiên)
1. **Bài tập được giao có hạn + tiến độ** (trang Lớp học) — giá trị thực dụng cao nhất cho sinh viên.
2. **Huy hiệu/thành tích** (trang Hồ sơ) — tạo động lực luyện tập.
3. **Thống kê theo chủ đề** (trang Hồ sơ) — giúp biết điểm yếu để luyện.

## 5. Lưu ý kỹ thuật
- `profile.js` đang **1644 dòng** gộp mọi tab. Tách 2 trang = refactor file này thành 2 view (`classes-view` + `profile-view`) dùng chung vài hàm con (heatmap, thẻ bạn bè…). Rủi ro trung bình, nên làm trên `dev` → staging trước.
- File này **agent kia cũng đụng** (resume reminder, auto-hash). Cần phân định ai sửa `profile.js` để tránh đè qua Dropbox.
