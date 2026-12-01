// กันหน้าสแกนเก่าค้างหลัง deploy — mock /version ให้เป็นเลขใหม่ แล้วจำลองการกลับมาที่หน้า
// ไม่เขียนข้อมูลลง DB (ไม่กดบันทึก)
import { test, expect } from "@playwright/test";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
// ช่องที่ผู้ใช้พิมพ์เอง — ฟอร์มออกเดินทาง (destination) หรือคืนรถ (mileageEnd) แล้วแต่สถานะของรถตอนนั้น
const TYPED = 'input[name="destination"], input[name="mileageEnd"]';

async function mockVersion(page, version) {
  await page.route("**/version", (route) =>
    route.fulfill({ status: 200, contentType: "text/plain; charset=utf-8", body: version }),
  );
}
// เหมือนผู้ใช้สลับแอปแล้วกลับมา
const comeBack = (page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
// Next.js มี route announcer ที่เป็น role="alert" อยู่แล้ว — หาเฉพาะกล่องของเราจากข้อความ
const banner = (page) => page.getByRole("alert").filter({ hasText: "มีเวอร์ชันใหม่" });
const errorBox = (page) => page.getByRole("alert").filter({ hasText: "เกิดข้อผิดพลาด" });
const markPage = (page) => page.evaluate(() => (window.__notReloaded = true));
const stillSamePage = (page) => page.evaluate(() => window.__notReloaded === true);

test("/version is public, plain text, not cached, and holds only the version", async ({ request }) => {
  const r = await request.get("/version", { maxRedirects: 0 });
  expect(r.status()).toBe(200);
  expect(r.headers()["content-type"]).toMatch(/^text\/plain/);
  expect(r.headers()["cache-control"]).toContain("no-store");
  expect((await r.text()).trim()).toMatch(/^[\w.-]{1,40}$/);
});

test("empty form + new version on server → page reloads itself", async ({ page }) => {
  await page.goto("/v/v1");
  await markPage(page);
  await mockVersion(page, "999-new-build");
  const reloaded = page.waitForEvent("load");
  await comeBack(page);
  await reloaded;
  expect(await stillSamePage(page)).toBe(false);
  await expect(page.locator(TYPED).first()).toBeVisible(); // หน้าใหม่โหลดปกติ ไม่วนรีโหลด
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => performance.getEntriesByType("navigation")[0].type)).toBe("reload");
});

test("bfcache restore (pageshow persisted) also checks", async ({ page }) => {
  await page.goto("/v/v1");
  await markPage(page);
  await mockVersion(page, "999-new-build");
  const reloaded = page.waitForEvent("load");
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  await reloaded;
  expect(await stillSamePage(page)).toBe(false);
});

test("typed form + new version → banner, no reload, typed text kept", async ({ page }) => {
  await page.goto("/v/v1");
  const field = page.locator(TYPED).first();
  await field.fill("12345");
  await markPage(page);
  await mockVersion(page, "999-new-build");
  await comeBack(page);
  await expect(banner(page)).toContainText("มีเวอร์ชันใหม่ กดโหลดใหม่");
  await page.waitForTimeout(800);
  expect(await stillSamePage(page)).toBe(true);
  await expect(field).toHaveValue("12345");

  // กดปุ่มในแถบ → รีโหลด
  const reloaded = page.waitForEvent("load");
  await page.getByRole("button", { name: "โหลดใหม่" }).click();
  await reloaded;
  expect(await stillSamePage(page)).toBe(false);
});

test("photo picked (nothing typed) + new version → banner, no reload", async ({ page }) => {
  await page.goto("/v/v1");
  await page.locator('input[type="file"]').first().setInputFiles({ name: "p.png", mimeType: "image/png", buffer: PNG });
  await markPage(page);
  await mockVersion(page, "999-new-build");
  await comeBack(page);
  await expect(banner(page)).toBeVisible();
  expect(await stillSamePage(page)).toBe(true);
});

test("same version (e.g. back from the camera) → nothing happens", async ({ page, request }) => {
  const current = (await (await request.get("/version")).text()).trim();
  await page.goto("/v/v1");
  await markPage(page);
  await mockVersion(page, current);
  await comeBack(page);
  await page.waitForTimeout(1000);
  expect(await stillSamePage(page)).toBe(true);
  await expect(banner(page)).toHaveCount(0);
});

test("client JS embeds the same version that /version serves (restart without rebuild must not change it)", async ({ page, request }) => {
  const current = (await (await request.get("/version")).text()).trim();
  await page.goto("/v/v1");
  await expect(page.locator(TYPED).first()).toBeVisible();
  const srcs = await page.evaluate(() => [...document.scripts].map((s) => s.src).filter(Boolean));
  let found = false;
  for (const src of srcs) if ((await (await request.get(src)).text()).includes(`"${current}"`)) found = true;
  expect(found, `version ${current} not found in any of ${srcs.length} page scripts`).toBe(true);
});

test("back from the camera (same version, photo picked) → no reload, photo kept", async ({ page, request }) => {
  const current = (await (await request.get("/version")).text()).trim();
  await page.goto("/v/v1");
  const file = page.locator('input[type="file"]').first();
  await file.setInputFiles({ name: "cam.png", mimeType: "image/png", buffer: PNG });
  await markPage(page);
  await mockVersion(page, current);
  await comeBack(page);
  await page.waitForTimeout(1000);
  expect(await stillSamePage(page)).toBe(true);
  await expect(banner(page)).toHaveCount(0);
  expect(await file.evaluate((i) => i.files.length)).toBe(1);
});

