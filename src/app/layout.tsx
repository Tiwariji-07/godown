import type { Metadata, Viewport } from "next";
import { RegisterServiceWorker } from "@/components/register-sw";
import { getLang } from "@/server/lang";
import "./globals.css";

export const metadata: Metadata = {
  title: "Godown",
  description: "Orders, stock and money for the godown and the shops.",
  appleWebApp: { capable: true, title: "Godown", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192", apple: "/icons/icon-192" },
};

export const viewport: Viewport = { themeColor: "#1f3328", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang={await getLang()}>
      <body>
        {children}
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
