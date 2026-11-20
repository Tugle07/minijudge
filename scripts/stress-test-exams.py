#!/usr/bin/env python3
"""
Stress-Test & Fuzzing Audit Suite for MiniJudge Exam Problems (THI_01 .. THI_06)
Tests existing testcases against common student bugs and edge cases.
Identifies weak testsuites where wrong/naive code can pass.
"""

import os
import sys
import glob
import math

def check_problem_tests(pid, canonical_fn, buggy_solutions):
    pdir = os.path.join("problems", pid, "tests")
    in_files = sorted(glob.glob(os.path.join(pdir, "*.in")), key=lambda x: int(os.path.basename(x).split(".")[0]))
    if not in_files:
        print(f"[{pid}] No tests found in {pdir}!")
        return

    print(f"\n=======================================================")
    print(f"  AUDITING {pid} ({len(in_files)} tests)")
    print(f"=======================================================")

    # 1. Verify Canonical Solution against all existing .out files
    canonical_mismatches = []
    tests_data = []
    for f in in_files:
        t_id = os.path.basename(f)
        with open(f, "r", encoding="utf-8") as inf:
            inp = inf.read().strip()
        out_f = f[:-3] + ".out"
        with open(out_f, "r", encoding="utf-8") as outf:
            expected = outf.read().strip()
        
        try:
            actual = str(canonical_fn(inp)).strip()
        except Exception as e:
            actual = f"EXCEPTION: {e}"

        exp_norm = "\n".join(" ".join(line.split()) for line in expected.splitlines())
        act_norm = "\n".join(" ".join(line.split()) for line in actual.splitlines())

        if exp_norm != act_norm:
            canonical_mismatches.append((t_id, inp, expected, actual))
        tests_data.append((t_id, inp, exp_norm))

    if canonical_mismatches:
        print(f"❌ CANONICAL MISMATCH! Canonical solution does not match {len(canonical_mismatches)} tests:")
        for t_id, inp, exp, act in canonical_mismatches[:3]:
            print(f"   Test {t_id}: In='{inp[:30]}' Expected='{exp[:30]}' Got='{act[:30]}'")
    else:
        print(f"✅ Canonical reference solution matches 100% of existing tests.")

    # 2. Test Buggy Solutions to see if they are caught by existing tests
    for bug_name, bug_fn in buggy_solutions.items():
        caught = False
        failed_tests = []
        for t_id, inp, expected in tests_data:
            try:
                bug_out = str(bug_fn(inp)).strip()
                bug_norm = "\n".join(" ".join(line.split()) for line in bug_out.splitlines())
                if bug_norm != expected:
                    caught = True
                    failed_tests.append(t_id)
            except Exception:
                caught = True
                failed_tests.append(t_id)

        if not caught:
            print(f"🚨 WEAK TESTSUITE: Buggy solution '{bug_name}' PASSED ALL {len(tests_data)} TESTS! (Lọt code sai)")
        else:
            print(f"🛡️  Caught '{bug_name}': Failed {len(failed_tests)}/{len(tests_data)} tests (e.g. {failed_tests[:3]})")


# -------------------------------------------------------------
# THI_01: Max of 3 numbers
# -------------------------------------------------------------
def thi01_canonical(inp):
    a, b, c = map(int, inp.split())
    return max(a, b, c)

thi01_bugs = {
    "max_initialized_to_0 (fails on all negative)": lambda inp: str(max([0] + list(map(int, inp.split())))),
    "strict_greater_if_else (fails on duplicates)": lambda inp: (
        lambda a, b, c: str(a if (a > b and a > c) else (b if (b > a and b > c) else c))
    )(*map(int, inp.split()))
}

# -------------------------------------------------------------
# THI_02: Square Number Check
# -------------------------------------------------------------
def thi02_canonical(inp):
    n = int(inp)
    if n < 0:
        return "NO"
    k = math.isqrt(n)
    return "YES" if k * k == n else "NO"

thi02_bugs = {
    "treats_0_as_NO": lambda inp: "NO" if int(inp) <= 0 else ("YES" if math.isqrt(int(inp))**2 == int(inp) else "NO"),
    "int32_overflow": lambda inp: (
        lambda n: "NO" if (n < -2147483648 or n > 2147483647 or n < 0) else ("YES" if math.isqrt(n)**2 == n else "NO")
    )(int(inp)),
    "float_sqrt_floor_equality (double r=sqrt(n); if (r==(long long)r))": lambda inp: (
        lambda n: "NO" if n < 0 else ("YES" if math.sqrt(float(n)) == int(math.sqrt(float(n))) else "NO")
    )(int(inp)),
}

# -------------------------------------------------------------
# THI_03: ATM Denominations
# -------------------------------------------------------------
DENOMS = [500, 200, 100, 50, 20, 10, 5, 2, 1]
def thi03_canonical(inp):
    n = int(inp)
    cnt = 0
    for d in DENOMS:
        cnt += n // d
        n %= d
    return cnt

thi03_bugs = {
    "int32_overflow": lambda inp: (
        lambda n: "0" if n > 2147483647 else str(thi03_canonical(str(n)))
    )(int(inp)),
    "fails_on_zero": lambda inp: "1" if int(inp) == 0 else str(thi03_canonical(inp))
}

