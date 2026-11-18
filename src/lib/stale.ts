// กันหน้าสแกนเก่าค้างหลัง deploy — logic ล้วน (ไม่มี DOM) เพื่อให้ unit test ได้ (test/stale.test.mjs)

export type StaleAction = "none" | "reload" | "banner";

// ตัดสินใจเมื่อผู้ใช้กลับมาที่หน้า
//   pageVersion   เลขเวอร์ชันที่ฝังอยู่ในหน้า (ตอนโหลดหน้า)
//   serverVersion เลขจาก /version (null = fetch ไม่สำเร็จ เช่นเน็ตหลุด)
//   formDirty     ผู้ใช้กรอก/เลือกรูปในฟอร์มไปแล้ว
// - เวอร์ชันตรงกัน หรือไม่รู้เวอร์ชัน server → ไม่ทำอะไร (กลับจากกล้องก็ตรงนี้ — ไม่รีโหลดทุกครั้งที่กลับมา)
// - ไม่ตรง + ฟอร์มว่าง → รีโหลด
// - ไม่ตรง + กรอกแล้ว → แสดงแถบให้ผู้ใช้กดโหลดใหม่เอง (ห้ามทิ้งข้อมูลที่กรอก)
export function staleAction(pageVersion: string, serverVersion: string | null, formDirty: boolean): StaleAction {
  const server = serverVersion?.trim();
  if (!pageVersion || !server || server === pageVersion) return "none";
  return formDirty ? "banner" : "reload";
}

// flag ใน sessionStorage: error boundary รีโหลดเองไปแล้ว 1 ครั้ง (กันวนลูป) — ลบเมื่อหน้าโหลดสำเร็จ (VersionGuard)
export const STALE_RELOAD_KEY = "cartag:stale-reload";

// error ที่เกิดจากหน้าเก่าหลัง deploy (รีโหลดแล้วหาย)
// - ChunkLoadError / "Loading chunk ..." — ไฟล์ JS ชุดเก่าถูกลบไปแล้ว
// - Server Action ของ build เก่า: Next 15.5 ฝั่ง client โยน UnrecognizedActionError
//   ข้อความ 'Server Action "…" was not found on the server' (ข้อความ "Failed to find Server Action" อยู่ใน log ฝั่ง server)
export function isStaleBuildError(error: { name?: string; message?: string } | null | undefined) {
  if (!error) return false;
  if (error.name === "ChunkLoadError" || error.name === "UnrecognizedActionError") return true;
  return /Loading (CSS )?chunk|Failed to find Server Action|Server Action .* was not found on the server/i.test(error.message ?? "");
}
