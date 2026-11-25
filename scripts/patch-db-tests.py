#!/usr/bin/env python3
import sys
import time
import sqlite3

PATCHES = {
    "THI_02": {
        "tests/16.in": b"-4\n",
        "tests/16.out": b"NO\n",
        "tests/17.in": b"999999998000000001\n",
        "tests/17.out": b"YES\n",
        "tests/18.in": b"0\n",
        "tests/18.out": b"YES\n",
        "tests/19.in": b"10000000000000001\n",
        "tests/19.out": b"NO\n",
        "tests/20.in": b"1000000000000000000\n",
        "tests/20.out": b"YES\n",
    },
    "THI_06": {
        "tests/16.in": b"0 0 10000 10000 5000 5001\n",
        "tests/16.out": b"28284.27\n5000.00\n",
        "tests/17.in": b"500 500 500 500 1000 2000\n",
        "tests/17.out": b"INVALID\n",
    }
}

def patch_database(db_path):
    print(f"Connecting to {db_path}...")
    conn = sqlite3.connect(db_path)
    cur = conn.cursor()
    now = int(time.time() * 1000)

    for pid, files in PATCHES.items():
        print(f"\nPatching {pid}:")
        for path, data in files.items():
            cur.execute(
                "INSERT INTO problem_files (scope, problem_id, path, data) VALUES ('repo', ?, ?, ?) "
                "ON CONFLICT(scope, problem_id, path) DO UPDATE SET data = excluded.data",
                (pid, path, data)
            )
            print(f"  * {path} ({len(data)} bytes)")
        
        cur.execute(
            "INSERT INTO problem_revs (scope, problem_id, rev, updated_at) VALUES ('repo', ?, 1, ?) "
            "ON CONFLICT(scope, problem_id) DO UPDATE SET rev = rev + 1, updated_at = excluded.updated_at "
            "RETURNING rev",
            (pid, now)
        )
        new_rev = cur.fetchone()[0]
        print(f"  -> Rev updated to {new_rev}")

    conn.commit()
    conn.close()
    print("\nPatch committed successfully!")

if __name__ == "__main__":
    target = sys.argv[1] if len(sys.argv) > 1 else "web/data/minijudge.db"
    patch_database(target)
