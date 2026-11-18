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

test("offline (version fetch fails) → nothing happens", async ({ page }) => {
  await page.goto("/v/v1");
  await markPage(page);
  await page.route("**/version", (route) => route.abort("internetdisconnected"));
  await comeBack(page);
  await page.waitForTimeout(1000);
  expect(await stillSamePage(page)).toBe(true);
  await expect(banner(page)).toHaveCount(0);
});
