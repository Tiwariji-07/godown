import type { Metadata, Viewport } from "next";
import { Mukta } from "next/font/google";
import { RegisterServiceWorker } from "@/components/register-sw";
import { getLang } from "@/server/lang";
import "./globals.css";

export const metadata: Metadata = {
  title: "Godown",
  description: "Orders, stock and money for the godown and the shops.",
  appleWebApp: { capable: true, title: "Godown", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192", apple: "/icons/icon-192" },
};

// One font for Hindi and English, so both have the same size and weight.
const mukta = Mukta({ subsets: ["latin", "devanagari"], weight: ["400", "700", "800"], variable: "--font-app", display: "swap", preload: false });

export const viewport: Viewport = { themeColor: "#1f3328", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang={await getLang()} className={mukta.variable}>
      <body>
        {children}
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
