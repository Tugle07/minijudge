#!/usr/bin/env bash
# MiniJudge Emergency Recovery Script
# Chạy script này khi máy bị cúp điện, reboot đột ngột hoặc Docker bị treo.
set -eo pipefail

DIR="/home/acc5kk/minijudge"
cd "$DIR"

echo "==============================================="
echo "   MiniJudge — Kịch bản Khôi phục Khẩn cấp   "
echo "==============================================="

# 1. Kiểm tra Docker daemon
echo -n "[1/5] Kiểm tra dịch vụ Docker... "
if ! systemctl is-active --quiet docker; then
  echo "Docker đang tắt! Đang khởi động lại..."
  systemctl start docker
  sleep 3
else
  echo "OK."
fi

# 2. Khởi động lại các container production
echo "[2/5] Đang khởi động lại container production..."
docker compose -f docker-compose.yml up -d web judge tunnel

# 3. Chờ Web khởi động và kiểm tra Health
echo -n "[3/5] Đợi Web server sẵn sàng (tối đa 30s)... "
HEALTHY=0
for i in $(seq 1 30); do
  if curl -sf -o /dev/null http://127.0.0.1:8080/api/health; then
    HEALTHY=1
    break
  fi
  sleep 1
done

if [ "$HEALTHY" -eq 1 ]; then
  echo "OK!"
else
  echo "CẢNH BÁO: Web server chưa phản hồi trên port 8080!"
fi

# 4. Kiểm tra tính toàn vẹn của Database SQLite
echo -n "[4/5] Kiểm tra toàn vẹn Database SQLite... "
DB_CHECK=$(docker exec minijudge-web-1 node -e '
  const { DatabaseSync } = require("node:sqlite");
  try {
    const db = new DatabaseSync("/data/minijudge.db");
    const res = db.prepare("PRAGMA integrity_check;").get();
    console.log(res.integrity_check);
  } catch (e) {
    console.log("ERROR: " + e.message);
  }
' 2>/dev/null || echo "Không chạy được lệnh kiểm tra qua node")

if [ "$DB_CHECK" = "ok" ]; then
  echo "Toàn vẹn (OK)!"
else
  echo "CẢNH BÁO: $DB_CHECK"
fi

# 5. Kiểm tra kết nối từ ngoài qua Cloudflare Tunnel
echo -n "[5/5] Kiểm tra tên miền https://oj.tuxstudy.site... "
PUB_CODE=$(curl -s -o /dev/null -w "%{http_code}" https://oj.tuxstudy.site/api/health || echo "000")
if [ "$PUB_CODE" = "200" ]; then
  echo "Thông suốt (HTTP 200)!"
else
  echo "LỖI (HTTP $PUB_CODE) — Cần kiểm tra lại Tunnel hoặc Internet!"
fi

echo "==============================================="
echo "Trạng thái container:"
docker compose ps
echo "==============================================="
