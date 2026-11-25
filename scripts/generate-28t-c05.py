"""Sinh lại bộ testcase trực quan & 4 tầng chuẩn cho 30 bài 28T_C05_01..28T_C05_30.

Chạy:  python scripts/generate-28t-c05.py
Kiểm chứng 100% đáp án cũ trước khi sinh lại 4 tầng test + subtasks.json.
"""
import json
import math
import os
import random
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "problems")


def is_prime(n):
    if n < 2:
        return False
    if n == 2:
        return True
    if n % 2 == 0:
        return False
    i = 3
    while i * i <= n:
        if n % i == 0:
            return False
        i += 2
    return True


def is_palin(n):
    if n < 0:
        return False
    s = str(n)
    return s == s[::-1]


def is_sq(n):
    if n < 0:
        return False
    r = math.isqrt(n)
    return r * r == n


def sol_01(inp):
    d = list(map(int, inp.split()))
    a = d[1 : 1 + d[0]]
    ev = [x for x in a if x % 2 == 0]
    od = [x for x in a if x % 2 != 0]
    return f"{len(ev)}\n{len(od)}\n{sum(ev)}\n{sum(od)}"


def sol_02(inp):
    d = list(map(int, inp.split()))
    a = [x for x in d[1 : 1 + d[0]] if is_prime(x)]
    return f"{sum(a) / len(a):.3f}" if a else "0.000"


def sol_03(inp):
    d = list(map(int, inp.split()))
    a = d[1 : 1 + d[0]]
    return str(a.count(min(a)))


def sol_04(inp):
    d = list(map(int, inp.split()))
    n = d[0]
    a = d[1 : 1 + n]
    x = d[1 + n]
    return f"{sum(1 for v in a if v < x)} {sum(1 for v in a if v > x)}"


def sol_05(inp):
    d = list(map(int, inp.split()))
    a = d[1 : 1 + d[0]]
    res = [str(v) for i, v in enumerate(a) if i % 2 == 0 and v % 2 == 0]
    return " ".join(res) if res else "NONE"


def sol_06(inp):
    d = list(map(int, inp.split()))
    n = d[0]
    a = d[1 : 1 + n]
    k = d[1 + n]
    cnt = 0
    for i in range(n):
        for j in range(i + 1, n):
            if a[i] + a[j] == k:
                cnt += 1
    return str(cnt)


def sol_07(inp):
    d = list(map(int, inp.split()))
    a = sorted(d[1 : 1 + d[0]])
    return str(min(a[i + 1] - a[i] for i in range(len(a) - 1)))


def sol_08(inp):
    d = list(map(int, inp.split()))
    seen = set()
    res = []
    for x in d[1 : 1 + d[0]]:
        if x not in seen:
            seen.add(x)
            res.append(str(x))
    return " ".join(res)


def sol_09(inp):
    d = list(map(int, inp.split()))
    from collections import Counter
    a = d[1 : 1 + d[0]]
    c = Counter(a)
    seen = set()
    out = []
    for x in a:
        if x not in seen:
            seen.add(x)
            out.append(f"{x} {c[x]}")
    return "\n".join(out)


def sol_10(inp):
    d = list(map(int, inp.split()))
    a = d[1 : 1 + d[0]]
    tot = sum(a)
    left = 0
    res = []
    for i, x in enumerate(a):
        right = tot - left - x
        if is_prime(left) and is_prime(right):
            res.append(str(i))
        left += x
    return " ".join(res)


def sol_11(inp):
    d = list(map(int, inp.split()))
    a = d[1 : 1 + d[0]]
    fibs = {0, 1}
    x, y = 0, 1
    for _ in range(95):
        x, y = y, x + y
        fibs.add(y)
    res = [str(v) for v in a if v in fibs]
    return " ".join(res) if res else "NONE"


