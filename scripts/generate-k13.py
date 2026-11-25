"""Sinh lại bộ testcase chuẩn & trực quan cho 7 bài K13_01..K13_07.

Chạy:  python scripts/generate-k13.py
Mỗi bài có:
  - 2-3 test ví dụ trực quan, đúng ngữ cảnh đề, minh họa rõ tie-breaking và biên
  - 5 test dữ liệu nhỏ (ngẫu nhiên, seed cố định)
  - 3-4 test trường hợp đặc biệt (n=1, toàn số âm/dương, trùng lặp, biên 1000)
  - 2 test dữ liệu lớn (n=100, biên giới hạn đề)
Kèm subtasks.json và cập nhật problem.txt.
"""
import json
import os
import random
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "problems")


def is_prime(x):
    if x < 2:
        return False
    if x == 2:
        return True
    if x % 2 == 0:
        return False
    i = 3
    while i * i <= x:
        if x % i == 0:
            return False
        i += 2
    return True


def sol_k13_01(inp):
    d = list(map(int, inp.split()))
    n, a = d[0], d[1 : 1 + d[0]]
    neg = [x for x in a if x < 0]
    if not neg:
        return "NONE"
    return f"{sum(neg) / len(neg):.2f}"


def sol_k13_02(inp):
    d = list(map(int, inp.split()))
    a = d[1 : 1 + d[0]]
    return str(sum(1 for x in a if is_prime(x)))


def sol_k13_03(inp):
    d = list(map(int, inp.split()))
    a = d[1 : 1 + d[0]]
    mx = max(a)
    pos = max(i for i, x in enumerate(a) if x == mx)
    return f"{mx} {pos}"


def sol_k13_04(inp):
    d = list(map(int, inp.split()))
    a = d[1 : 1 + d[0]]
    mn = min(a)
    rest = [x for x in a if x > mn]
    return str(min(rest)) if rest else "NONE"


def sol_k13_05(inp):
    d = list(map(int, inp.split()))
    a = d[1 : 1 + d[0]]
    return "YES" if a == a[::-1] else "NO"


def sol_k13_06(inp):
    d = list(map(int, inp.split()))
    n = d[0]
    a = d[1 : 1 + n]
    x = d[1 + n]
    res = sorted(v for v in a if v != x)
    return " ".join(map(str, res)) if res else "EMPTY"


def sol_k13_07(inp):
    d = list(map(int, inp.split()))
    a = d[1 : 1 + d[0]]
    best_pos, best_len = 0, 1
    cur_pos, cur_len = 0, 1
    for i in range(1, len(a)):
        if a[i] == a[i - 1]:
            cur_len += 1
        else:
            cur_pos, cur_len = i, 1
        if cur_len > best_len:
            best_len, best_pos = cur_len, cur_pos
    return f"{best_pos} {best_len}"


def g_arr(r, n, lo, hi):
    return f"{n}\n" + " ".join(str(r.randint(lo, hi)) for _ in range(n))


def g_k13_01(r, big):
    n = 100 if big else r.randint(5, 15)
    return g_arr(r, n, -1000, 1000)


def g_k13_02(r, big):
    n = 100 if big else r.randint(5, 15)
    return g_arr(r, n, -50 if not big else -1000, 100 if not big else 1000)


def g_k13_03(r, big):
    n = 100 if big else r.randint(5, 15)
    return g_arr(r, n, 1, 1000)


def g_k13_04(r, big):
    n = 100 if big else r.randint(5, 15)
    return g_arr(r, n, 10, 1000)