test("two deploys in the same tab → reloads once per deploy, never loops", async ({ page }) => {
  let loads = 0;
  page.on("load", () => loads++);
  // หน้าที่โหลดใหม่ก็ยังเป็น build เดิม (เลขในหน้าไม่เปลี่ยน) ถ้า mock ค้างไว้จะวนรีโหลด — จึงเปลี่ยน mock ทีละรอบเหมือน deploy จริง
  await page.goto("/v/v1");
  await expect(page.locator(TYPED).first()).toBeVisible();
  const embedded = (await (await page.request.get("/version")).text()).trim();

  // deploy #1
  await mockVersion(page, "deploy-1");
  let reloaded = page.waitForEvent("load");
  await comeBack(page);
  await reloaded;
  await page.unroute("**/version");
  await mockVersion(page, embedded); // หน้าใหม่ = เวอร์ชันล่าสุด
  await expect(page.locator(TYPED).first()).toBeVisible();
  await comeBack(page);
  await page.waitForTimeout(800);
  expect(loads).toBe(2);

  // deploy #2 ในแท็บเดิม
  await page.unroute("**/version");
  await mockVersion(page, "deploy-2");
  reloaded = page.waitForEvent("load");
  await comeBack(page);
  await reloaded;
  await page.unroute("**/version");
  await mockVersion(page, embedded);
  await expect(page.locator(TYPED).first()).toBeVisible();
  await comeBack(page);
  await page.waitForTimeout(1000);
  expect(loads).toBe(3);
});

test("offline (version fetch fails) → nothing happens", async ({ page }) => {
  await page.goto("/v/v1");
  await markPage(page);
  await page.route("**/version", (route) => route.abort("internetdisconnected"));
  await comeBack(page);
  await page.waitForTimeout(1000);
  expect(await stillSamePage(page)).toBe(true);
  await expect(banner(page)).toHaveCount(0);
});

// ---------------------------------------------------------------- error boundary (src/components/ScanError.tsx ผ่าน src/app/v/[code]/error.tsx)
// จำลองหน้าเก่าที่ส่ง server action ของ build เก่า: server ตอบ x-nextjs-action-not-found: 1 → client โยน UnrecognizedActionError

async function submitWithUnknownAction(page) {
  await page.route("**/v/**", (route) =>
    route.request().method() === "POST" && route.request().headers()["next-action"]
      ? route.fulfill({ status: 404, headers: { "x-nextjs-action-not-found": "1" }, body: "" })
      : route.continue(),
  );
  // กรอกทุกช่องที่บังคับ (ฟอร์มออกเดินทางหรือคืนรถ) — request ไม่ถึง server จริง
  for (const input of await page.locator("form input[required]").all()) {
    const type = await input.getAttribute("type");
    if (type === "file") await input.setInputFiles({ name: "p.png", mimeType: "image/png", buffer: PNG });
    else if ((await input.inputValue()) === "") await input.fill("10");
  }
  await page.locator('form button:not([type="button"])').first().click();
}

test("old-build server action error → reloads by itself once", async ({ page }) => {
  await page.goto("/v/v1");
  await expect(page.locator(TYPED).first()).toBeVisible();
  await markPage(page);
  const reloaded = page.waitForEvent("load");
  await submitWithUnknownAction(page);
  await reloaded;
  expect(await stillSamePage(page)).toBe(false);
  // หน้าใหม่โหลดสำเร็จ → flag ถูกล้าง
  await expect(page.locator(TYPED).first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("cartag:stale-reload"))).toBeNull();
});

test("already reloaded once (flag set) → shows the error with a reload button, no loop", async ({ page }) => {
  await page.goto("/v/v1");
  await expect(page.locator(TYPED).first()).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("cartag:stale-reload", "1"));
  await markPage(page);
  await submitWithUnknownAction(page);
  await expect(errorBox(page)).toBeVisible();
  await expect(errorBox(page)).toContainText("was not found on the server");
  await page.waitForTimeout(800);
  expect(await stillSamePage(page)).toBe(true);
  await expect(page.getByRole("button", { name: "โหลดใหม่" })).toBeVisible();
});

test("stale server action twice in the same tab → reloads by itself each time (flag does not stick)", async ({ page }) => {
  let loads = 0;
  page.on("load", () => loads++);
  await page.goto("/v/v1");
  for (const round of [1, 2]) {
    await expect(page.locator(TYPED).first()).toBeVisible();
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("cartag:stale-reload"))).toBeNull();
    const reloaded = page.waitForEvent("load");
    await submitWithUnknownAction(page);
    await reloaded;
    await page.unroute("**/v/**");
    expect(loads, `round ${round}`).toBe(round + 1);
  }
  await expect(page.locator(TYPED).first()).toBeVisible();
  await page.waitForTimeout(800);
  expect(loads).toBe(3); // ไม่วนรีโหลด
  await expect(errorBox(page)).toHaveCount(0);
});

test("/version sets no cookies and serves the same body to a logged-out client", async ({ playwright, baseURL }) => {
  const anon = await playwright.request.newContext({ baseURL });
  const r = await anon.get("/version", { maxRedirects: 0 });
  expect(r.status()).toBe(200);
  expect(r.headers()["set-cookie"]).toBeUndefined();
  expect((await r.text()).trim()).toMatch(/^[\w.-]{1,40}$/);
  await anon.dispose();
});
