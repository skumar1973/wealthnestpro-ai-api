import { NextResponse } from "next/server";

const MAX_MESSAGE_LENGTH = 1000;

export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "website-ai-api",
    stage: "step-1",
    message: "Chat API is running.",
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const message =
      typeof body?.message === "string" ? body.message.trim() : "";

    if (!message) {
      return NextResponse.json(
        { error: "Please provide a message." },
        { status: 400 }
      );
    }

    if (message.length > MAX_MESSAGE_LENGTH) {
      return NextResponse.json(
        { error: "Message exceeds 1000 characters." },
        { status: 413 }
      );
    }

    return NextResponse.json({
      answer: `Received: "${message}". AI integration will be added in Step 2.`,
      stage: "step-1",
    });
  } catch {
    return NextResponse.json(
      { error: "Invalid request body." },
      { status: 400 }
    );
  }
}

export async function OPTIONS() {
  return new Response(null, { status: 204 });
}