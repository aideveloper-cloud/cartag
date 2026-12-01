#!/bin/bash
# unit + e2e ทั้งชุด 2 โหมด (ไม่ตั้ง / ตั้ง VIEWER_PASSWORD) กับ server ในเครื่อง — ล้าง DB ใหม่ก่อนแต่ละโหมด
#   scripts/stale-scenarios/fullrun.sh [label]
# ต้อง `npm run build` ก่อน และต้องมี .env.e2e ที่ชี้ localhost (ดู README.md ในโฟลเดอร์นี้) — สคริปต์แก้บรรทัด VIEWER_PW ใน .env.e2e ตามโหมด
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
LOGDIR="${STALE_LOGDIR:-${TMP:-/tmp}/cartag-stale}"; mkdir -p "$LOGDIR"
L=${1:-run}
cd "$REPO"
[ -f .env.e2e ] || { echo "✖ ไม่พบ .env.e2e"; exit 1; }
echo "== $L: commit $(git rev-parse --short HEAD) on $(git branch --show-current)"
npm test 2>&1 | grep -E "^ℹ (tests|pass|fail|skipped)" | tr '\n' ' '; echo
fail=0
for mode in noviewer viewer; do
  [ $mode = viewer ] && pw=e2e-viewer-pw || pw=
  sed -i "s/^VIEWER_PW=.*/VIEWER_PW=$pw/" .env.e2e
  bash "$HERE/harness.sh" stop || exit 1
  bash "$HERE/harness.sh" reset >/dev/null 2>&1
  bash "$HERE/harness.sh" start $mode >/dev/null || exit 1
  npx playwright test -c e2e > "$LOGDIR/e2e-$L-$mode.log" 2>&1 || fail=1
  echo "e2e $mode: $(grep -E '^\s+[0-9]+ (passed|failed|skipped|flaky)' "$LOGDIR/e2e-$L-$mode.log" | xargs)   (log: $LOGDIR/e2e-$L-$mode.log)"
  grep -E "✘" "$LOGDIR/e2e-$L-$mode.log" | head -5
done
exit $fail
