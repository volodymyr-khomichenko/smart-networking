import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import "@fontsource-variable/roboto";
import "./globals.css";
import RegisterSW from "@/components/RegisterSW";
import { PRODUCT_NAME, SEO_DESCRIPTION, SEO_TITLE, SITE_URL, TAGLINE } from "@/lib/site";

const socialImage = { url: "/og.png", width: 1200, height: 630, alt: `${PRODUCT_NAME}. ${TAGLINE}` };

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: PRODUCT_NAME,
  title: SEO_TITLE,
  description: SEO_DESCRIPTION,
  alternates: { canonical: SITE_URL },
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "16x16 32x32 48x48", type: "image/x-icon" },
      { url: "/icon-192.png", type: "image/png", sizes: "192x192" },
      { url: "/icon-512.png", type: "image/png", sizes: "512x512" },
    ],
    apple: { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: PRODUCT_NAME,
  },
  openGraph: {
    title: SEO_TITLE,
    description: SEO_DESCRIPTION,
    url: SITE_URL,
    siteName: PRODUCT_NAME,
    type: "website",
    images: [socialImage],
  },
  twitter: {
    card: "summary_large_image",
    title: SEO_TITLE,
    description: SEO_DESCRIPTION,
    images: [socialImage],
  },
};

export const viewport: Viewport = {
  themeColor: "#f4f6fa",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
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
