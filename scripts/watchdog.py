#!/usr/bin/env python3
"""
MiniJudge Homelab Watchdog & Auto-Recovery Service
Monitors production web, judge worker, and Cloudflare tunnel.
Triggers auto-restart on failure and sends Telegram notifications.
Zero external dependencies (uses standard library urllib).
"""

import os
import sys
import time
import json
import subprocess
import urllib.request
import urllib.error
from datetime import datetime

# Default Configuration
LOCAL_HEALTH_URL = os.environ.get("LOCAL_HEALTH_URL", "http://127.0.0.1:8080/api/health")
PUBLIC_HEALTH_URL = os.environ.get("PUBLIC_HEALTH_URL", "https://oj.tuxstudy.site/api/health")
COMPOSE_DIR = os.environ.get("COMPOSE_DIR", "/home/acc5kk/minijudge")
CHECK_INTERVAL = int(os.environ.get("CHECK_INTERVAL", "60"))
MAX_RETRIES = int(os.environ.get("MAX_RETRIES", "2"))
QUEUE_ALERT_THRESHOLD = int(os.environ.get("QUEUE_ALERT_THRESHOLD", "15"))

TELEGRAM_BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
TELEGRAM_CHAT_ID = os.environ.get("TELEGRAM_CHAT_ID", "").strip()

# State
last_local_ok = True
last_public_ok = True
last_alert_time = 0
ALERT_COOLDOWN = 300  # 5 minutes cooldown between repeated error alerts


