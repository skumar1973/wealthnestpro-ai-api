
import { NextResponse } from "next/server";

// export const runtime = "nodejs";

const MAX_MESSAGE_LENGTH = 1000;
const MAX_BODY_BYTES = 10_000;
const RATE_LIMIT = 10; // requests
const RATE_WINDOW_MS = 60_000; // 1 minute

// Best-effort in-memory rate limiter.
// Serverless instances may reset or have separate counters.
const rateLimits = new Map<string, { count: number; resetAt: number }>();

function getAllowedOrigins(): string[] {
  return (process.env.WEBSITE_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim().replace(/\/$/, ""))
    .filter(Boolean);
}

function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return false;
  return getAllowedOrigins().includes(origin.replace(/\/$/, ""));
}

function getClientIp(request: Request): string {
  // Forwarded IP headers can be spoofed depending on proxy configuration.
  // Use only for best-effort rate limiting, not authentication.
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown"
  );
}

function getCorsHeaders(origin: string | null) {
  const headers = new Headers();

  if (origin && isAllowedOrigin(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Vary", "Origin");
  }

  headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Content-Type");
  headers.set("Access-Control-Max-Age", "86400");

  return headers;
}

function jsonResponse(
  data: unknown,
  status = 200,
  origin: string | null = null
) {
  const headers = getCorsHeaders(origin);
  headers.set("Cache-Control", "no-store");

  return NextResponse.json(data, { status, headers });
}

function checkRateLimit(ip: string) {
  const now = Date.now();

    // Occasionally remove expired entries to keep memory usage bounded.
    if (rateLimits.size > 5000) {
    for (const [key, value] of rateLimits) {
        if (value.resetAt <= now) {
        rateLimits.delete(key);
        }
    }
    }

  const record = rateLimits.get(ip);

  if (!record || record.resetAt <= now) {
    rateLimits.set(ip, {
      count: 1,
      resetAt: now + RATE_WINDOW_MS,
    });

    return { allowed: true, remaining: RATE_LIMIT - 1 };
  }

  if (record.count >= RATE_LIMIT) {
    return {
      allowed: false,
      remaining: 0,
      resetAt: record.resetAt,
    };
  }

  record.count += 1;

  return {
    allowed: true,
    remaining: RATE_LIMIT - record.count,
  };
}

// Health check
export async function GET(request: Request) {
  const origin = request.headers.get("origin");

  if (origin && !isAllowedOrigin(origin)) {
    return jsonResponse({ error: "Origin not allowed." }, 403, origin);
  }

  return jsonResponse(
    {
      status: "ok",
      service: "website-ai-api",
      stage: "step-1.1",
    },
    200,
    origin
  );
}

// CORS preflight
export async function OPTIONS(request: Request) {
  const origin = request.headers.get("origin");

  if (!origin || !isAllowedOrigin(origin)) {
    return new Response(null, { status: 403 });
  }

  return new Response(null, {
    status: 204,
    headers: getCorsHeaders(origin),
  });
}


async function readJsonLimited(request: Request, maxBytes: number): Promise<unknown> {
  if (!request.body) {
    throw new Error("Empty request body");
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      total += value.byteLength;

      if (total > maxBytes) {
        await reader.cancel();
        throw new Error("BODY_TOO_LARGE");
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;

  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return JSON.parse(new TextDecoder().decode(bytes));
}

// Chat endpoint
export async function POST(request: Request) {
  const origin = request.headers.get("origin");

  // Require an allowed website origin for browser-based chat requests.
  if (!origin || !isAllowedOrigin(origin)) {
    return jsonResponse({ error: "Origin not allowed." }, 403, origin);
  }

  // Check Content-Type
  const contentType = request.headers.get("content-type") ?? "";

  if (!contentType.toLowerCase().includes("application/json")) {
    return jsonResponse(
      { error: "Content-Type must be application/json." },
      415,
      origin
    );
  }

  // Reject oversized requests based on Content-Length when supplied.
  const contentLength = Number(request.headers.get("content-length") ?? "0");

  if (contentLength > MAX_BODY_BYTES) {
    return jsonResponse({ error: "Request body too large." }, 413, origin);
  }

  // Rate limit
  const ip = getClientIp(request);
  const limit = checkRateLimit(ip);

  if (!limit.allowed) {
    return jsonResponse(
      { error: "Too many requests. Please wait and try again." },
      429,
      origin
    );
  }

  // Parse JSON
  let body: unknown;

    try {
    body = await readJsonLimited(request, MAX_BODY_BYTES);
    } catch (error) {
    if (error instanceof Error && error.message === "BODY_TOO_LARGE") {
        return jsonResponse({ error: "Request body too large." }, 413, origin);
    }

    return jsonResponse({ error: "Invalid JSON body." }, 400, origin);
    }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ error: "Invalid request format." }, 400, origin);
  }

  const message = (body as { message?: unknown }).message;

  if (typeof message !== "string" || !message.trim()) {
    return jsonResponse({ error: "Message is required." }, 400, origin);
  }

  const cleanMessage = message.trim();

  if (cleanMessage.length > MAX_MESSAGE_LENGTH) {
    return jsonResponse(
      { error: "Message exceeds 1000 characters." },
      413,
      origin
    );
  }

  // Temporary placeholder until Step 2 (AI integration).
  return jsonResponse(
    {
      answer: `Your message was validated successfully. AI integration is coming in Step 2.`,
      stage: "step-1.1",
    },
    200,
    origin
  );
}
