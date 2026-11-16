# Trang login "Góc làm việc" — thiết kế tương tác & yêu cầu ảnh

Mục tiêu: giữ góc nhìn thứ nhất vào bàn làm việc của lập trình viên, nhưng các vật trên bàn **bấm được**, và bố cục **không vỡ** ở mọi tỉ lệ màn hình / mức zoom / scale Windows.

## 1. Vì sao bản hiện tại bị vỡ khi đổi scale

- Ảnh được khóa trong khung 16:9 (đúng), nhưng chữ và nút có cỡ tối thiểu bằng px (`clamp(24px, 4cqw, 48px)`…). Khi scale Windows / zoom trình duyệt tăng, khung ảnh nhỏ lại (tính theo CSS px) còn mức tối thiểu thì không → chữ phình ra, đè lên màn hình.
- Khoảng tường trống phía trên màn hình chỉ ~28% chiều cao ảnh.
- Ảnh gốc chỉ 1376×768 → mờ trên màn 1080p/2K; có lỗi do AI (code vô nghĩa, gáy sách sai chính tả, logo giống hãng thật).

## 2. Kiến trúc đề xuất

```
.scene (khung 16:9, mọi kích thước tính theo khung: cqw/cqh hoặc % — không dùng px)
├── lớp trời ngoài cửa sổ   (CSS/ảnh: ngày | đêm, mặt trời / mặt trăng bấm được)
├── ảnh phòng (ngày | đêm)  (vùng kính cửa sổ trong suốt)
├── tấm kính trượt          (CSS, kéo để mở/đóng)
├── màn hình sống           (HTML thật đặt đúng vùng màn hình: IDE gõ code → form đăng nhập)
├── gáy sách                (HTML đặt lên gáy sách trống, chữ lấy từ danh sách khóa học)
└── lớp điểm chạm SVG       (viewBox = kích thước ảnh → điểm chạm luôn khớp vật thể ở mọi tỉ lệ)
```

- Tọa độ mọi vật thể nằm trong **một file cấu hình** (`scene.json`), đo theo pixel của ảnh gốc. Thay ảnh mới chỉ cần đo lại tọa độ.
- Mỗi vật thể là `<button>` có `aria-label`, đi được bằng phím Tab; luôn có nút "Đăng nhập" thường để ai không muốn khám phá vẫn vào nhanh.
- `prefers-reduced-motion`: tắt mọi chuyển động.
- Điện thoại dọc: ảnh `cover`, lớp SVG dùng `preserveAspectRatio="xMidYMid slice"` nên điểm chạm vẫn khớp.

## 3. Các vật thể tương tác

| Vật thể | Tương tác | Giai đoạn |
|---|---|---|
| Màn hình cong | Hiện IDE đang gõ lời giải → terminal `AC ✓`. Bấm "Bắt đầu" thì camera phóng vào màn hình, form đăng nhập hiện **trên màn hình** | 1 |
| Chồng sách | Mỗi cuốn = 1 khóa học (C, C++, Python, DSA, OOP…). Bấm → sách bay ra giữa màn hình và mở dạng flip book (thư viện StPageFlip, MIT). Trang cuối có nút "Vào khóa học" | 1 |
| Cửa sổ | Kéo tấm kính để mở/đóng. Mở: rèm/không khí chuyển động nhẹ, (tùy chọn) tiếng mưa/gió nhỏ, có nút tắt tiếng | 2 |
| Mặt trời / mặt trăng ngoài cửa sổ | Bấm → đổi ngày/đêm (chỉ khung cảnh login, lưu lựa chọn vào trình duyệt) | 2 |
| Laptop | Bảng tin công khai: số bài AC hôm nay, số bài tập, số lớp (chỉ số tổng, không lộ tên sinh viên) | 3 |
| Bức tranh mạch điện | Phóng to thành sơ đồ kiến trúc MiniJudge (lõi C → judge-cli → web) | 3 |
| Chậu cây | Bấm để "tưới", cây lớn dần (easter egg; sau đăng nhập có thể gắn với chuỗi ngày luyện tập) | 3 |
| Đèn hắt RGB sau màn hình | Bấm đổi màu đèn, màu nút/viền trang login đổi theo | 3 |
| Bàn phím | Gõ phím thật thì phím trên ảnh sáng lên; gõ `minijudge` ra easter egg | 3 |

Nội dung từng cuốn sách: chủ dự án soạn sau. Định dạng dự kiến (`web/public/content/books.json`):

```json
[
  {
    "id": "c",
    "spine": "Lập trình C",
    "color": "#1e3a8a",
    "courseId": "<id khóa học trên web>",
    "pages": [
      { "title": "Giới thiệu", "body": "Markdown…" },
      { "title": "Bạn sẽ học gì", "body": "Markdown…" }
    ]
  }
]
```

## 4. Yêu cầu ảnh mới (chủ dự án tạo bằng công cụ AI)

### Quy cách chung

- **2560×1440 (16:9)**, PNG (mình sẽ tự nén ra WebP 1920 và 2560).
- Bố cục **giữ như ảnh hiện tại**: cửa sổ bên trái, màn hình cong ở giữa, chậu cây, laptop phải, tranh mạch điện phải, bàn phím + chuột ở giữa dưới. **Góc bàn trái để trống** (không có sách — kệ sách là HTML phủ lên). Phần tường phía trên màn hình **để trống ít nhất 25% chiều cao ảnh** (chỗ đặt logo/tiêu đề).

