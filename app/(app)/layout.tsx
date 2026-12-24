import { Shell } from "@/components/Shell";
import { getBranding } from "@/lib/branding";

export const dynamic = "force-dynamic";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const branding = getBranding();
  return <Shell appName={branding.appName}>{children}</Shell>;
}
