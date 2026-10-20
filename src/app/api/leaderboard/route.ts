import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { verifySession, sessionCookieName } from "@/lib/session";

export interface LeaderboardEntry {
  rank: number;
  playerId: string;
  name: string;
  picture: string | null;
  provider: string;
  best: number;
  plays: number;
}

export async function GET(req: NextRequest) {
  try {
    // Best score per player
    const grouped = await db.score.groupBy({
      by: ["playerId"],
      _max: { score: true },
      _count: { _all: true },
    });

    const playerIds = grouped.map((g) => g.playerId);
    const players = await db.player.findMany({
      where: { id: { in: playerIds } },
      select: { id: true, name: true, picture: true, provider: true },
    });
    const playerMap = new Map(players.map((p) => [p.id, p]));

    const entries: LeaderboardEntry[] = grouped
      .map((g) => {
        const p = playerMap.get(g.playerId);
        return {
          rank: 0,
          playerId: g.playerId,
          name: p?.name ?? "Unknown",
          picture: p?.picture ?? null,
          provider: p?.provider ?? "guest",
          best: g._max.score ?? 0,
          plays: g._count._all,
        };
      })
      .sort((a, b) => b.best - a.best || a.name.localeCompare(b.name));

    entries.forEach((e, i) => {
      e.rank = i + 1;
    });

    const totalPlayers = entries.length;
    const top20 = entries.slice(0, 20);

    // Current player's position (may be outside top 20)
    const token = req.cookies.get(sessionCookieName)?.value;
    const session = verifySession(token);
    let me: LeaderboardEntry | null = null;
    if (session) {
      const mine = entries.find((e) => e.playerId === session.pid);
      if (mine) me = mine;
    }

    return NextResponse.json({ top20, totalPlayers, me });
  } catch (err) {
    console.error("[leaderboard/GET]", err);
    return NextResponse.json({ error: "Failed to load leaderboard" }, { status: 500 });
  }
}
