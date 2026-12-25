import { NextResponse } from "next/server";
import { getVoiceServiceStatus } from "@/lib/sarvam";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(getVoiceServiceStatus());
}