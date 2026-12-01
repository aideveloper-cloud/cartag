// หน้าเติมน้ำมัน (/f) เก่าค้างหลัง deploy + global-error — แบบเดียวกับ stale.spec.mjs
// mock /version และ server action ที่หาไม่เจอ — ไม่เขียนข้อมูลลง DB (request ที่กดบันทึกไม่ถึง server)
import { test, expect } from "@playwright/test";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const FUEL = "/f/v3";
const PHOTOS = ["photoCar", "photoMileage", "photoLive", "photoBill"];

async function mockVersion(page, version) {
  await page.route("**/version", (route) =>
    route.fulfill({ status: 200, contentType: "text/plain; charset=utf-8", body: version }),
  );
}
// server ตอบว่าไม่รู้จัก action นี้ (เหมือนหน้าเก่าหลัง deploy ที่ ID ของ action เปลี่ยน) → client โยน UnrecognizedActionError
async function unknownActions(page, pattern) {
  await page.route(pattern, (route) =>
    route.request().method() === "POST" && route.request().headers()["next-action"]
      ? route.fulfill({ status: 404, headers: { "x-nextjs-action-not-found": "1" }, body: "" })
      : route.continue(),
  );
}
const comeBack = (page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
const banner = (page) => page.getByRole("alert").filter({ hasText: "มีเวอร์ชันใหม่" });
const scanError = (page) => page.getByRole("alert").filter({ hasText: "เกิดข้อผิดพลาด" });
const markPage = (page) => page.evaluate(() => (window.__notReloaded = true));
const stillSamePage = (page) => page.evaluate(() => window.__notReloaded === true);
const fileCounts = (page) =>
  page.evaluate((names) => names.map((n) => document.querySelector(`input[name="${n}"]`).files.length), PHOTOS);

async function fillFuel(page) {
  await page.locator('input[name="amount"]').fill("1234.50");
  await page.locator('input[name="liters"]').fill("35.5");
  await page.locator('input[name="mileage"]').fill("45678");
  for (const n of PHOTOS) await page.locator(`input[name="${n}"]`).setInputFiles({ name: `${n}.png`, mimeType: "image/png", buffer: PNG });
}

test("/f filled + 4 photos + new version → banner, no reload, values and photos kept", async ({ page }) => {
  await page.goto(FUEL);
  await fillFuel(page);
  await markPage(page);
  await mockVersion(page, "999-new-build");
  await comeBack(page);
  await expect(banner(page)).toContainText("มีเวอร์ชันใหม่ กดโหลดใหม่");
  await page.waitForTimeout(800);
  expect(await stillSamePage(page)).toBe(true);
  await expect(page.locator('input[name="amount"]')).toHaveValue("1234.50");
  await expect(page.locator('input[name="liters"]')).toHaveValue("35.5");
  await expect(page.locator('input[name="mileage"]')).toHaveValue("45678");
  expect(await fileCounts(page)).toEqual([1, 1, 1, 1]);
});

test("/f empty form + new version → reloads by itself", async ({ page }) => {
  await page.goto(FUEL);
  await expect(page.locator('input[name="amount"]')).toBeVisible();
  await markPage(page);
  await mockVersion(page, "999-new-build");
  const reloaded = page.waitForEvent("load");
  await comeBack(page);
  await reloaded;
  expect(await stillSamePage(page)).toBe(false);
  await expect(page.locator('input[name="amount"]')).toBeVisible();
});

test("/f same version (back from the camera) with photos → nothing happens", async ({ page, request }) => {
  const current = (await (await request.get("/version")).text()).trim();
  await page.goto(FUEL);
  await fillFuel(page);
  await markPage(page);
  await mockVersion(page, current);
  await comeBack(page);
  await page.waitForTimeout(1000);
  expect(await stillSamePage(page)).toBe(true);
  await expect(banner(page)).toHaveCount(0);
  expect(await fileCounts(page)).toEqual([1, 1, 1, 1]);
});

test("/f submit with an unknown (old-build) action → reloads by itself once, no Application error", async ({ page }) => {
  let loads = 0;
  page.on("load", () => loads++);
  await page.goto(FUEL);
  await page.locator('input[name="employeeCode"]').fill("E900");
  await fillFuel(page);
  await markPage(page);
  await unknownActions(page, "**/f/**");
  const reloaded = page.waitForEvent("load");
  await page.getByRole("button", { name: "บันทึกเติมน้ำมัน" }).click();
  await reloaded;
  expect(await stillSamePage(page)).toBe(false);
  await expect(page.locator('input[name="amount"]')).toBeVisible();
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("cartag:stale-reload"))).toBeNull();
  await page.waitForTimeout(800);
  expect(loads).toBe(2); // ไม่วนรีโหลด
  await expect(page.getByText("Application error")).toHaveCount(0);
});

test("/f unknown action after already reloading once → Thai error with reload button, no loop", async ({ page }) => {
  await page.goto(FUEL);
  await page.locator('input[name="employeeCode"]').fill("E900");
  await fillFuel(page);
  await page.evaluate(() => sessionStorage.setItem("cartag:stale-reload", "1"));
  await markPage(page);
  await unknownActions(page, "**/f/**");
  await page.getByRole("button", { name: "บันทึกเติมน้ำมัน" }).click();
  await expect(scanError(page)).toBeVisible();
  await page.waitForTimeout(800);
  expect(await stillSamePage(page)).toBe(true);
  await expect(page.getByRole("button", { name: "โหลดใหม่" })).toBeVisible();
  await expect(page.getByText("Application error")).toHaveCount(0);
});

// ---------------------------------------------------------------- global-error (src/app/global-error.tsx)
// หน้าแอดมินไม่มี error.tsx ของตัวเอง — error ที่หลุดมาต้องเจอหน้า global-error ภาษาไทย และห้ามรีโหลดเอง
test("admin page error → global-error in Thai with a reload button, no auto reload, no Application error", async ({ page }) => {
  let loads = 0;
  page.on("load", () => loads++);
  await page.goto("/admin/login");
  await page.locator('input[type="password"]').fill("anything");
  await markPage(page);
  await unknownActions(page, "**/admin/**");
  await page.locator('form button[type="submit"], form button:not([type="button"])').first().click();
  const box = page.getByRole("alert").filter({ hasText: "ระบบขัดข้อง" });
  await expect(box).toBeVisible();
  await expect(box).toContainText("กรุณากดโหลดใหม่");
  await page.waitForTimeout(1500);
  expect(await stillSamePage(page)).toBe(true);
  expect(loads).toBe(1);
  await expect(page.getByText("Application error")).toHaveCount(0);

  // ปุ่มโหลดใหม่ใช้ได้ — กลับมาที่หน้า login ปกติ
  await page.unroute("**/admin/**");
  const reloaded = page.waitForEvent("load");
  await box.getByRole("button", { name: "โหลดใหม่" }).click();
  await reloaded;
  await expect(page.locator('input[type="password"]')).toBeVisible();
});
