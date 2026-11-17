#!/usr/bin/env bash
# Đẩy code đang commit ở nhánh hiện tại lên bản demo (staging) trên máy phụ. Không đụng bản thật.
# Chạy từ máy chính (Git Bash):  bash scripts/deploy-staging.sh
# Xem demo: ssh -N -L 8081:127.0.0.1:8081 acc5k@192.168.1.8   rồi mở http://localhost:8081
set -euo pipefail

HOST="${STAGING_HOST:-acc5k@192.168.1.8}"
DISTRO="${STAGING_DISTRO:-Ubuntu-24.04}"
DIR=/home/acc5kk/minijudge-staging
BRANCH="$(git rev-parse --abbrev-ref HEAD)"

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "Còn thay đổi chưa commit. Commit trước rồi deploy (staging chỉ nhận code đã commit)." >&2
  exit 1
fi

BUNDLE="$(mktemp -t mj-staging-XXXX.bundle)"
trap 'rm -f "$BUNDLE"' EXIT
echo "Đóng gói nhánh $BRANCH ($(git rev-parse --short HEAD))..."
git bundle create "$BUNDLE" "$BRANCH" >/dev/null 2>&1
scp -q -o BatchMode=yes "$BUNDLE" "$HOST:mj-staging.bundle"

ssh -o BatchMode=yes "$HOST" "wsl -d $DISTRO -u root -- bash -s" <<EOF
set -eo pipefail
B=/mnt/c/Users/Acc5k/mj-staging.bundle
[ -d $DIR/.git ] || git init -q $DIR
git config --global --get-all safe.directory | grep -qx $DIR || git config --global --add safe.directory $DIR
cd $DIR
git fetch -q \$B "+$BRANCH:refs/remotes/bundle/$BRANCH"
git checkout -q --detach "refs/remotes/bundle/$BRANCH"
rm -f \$B
docker compose -p minijudge-staging -f docker-compose.yml -f docker-compose.staging.yml up -d --build web judge 2>&1 | tail -3
for i in \$(seq 1 30); do curl -sf -o /dev/null http://127.0.0.1:8081/api/health && break; sleep 1; done
echo "staging: \$(git log --oneline -1) | health \$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8081/api/health)"
EOF
