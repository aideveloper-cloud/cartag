// ข้อความ "มือถือเครื่องนี้ต้องอัปเดตก่อนใช้งาน" แทนจอขาวบน browser เก่า (src/lib/oldBrowser.ts)
// จำลอง browser เก่าด้วยการลบ API ที่หน้าต้องใช้ก่อนสคริปต์ของหน้าจะรัน (addInitScript) — ไม่เขียนข้อมูลลง DB
import { test, expect } from "@playwright/test";

const overlay = (page) => page.locator("#cartag-old-browser");
const ready = (page) => expect.poll(() => page.evaluate(() => window.__cartagReady === true)).toBe(true);
// overlay อยู่บนสุดจริง (กดอะไรข้างหลังไม่ได้)
const onTop = (page) =>
  page.evaluate(() => !!document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest("#cartag-old-browser"));

async function adminLogin(page) {
  await page.goto("/admin/login");
  await page.fill('input[name="password"]', process.env.ADMIN_PW);
  await page.click("button");
  await page.waitForURL(/\/admin$/);
}

test("normal browser: no overlay on /v, /f, /admin/login and /admin; page becomes ready", async ({ page }) => {
  for (const url of ["/v/v1", "/f/v1", "/admin/login"]) {
    await page.goto(url);
    await ready(page);
    await expect(overlay(page)).toHaveCount(0);
  }
  await adminLogin(page);
  await ready(page);
  await page.waitForTimeout(500);
  await expect(overlay(page)).toHaveCount(0);
});

for (const [name, init] of [
  ["no AbortController (Chrome < 66)", () => { delete window.AbortController; }],
  // คืน globalThis หลังสคริปต์ตรวจรันแล้ว — page.evaluate ของ Playwright ต้องใช้
  ["no globalThis (Chrome < 71)", () => {
    const saved = globalThis;
    delete window.globalThis;
    document.addEventListener("DOMContentLoaded", () => { window.globalThis = saved; });
  }],
  ["no ReadableStream constructor", () => { window.ReadableStream = function () { throw new TypeError("Illegal constructor"); }; }],
]) {
  test(`old browser (${name}) → update overlay on /v, not "Application error"`, async ({ page }) => {
    await page.addInitScript(init);
    await page.goto("/v/v1");
    await expect(overlay(page)).toBeVisible();
    await expect(overlay(page).getByRole("heading")).toHaveText("มือถือเครื่องนี้ต้องอัปเดตก่อนใช้งาน");
    await expect(overlay(page)).toContainText("Android System WebView");
    await expect(overlay(page)).toContainText("เปิดใน Chrome");
    await expect(overlay(page)).toContainText("รายการอัปเดตซอฟต์แวร์");
    await expect(overlay(page)).toContainText("Chrome/"); // ข้อมูล browser บรรทัดล่าง (userAgent ย่อ)
    await expect(overlay(page)).toContainText(name.split(" ")[1]); // + สิ่งที่ขาด
    await page.waitForTimeout(1500); // React ไม่ลบ overlay ทิ้ง
    await expect(overlay(page)).toBeVisible();
    expect(await onTop(page)).toBe(true);
    await expect(page.getByText("Application error")).toBeHidden();
  });
}

test("old browser on /f and /admin/login → overlay too", async ({ page }) => {
  await page.addInitScript(() => { delete window.AbortController; });
  for (const url of ["/f/v1", "/admin/login"]) {
    await page.goto(url);
    await expect(overlay(page)).toBeVisible();
  }
});

test("'ลองอีกครั้ง' reloads the page (no automatic reload)", async ({ page }) => {
  let loads = 0;
  page.on("load", () => loads++);
  await page.addInitScript(() => { delete window.AbortController; });
  await page.goto("/v/v1");
  await expect(overlay(page)).toBeVisible();
  await page.waitForTimeout(1500);
  expect(loads).toBe(1);
  const reloaded = page.waitForEvent("load");
  await overlay(page).getByRole("button", { name: "ลองอีกครั้ง" }).click();
  await reloaded;
  expect(loads).toBe(2);
});

// ---------------------------------------------------------------- ตาข่ายรองรับ: error จาก /_next/ ก่อนหน้าพร้อม
test("main Next code crashes before the page is ready → overlay, not 'Application error'", async ({ page }) => {
  await page.route(/\/_next\/static\/chunks\/main-app-[0-9a-f]+\.js$/, (route) =>
    route.fulfill({ contentType: "application/javascript", body: 'throw new TypeError("e.at is not a function");' }),
  );
  await page.goto("/v/v1");
  await expect(overlay(page)).toBeVisible();
  await expect(overlay(page)).toContainText("e.at is not a function");
  expect(await page.evaluate(() => window.__cartagReady === true)).toBe(false);
});

test("error from a /_next/ file after the page is ready → no overlay (left to error.tsx)", async ({ page }) => {
  // ของจริง: ไฟล์ main-app ตัวจริง + throw จากไฟล์เดียวกันหลังหน้าพร้อม
  await page.route(/\/_next\/static\/chunks\/main-app-[0-9a-f]+\.js$/, async (route) => {
    const res = await route.fetch();
    const body = (await res.text()) + '\n;setTimeout(function () { throw new TypeError("late error"); }, 2500);';
    await route.fulfill({ response: res, body });
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/v/v1");
  await ready(page);
  await expect.poll(() => errors.some((m) => m.includes("late error")), { timeout: 8000 }).toBe(true);
  await expect(overlay(page)).toHaveCount(0);
  await expect(page.locator('input[name="destination"], input[name="mileageEnd"]').first()).toBeVisible();
});

test("errors from extensions or outside scripts before ready → no overlay", async ({ page }) => {
  await page.addInitScript(() => {
    const fire = (filename) =>
      window.dispatchEvent(new ErrorEvent("error", { message: "x is not a function", filename, error: new TypeError("x is not a function") }));
    // หลังสคริปต์ตรวจติดตั้ง listener แล้ว แต่ก่อนหน้าพร้อม
    document.addEventListener("DOMContentLoaded", () => {
      window.__firedBeforeReady = window.__cartagReady !== true;
      fire("chrome-extension://abcdefgh/content.js");
      fire(location.origin + "/cdn-cgi/scripts/beacon.min.js");
      fire("https://static.cloudflareinsights.com/beacon.min.js");
    });
  });
  await page.goto("/v/v1");
  await ready(page);
  expect(await page.evaluate(() => window.__firedBeforeReady)).toBe(true);
  await expect(overlay(page)).toHaveCount(0);
});
