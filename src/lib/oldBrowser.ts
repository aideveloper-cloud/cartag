// ตรวจ browser เก่าเกินไป — inline script ใน <head> ของ root layout (src/app/layout.tsx) รันก่อนโค้ดของ Next
// ต้องเป็น ES5 ล้วน (ไม่มี const/let, arrow, template literal, Promise, fetch) เพราะต้องรันได้บน browser ที่เก่าที่สุด
// — test/old-browser.test.mjs parse ด้วย acorn ecmaVersion 5
// เก็บเป็นข้อความ (String.raw) เพื่อให้ส่งลงหน้าเว็บตามที่เขียนทุกตัวอักษร (ไม่ผ่านการ compile) — ห้ามมี backtick หรือ ${ ในสคริปต์
//
// 1) feature detection — เช็กเฉพาะสิ่งที่ JS ของหน้า (หลัง build) ใช้จริงและไม่มี polyfill (ดู CHANGELOG 2026-12-01 browser เก่า)
//    syntax: ES2015, async/await (Chrome 55), object rest/spread (Chrome 60) — ตรวจด้วย new Function (ไม่มี CSP บล็อก eval)
//    API:    AbortController (Chrome 66 — Next router สร้างตอนโหลด), globalThis (Chrome 71), ReadableStream, TextEncoder/Decoder,
//            fetch, Promise, Symbol.iterator, Map/Set/WeakMap, Proxy/Reflect, URL/URLSearchParams, Object.assign/entries, Array.from/includes
//    ไม่เช็กของที่ Next ใส่ polyfill ให้แล้ว (Array.prototype.at, Object.hasOwn, Object.fromEntries, Promise.finally, ...)
//    ไม่ดู userAgent
// 2) ตาข่ายรองรับ — error ฝั่ง browser จากไฟล์ /_next/ ของเว็บนี้ ก่อนหน้าพร้อม (window.__cartagReady จาก ReadySignal)
//    นับเฉพาะ SyntaxError / ReferenceError / TypeError (แบบที่ browser เก่าโยน) — error อื่นและ error หลังหน้าพร้อม
//    ปล่อยให้ error.tsx / global-error.tsx จัดการ; ไม่นับ error จาก extension หรือสคริปต์ภายนอก (ไฟล์ไม่ได้อยู่ใต้ /_next/)
// ไม่ผ่าน → overlay เต็มจอ "มือถือเครื่องนี้ต้องอัปเดตก่อนใช้งาน" + ปุ่มลองอีกครั้ง (ไม่รีโหลดเอง)

