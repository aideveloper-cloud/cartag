// สคริปต์ตรวจ browser เก่า (src/lib/oldBrowser.ts) ต้องเป็น ES5 จริง และตัดสินถูกทั้ง browser ใหม่/เก่า
// acorn มากับ eslint อยู่แล้ว (ไม่ได้ติดตั้งเพิ่ม)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import * as acorn from "acorn";
import { OLD_BROWSER_SCRIPT } from "../src/lib/oldBrowser.ts";

test("check script parses as ES5", () => {
  assert.doesNotThrow(() => acorn.parse(OLD_BROWSER_SCRIPT, { ecmaVersion: 5, sourceType: "script" }));
});

test("ES5 parser really rejects newer syntax (sanity)", () => {
  for (const src of ["const a = 1;", "let a;", "var f = () => 1;", "var t = `x`;", "a?.b;", "a ?? b;"]) {
    assert.throws(() => acorn.parse(src, { ecmaVersion: 5 }), src);
  }
});

test("script is safe to inline in a <script> tag", () => {
  assert.ok(!/<\/script/i.test(OLD_BROWSER_SCRIPT));
});

// รันสคริปต์ใน sandbox ที่มี DOM ปลอมแบบเล็กที่สุด — คืน { window, overlay, listeners }
function run(globals = {}) {
  const appended = [];
  const listeners = {};
  const node = () => ({ style: "", attrs: {}, children: [], setAttribute(k, v) { this.attrs[k] = v; }, appendChild(c) { this.children.push(c); c.parentNode = this; return c; } });
  const body = node();
  body.appendChild = (c) => { appended.push(c); c.parentNode = body; return c; };
  const document = { body, documentElement: body, createElement: () => node(), createTextNode: (t) => ({ text: t }) };
  const window = {
    document, setInterval() {}, addEventListener(type, fn) { listeners[type] = fn; },
    ...globals,
  };
  const ctx = vm.createContext({
    window, document, location: { protocol: "http:", host: "cartag.test", reload() {} },
    navigator: { userAgent: "TestAgent/1.0" }, String, Array, Object, RegExp, Function,
    Promise, fetch: () => {}, Symbol, Map, Set, WeakMap, Proxy, Reflect, AbortController, TextEncoder, TextDecoder,
    ReadableStream, URL, URLSearchParams, ...globals,
  });
  vm.runInContext(OLD_BROWSER_SCRIPT, ctx);
  return { window, listeners, get overlay() { return appended[0]; } };
}
const text = (n) => (n.text ?? "") + (n.children ?? []).map(text).join("");

test("modern browser → no overlay, error listeners installed", () => {
  const r = run();
  assert.equal(r.overlay, undefined);
  assert.equal(typeof r.listeners.error, "function");
  assert.equal(typeof r.listeners.unhandledrejection, "function");
});

test("missing AbortController (Chrome < 66) → overlay with the Thai instructions", () => {
  const r = run({ AbortController: undefined });
  assert.ok(r.overlay);
  const t = text(r.overlay);
  assert.match(t, /มือถือเครื่องนี้ต้องอัปเดตก่อนใช้งาน/);
  assert.match(t, /Android System WebView/);
  assert.match(t, /เปิดใน Chrome/);
  assert.match(t, /รายการอัปเดตซอฟต์แวร์/);
  assert.match(t, /ลองอีกครั้ง/);
  assert.match(t, /TestAgent\/1\.0/);
  assert.match(t, /AbortController/);
});

test("missing ReadableStream → overlay", () => {
  assert.ok(run({ ReadableStream: undefined }).overlay);
});

const nextFile = "http://cartag.test/_next/static/chunks/main-app.js";
const typeError = Object.assign(new Error("e.at is not a function"), { name: "TypeError" });

test("TypeError from /_next/ before the page is ready → overlay", () => {
  const r = run();
  r.listeners.error({ filename: nextFile, message: typeError.message, error: typeError });
  assert.ok(r.overlay);
});

test("same error after the page is ready → no overlay", () => {
  const r = run();
  r.window.__cartagReady = true;
  r.listeners.error({ filename: nextFile, message: typeError.message, error: typeError });
  assert.equal(r.overlay, undefined);
});

test("errors from extensions / outside scripts / non-browser error types → no overlay", () => {
  const r = run();
  r.listeners.error({ filename: "chrome-extension://abc/content.js", message: "x is not a function", error: typeError });
  r.listeners.error({ filename: "http://cartag.test/cdn-cgi/beacon.min.js", message: "x", error: typeError });
  r.listeners.error({ filename: "https://static.cloudflareinsights.com/beacon.min.js", message: "x", error: typeError });
  r.listeners.error({ filename: nextFile, message: "Minified React error #418", error: new Error("Minified React error #418") });
  assert.equal(r.overlay, undefined);
});

test("unhandled rejection with a /_next/ stack before ready → overlay", () => {
  const r = run();
  r.listeners.unhandledrejection({ reason: Object.assign(new TypeError("globalThis is not defined"), { stack: "TypeError: x\n    at " + nextFile + ":1:2" }) });
  assert.ok(r.overlay);
});
