import type { NextConfig } from "next";

// เลขเวอร์ชันของ build นี้ — `env` ถูกแทนค่าลงโค้ดตอน build ทั้งฝั่ง client และ server จึงเป็นค่าเดียวกัน
// หน้าสแกน (/v) เทียบกับ /version เพื่อรู้ว่ามี deploy ใหม่หลังเปิดหน้าค้างไว้ (ดู src/lib/stale.ts)
// ใส่ APP_VERSION เองได้ (เช่นในเทส) ไม่งั้นใช้เวลาที่ build
// Next อ่านไฟล์นี้หลายรอบระหว่าง build (worker แยก process) — เก็บค่าที่สร้างครั้งแรกไว้ใน process.env
// เพื่อให้ worker ที่ถูกสร้างทีหลังได้เลขเดียวกัน ไม่งั้นฝั่ง client กับ server ได้เลขต่างกันแล้วหน้ารีโหลดตลอด
const APP_VERSION = (process.env.APP_VERSION ||= new Date().toISOString().replace(/\D/g, "").slice(0, 14));

const nextConfig: NextConfig = {
  env: { APP_VERSION },
  serverExternalPackages: ["exceljs"],
  experimental: {
    // รูปถูกย่อฝั่งมือถือก่อนส่งแล้ว แต่เผื่อไว้สำหรับรูปที่ย่อไม่ได้
    serverActions: { bodySizeLimit: "10mb" },
  },
};

export default nextConfig;
