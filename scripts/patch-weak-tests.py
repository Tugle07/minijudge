#!/usr/bin/env python3
"""
Strengthen weak testcases for THI_02 and THI_06.
Replaces redundant tests with high-impact corner cases:
- THI_02:
  * N = 0 (YES)
  * N = 10000000000000001 (10^16 + 1, precision trap for double sqrt where sqrt(N) == 10^8.0 exactly -> NO)
  * N = -4 (NO)
  * N = 1000000000000000000 (10^18 -> YES)
  * N = 999999998000000001 ((10^9 - 1)^2 -> YES)
- THI_06:
  * A(0, 0), B(10000, 10000), C(5000, 5001) -> Valid triangle with area 5000.00, perim 28284.27
    (Tricks students who use float equality ab + bc == ac with tolerance)
  * A(500, 500), B(500, 500), C(1000, 2000) -> Duplicate point A=B -> INVALID
"""

import os
import math
import time
import sqlite3

def write_test(pid, test_num, inp, outp):
    pdir = os.path.join("problems", pid, "tests")
    in_file = os.path.join(pdir, f"{test_num}.in")
    out_file = os.path.join(pdir, f"{test_num}.out")
    with open(in_file, "w", encoding="utf-8", newline="\n") as f:
        f.write(inp.strip() + "\n")
    with open(out_file, "w", encoding="utf-8", newline="\n") as f:
        f.write(outp.strip() + "\n")
    print(f"[{pid}] Updated test {test_num:2d}: in='{inp.strip()}' -> out='{outp.strip()}'")

def sync_problem_to_db(db_path, scope, problem_id, root_dir="problems"):
    pdir = os.path.join(root_dir, problem_id)
    if not os.path.exists(pdir) or not os.path.exists(db_path):
        return
    conn = sqlite3.connect(db_path)
    cur = conn.cursor()
    rel_files = []
    for root, dirs, files in os.walk(pdir):
        dirs[:] = [d for d in dirs if not d.startswith('.') and d != 'sol']
        for file in files:
            if file.startswith('.') or file == '.rev':
                continue
            full_path = os.path.join(root, file)
            rel_path = os.path.relpath(full_path, pdir).replace('\\', '/')
            rel_files.append((rel_path, full_path))
    
    cur.execute("DELETE FROM problem_files WHERE scope=? AND problem_id=?", (scope, problem_id))
    for rel_path, full_path in rel_files:
        with open(full_path, "rb") as f:
            data = f.read()
        cur.execute("INSERT INTO problem_files (scope, problem_id, path, data) VALUES (?, ?, ?, ?)",
                    (scope, problem_id, rel_path, data))
    
    now = int(time.time() * 1000)
    cur.execute("""INSERT INTO problem_revs (scope, problem_id, rev, updated_at) VALUES (?, ?, 1, ?)
                   ON CONFLICT(scope, problem_id) DO UPDATE SET rev = rev + 1, updated_at = excluded.updated_at
                   RETURNING rev""", (scope, problem_id, now))
    new_rev = cur.fetchone()[0]
    conn.commit()
    conn.close()
    with open(os.path.join(pdir, ".rev"), "w", encoding="utf-8") as f:
        f.write(str(new_rev))
    print(f"[{problem_id}] Synced to {db_path} with rev={new_rev}")

def patch_thi02():
    print("\n--- Patching THI_02 ---")
    write_test("THI_02", 16, "-4", "NO")
    write_test("THI_02", 17, "999999998000000001", "YES")
    write_test("THI_02", 18, "0", "YES")
    write_test("THI_02", 19, "10000000000000001", "NO")
    write_test("THI_02", 20, "1000000000000000000", "YES")
    sync_problem_to_db("web/data/minijudge.db", "repo", "THI_02")

def patch_thi06():
    print("\n--- Patching THI_06 ---")
    write_test("THI_06", 16, "0 0 10000 10000 5000 5001", "28284.27\n5000.00")
    write_test("THI_06", 17, "500 500 500 500 1000 2000", "INVALID")
    sync_problem_to_db("web/data/minijudge.db", "repo", "THI_06")

if __name__ == "__main__":
    patch_thi02()
    patch_thi06()
    print("\nPatch completed successfully!")
