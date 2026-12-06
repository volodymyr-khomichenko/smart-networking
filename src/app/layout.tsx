import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/inter";
import "./globals.css";
import RegisterSW from "@/components/RegisterSW";

const SITE_URL = "https://smart-networking.khomichenko.com";
const TITLE = "Smart Networking — All Your Links. Ready to Share.";
const DESCRIPTION =
  "Keep your social profiles, contact details and favorite links in one place. Share anything instantly with a QR code.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: TITLE,
  description: DESCRIPTION,
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "32x32" },
      { url: "/icon-192.png", type: "image/png", sizes: "192x192" },
      { url: "/icon-512.png", type: "image/png", sizes: "512x512" },
    ],
    apple: "/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Smart Networking",
  },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: SITE_URL,
    siteName: "Smart Networking",
    type: "website",
    images: [{ url: "/icon-512.png", width: 512, height: 512, alt: "Smart Networking" }],
  },
  twitter: {
    card: "summary",
    title: TITLE,
    description: DESCRIPTION,
    images: ["/icon-512.png"],
  },
};

export const viewport: Viewport = {
  themeColor: "#eceef1",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <RegisterSW />
        {children}
        {/* Cookieless, privacy-friendly analytics (Vercel Web Analytics).
            No cookies, no personal identifiers — no consent banner needed. */}
        <Analytics />
      </body>
    </html>
  );
}
