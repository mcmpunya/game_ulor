import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { verifySession, sessionCookieName } from "@/lib/session";

export async function GET(req: NextRequest) {
  const token = req.cookies.get(sessionCookieName)?.value;
  const session = verifySession(token);
  if (!session) {
    return NextResponse.json({ player: null });
  }
  const player = await db.player.findUnique({
    where: { id: session.pid },
    select: { id: true, name: true, picture: true, provider: true },
  });
  return NextResponse.json({ player });
}
