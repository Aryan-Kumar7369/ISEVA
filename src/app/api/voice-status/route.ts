import { NextResponse } from "next/server";
import { getVoiceServiceStatus } from "@/lib/sarvam";

export async function GET() {
  return NextResponse.json(getVoiceServiceStatus(), {
    headers: { "Cache-Control": "no-store" },
  });
}