def sol_12(inp):
    d = list(map(int, inp.split()))
    a = d[1 : 1 + d[0]]
    mn, mx = min(a), max(a)
    mn_pos = max(i for i, v in enumerate(a) if v == mn)
    mx_pos = min(i for i, v in enumerate(a) if v == mx)
    return f"{mn_pos} {mx_pos}"


def sol_13(inp):
    d = list(map(int, inp.split()))
    a = d[1 : 1 + d[0]]
    MOD = 10**9 + 7
    s = sum(a) % MOD
    p = 1
    for x in a:
        p = (p * x) % MOD
    return f"{s}\n{p}"


def sol_14(inp):
    d = list(map(int, inp.split()))
    a = d[1 : 1 + d[0]]
    g = 0
    for x in a:
        g = math.gcd(g, x)
    return str(g)


def sol_15(inp):
    d = list(map(int, inp.split()))
    a = sorted(d[1 : 1 + d[0]], reverse=True)
    return f"{a[0]} {a[1]}"


def sol_16(inp):
    d = list(map(int, inp.split()))
    a = d[1 : 1 + d[0]]
    c1 = sum(1 for x in a if is_prime(x))
    c2 = sum(1 for x in a if is_palin(x))
    c3 = sum(1 for x in a if is_sq(x))
    c4 = sum(1 for x in a if is_prime(sum(int(ch) for ch in str(abs(x)))))
    return f"{c1}\n{c2}\n{c3}\n{c4}"


def sol_17(inp):
    d = list(map(int, inp.split()))
    a = d[1 : 1 + d[0]]
    return "YES" if a == a[::-1] else "NO"


def sol_18(inp):
    d = list(map(int, inp.split()))
    n = d[0]
    a = d[1 : 1 + n]
    res = []
    for i in range(n):
        ok = (i > 0 and a[i] * a[i - 1] < 0) or (i + 1 < n and a[i] * a[i + 1] < 0)
        if ok:
            res.append(str(a[i]))
    return " ".join(res)


def sol_19(inp):
    d = list(map(int, inp.split()))
    a = d[1 : 1 + d[0]]
    return " ".join(map(str, a[::-1]))


def sol_20(inp):
    d = list(map(int, inp.split()))
    n = d[0]
    a = d[1 : 1 + n]
    res = [str(a[i]) for i in range(1, n - 1) if a[i] > a[i - 1] and a[i] > a[i + 1]]
    return " ".join(res)


def sol_21(inp):
    d = list(map(int, inp.split()))
    n, x, k = d[0], d[1], d[2]
    a = d[3 : 3 + n]
    a.insert(k - 1, x)
    return " ".join(map(str, a))


def sol_22(inp):
    d = list(map(int, inp.split()))
    n, x = d[0], d[1]
    a = d[2 : 2 + n]
    if x not in a:
        return "NOT FOUND"
    idx = a.index(x)
    a.pop(idx)
    return " ".join(map(str, a))


def sol_23(inp):
    d = list(map(int, inp.split()))
    a = d[1 : 1 + d[0]]
    out = []
    cur = 0
    for x in a:
        cur += x
        out.append(str(cur))
    return " ".join(out)


def sol_24(inp):
    d = list(map(int, inp.split()))
    n, k = d[0], d[1]
    a = d[2 : 2 + n]
    s = sum(a[:k])
    out = [str(s)]
    for i in range(k, n):
        s += a[i] - a[i - k]
        out.append(str(s))
    return " ".join(out)


def sol_25(inp):
    a = list(map(int, inp.split()))
    ev = sum(1 for x in a if x % 2 == 0)
    od = len(a) - ev
    if ev > od:
        return "CHAN"
    if od > ev:
        return "LE"
    return "CHANLE"


def sol_26(inp):
    d = list(map(int, inp.split()))
    return str(len(set(d[1 : 1 + d[0]])))


def sol_27(inp):
    d = list(map(int, inp.split()))
    from collections import Counter
    c = Counter(d[1 : 1 + d[0]])
    return "\n".join(f"{k} {c[k]}" for k in sorted(c))


def sol_28(inp):
    return sol_09(inp)


