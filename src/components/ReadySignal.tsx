"use client";

import { useEffect } from "react";

// บอกสคริปต์ตรวจ browser เก่า (src/lib/oldBrowser.ts) ว่าหน้าพร้อมใช้งานแล้ว — error หลังจากนี้ไม่แสดงข้อความ "ต้องอัปเดต"
// ปล่อยให้ error.tsx / global-error.tsx จัดการตามเดิม
export default function ReadySignal() {
  useEffect(() => {
    (window as Window & { __cartagReady?: boolean }).__cartagReady = true;
  }, []);
  return null;
}
