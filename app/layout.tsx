import type { Metadata } from "next";
import { getBranding } from "@/lib/branding";
import "./globals.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  try {
    const branding = getBranding();
    return { title: branding.appName, description: `${branding.appName} ops dashboard` };
  } catch {
    return { title: "Overwatch", description: "Overwatch ops dashboard" };
  }
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
