#!/usr/bin/env bash
# Deploy phiên bản mới nhất từ nhánh main lên PRODUCTION (oj.tuxstudy.site trên máy phụ).
# Luôn backup DB trước khi cập nhật.
set -euo pipefail

HOST="${PROD_HOST:-acc5k@192.168.1.8}"
DISTRO="${PROD_DISTRO:-Ubuntu-24.04}"
DIR=/home/acc5kk/minijudge
BRANCH="$(git rev-parse --abbrev-ref HEAD)"

if [ "$BRANCH" != "main" ]; then
  echo "Cảnh báo: Đang ở nhánh '$BRANCH'. Deploy production khuyến nghị chạy từ nhánh 'main'." >&2
fi

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "Còn thay đổi chưa commit. Hãy commit trước khi deploy." >&2
  exit 1
fi

BUNDLE="$(mktemp -t mj-prod-XXXX.bundle)"
trap 'rm -f "$BUNDLE"' EXIT

COMMIT_HASH="$(git rev-parse --short HEAD)"
COMMIT_MSG="$(git log -1 --pretty=%B | head -n 1)"
echo "Đóng gói nhánh $BRANCH ($COMMIT_HASH: $COMMIT_MSG)..."
git bundle create "$BUNDLE" "$BRANCH" >/dev/null 2>&1
scp -q -o BatchMode=yes "$BUNDLE" "$HOST:mj-prod.bundle"

ssh -o BatchMode=yes "$HOST" "wsl -d $DISTRO -u root -- bash -s" <<EOF
set -eo pipefail
B=/mnt/c/Users/Acc5k/mj-prod.bundle
TS=\$(date +%Y%m%d-%H%M%S)

echo "=== 1. Backup DB Production ==="
if docker ps --format '{{.Names}}' | grep -q "^minijudge-web-1$"; then
  docker exec minijudge-web-1 node -e "const {DatabaseSync}=require('node:sqlite');new DatabaseSync('/data/minijudge.db').exec(\"VACUUM INTO '/data/backup-prod-\$TS.db'\")" \
    && echo "✓ Đã backup DB production vào: /data/backup-prod-\$TS.db" \
    || echo "⚠ Cảnh báo: Không thể backup DB tự động, hãy kiểm tra."
else
  echo "⚠ Container minijudge-web-1 không chạy, bỏ qua backup."
fi

echo "=== 2. Cập nhật mã nguồn ==="
[ -d $DIR/.git ] || git init -q $DIR
git config --global --get-all safe.directory | grep -qx $DIR || git config --global --add safe.directory $DIR
cd $DIR
git checkout -- docker-compose.yml 2>/dev/null || true
rm -f scripts/emergency-recover.sh scripts/minijudge-watchdog.service scripts/watchdog.py 2>/dev/null || true
git fetch -q \$B "+$BRANCH:refs/remotes/bundle/$BRANCH"
git checkout -q --detach "refs/remotes/bundle/$BRANCH"
rm -f \$B

echo "=== 3. Build & Recreate web + judge ==="
docker compose -p minijudge -f docker-compose.yml up -d --build web judge 2>&1 | tail -5

echo "=== 4. Kiểm tra sức khỏe hệ thống (Health Check) ==="
OK=0
for i in \$(seq 1 30); do
  if curl -sf http://127.0.0.1:8080/api/health >/dev/null 2>&1; then
    OK=1
    break
  fi
  sleep 1
done

if [ \$OK -eq 1 ]; then
  LOCAL_HEALTH=\$(curl -s http://127.0.0.1:8080/api/health)
  echo "✓ Local health (8080): \$LOCAL_HEALTH"
  echo "✓ Commit: \$(git log --oneline -1)"
  
  # Kiểm tra domain công khai
  PUBLIC_HTTP=\$(curl -s -o /dev/null -w "%{http_code}" https://oj.tuxstudy.site/api/health || true)
  echo "✓ Public domain (https://oj.tuxstudy.site): HTTP \$PUBLIC_HTTP"
  echo "=== DEPLOY PRODUCTION THÀNH CÔNG ==="
else
  echo "✗ LỖI: Health check thất bại sau 30 giây."
  docker compose -p minijudge logs --tail 40 web judge
  exit 1
fi
EOF
