import type { Metadata, Viewport } from "next";
import "./globals.css";
import { env } from "@/lib/env";
import { SiteHeader } from "@/components/SiteHeader";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#e8f1f8",
};

export const metadata: Metadata = {
  title: "Tao Toba Mobility — Rental Motor & Mobil Wisata Danau Toba",
  description:
    "Sewa motor matic dan MPV lepas kunci atau dengan sopir di kawasan Danau Toba (Parapat, Tomok, Tuktuk, Pangururan, Balige). Tarif transparan, cek ketersediaan langsung.",
  alternates: {
    canonical: env.appBaseUrl(),
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "AutoRental",
    name: "Tao Toba Mobility",
    url: env.appBaseUrl(),
    areaServed: "Danau Toba, Sumatera Utara",
    priceRange: "Rp100.000 - Rp650.000",
    telephone: `+${env.waAdminNumber()}`,
  };

  return (
    <html lang="id">
      <body>
        <div className="toba-backdrop" aria-hidden="true" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <SiteHeader />
        <main>{children}</main>
      </body>
    </html>
  );
}
