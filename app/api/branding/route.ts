import { bootstrap } from "@/lib/bootstrap";
import { getBranding } from "@/lib/branding";

export async function GET() {
  try {
    await bootstrap();
    return Response.json(getBranding(), { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ appName: "Overwatch", assistantName: "Overwatch" }, { headers: { "cache-control": "no-store" } });
  }
}
