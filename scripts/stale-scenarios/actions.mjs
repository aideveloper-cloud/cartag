// server action หาไม่เจอจริง: หน้าโหลดจาก build หลัก แล้วสลับ server เป็น build อื่นที่ ID ของ action ต่างกัน (และสลับกลับ)
//   node scripts/stale-scenarios/actions.mjs     (ต้อง `npm run build` ก่อน — ใช้ .next ของ repo เป็น build หลัก)
// build อื่น = worktree ชั่วคราว (harness.sh altbuild) ที่เปลี่ยนชื่อ startTrip — สร้างให้เองและลบทิ้งตอนจบ
// ข้อ 2 (กดบันทึกจากหน้าเก่า), lookup พนักงานบนหน้าเก่า, ข้อ 4 ฝั่ง error boundary, และหน้าเติมน้ำมัน /f
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url)).split(path.sep).join("/");
const REPO = path.resolve(HERE, "../..").split(path.sep).join("/");
const require = createRequire(REPO + "/package.json");
const { chromium } = require("playwright");
const PORT = process.env.STALE_PORT || "3197";
const DB = process.env.STALE_DB || "cartag_e2e";
const PG = process.env.STALE_PG_CONTAINER || "cartag-db";
const BASE = `http://localhost:${PORT}`;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

