// กรณีจริงของหน้าเก่าค้าง กับ `next build` + `next start` (ไม่ mock /version) — build ใหม่ / restart ระหว่างที่แท็บเปิดค้าง
//   node scripts/stale-scenarios/scenarios.mjs [viewer|noviewer]
// build ใหม่ 2 รอบใน .next ของ repo — ข้อ 3 restart, 5 กลับจากกล้อง, 1 ไฟล์ JS เก่าหาย (ฟอร์มว่าง/กรอกแล้ว), 4 deploy ซ้ำในแท็บเดิม
// พิมพ์ PASS/FAIL ทีละข้อ; exit 1 ถ้ามีข้อไม่ผ่าน
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url)).split(path.sep).join("/");
const REPO = path.resolve(HERE, "../..").split(path.sep).join("/");
const require = createRequire(REPO + "/package.json");
const { chromium } = require("playwright");
const H = `bash "${HERE}/harness.sh"`;
const PORT = process.env.STALE_PORT || "3197";
const DB = process.env.STALE_DB || "cartag_e2e";
const PG = process.env.STALE_PG_CONTAINER || "cartag-db";
const BASE = `http://localhost:${PORT}`;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const MODE = process.argv[2] || "viewer";

let fails = 0;
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const check = (name, ok, extra = "") => { if (!ok) fails++; log(ok ? "PASS" : "FAIL", name, extra); };
const sh = (cmd) => execSync(cmd, { shell: "bash", cwd: REPO, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8", timeout: 600_000 });
const get = async (url) => { for (let i = 0; ; i++) { try { return await fetch(url, { headers: { connection: "close" } }); } catch (e) { if (i > 4) throw e; await new Promise((r) => setTimeout(r, 500)); } } };
const version = async () => (await (await get(BASE + "/version")).text()).trim();
const trips = () => Number(sh(`docker exec ${PG} psql -U postgres -d ${DB} -tAc 'select count(*) from "Trip"'`).trim());
const restart = () => { sh(`${H} stop`); sh(`${H} start ${MODE}`); };
const rebuild = () => { sh(`${H} stop`); const out = sh("npm run build 2>&1"); if (!/Compiled successfully/.test(out)) throw new Error("build failed\n" + out.slice(-2000)); sh(`${H} start ${MODE}`); };
const comeBack = (p) => p.evaluate(() => {
  Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
});
const mark = (p) => p.evaluate(() => (window.__same = true));
const same = (p) => p.evaluate(() => window.__same === true).catch(() => false);
const appError = async (p) => (await p.content()).includes("Application error");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// พนักงานทดสอบของสคริปต์นี้ — ไม่พึ่งข้อมูลที่ e2e สร้างไว้ (DB หลัง harness.sh reset มีแค่รถ)
const EMP = "S900";
sh(`docker exec ${PG} psql -U postgres -d ${DB} -qc 'INSERT INTO "Employee" (id, code, name, department) VALUES ($$stale-s900$$, $$S900$$, $$ทดสอบ สแกน$$, $$IT$$) ON CONFLICT (code) DO NOTHING'`);

// track loads + page errors per tab
function track(p, name) {
  p.__loads = 0; p.__errors = [];
  p.on("load", () => p.__loads++);
  p.on("pageerror", (e) => p.__errors.push(`${e.name}: ${e.message.slice(0, 120)}`));
  p.on("console", (m) => { if (m.type() === "error") p.__errors.push("console: " + m.text().slice(0, 160)); });
  p.__name = name;
  return p;
}
// version string baked into the client JS the page loaded
async function clientHasVersion(p, v) {
  const srcs = await p.evaluate(() => [...document.scripts].map((s) => s.src).filter(Boolean));
  const seen = [];
  for (const s of srcs) { const t = await (await get(s)).text(); if (t.includes(`"${v}"`)) return s; const m = t.match(/"(20\d{12})"/); if (m) seen.push(`${s.split("/").pop()}=${m[1]}`); }
  log("   clientHasVersion: wanted", v, "scripts:", srcs.length, "versions seen:", seen.join(" ") || "none");
  return null;
}

const browser = await chromium.launch();
const ctx = await browser.newContext({ locale: "th-TH", timezoneId: "Asia/Bangkok" });

// pick a vehicle that shows the start form (no open trip)
const probe = await ctx.newPage();
let freeCode = null;
for (const c of ["v1", "v2", "v3", "v4", "v5"]) {
  await probe.goto(`${BASE}/v/${c}`);
  if (await probe.locator('input[name="destination"]').count()) { freeCode = c; break; }
}
await probe.close();
log("free vehicle for submit test:", freeCode);

// ---------------------------------------------------------------- 3. restart without rebuild
{
  const v1 = await version();
  const p = track(await ctx.newPage(), "S3");
  await p.goto(`${BASE}/v/v1`);
  const chunk = await clientHasVersion(p, v1);
  check("S3 client JS embeds the same version /version serves", !!chunk, `v=${v1} in ${chunk?.split("/").pop()}`);
  await mark(p);
  restart();
  const v1b = await version();
  check("S3 /version unchanged after restart (no rebuild)", v1b === v1, `${v1} -> ${v1b}`);
  await comeBack(p);
  await sleep(2000);
  check("S3 page not reloaded after restart", (await same(p)) && p.__loads === 1, `loads=${p.__loads}`);
  await p.close();
}

// ---------------------------------------------------------------- setup tabs on build V1, then rebuild -> V2
const V1 = await version();
const A = track(await ctx.newPage(), "A-empty");
await A.goto(`${BASE}/v/v1`);
const oldChunks = await A.evaluate(() => [...document.scripts].map((s) => s.src).filter((s) => s.includes("/app/v/")));

const B = track(await ctx.newPage(), "B-typed");
await B.goto(`${BASE}/v/v1`);
const bField = B.locator('input[name="destination"], input[name="mileageEnd"]').first();
await bField.fill("ข้อมูลที่กรอกไว้ 123");
await B.locator('input[type="file"]').first().setInputFiles({ name: "p.png", mimeType: "image/png", buffer: PNG });

// หน้าเติมน้ำมัน /f — E: กรอกครบ + รูป 4 รูป, G: ว่าง
const FUEL_PHOTOS = ["photoCar", "photoMileage", "photoLive", "photoBill"];
const E = track(await ctx.newPage(), "E-fuel-typed");
await E.goto(`${BASE}/f/v3`);
await E.locator('input[name="amount"]').fill("1234.50");
await E.locator('input[name="liters"]').fill("35.5");
await E.locator('input[name="mileage"]').fill("45678");
for (const n of FUEL_PHOTOS) await E.locator(`input[name="${n}"]`).setInputFiles({ name: `${n}.png`, mimeType: "image/png", buffer: PNG });
const G = track(await ctx.newPage(), "G-fuel-empty");
await G.goto(`${BASE}/f/v3`);
const oldFuelChunks = await G.evaluate(() => [...document.scripts].map((s) => s.src).filter((s) => /\/app\/f\/.*\/page-[0-9a-f]+\.js/.test(s)));

const C = track(await ctx.newPage(), "C-submit");
await C.goto(`${BASE}/v/${freeCode}`);
await C.locator('input[name="employeeCode"]').fill(EMP);
await C.locator('input[name="destination"]').fill("ทดสอบหน้าเก่า");
await C.locator('input[name="mileageStart"]').fill("99999");
for (const n of ["selfie", "photo"]) await C.locator(`input[name="${n}"]`).setInputFiles({ name: `${n}.png`, mimeType: "image/png", buffer: PNG });
await sleep(1500); // employee lookup finishes on V1

// 5. back from the camera (same version) with a photo picked
{
  const p = track(await ctx.newPage(), "S5");
  await p.goto(`${BASE}/v/v1`);
  await p.locator('input[type="file"]').first().setInputFiles({ name: "cam.png", mimeType: "image/png", buffer: PNG });
  await mark(p);
  await comeBack(p);
  await sleep(2000);
  const files = await p.evaluate(() => document.querySelector('form input[type="file"]').files.length);
  const bannerShown = await p.getByRole("alert").filter({ hasText: "มีเวอร์ชันใหม่" }).count();
  check("S5 same version + photo: no reload, photo kept, no banner", (await same(p)) && p.__loads === 1 && files === 1 && bannerShown === 0, `loads=${p.__loads} files=${files} banner=${bannerShown}`);
  // also via pageshow persisted (bfcache)
  await p.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  await sleep(1500);
  check("S5 pageshow(persisted) same version: no reload", (await same(p)) && p.__loads === 1);
  await p.close();
}

const tripsBefore = trips();
log("rebuilding (V1 =", V1, ")");
rebuild();
const V2 = await version();
check("rebuild produced a new version", V2 !== V1, `${V1} -> ${V2}`);
const oldPage = oldChunks.filter((s) => /\/page-[0-9a-f]+\.js/.test(s));
const oldChunkStatus = await Promise.all(oldPage.map(async (s) => (await get(s)).status));
check("old /v page chunk (the one embedding the version) is gone: 404", oldPage.length === 1 && oldChunkStatus[0] === 404, JSON.stringify(oldChunkStatus));

// ---------------------------------------------------------------- 1a. empty form, come back -> reload, works
{
  await mark(A);
  const loaded = A.waitForEvent("load", { timeout: 15000 }).catch(() => null);
  await comeBack(A);
  await loaded;
  await sleep(2500);
  const ok = !(await same(A)) && A.__loads === 2 && !(await appError(A)) && (await A.locator('input[name="destination"], input[name="mileageEnd"]').count()) > 0;
  check("S1a empty form: reloaded once by itself, page usable, no Application error", ok, `loads=${A.__loads}`);
  // the reloaded page is on V2 and interactive (lazy chunk / hydration works)
  await mark(A); await comeBack(A); await sleep(2000);
  check("S1a reloaded page is on the new version (coming back again does not reload)", (await same(A)) && A.__loads === 2, `loads=${A.__loads}`);
}

// ---------------------------------------------------------------- 1b. typed form -> banner, data kept
{
  await mark(B);
  await comeBack(B);
  const shown = await B.getByRole("alert").filter({ hasText: "มีเวอร์ชันใหม่" }).waitFor({ timeout: 8000 }).then(() => true, () => false);
  await sleep(1500);
  const val = await bField.inputValue();
  const files = await B.evaluate(() => document.querySelector('form input[type="file"]').files.length);
  check("S1b typed form: banner shown, no reload, text + photo kept", shown && (await same(B)) && val === "ข้อมูลที่กรอกไว้ 123" && files === 1, `banner=${shown} val=${val} files=${files} loads=${B.__loads}`);
}

// ---------------------------------------------------------------- 1 (/f). หน้าเติมน้ำมันหลัง build ใหม่
{
  const st = await Promise.all(oldFuelChunks.map(async (s) => (await get(s)).status));
  check("/f old page chunk is gone: 404", st.length === 1 && st[0] === 404, JSON.stringify(st));

  await mark(E);
  await comeBack(E);
  const shown = await E.getByRole("alert").filter({ hasText: "มีเวอร์ชันใหม่" }).waitFor({ timeout: 8000 }).then(() => true, () => false);
  await sleep(1500);
  const vals = await Promise.all(["amount", "liters", "mileage"].map((n) => E.locator(`input[name="${n}"]`).inputValue()));
  const files = await E.evaluate((names) => names.map((n) => document.querySelector(`input[name="${n}"]`).files.length), FUEL_PHOTOS);
  check("/f filled + 4 photos: banner shown, no reload, values + 4 photos kept",
    shown && (await same(E)) && vals.join("|") === "1234.50|35.5|45678" && files.join() === "1,1,1,1",
    `banner=${shown} vals=${vals.join("|")} files=${files.join()} loads=${E.__loads}`);

  await mark(G);
  const loaded = G.waitForEvent("load", { timeout: 15000 }).catch(() => null);
  await comeBack(G);
  await loaded;
  await sleep(2500);
  check("/f empty form: reloaded once by itself, page usable, no Application error",
    !(await same(G)) && G.__loads === 2 && !(await appError(G)) && (await G.locator('input[name="amount"]').count()) > 0, `loads=${G.__loads}`);
}

// ---------------------------------------------------------------- 2-info. submit from old page when action IDs did not change
{
  await mark(C);
  await C.locator('form button:not([type="button"])').first().click();
  // ID ของ action ไม่เปลี่ยน → action ของ server ใหม่ทำงานตามปกติ ผลถูกต้องได้ 2 แบบ ขึ้นกับเลขไมล์ล่าสุดของรถ:
  //   บันทึกสำเร็จ (ไปหน้า /done และข้อมูลตรงกับที่กรอก) หรือขึ้นคำเตือน/ข้อผิดพลาดของฟอร์ม (ไม่บันทึก)
  await C.waitForURL(/\/done/, { timeout: 6000 }).catch(() => null);
  await sleep(1000);
  const saved = /\/done/.test(C.url());
  const fb = saved ? [] : (await C.locator("form").first().innerText({ timeout: 2000 }).catch(() => "")).split(/\r?\n/).filter((l) => /⚠|ไม่|กรุณา/.test(l)).slice(0, 2);
  const row = saved ? sh(`docker exec ${PG} psql -U postgres -d ${DB} -tAc 'select t.destination, t."mileageStart" from "Trip" t join "Vehicle" v on v.id = t."vehicleId" where v.code = $$${freeCode}$$ order by t."createdAt" desc limit 1'`).trim() : "";
  const ok = !(await appError(C)) && (saved ? trips() === tripsBefore + 1 && row === "ทดสอบหน้าเก่า|99999" : (await same(C)) && fb.length > 0 && trips() === tripsBefore);
  check("S2-info old page, unchanged action IDs: action runs normally on the new server (saved exactly as typed, or normal form feedback), no crash", ok, saved ? `saved: ${row}` : JSON.stringify(fb));
}

// ---------------------------------------------------------------- 4. second deploy in the same tab
{
  // A was auto-reloaded once (version guard). C was reloaded once by the error boundary. Both must work again.
  const loadsA = A.__loads;

  log("rebuilding again (V2 =", V2, ")");
  rebuild();
  const V3 = await version();
  check("second rebuild produced a new version", V3 !== V2, `${V2} -> ${V3}`);

  await mark(A);
  const la = A.waitForEvent("load", { timeout: 15000 }).catch(() => null);
  await comeBack(A);
  await la;
  await sleep(3000);
  check("S4 guard: same tab reloads again on 2nd deploy, exactly once", A.__loads === loadsA + 1 && !(await appError(A)), `loads ${loadsA} -> ${A.__loads}`);
  // come back again on V3 → nothing
  await mark(A);
  await comeBack(A);
  await sleep(2000);
  check("S4 guard: no further reload once up to date", await same(A), `loads=${A.__loads}`);


}

for (const p of [A, B, C]) if (p.__errors.length) log(p.__name, "errors:", p.__errors.slice(0, 6));
await browser.close();
log(fails ? `${fails} FAILED` : "ALL PASS");
process.exit(fails ? 1 : 0);
