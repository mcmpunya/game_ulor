import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { verifySession, sessionCookieName } from "@/lib/session";

// Simple in-memory rate limiting: min interval between submissions per player
const SUBMIT_INTERVAL_MS = 5000;
const lastSubmit = new Map<string, number>();

// Sanity cap — a legit run of this game cannot reach this
const MAX_PLAUSIBLE_SCORE = 100000;
// Theoretical max points per second: at max speed (70ms/tick) eating every ~3 ticks
// ≈ 14.3 pts/s × (10 or 50 pts). 65 pts/s is a generous ceiling.
const MAX_POINTS_PER_SECOND = 65;
const GRACE_POINTS = 20;

export async function POST(req: NextRequest) {
  const token = req.cookies.get(sessionCookieName)?.value;
  const session = verifySession(token);
  if (!session) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => null);
    const score = body?.score;
    if (typeof score !== "number" || !Number.isFinite(score) || score < 0) {
      return NextResponse.json({ error: "Invalid score" }, { status: 400 });
    }

    // Anti-cheat: score must be plausible for the reported active play duration.
    // Clients that don't send a duration are capped to a tiny floor.
    const durationMs = body?.durationMs;
    let cap = 50;
    if (
      typeof durationMs === "number" &&
      Number.isFinite(durationMs) &&
      durationMs >= 0
    ) {
      cap = Math.floor((durationMs / 1000) * MAX_POINTS_PER_SECOND) + GRACE_POINTS;
    }
    const finalScore = Math.min(
      Math.max(0, Math.floor(score)),
      Math.min(cap, MAX_PLAUSIBLE_SCORE)
    );

    const now = Date.now();
    const last = lastSubmit.get(session.pid) || 0;
    if (now - last < SUBMIT_INTERVAL_MS) {
      return NextResponse.json(
        { error: "Submitting too fast — slow down!" },
        { status: 429 }
      );
    }
    lastSubmit.set(session.pid, now);

    const player = await db.player.findUnique({ where: { id: session.pid } });
    if (!player) {
      return NextResponse.json({ error: "Player not found" }, { status: 401 });
    }

    const [created, agg] = await Promise.all([
      db.score.create({ data: { score: finalScore, playerId: player.id } }),
      db.score.aggregate({
        where: { playerId: player.id },
        _max: { score: true },
      }),
    ]);

    const myBest = agg._max.score ?? finalScore;

    // Rank = number of players with a strictly higher best score, +1
    const betterPlayers = await db.score.groupBy({
      by: ["playerId"],
      where: { score: { gt: myBest } },
      _max: { score: true },
    });

    return NextResponse.json({
      ok: true,
      scoreId: created.id,
      myBest,
      rank: betterPlayers.length + 1,
    });
  } catch (err) {
    console.error("[scores/POST]", err);
    return NextResponse.json({ error: "Failed to save score" }, { status: 500 });
  }
}