export const OLD_BROWSER_SCRIPT = String.raw`(function () {
  var w = window, d = document;
  if (w.__cartagCheck) return;
  w.__cartagCheck = 1;
  var shown = false;

  function syntaxOk(src) {
    try { new Function(src); return true; } catch (e) { return false; }
  }

  function missing() {
    var m = [], bt = String.fromCharCode(96);
    if (!syntaxOk("let a = 1; const b = () => a; class C {} var t = " + bt + "x" + bt + "; var [x, y] = [1, 2]; for (var k of []) {}")) m.push("ES2015");
    if (!syntaxOk("return async function () { await 0; };")) m.push("async/await");
    if (!syntaxOk("var o = { ...{ a: 1 } }; var { a, ...r } = o;")) m.push("object spread");
    if (typeof Promise !== "function") m.push("Promise");
    if (typeof fetch !== "function") m.push("fetch");
    if (typeof Symbol !== "function" || !Symbol.iterator) m.push("Symbol");
    if (typeof Map !== "function" || typeof Set !== "function" || typeof WeakMap !== "function") m.push("Map/Set");
    if (typeof Proxy !== "function" || typeof Reflect !== "object") m.push("Proxy/Reflect");
    if (typeof AbortController !== "function") m.push("AbortController");
    if (typeof globalThis !== "object") m.push("globalThis");
    if (typeof TextEncoder !== "function" || typeof TextDecoder !== "function") m.push("TextEncoder");
    try { new ReadableStream({}); } catch (e) { m.push("ReadableStream"); }
    if (typeof URL !== "function" || typeof URLSearchParams !== "function") m.push("URL");
    if (typeof Object.assign !== "function" || typeof Object.entries !== "function") m.push("Object.entries");
    if (typeof Array.from !== "function" || !Array.prototype.includes) m.push("Array.from/includes");
    return m;
  }

  function el(tag, style, text) {
    var e = d.createElement(tag);
    e.setAttribute("style", style);
    if (text) e.appendChild(d.createTextNode(text));
    return e;
  }

  function show(reason) {
    if (shown) return;
    shown = true;
    w.__cartagOldBrowser = reason;
    var box = el("div", "position:fixed;top:0;left:0;right:0;bottom:0;z-index:2147483647;overflow:auto;background:#fff;color:#111;" +
      "font-family:sans-serif;font-size:17px;line-height:1.6;padding:24px 20px;box-sizing:border-box;-webkit-text-size-adjust:100%");
    box.id = "cartag-old-browser";
    box.setAttribute("role", "alert");
    var inner = el("div", "max-width:480px;margin:0 auto");
    inner.appendChild(el("h1", "font-size:22px;line-height:1.4;margin:0 0 16px;color:#b91c1c", "มือถือเครื่องนี้ต้องอัปเดตก่อนใช้งาน"));
    var ol = el("ol", "margin:0 0 20px;padding-left:24px;list-style:decimal outside");
    ol.appendChild(el("li", "margin-bottom:10px", "เปิด Play Store แล้วอัปเดต “Chrome” และ “Android System WebView”"));
    ol.appendChild(el("li", "margin-bottom:10px", "ถ้าเปิดลิงก์จาก LINE ให้กดเมนู “เปิดใน Chrome” แทน"));
    ol.appendChild(el("li", "margin-bottom:10px", "iPhone: อัปเดต iOS ใน การตั้งค่า > ทั่วไป > รายการอัปเดตซอฟต์แวร์"));
    inner.appendChild(ol);
    var btn = el("button", "display:block;width:100%;padding:14px;font-size:18px;font-weight:bold;color:#fff;background:#2563eb;" +
      "border:0;border-radius:10px", "ลองอีกครั้ง");
    btn.setAttribute("type", "button");
    btn.onclick = function () { location.reload(); };
    inner.appendChild(btn);
    var ua = String(navigator.userAgent || "").replace(/\s+/g, " ");
    if (ua.length > 160) ua = ua.slice(0, 160) + "…";
    inner.appendChild(el("p", "margin:20px 0 0;font-size:11px;line-height:1.4;color:#6b7280;word-break:break-all", ua + " | " + reason));
    box.appendChild(inner);
    // React อาจเขียนทับ body ตอนพัง — คอยใส่ overlay กลับ (body อาจยังไม่มีตอนสคริปต์นี้รันใน <head>)
    function attach() {
      var parent = d.body || d.documentElement;
      if (box.parentNode !== parent) parent.appendChild(box);
    }
    attach();
    w.setInterval(attach, 500);
  }

  var m = missing();
  if (m.length) { show("missing: " + m.join(", ")); return; }

  var prefix = location.protocol + "//" + location.host + "/_next/";
  function fromNext(file) { return typeof file === "string" && file.indexOf(prefix) === 0; }
  function oldBrowserError(err, message) {
    var name = err && err.name;
    if (name) return name === "SyntaxError" || name === "ReferenceError" || name === "TypeError";
    return /SyntaxError|ReferenceError|TypeError|Unexpected token|is not defined|is not a function/.test(String(message || ""));
  }

  w.addEventListener("error", function (e) {
    if (w.__cartagReady || shown || !e || !fromNext(e.filename)) return;
    if (oldBrowserError(e.error, e.message)) show("error: " + String(e.message || "").slice(0, 120));
  });
  w.addEventListener("unhandledrejection", function (e) {
    var r = e && e.reason;
    if (w.__cartagReady || shown || !r || typeof r.stack !== "string" || r.stack.indexOf(prefix) < 0) return;
    if (oldBrowserError(r, r.message)) show("error: " + String(r.message || "").slice(0, 120));
  });
})();`;
