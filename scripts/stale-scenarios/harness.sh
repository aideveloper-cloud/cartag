#!/bin/bash
# ตัวช่วยของสคริปต์ทดสอบหน้าเก่าค้าง — รัน cartag แบบ production (`next start`) บนเครื่อง dev กับ DB แยก
#   harness.sh reset                 ลบ + สร้าง DB ทดสอบใหม่ แล้ว migrate + seed (รถ 5 คัน)
#   harness.sh start viewer|noviewer เปิด `next start` (ตั้ง/ไม่ตั้ง VIEWER_PASSWORD) แล้วรอจน /version ตอบ
#   harness.sh stop                  ปิด server ที่ port ทดสอบ (เฉพาะถ้าเป็น cartag ของเรา)
#   harness.sh altbuild              สร้าง worktree ชั่วคราว เปลี่ยนชื่อ startTrip แล้ว build (ID ของ action ต่างจาก build หลัก)
#   harness.sh altclean              ลบ worktree ชั่วคราว
# ค่าที่เปลี่ยนได้: STALE_PORT (3197) STALE_DB (cartag_e2e) STALE_PG_CONTAINER (cartag-db) APPDIR (โฟลเดอร์ที่ใช้ build/serve)
set -e
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
PORT=${STALE_PORT:-3197}
DB=${STALE_DB:-cartag_e2e}
PG=${STALE_PG_CONTAINER:-cartag-db}
LOGDIR="${STALE_LOGDIR:-${TMP:-/tmp}/cartag-stale}"
ALT="$LOGDIR/alt-build"
mkdir -p "$LOGDIR"
cd "${APPDIR:-$REPO}"
export DATABASE_URL="postgresql://postgres:dev@localhost:5433/$DB"
ours() { [[ -z "$1" || "$1" =~ ^[0-9]{14}$ ]]; } # /version ของ cartag = เลข 14 หลัก (หรือไม่มีอะไรฟังอยู่)
listener() {
  if command -v netstat >/dev/null && netstat -ano >/dev/null 2>&1; then
    netstat -ano | grep -E "[:.]$PORT .*LISTENING" | awk '{print $NF}' | head -1
  else
    lsof -ti tcp:"$PORT" -sTCP:LISTEN 2>/dev/null | head -1
  fi
}

case "$1" in
reset)
  docker exec "$PG" psql -U postgres -qc "DROP DATABASE IF EXISTS $DB WITH (FORCE)" -c "CREATE DATABASE $DB"
  npx prisma migrate deploy >/dev/null && node prisma/seed.mjs ;;
start)
  export ADMIN_PASSWORD=e2e-admin-pw BASE_URL=http://localhost:$PORT NODE_ENV=production
  # ว่าง = ปิด viewer (Next ไม่เอาค่าจาก .env มาทับตัวแปรที่ตั้งไว้แล้ว แม้เป็นค่าว่าง)
  if [ "$2" = viewer ]; then export VIEWER_PASSWORD=e2e-viewer-pw; else export VIEWER_PASSWORD=; fi
  nohup npx next start -p "$PORT" > "$LOGDIR/server.log" 2>&1 &
  for i in $(seq 1 60); do
    v=$(curl -s "http://localhost:$PORT/version") && [[ "$v" =~ ^[0-9]{14}$ ]] && { echo "up :$PORT (version $v)"; exit 0; }
    sleep 1
  done
  echo "server did not start"; tail -20 "$LOGDIR/server.log"; exit 1 ;;
stop)
  v=$(curl -s --max-time 3 "http://localhost:$PORT/version" || true)
  ours "$v" || { echo "port $PORT is not cartag (/version = ${v:0:60}) — not killing"; exit 1; }
  pid=$(listener)
  if [ -n "$pid" ]; then
    if command -v taskkill >/dev/null; then taskkill //F //T //PID "$pid" >/dev/null 2>&1 || true; else kill "$pid" 2>/dev/null || true; fi
  fi
  for i in $(seq 1 20); do [ -z "$(listener)" ] && exit 0; sleep 0.5; done
  echo "port $PORT still in use"; exit 1 ;;
altbuild)
  cd "$REPO"
  # worktree สร้างจาก HEAD — โค้ดที่ยังไม่ commit จะไม่อยู่ใน build อื่น (ผลเทสจะไม่ตรงกับโค้ดที่แก้อยู่)
  [ -z "$(git status --porcelain -- src next.config.ts package.json)" ] || echo "⚠ altbuild ใช้ HEAD — มีไฟล์ใน src/ ที่ยังไม่ commit (commit ก่อนรัน actions.mjs)" >&2
  bash "$0" altclean
  git worktree add --detach "$ALT" HEAD >/dev/null 2>&1
  if command -v cmd >/dev/null; then cmd //c mklink //J "$(cygpath -w "$ALT/node_modules")" "$(cygpath -w "$REPO/node_modules")" >/dev/null
  else ln -s "$REPO/node_modules" "$ALT/node_modules"; fi
  sed -i 's/export async function startTrip(/export async function startTripRenamed(/' "$ALT/src/app/v/[code]/actions.ts"
  sed -i 's/endTrip, lookupEmployee, startTrip }/endTrip, lookupEmployee, startTripRenamed }/; s/=> startTrip(code/=> startTripRenamed(code/' "$ALT/src/app/v/[code]/TripForms.tsx"
  (cd "$ALT" && npx next build > "$LOGDIR/alt-build.log" 2>&1) || { echo "alt build failed — $LOGDIR/alt-build.log"; exit 1; }
  echo "$ALT" ;;
altclean)
  cd "$REPO"
  [ -e "$ALT" ] || exit 0
  # ลบ link node_modules ก่อน — ไม่ให้การลบ worktree ตามเข้าไปลบ node_modules ของ repo
  if [ -e "$ALT/node_modules" ]; then
    if command -v cmd >/dev/null; then cmd //c rmdir "$(cygpath -w "$ALT/node_modules")"; else rm "$ALT/node_modules"; fi
  fi
  git worktree remove --force "$ALT" 2>/dev/null || rm -rf "$ALT"
  git worktree prune ;;
*)
  sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//' ;;
esac
