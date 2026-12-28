import { NextResponse, type NextRequest } from "next/server";
import { errorResponse } from "@/server/api/errors";
import { runScheduled, scheduleAllowed } from "@/server/services/vip-work/messages";

/** Called by the daily schedule with its secret. Safe to call twice: each message is logged once. */
export async function POST(request: NextRequest) {
  if (!scheduleAllowed(request.headers.get("x-schedule-secret"))) return NextResponse.json({ error: { code: "forbidden", message: "Not allowed." } }, { status: 403 });
  try {
    return NextResponse.json(await runScheduled());
  } catch (error) {
    return errorResponse(error);
  }
}
