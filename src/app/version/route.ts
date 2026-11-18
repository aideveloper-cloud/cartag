// เลขเวอร์ชันของ build ที่ server รันอยู่ — ข้อความล้วน ไม่มีข้อมูลอื่น
// อยู่นอก /api และ /admin จึงไม่ผ่าน middleware (หน้าสแกนของคนขับไม่ได้ล็อกอิน)
export const dynamic = "force-dynamic";

export function GET() {
  return new Response(process.env.APP_VERSION ?? "", {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
