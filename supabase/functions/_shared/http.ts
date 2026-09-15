const configuredOrigins = (Deno.env.get("ALLOWED_ORIGINS") || "https://pathfinder-ai-learning.pages.dev")
  .split(",")
  .map((origin) => origin.trim().replace(/\/$/, ""))
  .filter(Boolean);

export function corsHeaders(request: Request) {
  const origin = request.headers.get("origin") || "";
  const allowedOrigin = configuredOrigins.length === 0 || configuredOrigins.includes(origin)
    ? origin || "*"
    : "";
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

export function assertAllowedOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && configuredOrigins.length > 0 && !configuredOrigins.includes(origin)) {
    throw new HttpError(403, "Origin is not allowed.");
  }
}

export function jsonResponse(request: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(request),
      "Content-Type": "application/json",
    },
  });
}

export class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
