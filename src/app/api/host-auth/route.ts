import {
  hostAuthentication,
  hostAuthConfiguration,
} from "@/lib/host-auth-server";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export function GET() {
  return Response.json(hostAuthConfiguration(), {
    headers: { "Cache-Control": "no-store" },
  });
}
export function POST(request: Request) {
  return hostAuthentication(request);
}
