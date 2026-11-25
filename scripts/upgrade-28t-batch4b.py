"""Nâng cấp 110 bài 28T_C01..28T_C04:
  - Đảm bảo samples=1,2 (2 ví dụ trực quan, có tính tương phản YES/NO hoặc thường/biên)
  - Tự động hoán đổi test tương phản từ tests 3..12 lên vị trí 2 nếu T1 và T2 đang trùng output
  - Sinh subtasks.json chuẩn 4 tầng cho toàn bộ 110 bài
"""
import json
import os
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "problems")


def swap_tests(tdir, a, b):
    if a == b:
        return
    for ext in ("in", "out"):
        pa = os.path.join(tdir, f"{a}.{ext}")
        pb = os.path.join(tdir, f"{b}.{ext}")
        ptmp = os.path.join(tdir, f"__tmp_{a}.{ext}")
        os.rename(pa, ptmp)
        os.rename(pb, pa)
        os.rename(ptmp, pb)


def main(chapters):
    swapped = 0
    total = 0
    for ch in chapters:
        dirs = sorted(d for d in os.listdir(ROOT) if d.startswith(f"28T_{ch}_") and os.path.isdir(os.path.join(ROOT, d)))
        for pid in dirs:
            total += 1
            base = os.path.join(ROOT, pid)
            tdir = os.path.join(base, "tests")

            o1 = open(os.path.join(tdir, "1.out"), encoding="utf-8").read().strip()
            o2 = open(os.path.join(tdir, "2.out"), encoding="utf-8").read().strip()

            # Nếu T1 và T2 cùng 1 kết quả ngắn (vd YES/YES), hoán đổi với test tương phản đầu tiên trong 3..12
            if o1 == o2 and len(o1) <= 12:
                for k in range(3, 13):
                    p_out = os.path.join(tdir, f"{k}.out")
                    if os.path.exists(p_out):
                        ok = open(p_out, encoding="utf-8").read().strip()
                        if ok != o1:
                            swap_tests(tdir, 2, k)
                            swapped += 1
                            break

            # Cập nhật problem.txt samples=1,2
            cfg_path = os.path.join(base, "problem.txt")
            cfg = dict(l.split("=", 1) for l in open(cfg_path, encoding="utf-8").read().splitlines() if "=" in l)
            cfg["samples"] = "1,2"
            with open(cfg_path, "w", encoding="utf-8", newline="\n") as f:
                f.write("\n".join(f"{k}={v}" for k, v in cfg.items()) + "\n")

            # Tạo subtasks.json
            subtasks = [
                {"name": "Ví dụ trong đề", "tests": "1-2", "points": 20, "note": "Đúng các ví dụ trực quan — hiểu đề, đọc/ghi đúng định dạng"},
                {"name": "Dữ liệu nhỏ", "tests": "3-6", "points": 30, "note": "Dữ liệu nhỏ"},
                {"name": "Trường hợp đặc biệt", "tests": "7-9", "points": 25, "note": "Các trường hợp biên"},
                {"name": "Dữ liệu lớn", "tests": "10-12", "points": 25, "note": "Ràng buộc tối đa của đề"},
            ]
            with open(os.path.join(base, "subtasks.json"), "w", encoding="utf-8", newline="\n") as f:
                json.dump(subtasks, f, ensure_ascii=False, indent=2)
                f.write("\n")

    print(f"Upgraded {total} problems ({', '.join(chapters)}): swapped {swapped} contrasting sample-2 tests, set samples=1,2 & subtasks.json for all.")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    chs = sys.argv[1:] or ["C01", "C02", "C03", "C04", "C09", "C10", "C11"]
    main(chs)
