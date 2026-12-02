import type { Metadata, Viewport } from "next";
import { Sarabun } from "next/font/google";
import "./globals.css";
import ReadySignal from "@/components/ReadySignal";
import { OLD_BROWSER_SCRIPT } from "@/lib/oldBrowser";

const sarabun = Sarabun({
  subsets: ["thai", "latin"],
  weight: ["400", "500", "700"],
  variable: "--font-sarabun",
});

export const metadata: Metadata = {
  title: "บันทึกการใช้รถ",
  description: "ระบบบันทึกการเดินทางและการใช้รถด้วย QR Code",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="th">
      <head>
        {/* ตรวจ browser เก่า — ES5 รันก่อนโค้ดของ Next; ไม่ผ่านแสดง "มือถือเครื่องนี้ต้องอัปเดตก่อนใช้งาน" แทนจอขาว */}
        <script id="cartag-browser-check" dangerouslySetInnerHTML={{ __html: OLD_BROWSER_SCRIPT }} />
      </head>
      <body className={`${sarabun.variable} antialiased`}>
        {children}
        <ReadySignal />
      </body>
    </html>
  );
}
