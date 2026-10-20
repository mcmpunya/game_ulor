import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { signSession, newExpiry, sessionCookieName } from "@/lib/session";

const GUEST_NAMES = [
  "Ninja", "Viper", "Ghost", "Blaze", "Frost", "Storm", "Shadow", "Turbo",
  "Comet", "Nova", "Rogue", "Falcon", "Titan", "Phantom", "Cobra", "Neon",
];

function randomGuestName(): string {
  const base = GUEST_NAMES[Math.floor(Math.random() * GUEST_NAMES.length)];
  const num = Math.floor(100 + Math.random() * 900);
  return `${base}${num}`;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    let name = typeof body?.name === "string" ? body.name.trim() : "";
    if (name) {
      name = name.slice(0, 20);
      if (!/^[\p{L}\p{N} _-]+$/u.test(name)) {
        return NextResponse.json(
          { error: "Name can only contain letters, numbers, spaces, _ and -" },
          { status: 400 }
        );
      }
    } else {
      name = randomGuestName();
    }

    const player = await db.player.create({
      data: {
        provider: "guest",
        name,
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
      provider: "guest",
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
    console.error("[auth/guest]", err);
    return NextResponse.json({ error: "Guest login failed" }, { status: 500 });
  }
}
