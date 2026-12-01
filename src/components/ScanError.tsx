"use client";

import { useEffect, useState } from "react";
import { STALE_RELOAD_KEY, isStaleBuildError } from "@/lib/stale";

// error boundary ของหน้าสแกน (/v และ /f — ไฟล์ error.tsx ของแต่ละหน้า re-export ตัวนี้)
// ถ้าเกิดจากหน้าเก่าหลัง deploy ให้รีโหลดเอง 1 ครั้ง (flag ใน sessionStorage กันวนลูป)
// กรณีอื่น (หรือรีโหลดไปแล้วยังพัง) แสดงข้อความ + digest + ปุ่มโหลดใหม่
export default function ScanError({ error }: { error: Error & { digest?: string } }) {
  const stale = isStaleBuildError(error);
  const [reloading, setReloading] = useState(false);

  useEffect(() => {
    if (!stale) return;
    try {
      if (sessionStorage.getItem(STALE_RELOAD_KEY)) return; // รีโหลดไปแล้วรอบหนึ่ง — ไม่รีโหลดซ้ำ
      sessionStorage.setItem(STALE_RELOAD_KEY, "1");
    } catch {
      return; // ใช้ sessionStorage ไม่ได้ (เช่นโหมดส่วนตัวบางเครื่อง) — ไม่รีโหลดเอง กันวนลูป
    }
    setReloading(true);
    location.reload();
  }, [stale]);

  return (
    <main className="mx-auto min-h-screen max-w-md p-4">
      <div role="alert" className="rounded-xl bg-white p-5 text-center shadow-sm">
        {reloading ? (
          <p className="text-lg">กำลังโหลดหน้าใหม่…</p>
        ) : (
          <>
            <p className="text-lg font-bold text-red-700">เกิดข้อผิดพลาด</p>
            <p className="mt-2 break-words text-sm text-gray-700">{error.message || "ไม่ทราบสาเหตุ"}</p>
            {error.digest && <p className="mt-1 text-xs text-gray-500">รหัสอ้างอิง: {error.digest}</p>}
            <button
              type="button"
              onClick={() => location.reload()}
              className="mt-4 w-full rounded-lg bg-blue-600 py-3 text-lg font-bold text-white"
            >
              โหลดใหม่
            </button>
          </>
        )}
      </div>
    </main>
  );
}
