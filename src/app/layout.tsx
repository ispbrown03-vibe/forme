import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DRESSVO/ — Dressed by Logic",
  description:
    "DRESSVO — Independent-label clothing discovery. Swipe right on what you love, left on what you don't.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <svg className="grain-svg" aria-hidden="true">
          <filter id="dressvo-grain">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.82"
              numOctaves="3"
              stitchTiles="stitch"
            />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width="100%" height="100%" filter="url(#dressvo-grain)" />
        </svg>
        {children}
      </body>
    </html>
  );
}
