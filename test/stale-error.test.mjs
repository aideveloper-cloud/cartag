// unit test: error แบบไหนถือว่าเป็นหน้าเก่าหลัง deploy (error boundary รีโหลดเอง 1 ครั้ง)
import { test } from "node:test";
import assert from "node:assert/strict";
import { isStaleBuildError } from "../src/lib/stale.ts";

const err = (name, message) => Object.assign(new Error(message), { name });

test("chunk errors from an old build", () => {
  assert.equal(isStaleBuildError(err("ChunkLoadError", "Loading chunk 123 failed.")), true);
  assert.equal(isStaleBuildError(err("Error", "Loading chunk app/v/page failed (error: /_next/x.js)")), true);
  assert.equal(isStaleBuildError(err("Error", "Loading CSS chunk 7 failed.")), true);
});

test("server action of an old build", () => {
  // ข้อความจริงของ Next 15.5 ฝั่ง client
  assert.equal(
    isStaleBuildError(err("UnrecognizedActionError", 'Server Action "7f3a" was not found on the server. \nRead more: https://nextjs.org/docs/messages/failed-to-find-server-action')),
    true,
  );
  // ข้อความตามโจทย์ / ฝั่ง server
  assert.equal(isStaleBuildError(err("Error", "Failed to find Server Action. This request might be from an older or newer deployment.")), true);
});

test("ordinary errors are not stale-build errors", () => {
  assert.equal(isStaleBuildError(err("Error", "ไม่พบรถคันนี้")), false);
  assert.equal(isStaleBuildError(err("TypeError", "Cannot read properties of undefined")), false);
  assert.equal(isStaleBuildError(err("Error", "")), false);
  assert.equal(isStaleBuildError(null), false);
  assert.equal(isStaleBuildError(undefined), false);
});
