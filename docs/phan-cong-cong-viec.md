# Phân công công việc — MiniJudge

## Phân công nhiệm vụ

| Thành viên | Vai trò | Phần việc phụ trách | Phạm vi / File chính |
|---|---|---|---|
| **Trần Công Tuấn** (`Tugle07`) | Trưởng nhóm | Toàn bộ các phần còn lại: lõi chấm C11 & sandbox, kiến trúc web, xác thực & phân quyền, lớp học, phòng thi, trình soạn code, triển khai Docker & server | `core/src/judge.c`, `run-windows.c`, `run-posix.c`, `cli/`, `judge/`, `web/`, `docker/` |
| **Lê Thái Tuấn** | Thành viên | Quản lý kho đề, khối bài tập, khóa bài tập, ngân hàng test case & bài mẫu | `web/public/js/admin/probs.js`, `sets.js`, `courses.js`, `problems/`, `samples/` |
| **Nguyễn Ngọc Bảo Trân** (`Bemote47`) | Thành viên | Bảng xếp hạng (BXH) trong cuộc thi và BXH trong các khóa học | `core/src/scoreboard.c`, `web/public/js/views/contest.js`, `course.js`, `web/routes/contest-routes.js` |