def sol_29(inp):
    d = list(map(int, inp.split()))
    from collections import Counter
    c = Counter(d[1 : 1 + d[0]])
    best = max(c.items(), key=lambda kv: (kv[1], -kv[0]))
    return f"{best[0]} {best[1]}"


def sol_30(inp):
    d = list(map(int, inp.split()))
    from collections import Counter
    a = d[1 : 1 + d[0]]
    c = Counter(a)
    first = {}
    for i, x in enumerate(a):
        if x not in first:
            first[x] = i
    best = max(c.items(), key=lambda kv: (kv[1], -first[kv[0]]))
    return f"{best[0]} {best[1]}"


SOLVES = {
    "28T_C05_01": sol_01, "28T_C05_02": sol_02, "28T_C05_03": sol_03, "28T_C05_04": sol_04,
    "28T_C05_05": sol_05, "28T_C05_06": sol_06, "28T_C05_07": sol_07, "28T_C05_08": sol_08,
    "28T_C05_09": sol_09, "28T_C05_10": sol_10, "28T_C05_11": sol_11, "28T_C05_12": sol_12,
    "28T_C05_13": sol_13, "28T_C05_14": sol_14, "28T_C05_15": sol_15, "28T_C05_16": sol_16,
    "28T_C05_17": sol_17, "28T_C05_18": sol_18, "28T_C05_19": sol_19, "28T_C05_20": sol_20,
    "28T_C05_21": sol_21, "28T_C05_22": sol_22, "28T_C05_23": sol_23, "28T_C05_24": sol_24,
    "28T_C05_25": sol_25, "28T_C05_26": sol_26, "28T_C05_27": sol_27, "28T_C05_28": sol_28,
    "28T_C05_29": sol_29, "28T_C05_30": sol_30,
}

# Intuitive, distinct samples (1 and 2) for all 30 problems
SAMPLES = {
    "28T_C05_01": ["6\n4 -3 7 8 0 -1", "4\n2 4 6 8"],
    "28T_C05_02": ["6\n4 7 1 2 9 11", "4\n4 6 8 9"],
    "28T_C05_03": ["6\n4 2 8 2 9 2", "4\n10 20 30 40"],
    "28T_C05_04": ["6\n10 3 7 5 1 7\n5", "4\n10 20 30 40\n5"],
    "28T_C05_05": ["6\n4 7 8 3 10 5", "5\n1 2 3 4 5"],
    "28T_C05_06": ["6\n3 1 4 2 5 3\n6", "4\n2 2 2 2\n4"],
    "28T_C05_07": ["5\n8 3 15 11 20", "4\n10 5 10 3"],
    "28T_C05_08": ["7\n4 1 4 9 2 1 5", "4\n7 7 7 7"],
    "28T_C05_09": ["7\n5 2 5 8 2 5 1", "4\n9 9 9 9"],
    "28T_C05_10": ["6\n2 3 4 1 2 3", "5\n1 4 6 8 9"],
    "28T_C05_11": ["6\n5 4 8 1 12 21", "4\n4 6 7 9"],
    "28T_C05_12": ["6\n3 9 2 9 2 7", "4\n5 5 5 5"],
    "28T_C05_13": ["4\n2 5 3 4", "3\n100000 100000 100000"],
    "28T_C05_14": ["4\n12 18 24 30", "3\n7 13 19"],
    "28T_C05_15": ["5\n4 9 2 9 6", "5\n10 25 18 30 12"],
    "28T_C05_16": ["6\n121 13 49 23 11 10", "4\n1 4 6 9"],
    "28T_C05_17": ["5\n12 45 7 45 12", "4\n10 20 30 10"],
    "28T_C05_18": ["6\n3 -5 2 4 -1 8", "4\n1 2 3 4"],
    "28T_C05_19": ["5\n3 8 1 6 4", "4\n10 20 30 40"],
    "28T_C05_20": ["6\n2 7 3 9 4 8", "5\n1 2 3 4 5"],
    "28T_C05_21": ["5 99 2\n10 20 30 40 50", "4 7 1\n2 4 6 8"],
    "28T_C05_22": ["5 30\n10 20 30 40 50", "4 99\n10 20 30 40"],
    "28T_C05_23": ["5\n3 1 4 2 5", "4\n10 -3 5 2"],
    "28T_C05_24": ["6 3\n2 5 1 4 6 3", "4 2\n10 20 30 40"],
    "28T_C05_25": ["2 5 8 11 4 7", "1 3 5 2 7"],
    "28T_C05_26": ["6\n8 3 8 5 3 9", "4\n5 5 5 5"],
    "28T_C05_27": ["6\n7 2 7 5 2 7", "5\n9 4 9 1 4"],
    "28T_C05_28": ["6\n7 2 7 5 2 7", "5\n9 4 9 1 4"],
    "28T_C05_29": ["6\n5 2 5 2 8 9", "5\n4 4 4 1 2"],
    "28T_C05_30": ["6\n5 2 5 2 8 9", "5\n1 4 4 4 2"],
}