> ⚠️ **3 điều kiện sống còn để ghép không lộ mép** (đây là lý do phải làm ảnh mới):
> 1. **Màn hình chính TẮT HẲN, đen phẳng** (không có code, không phản chiếu chữ) — mình phủ IDE thật lên đúng ô này.
> 2. **Góc bàn trái trống trơn** (chỉ mặt bàn) — mình đặt kệ sách HTML lên.
> 3. **Ô kính cửa sổ tô kín xanh `#00FF00`** — mình cắt ra để ghép trời ngày/đêm.
> Và: **nét cao (2560×1440), không logo hãng, không chữ đọc được** ở bất kỳ đâu.
- **Không có chữ đọc được, không logo hãng** ở bất kỳ đâu (màn hình, laptop, sách, bàn phím).
- Màn hình cong và màn laptop: **tắt, đen bóng** (mình phủ nội dung HTML thật lên).
- **Không vẽ sách trong ảnh nữa.** Kệ sách giờ được dựng đứng bằng HTML/CSS và phủ lên góc bàn (gáy sách đứng, tên khóa học viết dọc, có chặn sách). Vì vậy ảnh mới hãy **để trống góc bàn trái của màn hình** (chỗ chồng sách cũ): chỉ còn mặt bàn, để kệ CSS đặt lên không bị đè bởi sách trong ảnh. Chậu cây nhỏ bên cạnh thì giữ.
- Vùng **kính cửa sổ: tô kín một màu xanh lá thuần `#00FF00`** (chroma key), không phản chiếu, không vật gì ngoài cửa sổ. Khung cửa sổ giữ nguyên. Mình sẽ cắt màu này thành trong suốt để vẽ trời phía sau.

### Ảnh cần tạo

| File | Nội dung |
|---|---|
| `room-night.png` | Cảnh đêm (như hiện tại): đèn hắt xanh sau màn hình, ánh sáng lạnh |
| `room-day.png` | **Cùng bố cục, cùng góc máy** (dùng chức năng sửa ảnh/img2img từ `room-night.png`), ánh nắng ấm chiếu từ cửa sổ bên trái, đèn hắt tắt |
| `room-night-portrait.png` *(nên có)* | Bản **dọc 1440×2560** cho điện thoại: cùng phong cách và đồ vật, sắp xếp lại theo chiều dọc — cửa sổ + tranh ở trên, màn hình cong ở giữa (rộng ~85% khung), góc bàn trái trống + chậu cây và laptop bên phải ở dưới, bàn phím sát đáy. Phần tường trên cùng trống ~25% cho tiêu đề. Cùng 3 điều kiện sống còn: màn hình tắt, góc bàn trái trống, kính cửa sổ `#00FF00`. Có ảnh này thì điện thoại thấy hết đồ vật mà không cần vuốt ngang |
| `room-day-portrait.png` *(nên có)* | Bản ngày của ảnh dọc trên (sửa từ `room-night-portrait.png`) |
| `sky-night.png` *(tùy chọn)* | Bầu trời đêm + đường chân trời thành phố có đèn, 1600×1600, để đặt sau cửa sổ |
| `sky-day.png` *(tùy chọn)* | Bầu trời ban ngày + cùng đường chân trời, 1600×1600 |

Nếu không có ảnh trời, mình vẽ bầu trời bằng CSS (gradient + mặt trời/mặt trăng + đèn thành phố nhấp nháy).

### Prompt gợi ý (tiếng Anh cho công cụ AI)

**room-night.png**

> First-person POV of a programmer's desk at night, photorealistic, highly detailed, sharp focus, 16:9, 2560x1440. Centered curved ultrawide monitor on a black articulated monitor arm; the monitor screen is COMPLETELY OFF — flat matte black, no content, no code, no reflection. The left third of the walnut desk is EMPTY bare wood (no books, no clutter) except a small white geometric pot with a succulent near the center-left. Right side: an open laptop with its screen also OFF, matte black. Low-profile mechanical keyboard and an ergonomic mouse on a dark grey felt desk mat, warm walnut wood desk. Back wall: dark slate blue; upper right has a framed black-and-white circuit-board blueprint poster. Upper left: a large window with a dark frame; the glass panes are filled with SOLID FLAT PURE GREEN #00FF00 (chroma key), absolutely no reflections or objects in the glass. Cyan and blue LED bias light glowing on the wall behind the monitor. Keep the upper 25% of the wall completely empty. Absolutely no readable text and no brand logos anywhere (monitor, laptop, keyboard, poster). Cinematic moody lighting, soft shadows.

**room-day.png** (sửa từ ảnh đêm)

> Same image, identical composition and camera. Change to daytime: warm natural sunlight coming from the window on the left, soft sunbeams across the desk and wall, LED bias light off, brighter neutral wall color. Keep the window glass solid pure green #00FF00, screens off, book spines blank, no text, no logos.

## 5. Giai đoạn

1. **Khung cảnh + sửa scale + màn hình sống + sách flip book** (dùng ảnh hiện tại, tọa độ trong `scene.json`).
2. **Cửa sổ + ngày/đêm** — cần `room-night.png` và `room-day.png`.
3. Laptop, tranh, cây, đèn, bàn phím.

Mọi giai đoạn đưa lên bản demo (staging, cổng 8081) trước, xem ổn mới đưa lên bản thật.
