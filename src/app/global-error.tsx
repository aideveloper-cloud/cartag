"use client";

// ด่านสุดท้ายของทั้งแอป — error ที่ไม่มี error.tsx ใกล้กว่ารับไว้ (เช่นหน้าแอดมิน หรือ root layout พัง)
// แทนหน้า "Application error" ของ Next.js — ใช้แทน root layout จึงต้องมี <html> <body> และ import CSS เอง
// ห้ามรีโหลดเอง (กันวนลูป) — ให้ผู้ใช้กดปุ่มเอง; การรีโหลดเองครั้งเดียวสำหรับหน้าสแกนอยู่ใน src/components/ScanError.tsx
import "./globals.css";

export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  return (
    <html lang="th">
      <body className="antialiased">
        <title>เกิดข้อผิดพลาด · บันทึกการใช้รถ</title>
        <main className="mx-auto min-h-screen max-w-md p-4">
          <div role="alert" className="mt-10 rounded-xl bg-white p-5 text-center shadow-sm">
            <p className="text-lg font-bold text-red-700">ระบบขัดข้อง</p>
            <p className="mt-2 text-sm text-gray-700">กรุณากดโหลดใหม่ ถ้ายังไม่หายให้ติดต่อผู้ดูแลระบบ</p>
            {error.digest && <p className="mt-1 text-xs text-gray-500">รหัสอ้างอิง: {error.digest}</p>}
            <button
              type="button"
              onClick={() => location.reload()}
              className="mt-4 w-full rounded-lg bg-blue-600 py-3 text-lg font-bold text-white"
            >
              โหลดใหม่
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
