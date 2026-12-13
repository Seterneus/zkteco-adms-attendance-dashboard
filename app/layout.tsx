import type { Metadata } from "next";
import "@fontsource-variable/readex-pro";
import "./globals.css";

export const metadata: Metadata = {
  icons: { icon: "/zigtech-mark.svg" },
  title: "ZIGTech | نظام إدارة الحضور والانصراف",
  description: "منصة ZIGTech لإدارة الشركات والفروع والموظفين والحضور والانصراف.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ar" dir="rtl"><body>{children}</body></html>;
}
