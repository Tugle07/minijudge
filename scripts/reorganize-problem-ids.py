"""Đổi mã bài toàn bộ kho đề theo quy chuẩn khoa học <NHÓM>_<STT>.

Chạy:  python scripts/reorganize-problem-ids.py
Quy chuẩn:
  - ch01..ch11         -> C01_01..C11_10 (gồm cả C17 đưa vào ch09 -> C09_10)
  - ch-on-thi          -> TK_01..TK_05
  - ch-olympic         -> OLP_01..OLP_21
  - ch-du-phong        -> DP_01..DP_06
  - set-de-chinh-thuc  -> THI_01..THI_06
  - kt-mang-b          -> giữ nguyên K13_01..K13_07
  - 28tech-*           -> giữ nguyên 28T_Cxx_yy

Sinh ra problems/id-migration.json làm nguồn chuẩn cho migration database.
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROBLEMS_DIR = os.path.join(ROOT, "problems")

SET_PREFIX = {
    "ch01": "C01",
    "ch02": "C02",
    "ch03": "C03",
    "ch04": "C04",
    "ch05": "C05",
    "ch06": "C06",
    "ch07": "C07",
    "ch08": "C08",
    "ch09": "C09",
    "ch10": "C10",
    "ch11": "C11",
    "ch-on-thi": "TK",
    "ch-olympic": "OLP",
    "ch-du-phong": "DP",
    "set-de-chinh-thuc": "THI",
}


def main():
    sets_path = os.path.join(PROBLEMS_DIR, "sets.json")
    sets = json.load(open(sets_path, encoding="utf-8"))

    # Đảm bảo C17 (Ma trận xoắn ốc) nằm trong ch09
    for s in sets:
        if s["id"] == "ch09" and "C17" not in s["problems"]:
            s["problems"].append("C17")

    mapping = {}
    new_index = []

    for s in sets:
        sid = s["id"]
        if sid in SET_PREFIX:
            prefix = SET_PREFIX[sid]
            new_probs = []
            for idx, old_id in enumerate(s["problems"], 1):
                new_id = f"{prefix}_{idx:02d}"
                assert re.match(r"^[A-Z][A-Z0-9_]{1,14}$", new_id), f"Invalid ID: {new_id}"
                mapping[old_id] = new_id
                new_probs.append(new_id)
                new_index.append(new_id)
            s["problems"] = new_probs
        else:
            for p in s["problems"]:
                new_index.append(p)

    # Kiểm tra không trùng đích
    assert len(set(mapping.values())) == len(mapping), "Collision in target IDs!"

    # Đổi tên thư mục 2 pha để tránh đè nhau (vd C01_01, C01_03, C02...)
    renames = [(old, new) for old, new in mapping.items() if old != new]
    for old, new in renames:
        src = os.path.join(PROBLEMS_DIR, old)
        tmp = os.path.join(PROBLEMS_DIR, f"__MIG__{new}")
        assert os.path.exists(src), f"Missing source dir: {src}"
        os.rename(src, tmp)

    for _old, new in renames:
        tmp = os.path.join(PROBLEMS_DIR, f"__MIG__{new}")
        dst = os.path.join(PROBLEMS_DIR, new)
        assert not os.path.exists(dst), f"Target dir already exists: {dst}"
        os.rename(tmp, dst)

    # Ghi sets.json, index.txt, id-migration.json
    with open(sets_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(sets, f, ensure_ascii=False, indent=2)
        f.write("\n")

    with open(os.path.join(PROBLEMS_DIR, "index.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(new_index) + "\n")

    mig_path = os.path.join(PROBLEMS_DIR, "id-migration.json")
    with open(mig_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(mapping, f, ensure_ascii=False, indent=2)
        f.write("\n")

    print(f"Renamed {len(renames)} problem directories (total mapped: {len(mapping)}).")
    print(f"Saved mapping to {mig_path}")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