def verify_and_update():
    for i in range(1, 31):
        pid = f"28T_C05_{i:02d}"
        solve = SOLVES[pid]
        base = os.path.join(ROOT, pid)
        tdir = os.path.join(base, "tests")

        # 1. Verify against ALL existing tests (1..12)
        for f in sorted(os.listdir(tdir)):
            if not f.endswith(".in"):
                continue
            num = f[:-3]
            inp = open(os.path.join(tdir, f), encoding="utf-8").read()
            exp = open(os.path.join(tdir, f"{num}.out"), encoding="utf-8").read().strip()
            got = solve(inp).strip()
            if got != exp:
                raise AssertionError(f"{pid} test {num}: expected {exp!r}, got {got!r}")

        # 2. Update 1.in/1.out and 2.in/2.out with intuitive samples, keep 3..12 (verified hidden tests)
        s_list = SAMPLES[pid]
        for idx, inp in enumerate(s_list, 1):
            with open(os.path.join(tdir, f"{idx}.in"), "w", encoding="utf-8", newline="\n") as f:
                f.write(inp.strip() + "\n")
            with open(os.path.join(tdir, f"{idx}.out"), "w", encoding="utf-8", newline="\n") as f:
                f.write(solve(inp).strip() + "\n")

        # 3. Update problem.txt samples=1,2
        cfg_path = os.path.join(base, "problem.txt")
        cfg = dict(l.split("=", 1) for l in open(cfg_path, encoding="utf-8").read().splitlines() if "=" in l)
        cfg["samples"] = "1,2"
        with open(cfg_path, "w", encoding="utf-8", newline="\n") as f:
            f.write("\n".join(f"{k}={v}" for k, v in cfg.items()) + "\n")

        # 4. Generate subtasks.json (1-2: Ví dụ 20%, 3-6: Dữ liệu nhỏ 30%, 7-9: Trường hợp đặc biệt 25%, 10-12: Dữ liệu lớn 25%)
        subtasks = [
            {"name": "Ví dụ trong đề", "tests": "1-2", "points": 20, "note": "Đúng các ví dụ trực quan — hiểu đề, đọc/ghi đúng định dạng"},
            {"name": "Dữ liệu nhỏ", "tests": "3-6", "points": 30, "note": "Dữ liệu nhỏ"},
            {"name": "Trường hợp đặc biệt", "tests": "7-9", "points": 25, "note": "Các trường hợp biên"},
            {"name": "Dữ liệu lớn", "tests": "10-12", "points": 25, "note": "Ràng buộc tối đa của đề"},
        ]
        with open(os.path.join(base, "subtasks.json"), "w", encoding="utf-8", newline="\n") as f:
            json.dump(subtasks, f, ensure_ascii=False, indent=2)
            f.write("\n")

    print("Successfully verified all 30 28T_C05 problems against existing tests & upgraded samples=1,2 + subtasks.json!")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    verify_and_update()
