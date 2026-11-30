import type { Metadata, Viewport } from "next";
import "@fontsource-variable/manrope";
import "@fontsource-variable/source-sans-3";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource/mukta/400.css";
import "@fontsource/mukta/700.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Visitor Management · Mediversal Healthcare", template: "%s · Mediversal" },
  description: "Visitor registration and entry for Mediversal Healthcare.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#0B3474",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
