# ทดสอบหน้าสแกนเก่าค้างหลัง deploy (กรณีจริง)

สคริปต์ชุดนี้ทดสอบ `VersionGuard` / `ScanError` (error.tsx) ของหน้าสแกน `/v/[code]` และหน้าเติมน้ำมัน `/f/[code]` กับ `next build` + `next start` บนเครื่อง dev
โดย build ใหม่และ restart server จริงระหว่างที่แท็บเปิดค้างอยู่ (ไม่ mock `/version` หรือ server action)
ส่วนที่ mock ได้อยู่ใน `e2e/stale.spec.mjs` และ `e2e/stale-fuel.spec.mjs` แล้ว (รันกับ cartag-test ได้ตามปกติ)

| ไฟล์ | ทำอะไร |
|---|---|
| `harness.sh` | ล้าง DB ทดสอบ / เปิด-ปิด `next start` / สร้าง build อื่นใน worktree ชั่วคราว |
| `scenarios.mjs` | restart โดยไม่ build, กลับจากกล้อง, ไฟล์ JS เก่าหาย (ฟอร์มว่าง/กรอกแล้ว ทั้ง /v และ /f), deploy 2 รอบในแท็บเดิม — **build ใหม่ 2 รอบ** |
| `actions.mjs` | กดบันทึกจากหน้าเก่าเมื่อ server action หาไม่เจอจริง, lookup พนักงานบนหน้าเก่า, error boundary 2 รอบ, กดบันทึกเติมน้ำมัน (/f) บนหน้าเก่า |
| `fullrun.sh` | `npm test` + e2e ทั้งชุดทั้งแบบไม่ตั้งและตั้ง `VIEWER_PASSWORD` กับ server ในเครื่อง |

## ต้องมี
- Docker + Postgres container `cartag-db` ที่ port 5433 (ดู `.env.example`) — สคริปต์ใช้ DB แยกชื่อ `cartag_e2e` ไม่แตะ DB `cartag`
- `npm ci`, `npx prisma generate`, `npx playwright install chromium`
- `.env.e2e` (ไม่ commit) ชี้เครื่องตัวเอง — **ใช้แทนค่าที่ชี้ cartag-test ชั่วคราว** (`fullrun.sh` แก้บรรทัด `VIEWER_PW` เองตามโหมด)
  ```
  BASE=http://localhost:3197
  ADMIN_PW=e2e-admin-pw
  VIEWER_PW=
  ```
- port 3197 ว่าง (`harness.sh stop` จะไม่ปิดโปรแกรมอื่นที่ไม่ใช่ cartag)

## รัน (Git Bash ที่ root ของ repo)
```bash
docker start cartag-db
npm run build
bash scripts/stale-scenarios/harness.sh reset
bash scripts/stale-scenarios/harness.sh start viewer

node scripts/stale-scenarios/scenarios.mjs viewer   # ~3 นาที
node scripts/stale-scenarios/actions.mjs            # ~1 นาที (build worktree เอง แล้วลบทิ้ง)
bash scripts/stale-scenarios/fullrun.sh main        # ~2 นาที — ล้าง DB ใหม่ทุกโหมด

bash scripts/stale-scenarios/harness.sh stop
```
แต่ละบรรทัดพิมพ์ `PASS` / `FAIL` / `INFO` — exit 1 ถ้ามีข้อไม่ผ่าน
log อยู่ที่ `$TMP/cartag-stale/` (server.log, alt-build.log, e2e-*.log)

## ข้อควรรู้
- `scenarios.mjs` เขียนทับ `.next` ของ repo (build ใหม่) — จบแล้ว `.next` เป็น build ของโค้ดปัจจุบัน
- `actions.mjs` สร้าง build อื่นจาก **HEAD** — commit ก่อนรัน ไม่งั้นโค้ดที่ยังไม่ commit จะไม่อยู่ใน build นั้น
- ID ของ server action ไม่เปลี่ยนถ้าโค้ดและ path ที่ build เหมือนเดิม — หน้าเก่าที่กดบันทึกหลัง deploy ปกติจึงบันทึกได้ตามปกติ
  `actions.mjs` ใช้ build จาก path อื่น (worktree) เพื่อให้ ID ต่างกันจริง เหมือน deploy ที่เปลี่ยนชื่อ/ย้าย action
- ตั้งค่าอื่นได้ด้วย `STALE_PORT`, `STALE_DB`, `STALE_PG_CONTAINER`, `STALE_LOGDIR`
- ทดสอบด้วย Chromium บนเดสก์ท็อปเท่านั้น — ไม่ครอบคลุมมือถือจริง, Safari, LINE in-app browser
