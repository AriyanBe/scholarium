import { NextRequest } from "next/server";
// This bridge forwards only to the configured backend, never a user-supplied URL.
async function forward(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path } = await params;
  if (path[0] !== "v1" || path.some((p) => !/^[a-zA-Z0-9_-]+$/.test(p)))
    return Response.json({ error: "Unknown endpoint" }, { status: 404 });
  const base = process.env.RESEARCH_API_URL;
  if (!base)
    return Response.json(
      { error: "The research API is not configured for this deployment." },
      { status: 503 },
    );
  const url = new URL("/" + path.join("/"), base);
  url.search = request.nextUrl.search;
  if (!["http:", "https:"].includes(url.protocol))
    return Response.json(
      { error: "Invalid upstream configuration" },
      { status: 503 },
    );
  const body = ["GET", "HEAD"].includes(request.method)
    ? undefined
    : await request.text();
  if (body && Buffer.byteLength(body) > 256000)
    return Response.json({ error: "Request too large" }, { status: 413 });
  try {
    const response = await fetch(url, {
      method: request.method,
      headers: {
        "Content-Type": "application/json",
        ...(request.headers.get("authorization")
          ? { Authorization: request.headers.get("authorization")! }
          : {}),
      },
      body,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(90000),
    });
    return new Response(response.body, {
      status: response.status,
      headers: {
        "Content-Type":
          response.headers.get("content-type") ?? "application/json",
        "Cache-Control": "no-store",
        ...(response.headers.get("retry-after")
          ? { "Retry-After": response.headers.get("retry-after")! }
          : {}),
      },
    });
  } catch {
    return Response.json(
      { error: "Research service is unavailable. Please retry." },
      { status: 503 },
    );
  }
}
export { forward as GET, forward as POST, forward as DELETE };