# -------------------------------------------------------------
# THI_04: Prime count in [L, R]
# -------------------------------------------------------------
def is_prime(n):
    if n < 2: return False
    if n in (2, 3): return True
    if n % 2 == 0 or n % 3 == 0: return False
    i = 5
    while i * i <= n:
        if n % i == 0 or n % (i + 2) == 0:
            return False
        i += 6
    return True

def thi04_canonical(inp):
    l, r = map(int, inp.split())
    cnt = 0
    for x in range(l, r + 1):
        if is_prime(x):
            cnt += 1
    return cnt

thi04_bugs = {
    "treats_0_and_1_as_prime": lambda inp: (
        lambda l, r: sum(1 for x in range(l, r + 1) if (x in (0, 1) or is_prime(x)))
    )(*map(int, inp.split())),
    "treats_1_as_prime": lambda inp: (
        lambda l, r: sum(1 for x in range(l, r + 1) if (x == 1 or is_prime(x)))
    )(*map(int, inp.split())),
    "sqrt_strict_less (i*i < n misses squares of primes)": lambda inp: (
        lambda l, r: sum(1 for x in range(l, r + 1) if x >= 2 and all(x % i != 0 for i in range(2, int(math.isqrt(x)))))
    )(*map(int, inp.split()))
}

# -------------------------------------------------------------
# THI_05: Snake Matrix
# -------------------------------------------------------------
def thi05_canonical(inp):
    n, m = map(int, inp.split())
    rows = []
    val = 1
    for i in range(n):
        row = list(range(val, val + m))
        val += m
        if i % 2 == 1:
            row.reverse()
        rows.append(" ".join(map(str, row)))
    return "\n".join(rows)

thi05_bugs = {
    "reverse_on_even_rows_0_based": lambda inp: (
        lambda n, m: "\n".join(
            " ".join(map(str, list(range(1 + i*m, 1 + (i+1)*m))[::-1 if i % 2 == 0 else 1]))
            for i in range(n)
        )
    )(*map(int, inp.split())),
    "normal_matrix_no_zigzag": lambda inp: (
        lambda n, m: "\n".join(
            " ".join(map(str, range(1 + i*m, 1 + (i+1)*m))) for i in range(n)
        )
    )(*map(int, inp.split()))
}

# -------------------------------------------------------------
# THI_06: Triangle Perimeter & Area
# -------------------------------------------------------------
def thi06_canonical(inp):
    xa, ya, xb, yb, xc, yc = map(int, inp.split())
    cross = (xb - xa) * (yc - ya) - (yb - ya) * (xc - xa)
    if cross == 0:
        return "INVALID"
    ab = math.sqrt((xa - xb)**2 + (ya - yb)**2)
    bc = math.sqrt((xb - xc)**2 + (yb - yc)**2)
    ca = math.sqrt((xc - xa)**2 + (yc - ya)**2)
    perim = ab + bc + ca
    area = abs(cross) / 2.0
    return f"{perim:.2f}\n{area:.2f}"

thi06_bugs = {
    "float_equality_collinear (ab+bc gần bằng ac)": lambda inp: (
        lambda xa, ya, xb, yb, xc, yc: (
            lambda ab, bc, ca: (
                "INVALID" if (abs((ab + bc) - ca) < 0.001 or abs((ab + ca) - bc) < 0.001 or abs((bc + ca) - ab) < 0.001)
                else f"{ab+bc+ca:.2f}\n{abs((xb-xa)*(yc-ya)-(yb-ya)*(xc-xa))/2.0:.2f}"
            )
        )(
            math.sqrt((xa-xb)**2 + (ya-yb)**2),
            math.sqrt((xb-xc)**2 + (ya-yb)**2),
            math.sqrt((xc-xa)**2 + (yc-ya)**2)
        )
    )(*map(int, inp.split())),
    "int_truncation_perimeter": lambda inp: (
        lambda xa, ya, xb, yb, xc, yc: (
            lambda ab, bc, ca: (
                "INVALID" if (xb-xa)*(yc-ya) - (yb-ya)*(xc-xa) == 0
                else f"{int(ab+bc+ca):.2f}\n{abs((xb-xa)*(yc-ya)-(yb-ya)*(xc-xa))/2.0:.2f}"
            )
        )(
            math.sqrt((xa-xb)**2 + (ya-yb)**2),
            math.sqrt((xb-xc)**2 + (ya-yb)**2),
            math.sqrt((xc-xa)**2 + (yc-ya)**2)
        )
    )(*map(int, inp.split()))
}

if __name__ == "__main__":
    check_problem_tests("THI_01", thi01_canonical, thi01_bugs)
    check_problem_tests("THI_02", thi02_canonical, thi02_bugs)
    check_problem_tests("THI_03", thi03_canonical, thi03_bugs)
    check_problem_tests("THI_04", thi04_canonical, thi04_bugs)
    check_problem_tests("THI_05", thi05_canonical, thi05_bugs)
    check_problem_tests("THI_06", thi06_canonical, thi06_bugs)
