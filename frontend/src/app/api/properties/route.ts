import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const backend = process.env.BACKEND_API_URL || "http://backend:14013";

  try {
    const incoming = new URL(request.url);
    const target = new URL("/api/v1/properties", backend);
    target.search = incoming.search;

    const response = await fetch(target, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(10000)
    });

    const body = await response.json();

    return NextResponse.json(body, { status: response.status });
  } catch {
    return NextResponse.json({
      success: false,
      error: {
        code: "PROPERTY_API_UNAVAILABLE",
        message: "The property service is temporarily unavailable."
      }
    }, { status: 503 });
  }
}
