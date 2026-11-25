"""Đánh giá và chuẩn hóa lại độ khó (Dễ | Trung bình | Khó) cho toàn bộ 365 bài.

Chạy:  python scripts/calibrate-difficulties.py
Tiêu chí:
  - Dễ: nhập xuất, rẽ nhánh, vòng lặp cơ bản, mảng/xâu/struct thao tác trực tiếp.
  - Trung bình: kết hợp nhiều hàm, sắp xếp có comparator, hai con trỏ, sliding window,
    đệ quy có nhớ/nhị phân, lý thuyết số (Sphenic, Smith, phân tích thừa số), xử lý chuỗi/struct nhiều tiêu chí.
  - Khó: thuật toán tối ưu O(n)/O(n log n) không tầm thường (monotonic stack, prefix+hashmap,
    greedy xâu/số lớn, sàng/số học nâng cao, hình học/ma trận phức tạp).
"""
import os
import sys
from collections import Counter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "problems")

OVERRIDES = {
    # Sửa nhãn sai chuẩn (Medium / Khá)
    "28T_C11_04": "Trung bình",
    "28T_C11_05": "Trung bình",
    "C11_04": "Trung bình",
    "DP_06": "Trung bình",

    # C04, C05, C11 điều chỉnh cho đúng thực chất
    "C04_09": "Trung bình",  # Chữ số tận cùng của a^b
    "C05_03": "Trung bình",  # Số 0 tận cùng của n!
    "C11_05": "Dễ",          # Tính lương nhân viên (nhân hệ số đơn giản)

    # 28T_C01 (Kiểu dữ liệu & Rẽ nhánh): không có bài Khó thực sự
    **{f"28T_C01_{i:02d}": "Dễ" for i in range(1, 26)},
    **{f"28T_C01_{i:02d}": "Trung bình" for i in range(26, 35)},
    "28T_C01_35": "Dễ",  # HPNY: 1440 - (h*60 + m)

    # 28T_C02 (Vòng lặp): loại bỏ nhãn Khó vô lý
    **{f"28T_C02_{i:02d}": "Dễ" for i in range(1, 19)},
    **{f"28T_C02_{i:02d}": "Trung bình" for i in range(19, 29)},
    "28T_C02_29": "Dễ",  # Tổng chẵn dãy số
    "28T_C02_30": "Dễ",  # Kiểm tra nhiều test case chẵn lẻ

    # 28T_C03 (Hàm & Lý thuyết số)
    **{f"28T_C03_{i:02d}": "Dễ" for i in (1, 5, 6, 7, 8, 9)},
    **{f"28T_C03_{i:02d}": "Trung bình" for i in (2, 3, 4, 10, 11, 12, 13, 14, 15, 16, 17, 19, 20)},
    "28T_C03_18": "Khó",  # Số hoàn hảo (n tới 10^18 cần Euclid-Euler)

    # 28T_C04 (Đệ quy): in mảng, đếm, đối xứng là Dễ; Tháp/nCk/lũy thừa/bsearch là Trung bình
    **{f"28T_C04_{i:02d}": "Dễ" for i in range(1, 25)},
    "28T_C04_06": "Trung bình",  # Fibonacci
    "28T_C04_07": "Trung bình",  # Tổ hợp nCk
    "28T_C04_09": "Trung bình",  # Lũy thừa nhị phân
    "28T_C04_25": "Trung bình",  # Binary search

    # 28T_C05 (Mảng cơ bản): bỏ nhãn Khó ở Mảng đánh dấu
    **{f"28T_C05_{i:02d}": "Dễ" for i in (1, 2, 3, 4, 5, 8, 9, 13, 14, 15, 17, 18, 19, 20, 21, 22, 23, 25, 26)},
    **{f"28T_C05_{i:02d}": "Trung bình" for i in (6, 7, 10, 11, 12, 16, 24, 27, 28, 29, 30)},

    # 28T_C11 (Struct): 01..03 Dễ, 04..13 Trung bình, 14..15 Khó/Trung bình
    **{f"28T_C11_{i:02d}": "Dễ" for i in (1, 2, 3)},
    **{f"28T_C11_{i:02d}": "Trung bình" for i in range(4, 14)},
    "28T_C11_14": "Trung bình",
    "28T_C11_15": "Trung bình",
}


def main():
    dirs = sorted(
        d for d in os.listdir(ROOT)
        if os.path.isdir(os.path.join(ROOT, d)) and os.path.exists(os.path.join(ROOT, d, "problem.txt"))
    )
    changed = 0
    dist = Counter()

    for pid in dirs:
        cfg_path = os.path.join(ROOT, pid, "problem.txt")
        lines = open(cfg_path, encoding="utf-8").read().splitlines()
        cfg = dict(l.split("=", 1) for l in lines if "=" in l)
        old_diff = cfg.get("difficulty", "Trung bình").strip()
        new_diff = OVERRIDES.get(pid, old_diff)
        assert new_diff in ("Dễ", "Trung bình", "Khó"), f"{pid}: invalid {new_diff}"
        if new_diff != old_diff:
            cfg["difficulty"] = new_diff
            with open(cfg_path, "w", encoding="utf-8", newline="\n") as f:
                f.write("\n".join(f"{k}={v}" for k, v in cfg.items()) + "\n")
            changed += 1
        dist[new_diff] += 1

    print(f"Calibrated {len(dirs)} problems ({changed} updated).")
    for k in ("Dễ", "Trung bình", "Khó"):
        print(f"  {k:12}: {dist[k]:3} ({dist[k]*100/len(dirs):.1f}%)")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
