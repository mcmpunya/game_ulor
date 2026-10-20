"use client";

import { useCallback, useEffect, useState } from "react";
import { Trophy, RefreshCw, Medal } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export interface LeaderboardData {
  top20: {
    rank: number;
    playerId: string;
    name: string;
    picture: string | null;
    provider: string;
    best: number;
    plays: number;
  }[];
  totalPlayers: number;
  me: {
    rank: number;
    playerId: string;
    name: string;
    best: number;
    plays: number;
  } | null;
}

const MEDALS = ["🥇", "🥈", "🥉"];

export function Leaderboard({
  refreshKey,
  myId,
}: {
  refreshKey: number;
  myId: string | null;
}) {
  const [data, setData] = useState<LeaderboardData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/leaderboard", { cache: "no-store" });
      if (res.ok) setData(await res.json());
    } catch {
      /* keep old data on failure */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  return (
    <section
      aria-label="Global leaderboard"
      className="rounded-2xl border border-white/10 bg-white/[0.03] overflow-hidden flex flex-col h-full"
    >
      <header className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-gradient-to-r from-amber-500/10 to-transparent">
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-amber-400" />
          <h2 className="font-bold text-sm uppercase tracking-wider text-amber-100">
            Global Ranking
          </h2>
          {data && (
            <span className="text-[10px] text-white/40">
              {data.totalPlayers} player{data.totalPlayers === 1 ? "" : "s"}
            </span>
          )}
        </div>
        <button
          onClick={() => void load()}
          className="text-white/40 hover:text-emerald-300 transition-colors p-1"
          aria-label="Refresh leaderboard"
        >
          <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
        </button>
      </header>

      <div className="max-h-[420px] overflow-y-auto leaderboard-scroll flex-1">
        {loading && !data ? (
          <div className="p-3 space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-11 w-full bg-white/5" />
            ))}
          </div>
        ) : !data || data.top20.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-10 text-center px-4">
            <Medal className="h-8 w-8 text-white/20" />
            <p className="text-sm text-white/40">No scores yet.</p>
            <p className="text-xs text-white/25">
              Be the first to set a record!
            </p>
          </div>
        ) : (
          <ol className="divide-y divide-white/5">
            {data.top20.map((e) => (
              <li
                key={e.playerId}
                className={cn(
                  "flex items-center gap-3 px-4 py-2.5 transition-colors",
                  e.playerId === myId
                    ? "bg-emerald-500/10 border-l-2 border-emerald-400"
                    : "hover:bg-white/[0.03]"
                )}
              >
                <span
                  className={cn(
                    "w-7 text-center font-mono text-sm font-bold",
                    e.rank <= 3 ? "text-lg" : "text-white/40"
                  )}
                >
                  {e.rank <= 3 ? MEDALS[e.rank - 1] : e.rank}
                </span>
                <div className="flex-1 min-w-0">
                  <p
                    className={cn(
                      "text-sm font-semibold truncate",
                      e.playerId === myId ? "text-emerald-300" : "text-white/90"
                    )}
                  >
                    {e.name}
                    {e.playerId === myId && (
                      <span className="ml-1.5 text-[10px] font-normal uppercase tracking-wider text-emerald-400">
                        you
                      </span>
                    )}
                  </p>
                  <p className="text-[10px] text-white/30">
                    {e.provider === "google" ? "Google" : "Guest"} · {e.plays}{" "}
                    play{e.plays === 1 ? "" : "s"}
                  </p>
                </div>
                <span className="font-mono font-bold text-amber-300 text-sm tabular-nums">
                  {e.best.toLocaleString()}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>

      {data?.me && data.me.rank > 20 && (
        <footer className="border-t border-emerald-400/20 bg-emerald-500/5 px-4 py-2.5 flex items-center gap-3">
          <span className="w-7 text-center font-mono text-sm font-bold text-white/40">
            {data.me.rank}
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-emerald-300 truncate">
              {data.me.name}
              <span className="ml-1.5 text-[10px] font-normal uppercase tracking-wider text-emerald-400">
                you
              </span>
            </p>
          </div>
          <span className="font-mono font-bold text-amber-300 text-sm tabular-nums">
            {data.me.best.toLocaleString()}
          </span>
        </footer>
      )}
    </section>
  );
}