def g_k13_05(r, big):
    n = 100 if big else r.randint(5, 15)
    if r.random() < 0.5:
        half = [r.randint(-1000, 1000) for _ in range(n // 2)]
        mid = [r.randint(-1000, 1000)] if n % 2 else []
        a = half + mid + half[::-1]
        return f"{n}\n" + " ".join(map(str, a))
    return g_arr(r, n, -1000, 1000)


def g_k13_06(r, big):
    n = 100 if big else r.randint(5, 15)
    vals = [r.randint(-100, 100) for _ in range(n)]
    x = r.choice(vals) if r.random() < 0.7 else r.randint(-100, 100)
    return f"{n}\n" + " ".join(map(str, vals)) + f"\n{x}"


def g_k13_07(r, big):
    n = 100 if big else r.randint(6, 15)
    a = []
    while len(a) < n:
        v = r.randint(-50, 50)
        k = min(n - len(a), r.randint(1, 5))
        a.extend([v] * k)
    return f"{n}\n" + " ".join(map(str, a))


PROBLEMS = [
    dict(
        id="K13_01",
        solve=sol_k13_01,
        gen=g_k13_01,
        samples=["6\n15 -4 8 -2 0 -6", "4\n10 5 0 20"],
        edge=["1\n-7", "1\n0", "5\n-1000 -1000 -999 -1000 -1000", "4\n-1 -2 -3 0"],
    ),
    dict(
        id="K13_02",
        solve=sol_k13_02,
        gen=g_k13_02,
        samples=["7\n1 2 4 7 -3 11 9", "4\n0 4 6 9"],
        edge=["1\n2", "1\n1", "6\n-2 -3 -5 997 999 1000", "5\n2 2 3 5 97"],
    ),
    dict(
        id="K13_03",
        solve=sol_k13_03,
        gen=g_k13_03,
        samples=["6\n12 45 30 45 20 15", "4\n10 10 10 10"],
        edge=["1\n500", "5\n1000 200 300 1000 999", "4\n-5 -2 -10 -2"],
    ),
    dict(
        id="K13_04",
        solve=sol_k13_04,
        gen=g_k13_04,
        samples=["6\n120 95 95 150 110 200", "4\n100 100 100 100"],
        edge=["1\n42", "2\n10 20", "5\n-1000 -1000 -999 0 500"],
    ),
    dict(
        id="K13_05",
        solve=sol_k13_05,
        gen=g_k13_05,
        samples=["5\n12 45 7 45 12", "4\n10 20 30 10", "4\n3 8 8 3"],
        edge=["1\n99", "2\n5 6", "6\n1 2 3 4 2 1"],
    ),
    dict(
        id="K13_06",
        solve=sol_k13_06,
        gen=g_k13_06,
        samples=["7\n5 -1 2 -1 8 1 -1\n-1", "3\n99 99 99\n99"],
        edge=["1\n5\n5", "1\n5\n3", "5\n10 2 8 4 6\n7"],
    ),
    dict(
        id="K13_07",
        solve=sol_k13_07,
        gen=g_k13_07,
        samples=["8\n4 2 2 2 7 7 5 9", "6\n1 5 5 3 8 8"],
        edge=["1\n42", "5\n1 2 3 4 5", "6\n9 9 9 9 9 9", "7\n1 3 3 4 6 6 6"],
    ),
]


def verify_existing(p):
    tdir = os.path.join(ROOT, p["id"], "tests")
    for f in sorted(os.listdir(tdir)):
        if not f.endswith(".in"):
            continue
        num = f[:-3]
        inp = open(os.path.join(tdir, f), encoding="utf-8").read()
        exp = open(os.path.join(tdir, f"{num}.out"), encoding="utf-8").read().strip()
        got = p["solve"](inp).strip()
        if got != exp:
            raise AssertionError(f"{p['id']} test {num}: expected {exp!r}, got {got!r}")


def build_problem(p):
    verify_existing(p)
    r = random.Random(p["id"] + "-v2")
    samples = list(p["samples"])
    seen = {x.strip() for x in samples}

    small = []
    while len(small) < 5:
        x = p["gen"](r, False)
        if x.strip() not in seen:
            small.append(x)
            seen.add(x.strip())

    edge = []
    for x in p["edge"]:
        if x.strip() not in seen:
            edge.append(x)
            seen.add(x.strip())

    big = []
    while len(big) < 2:
        x = p["gen"](r, True)
        if x.strip() not in seen:
            big.append(x)
            seen.add(x.strip())

    inputs = samples + small + edge + big
    base = os.path.join(ROOT, p["id"])
    tdir = os.path.join(base, "tests")
    for f in os.listdir(tdir):
        if f.endswith((".in", ".out")):
            os.remove(os.path.join(tdir, f))

    for i, inp in enumerate(inputs, 1):
        with open(os.path.join(tdir, f"{i}.in"), "w", encoding="utf-8", newline="\n") as f:
            f.write(inp.strip() + "\n")
        with open(os.path.join(tdir, f"{i}.out"), "w", encoding="utf-8", newline="\n") as f:
            f.write(p["solve"](inp).strip() + "\n")

    def span(a, b):
        return str(a) if a == b else f"{a}-{b}"

    pos = 1
    subtasks = []
    for name, items, pts, note in (
        ("Ví dụ trong đề", samples, 15, "Đúng các ví dụ trực quan — hiểu đề, đọc/ghi đúng định dạng"),
        ("Dữ liệu nhỏ", small, 35, "Dữ liệu nhỏ ngẫu nhiên"),
        ("Trường hợp đặc biệt", edge, 25, "Biên n=1, trùng lặp, không có phần tử thỏa mãn"),
        ("Dữ liệu lớn", big, 25, "Ràng buộc tối đa n=100"),
    ):
        subtasks.append({"name": name, "tests": span(pos, pos + len(items) - 1), "points": pts, "note": note})
        pos += len(items)

    with open(os.path.join(base, "subtasks.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(subtasks, f, ensure_ascii=False, indent=2)
        f.write("\n")

    cfg_path = os.path.join(base, "problem.txt")
    cfg = dict(l.split("=", 1) for l in open(cfg_path, encoding="utf-8").read().splitlines() if "=" in l)
    cfg["tests"] = str(len(inputs))
    cfg["samples"] = ",".join(str(i) for i in range(1, len(samples) + 1))
    with open(cfg_path, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(f"{k}={v}" for k, v in cfg.items()) + "\n")

    print(f"{p['id']}: verified old tests & built {len(inputs)} tests ({len(samples)} samples, {len(small)} small, {len(edge)} edge, {len(big)} big)")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    for p in PROBLEMS:
        build_problem(p)
