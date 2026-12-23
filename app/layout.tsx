import type { ReactNode } from "react";
import "./globals.css";

export const metadata = {
  title: "ScopeSEO",
  description: "On-page SEO audits: paste a URL, get a scored, shareable report.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
