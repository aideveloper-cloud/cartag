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
