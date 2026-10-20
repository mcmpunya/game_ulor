import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  verifyGoogleCredential,
  signSession,
  newExpiry,
  sessionCookieName,
} from "@/lib/session";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const credential = body?.credential;
    if (typeof credential !== "string" || credential.length < 20) {
      return NextResponse.json(
        { error: "Missing Google credential" },
        { status: 400 }
      );
    }

    const info = await verifyGoogleCredential(credential);
    if (!info) {
      return NextResponse.json(
        { error: "Invalid Google credential" },
        { status: 401 }
      );
    }

    const player = await db.player.upsert({
      where: { googleSub: info.sub },
      update: {
        name: info.name || "Player",
        picture: info.picture || null,
        email: info.email || null,
      },
      create: {
        provider: "google",
        googleSub: info.sub,
        name: info.name || "Player",
        picture: info.picture || null,
        email: info.email || null,
      },
    });

    const res = NextResponse.json({
      player: {
        id: player.id,
        name: player.name,
        picture: player.picture,
        provider: player.provider,
      },
    });
    res.cookies.set(sessionCookieName, signSession({
      pid: player.id,
      provider: "google",
      name: player.name,
      exp: newExpiry(),
    }), {
      httpOnly: true,
      sameSite: "lax",
      secure: true,
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
    return res;
  } catch (err) {
    console.error("[auth/google]", err);
    return NextResponse.json({ error: "Login failed" }, { status: 500 });
  }
}
