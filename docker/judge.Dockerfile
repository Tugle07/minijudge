# Container judge: biên dịch + chạy bài nộp. Không có database, không ra Internet.
# Chạy bằng root (đã bị docker-compose tước gần hết quyền) để hạ quyền bài nộp xuống "nobody".
FROM node:24-bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends gcc g++ python3 pypy3 libc6-dev make \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY Makefile ./
COPY core core
COPY cli cli
COPY console console
RUN make && chmod -R a+rX /app/build

COPY judge/package.json judge/worker.js judge/judge-runner.js judge/
# Đề + đáp án không nằm trong image: web trải từ database ra volume, judge mount chỉ-đọc vào đây.
# Chủ là node (1000), quyền 0750: judge đọc qua nhóm 1000, bài nộp (UID sandbox) không vào được.
RUN mkdir -p /app/problems /custom-problems && chown 1000:1000 /app/problems /custom-problems && chmod 0750 /app/problems /custom-problems

ENV PORT=4000 \
    PROBLEMS_DIR=/app/problems \
    JUDGE_BIN=/app/build/judge-cli \
    WORK_ROOT=/work

EXPOSE 4000
CMD ["node", "judge/worker.js"]
