import type { Metadata, Viewport } from "next";
import { Jost, Spectral } from "next/font/google";
import { person } from "@/content/resume";
import "./globals.css";

// next/font downloads these at build time and serves them from our own origin
const display = Jost({ subsets: ["latin"], variable: "--font-display", display: "swap" });
const text = Spectral({ subsets: ["latin"], weight: ["400", "500"], style: ["normal", "italic"], variable: "--font-text", display: "swap" });

export const metadata: Metadata = {
  title: `${person.name}, ${person.title}`,
  description: person.summary,
  openGraph: { title: person.name, description: person.summary, type: "website" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#07090b" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable}`}>
      <body>{children}</body>
    </html>
  );
}