let fails = 0;
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const check = (name, ok, extra = "") => { if (!ok) fails++; log(ok ? "PASS" : "FAIL", name, extra); };
const sh = (cmd) => execSync(cmd, { shell: "bash", cwd: REPO, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8", timeout: 600_000 });
const serve = (dir) => { sh(`bash "${HERE}/harness.sh" stop`); sh(`APPDIR="${dir}" bash "${HERE}/harness.sh" start viewer`); };
const count = (t) => Number(sh(`docker exec ${PG} psql -U postgres -d ${DB} -tAc 'select count(*) from "${t}"'`).trim());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// พนักงานทดสอบของสคริปต์นี้ — ไม่พึ่งข้อมูลที่ e2e สร้างไว้ (DB หลัง harness.sh reset มีแค่รถ)
const EMP = "S900";
sh(`docker exec ${PG} psql -U postgres -d ${DB} -qc 'INSERT INTO "Employee" (id, code, name, department) VALUES ($$stale-s900$$, $$S900$$, $$ทดสอบ สแกน$$, $$IT$$) ON CONFLICT (code) DO NOTHING'`);
const mark = (p) => p.evaluate(() => (window.__same = true));
const same = (p) => p.evaluate(() => window.__same === true).catch(() => false);
const appError = async (p) => (await p.content()).includes("Application error");
function track(p) {
  p.__loads = 0; p.__errors = [];
  p.on("load", () => p.__loads++);
  p.on("pageerror", (e) => p.__errors.push(`${e.name}: ${e.message.slice(0, 140)}`));
  return p;
}
async function fillStart(p, { employee = true } = {}) {
  if (employee) await p.locator('input[name="employeeCode"]').fill(EMP);
  await p.locator('input[name="destination"]').fill("ทดสอบ action หาย");
  // mileage that passes without the confirm step: last + 10
  const last = Number(sh(`docker exec ${PG} psql -U postgres -d ${DB} -tAc "select coalesce(max(greatest(\\"mileageStart\\", coalesce(\\"mileageEnd\\",0))),0) from \\"Trip\\" t join \\"Vehicle\\" v on v.id=t.\\"vehicleId\\" where v.code='${p.__code}'"`).trim() || 0);
  await p.locator('input[name="mileageStart"]').fill(String(last + 10));
  for (const n of ["selfie", "photo"]) await p.locator(`input[name="${n}"]`).setInputFiles({ name: `${n}.png`, mimeType: "image/png", buffer: PNG });
}
const submit = (p) => p.locator('form button:not([type="button"])').first().click();
const errorBox = (p) => p.getByRole("alert").filter({ hasText: "เกิดข้อผิดพลาด" });

log("building the alternate version (worktree)…");
const WT = sh(`bash "${HERE}/harness.sh" altbuild`).trim().split(/\r?\n/).pop();
const browser = await chromium.launch();
const ctx = await browser.newContext({ locale: "th-TH", timezoneId: "Asia/Bangkok" });

serve(REPO);
// vehicle without an open trip
const probe = await ctx.newPage();
let code = null;
for (const c of ["v1", "v2", "v3", "v4", "v5"]) { await probe.goto(`${BASE}/v/${c}`); if (await probe.locator('input[name="destination"]').count()) { code = c; break; } }
await probe.close();
log("vehicle:", code);

// C: full form on MAIN build; D: everything except employee code (typed after the switch)
const C = track(await ctx.newPage()); C.__code = code;
await C.goto(`${BASE}/v/${code}`); await fillStart(C); await sleep(1500);
const D = track(await ctx.newPage()); D.__code = code;
await D.goto(`${BASE}/v/${code}`); await fillStart(D, { employee: false });
// F: หน้าเติมน้ำมัน /f กรอกครบ + รูป 4 รูป บน build หลัก
const F = track(await ctx.newPage());
await F.goto(`${BASE}/f/${code}`);
check("/f page loads on the main build", (await F.locator('input[name="amount"]').count()) > 0);
{
  await F.locator('input[name="employeeCode"]').fill(EMP).catch(() => {});
  await F.locator('input[name="amount"]').fill("500");
  await F.locator('input[name="liters"]').fill("15");
  await F.locator('input[name="mileage"]').fill("12345");
  for (const n of ["photoCar", "photoMileage", "photoLive", "photoBill"]) await F.locator(`input[name="${n}"]`).setInputFiles({ name: `${n}.png`, mimeType: "image/png", buffer: PNG });
  await sleep(1500);
}

const trips0 = count("Trip"), fuel0 = count("FuelLog");
log("switch server: MAIN -> WT (all action IDs differ)");
serve(WT);

// D: type employee code on the stale page → lookupEmployee action not found → must not crash
await mark(D);
await D.locator('input[name="employeeCode"]').fill(EMP);
await sleep(2500);
check("lookup on stale page: no crash, no error page, no reload", (await same(D)) && !(await appError(D)) && (await errorBox(D).count()) === 0, `errors=${JSON.stringify(D.__errors)}`);

// C: submit on stale page
await mark(C);
let w = C.waitForEvent("load", { timeout: 15000 }).catch(() => null);
await submit(C); await w; await sleep(3000);
const cErr = await errorBox(C).count();
check("S2 stale submit → reloads by itself once", !(await same(C)) && C.__loads === 2, `loads=${C.__loads} errorBox=${cErr} errors=${JSON.stringify(C.__errors.slice(0, 2))}`);
check("S2 no Application error", !(await appError(C)));
check("S2 nothing saved", count("Trip") === trips0, `trips ${trips0} -> ${count("Trip")}`);
check("S2 flag cleared after the reloaded page loaded", (await C.evaluate(() => sessionStorage.getItem("cartag:stale-reload"))) === null);
await sleep(2000);
check("S2 no reload loop", C.__loads === 2, `loads=${C.__loads}`);

// F: กดบันทึกเติมน้ำมันบนหน้าเก่า (saveFuel หาไม่เจอ) → รีโหลดเอง 1 ครั้ง หรือหน้า error ภาษาไทย; ห้าม Application error; ห้ามบันทึก
{
  await mark(F);
  w = F.waitForEvent("load", { timeout: 15000 }).catch(() => null);
  await submit(F); await w; await sleep(3000);
  const reloaded = !(await same(F));
  const thaiError = (await errorBox(F).count()) > 0;
  check("/f stale submit → reloads by itself once, or Thai error page", (reloaded && F.__loads === 2) || thaiError, `reloaded=${reloaded} loads=${F.__loads} thaiError=${thaiError} errors=${JSON.stringify(F.__errors.slice(0, 2))}`);
  check("/f no Application error", !(await appError(F)));
  check("/f nothing saved", count("FuelLog") === fuel0, `fuel ${fuel0} -> ${count("FuelLog")}`);
  if (reloaded) {
    check("/f reloaded page works and flag cleared", (await F.locator('input[name="amount"]').count()) > 0 && (await F.evaluate(() => sessionStorage.getItem("cartag:stale-reload"))) === null);
    await sleep(2000);
    check("/f no reload loop", F.__loads === 2, `loads=${F.__loads}`);
  }
}

// S4 for the error boundary: C (now on WT, flag cleared) — switch again WT -> MAIN and submit again
await fillStart(C); await sleep(1500);
const loadsC = C.__loads, trips1 = count("Trip");
log("switch server: WT -> MAIN");
serve(REPO);
await mark(C);
w = C.waitForEvent("load", { timeout: 15000 }).catch(() => null);
await submit(C); await w; await sleep(3000);
check("S4 boundary: second stale submit in same tab reloads again (flag not stuck)", !(await same(C)) && C.__loads === loadsC + 1 && (await errorBox(C).count()) === 0, `loads ${loadsC} -> ${C.__loads}`);
check("S4 nothing saved", count("Trip") === trips1);

// and after that, a normal submit on the fresh page actually saves (the app still works)
await fillStart(C); await sleep(1500);
await submit(C);
await C.waitForURL(/\/done/, { timeout: 15000 }).catch(() => null);
check("fresh page after reloads: submit saves normally", count("Trip") === trips1 + 1, `url=${C.url()}`);

await browser.close();
sh(`bash "${HERE}/harness.sh" altclean`);
log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
