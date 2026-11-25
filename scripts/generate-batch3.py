"""Sinh lại bộ testcase chuẩn & trực quan cho 15 bài Batch 3 (C01_03, W01..W11).

Chạy:  python scripts/generate-batch3.py
Kiểm chứng 100% đáp án cũ trước khi sinh lại 4 tầng test + subtasks.json.
"""
import json
import os
import random
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "problems")


def sol_c01_03(inp):
    n = int(inp.strip())
    return f"{n - 1} {n + 1}"


def sol_w01_p01(inp):
    n, m, k = map(int, inp.split())
    total = m * k
    return f"{total // n} {total % n}"


def sol_w01_p03(inp):
    d, h, w = map(int, inp.split())
    if d <= 1:
        fare = 12000
    elif d <= 10:
        fare = 12000 + (d - 1) * 10500
    elif d <= 30:
        fare = 12000 + 9 * 10500 + (d - 10) * 9000
    else:
        fare = 12000 + 9 * 10500 + 20 * 9000 + (d - 30) * 7500
    if h >= 22 or h <= 5 or (17 <= h <= 20):
        fare = int(fare * 1.15 + 0.5)
    if w > 5:
        fare += (w - 5) * 500
    return str(fare)


def sol_w02_p01(inp):
    x = int(inp.strip())
    return str((x + 4) // 5)


def sol_w02_p02(inp):
    a, b, c = sorted(map(int, inp.split()))
    if a + b <= c:
        return "KHONG PHAI TAM GIAC"
    if a == b == c:
        return "DEU"
    sq = (a * a + b * b == c * c)
    iso = (a == b or b == c or a == c)
    if sq and iso:
        return "VUONG CAN"
    if sq:
        return "VUONG"
    if iso:
        return "CAN"
    return "THUONG"


def sol_w03_p01(inp):
    a, b = map(int, inp.split())
    years = 0
    while a <= b:
        a *= 3
        b *= 2
        years += 1
    return str(years)


def sol_w03_p02(inp):
    s = inp.strip()
    cnt = sum(1 for c in s if c in ("4", "7"))
    return "YES" if cnt in (4, 7) else "NO"


def sol_w03_p03(inp):
    n = int(inp.strip())
    cur = 1
    lines = []
    for i in range(1, n + 1):
        row = []
        for _ in range(i):
            row.append(str(cur))
            cur += 1
        lines.append(" ".join(row))
    return "\n".join(lines)


def sol_w04_p01(inp):
    a, b, m = map(int, inp.split())
    return str(pow(a, b, m))


def sol_w06_p01(inp):
    d = list(map(int, inp.split()))
    n, x = d[0], d[1]
    a = d[2 : 2 + n]
    res = [v for v in a if v != x]
    if not res:
        return "0\nEMPTY"
    return f"{len(res)}\n" + " ".join(map(str, res))


def sol_w07_p01(inp):
    d = list(map(int, inp.split()))
    n, k = d[0], d[1]
    a = d[2 : 2 + n]
    l, r = 0, n - 1
    while l < r:
        s = a[l] + a[r]
        if s == k:
            return f"{l + 1} {r + 1}"
        if s < k:
            l += 1
        else:
            r -= 1
    raise ValueError("No pair found")


def sol_w08_p01(inp):
    s = inp.strip()
    if len(s) > 10:
        return f"{s[0]}{len(s) - 2}{s[-1]}"
    return s


def sol_w08_p02(inp):
    s = inp.strip()
    cnt = [0] * 10
    for ch in s:
        if "0" <= ch <= "9":
            cnt[ord(ch) - 48] += 1
    return " ".join(map(str, cnt))


def sol_w09_p01(inp):
    nums = list(map(int, inp.split()))
    idx = nums.index(1)
    r, c = idx // 5 + 1, idx % 5 + 1
    return str(abs(r - 3) + abs(c - 3))


def sol_w11_p01(inp):
    lines = [l.strip() for l in inp.strip().splitlines() if l.strip()]
    n = int(lines[0])
    pts = []
    for i in range(1, n + 1):
        code, p, t, age = lines[i].split()
        pts.append((int(p), int(t), -int(age), code))
    pts.sort()
    return "\n".join(x[3] for x in pts)


# Generators
def g_w06(r, big):
    n = 1000 if big else r.randint(5, 15)
    vals = [r.randint(-10000 if big else -20, 10000 if big else 20) for _ in range(n)]
    x = r.choice(vals) if r.random() < 0.75 else r.randint(-20, 20)
    return f"{n} {x}\n" + " ".join(map(str, vals))


def g_w07(r, big):
    n = 100000 if big else r.randint(5, 15)
    step = 4000 if big else 10
    a = []
    cur = 0
    for _ in range(n):
        cur += r.randint(1, step) * 2  # all even, strictly increasing
        a.append(cur)
    i, j = sorted(r.sample(range(n), 2))
    a[j] += 1  # only odd element, preserves strict order since gap >= 2
    k = a[i] + a[j]
    return f"{n} {k}\n" + " ".join(map(str, a))


def g_w08_01(r, big):
    ln = r.randint(80, 100) if big else r.randint(5, 20)
    return "".join(r.choice("abcdefghijklmnopqrstuvwxyz") for _ in range(ln))


def g_w08_02(r, big):
    ln = 1000 if big else r.randint(10, 40)
    alpha = "abcdefghijklmnopqrstuvwxyz0123456789@#$_"
    return "".join(r.choice(alpha) for _ in range(ln))


def g_w09(r, _big):
    pos = r.randint(0, 24)
    grid = ["0"] * 25
    grid[pos] = "1"
    return "\n".join(" ".join(grid[i * 5 : (i + 1) * 5]) for i in range(5))


def g_w11(r, big):
    n = 100 if big else r.randint(4, 10)
    rows = [str(n)]
    for i in range(1, n + 1):
        p = r.randint(1, 3)
        t = r.randint(0, 1440) if big else r.randint(500, 620)
        age = r.randint(1, 120)
        rows.append(f"BN{i:03d} {p} {t} {age}")
    return "\n".join(rows)


PROBLEMS = [
    dict(
        id="C01_03", solve=sol_c01_03,
        gen=lambda r, big: str(r.choice([-10000, 10000]) if big else r.randint(-100, 100)),
        samples=["10", "-5"],
        edge=["0", "-1", "10000", "-10000"],
    ),
    dict(
        id="W01_P01", solve=sol_w01_p01,
        gen=lambda r, big: f"{r.randint(5000, 10000) if big else r.randint(5, 30)} {r.randint(5000, 10000) if big else r.randint(2, 10)} {r.randint(5000, 10000) if big else r.randint(4, 20)}",
        samples=["25 10 8", "30 3 10"],
        edge=["1 1 1", "100 2 25", "10000 10000 10000"],
        hint="Tổng số kẹo là `M * K`. Chia nguyên `total / N` ra số kẹo mỗi bạn, chia dư `total % N` ra số kẹo còn dư. Tích tối đa $10^8$ vừa kiểu `int`.",
    ),
    dict(
        id="W01_P03", solve=sol_w01_p03,
        gen=lambda r, big: f"{r.randint(300, 500) if big else r.randint(2, 40)}\n{r.randint(0, 23)}\n{r.randint(0, 120) if big else r.randint(0, 15)}",
        samples=["1\n10\n0", "15\n18\n8"],
        edge=["10\n22\n5", "30\n5\n0", "500\n23\n120", "1\n17\n6"],
    ),
    dict(
        id="W02_P01", solve=sol_w02_p01,
        gen=lambda r, big: str(r.randint(900000, 1000000) if big else r.randint(6, 50)),
        samples=["5", "12"],
        edge=["1", "4", "10", "1000000"],
    ),
    dict(
        id="W02_P02", solve=sol_w02_p02,
        gen=lambda r, big: (lambda a, b: f"{a} {b} {r.randint(abs(a-b)+1, a+b-1)}")(r.randint(100 if big else 3, 5000 if big else 30), r.randint(100 if big else 3, 5000 if big else 30)),
        samples=["3 4 5", "1 2 3"],
        edge=["5 5 5", "5 5 8", "6 8 10", "10000 10000 10000", "4 5 10"],
    ),
    dict(
        id="W03_P01", solve=sol_w03_p01,
        gen=lambda r, big: (lambda a: f"{a} {r.randint(a, 1000 if big else 50)}")(1 if big else r.randint(1, 20)),
        samples=["4 7", "1 1"],
        edge=["4 9", "1 1000", "1000 1000"],
    ),
    dict(
        id="W03_P02", solve=sol_w03_p02,
        gen=lambda r, big: "".join(r.choice("01234567894747") for _ in range(18 if big else r.randint(3, 9))).lstrip("0") or "4",
        samples=["40047", "4747474"],
        edge=["4", "7", "4747", "1000000000000000000", "44444444"],
    ),
    dict(
        id="W03_P03", solve=sol_w03_p03,
        gen=lambda r, big: str(r.randint(15, 20) if big else r.randint(4, 12)),
        samples=["3", "1"],
        edge=["2", "5", "20"],
    ),
    dict(
        id="W04_P01", solve=sol_w04_p01,
        gen=lambda r, big: f"{r.randint(10**8, 10**9) if big else r.randint(2, 50)} {r.randint(10**8, 10**9) if big else r.randint(2, 30)} {r.randint(10**8, 10**9+7) if big else r.randint(2, 1000)}",
        samples=["2 10 1000", "3 5 7"],
        edge=["1 1000000000 1", "1000000000 1000000000 1000000007", "5 1 100"],
    ),
    dict(
        id="W06_P01", solve=sol_w06_p01,
        gen=g_w06,
        samples=["6 3\n1 3 5 3 7 9", "3 5\n5 5 5"],
        edge=["1 1\n1", "1 1\n2", "5 0\n1 -2 0 3 0"],
    ),
    dict(
        id="W07_P01", solve=sol_w07_p01,
        gen=g_w07,
        samples=["5 9\n1 2 4 7 11", "4 11\n2 4 7 10"],
        edge=["2 3\n1 2", "4 2000000000\n1 500000000 1000000000 1000000000"],
    ),
    dict(
        id="W08_P01", solve=sol_w08_p01,
        gen=g_w08_01,
        samples=["word", "localization"],
        edge=["a", "abcdefghij", "abcdefghijk", "pneumonoultramicroscopicsilicovolcanoconiosis"],
    ),
    dict(
        id="W08_P02", solve=sol_w08_p02,
        gen=g_w08_02,
        samples=["a11472o5t6", "hello world!"],
        edge=["0123456789", "000000", "9"],
    ),
    dict(
        id="W09_P01", solve=sol_w09_p01,
        gen=g_w09,
        samples=[
            "0 0 0 0 0\n0 0 0 0 1\n0 0 0 0 0\n0 0 0 0 0\n0 0 0 0 0",
            "0 0 0 0 0\n0 0 0 0 0\n0 0 1 0 0\n0 0 0 0 0\n0 0 0 0 0",
        ],
        edge=[
            "1 0 0 0 0\n0 0 0 0 0\n0 0 0 0 0\n0 0 0 0 0\n0 0 0 0 0",
            "0 0 0 0 0\n0 0 0 0 0\n0 0 0 0 0\n0 0 0 0 0\n0 0 0 0 1",
        ],
    ),
    dict(
        id="W11_P01", solve=sol_w11_p01,
        gen=g_w11,
        samples=[
            "3\nBN01 2 600 45\nBN02 1 610 30\nBN03 2 600 70",
            "3\nA1 1 500 20\nA2 1 480 20\nA3 3 100 80",
        ],
        edge=["1\nBN99 3 1440 120", "3\nP1 2 300 40\nP2 2 300 60\nP3 2 300 50"],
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
    r = random.Random(p["id"] + "-batch3")
    samples = list(p["samples"])
    seen = {x.strip() for x in samples}

    small = []
    tries = 0
    while len(small) < 5 and tries < 200:
        tries += 1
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
    tries = 0
    while len(big) < 2 and tries < 200:
        tries += 1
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
        ("Trường hợp đặc biệt", edge, 25, "Các trường hợp biên của bài toán"),
        ("Dữ liệu lớn", big, 25, "Ràng buộc tối đa về kích thước và kiểu dữ liệu"),
    ):
        if items:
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

    if p.get("hint"):
        with open(os.path.join(base, "hint.md"), "w", encoding="utf-8", newline="\n") as f:
            f.write(p["hint"] + "\n")

    print(f"{p['id']:8}: verified old tests & built {len(inputs)} tests ({len(samples)} samples, {len(small)} small, {len(edge)} edge, {len(big)} big)")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    for p in PROBLEMS:
        build_problem(p)
