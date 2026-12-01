"use client";

import { useEffect, useRef, useState } from "react";
import { STALE_RELOAD_KEY, staleAction } from "@/lib/stale";

// เลขเวอร์ชันที่ฝังตอน build (next.config env) — หน้าเก่าที่ค้างอยู่ในมือถือถือเลขเก่าไว้
const PAGE_VERSION = process.env.APP_VERSION ?? "";

// เลขเวอร์ชันของ server ตอนนี้ — fetch ไม่สำเร็จหรือได้อย่างอื่นที่ไม่ใช่ข้อความจาก /version → null (ไม่ทำอะไร)
async function serverVersion(): Promise<string | null> {
  try {
    const res = await fetch("/version", { cache: "no-store" });
    if (!res.ok || !res.headers.get("content-type")?.startsWith("text/plain")) return null;
    return await res.text();
  } catch {
    return null;
  }
}

// กลับมาที่หน้า (visibilitychange → visible หรือ pageshow จาก bfcache) แล้วเช็กว่ามี deploy ใหม่ไหม
// ไม่ตั้งเวลา และไม่รีโหลดถ้าเวอร์ชันตรงกัน — การเปิดกล้องถ่ายรูปทำให้หน้า hidden ชั่วคราวเป็นปกติ
export default function VersionGuard() {
  const [banner, setBanner] = useState(false);
  const typed = useRef(false); // ผู้ใช้พิมพ์/เลือกในฟอร์มเอง (event จริงจากผู้ใช้เท่านั้น — ค่าที่โค้ดเติมให้ไม่นับ)
  const checking = useRef(false);

  useEffect(() => {
    // หน้าโหลดสำเร็จแล้ว — ล้าง flag ของ error boundary (รอบหน้าถ้าเจอหน้าเก่าอีกจะรีโหลดเองได้อีก 1 ครั้ง)
    try {
      sessionStorage.removeItem(STALE_RELOAD_KEY);
    } catch {}

    const onInput = (e: Event) => {
      if (e.isTrusted && e.target instanceof Element && e.target.closest("form")) typed.current = true;
    };
    const formDirty = () =>
      typed.current ||
      Array.from(document.querySelectorAll<HTMLInputElement>('form input[type="file"]')).some((i) => (i.files?.length ?? 0) > 0);

    const check = async () => {
      if (checking.current) return;
      checking.current = true;
      try {
        const action = staleAction(PAGE_VERSION, await serverVersion(), formDirty());
        if (action === "reload") location.reload();
        else if (action === "banner") setBanner(true);
      } finally {
        checking.current = false;
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) void check();
    };

    document.addEventListener("input", onInput, true);
    document.addEventListener("change", onInput, true);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("change", onInput, true);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);

  if (!banner) return null;
  return (
    <div role="alert" className="sticky top-0 z-50 mb-3 flex items-center gap-3 rounded-lg bg-amber-100 p-3 text-amber-900 shadow">
      <p className="flex-1 text-sm">
        มีเวอร์ชันใหม่ กดโหลดใหม่
        <span className="block text-xs text-amber-800">ข้อมูลที่กรอกไว้ในหน้านี้จะหายไป</span>
      </p>
      <button type="button" onClick={() => location.reload()} className="rounded-lg bg-amber-600 px-4 py-2 font-bold text-white">
        โหลดใหม่
      </button>
    </div>
  );
}