def load_env_file(filepath):
    """Load KEY=VAL from file if exists"""
    if not os.path.exists(filepath):
        return
    with open(filepath, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            k = k.strip()
            v = v.strip().strip("'\"")
            if k and v and k not in os.environ:
                os.environ[k] = v


# Try loading from .env.watchdog or .env
script_dir = os.path.dirname(os.path.abspath(__file__))
project_dir = os.path.dirname(script_dir)
load_env_file(os.path.join(project_dir, ".env.watchdog"))
load_env_file(os.path.join(COMPOSE_DIR, ".env.watchdog"))
load_env_file(os.path.join(COMPOSE_DIR, ".env"))

# Re-read after loading env
TELEGRAM_BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", TELEGRAM_BOT_TOKEN)
TELEGRAM_CHAT_ID = os.environ.get("TELEGRAM_CHAT_ID", TELEGRAM_CHAT_ID)


def send_telegram(message):
    """Send alert to Telegram via Bot API"""
    if not TELEGRAM_BOT_TOKEN or not TELEGRAM_CHAT_ID:
        print(f"[WARN] Telegram credentials not configured. Message: {message}")
        return False
    
    url = f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/sendMessage"
    payload = {
        "chat_id": TELEGRAM_CHAT_ID,
        "text": message,
        "parse_mode": "HTML",
        "disable_web_page_preview": True
    }
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"})
    
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return resp.status == 200
    except Exception as e:
        print(f"[ERROR] Failed to send Telegram notification: {e}")
        return False


def check_health(url, timeout=5):
    """Checks /api/health endpoint. Returns (ok: bool, data: dict or str)"""
    req = urllib.request.Request(url, headers={"User-Agent": "MiniJudge-Watchdog/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status == 200:
                body = resp.read().decode("utf-8")
                try:
                    data = json.loads(body)
                    return True, data
                except json.JSONDecodeError:
                    return True, body
            return False, f"HTTP {resp.status}"
    except urllib.error.HTTPError as e:
        return False, f"HTTP {e.code}"
    except urllib.error.URLError as e:
        return False, f"Connection error: {e.reason}"
    except Exception as e:
        return False, str(e)


def restart_containers(services="web judge"):
    """Auto-recovery: restarts specified docker compose services"""
    print(f"[{datetime.now().strftime('%Y-%m-%d %H:%M:%S')}] Restarting {services} in {COMPOSE_DIR}...")
    cmd = ["docker", "compose", "restart"] + services.split()
    try:
        res = subprocess.run(cmd, cwd=COMPOSE_DIR, capture_output=True, text=True, timeout=60)
        return res.returncode == 0, res.stdout + res.stderr
    except Exception as e:
        return False, str(e)


def run_check():
    global last_local_ok, last_public_ok, last_alert_time
    now_str = datetime.now().strftime("%H:%M:%S %d/%m/%Y")
    
    # 1. Check local web + judge (127.0.0.1:8080/api/health)
    local_ok, local_res = check_health(LOCAL_HEALTH_URL, timeout=4)
    
    # 2. Check public Cloudflare tunnel (oj.tuxstudy.site/api/health)
    public_ok, public_res = check_health(PUBLIC_HEALTH_URL, timeout=6)
    
    print(f"[{now_str}] Check: Local={'OK' if local_ok else local_res} | Public={'OK' if public_ok else public_res}")
    
    # CASE 1: Local failed (Web or Judge is DOWN)
    if not local_ok:
        print(f"[{now_str}] [ALERT] Local health check failed: {local_res}")
        # Try auto-recovery
        restarted, restart_log = restart_containers("web judge")
        time.sleep(12)  # Wait for startup
        
        # Verify recovery
        recovered, rec_res = check_health(LOCAL_HEALTH_URL, timeout=6)
        if recovered:
            msg = (
                f"✅ <b>[MiniJudge ĐÃ TỰ KHÔI PHỤC]</b>\n\n"
                f"⏰ Thời gian: {now_str}\n"
                f"⚠️ Sự cố: Local health check thất bại ({local_res})\n"
                f"🔄 Hành động: Watchdog đã tự động restart container <code>web judge</code>\n"
                f"📊 Trạng thái hiện tại: <b>Bình thường</b> ({rec_res})"
            )
            print(f"[{now_str}] Recovered successfully.")
            send_telegram(msg)
            last_local_ok = True
        else:
            msg = (
                f"🚨 <b>[NGUY CẤP: MiniJudge SẬP!]</b>\n\n"
                f"⏰ Thời gian: {now_str}\n"
                f"❌ Lỗi: {local_res}\n"
                f"🔄 Watchdog đã restart nhưng vẫn KHÔNG LÊN!\n"
                f"📌 Cần can thiệp khẩn cấp vào máy chủ Homelab: <code>192.168.1.8</code>"
            )
            print(f"[{now_str}] Recovery failed. Sending critical alert.")
            send_telegram(msg)
            last_local_ok = False
        return

    # CASE 2: Local is OK, but Public domain is DOWN (Tunnel died or Internet out)
    if not public_ok:
        print(f"[{now_str}] [WARN] Public domain failed ({public_res}) but local is UP.")
        # Try restarting Cloudflare tunnel container
        restarted, _ = restart_containers("tunnel")
        time.sleep(10)
        
        recovered_pub, _ = check_health(PUBLIC_HEALTH_URL, timeout=8)
        if recovered_pub:
            msg = (
                f"📶 <b>[MiniJudge: Đã khôi phục Cloudflare Tunnel]</b>\n\n"
                f"⏰ Thời gian: {now_str}\n"
                f"⚠️ Sự cố: Domain <code>oj.tuxstudy.site</code> không phản hồi ({public_res})\n"
                f"🔄 Đã tự động restart container tunnel $\rightarrow$ <b>Đã thông mạng lại!</b>"
            )
            send_telegram(msg)
            last_public_ok = True
        else:
            now_ts = time.time()
            if now_ts - last_alert_time > ALERT_COOLDOWN:
                msg = (
                    f"⚠️ <b>[CẢNH BÁO: MẤT KẾT NỐI TỪ NGOÀI]</b>\n\n"
                    f"⏰ Thời gian: {now_str}\n"
                    f"🌐 Domain: <code>https://oj.tuxstudy.site</code> không truy cập được!\n"
                    f"💡 Nội bộ 8080 vẫn sống. Có thể rớt mạng Internet nhà hoặc Cloudflare Tunnel token lỗi."
                )
                send_telegram(msg)
                last_alert_time = now_ts
            last_public_ok = False
        return

    # CASE 3: Both OK, check for queue backup / congestion
    if isinstance(local_res, dict):
        queue_len = local_res.get("queue", 0)
        if queue_len >= QUEUE_ALERT_THRESHOLD:
            now_ts = time.time()
            if now_ts - last_alert_time > ALERT_COOLDOWN:
                msg = (
                    f"⚡ <b>[CẢNH BÁO NGHẼN HÀNG ĐỢI]</b>\n\n"
                    f"⏰ Thời gian: {now_str}\n"
                    f"📊 Số bài đang chờ chấm: <b>{queue_len} bài</b> (vượt ngưỡng {QUEUE_ALERT_THRESHOLD})\n"
                    f"Thí sinh đang nộp dồn dập trong kỳ thi!"
                )
                send_telegram(msg)
                last_alert_time = now_ts

    # Transition from error back to OK
    if not last_local_ok or not last_public_ok:
        send_telegram(f"🟢 <b>[MiniJudge]</b> Tất cả dịch vụ đã trở lại hoạt động bình thường vào lúc {now_str}.")
        last_local_ok = True
        last_public_ok = True


def main():
    if "--test" in sys.argv:
        print("[Watchdog] Sending test message to Telegram...")
        now = datetime.now().strftime("%H:%M:%S %d/%m/%Y")
        ok = send_telegram(
            f"🔔 <b>[MiniJudge Test Alert]</b>\n\n"
            f"Hệ thống giám sát Homelab Watchdog đã kết nối thành công với Telegram của bạn lúc <b>{now}</b>!\n"
            f"Từ bây giờ, mọi sự cố sập web, rớt tunnel hoặc nghẽn hàng đợi sẽ được báo về đây ngay lập tức."
        )
        if ok:
            print("[SUCCESS] Test message delivered to Telegram!")
        else:
            print("[FAILED] Could not send test message. Check TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID.")
        return

    if "--once" in sys.argv:
        run_check()
        return

    print(f"[Watchdog] Starting daemon (Interval: {CHECK_INTERVAL}s, Local: {LOCAL_HEALTH_URL}, Public: {PUBLIC_HEALTH_URL})...")
    while True:
        try:
            run_check()
        except Exception as e:
            print(f"[Watchdog Exception] {e}")
        time.sleep(CHECK_INTERVAL)


if __name__ == "__main__":
    main()
