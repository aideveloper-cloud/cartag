// unit test ของ logic กันหน้าเก่าค้าง — รันด้วย `npm test` (node --test, Node ≥ 22.6 อ่าน .ts ได้เอง)
import { test } from "node:test";
import assert from "node:assert/strict";
import { staleAction } from "../src/lib/stale.ts";

test("same version → none (e.g. back from the camera)", () => {
  assert.equal(staleAction("20261118010203", "20261118010203", false), "none");
  assert.equal(staleAction("20261118010203", "20261118010203", true), "none");
  assert.equal(staleAction("20261118010203", "20261118010203\n", false), "none"); // ช่องว่าง/ขึ้นบรรทัดท้ายไม่นับ
});

test("new version + empty form → reload", () => {
  assert.equal(staleAction("old", "new", false), "reload");
});

test("new version + form already filled → banner, never reload", () => {
  assert.equal(staleAction("old", "new", true), "banner");
});

test("server version unknown (fetch failed / offline) → none", () => {
  assert.equal(staleAction("old", null, false), "none");
  assert.equal(staleAction("old", null, true), "none");
  assert.equal(staleAction("old", "", false), "none");
  assert.equal(staleAction("old", "   ", false), "none");
});

test("page has no version baked in → none (cannot compare)", () => {
  assert.equal(staleAction("", "new", false), "none");
});
