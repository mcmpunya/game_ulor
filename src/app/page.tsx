"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SnakeGame } from "@/components/game/snake-game";
import { Leaderboard } from "@/components/game/leaderboard";
import { AuthPanel, type PlayerInfo } from "@/components/game/auth-panel";
import { useToast } from "@/hooks/use-toast";
import { Gamepad2 } from "lucide-react";

export default function Home() {
  const [player, setPlayer] = useState<PlayerInfo | null>(null);
  const [meLoading, setMeLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const { toast } = useToast();
  const scoreRef = useRef({ best: 0, lastSubmitAt: 0 });

  // Restore session
  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d.player) setPlayer(d.player);
      })
      .catch(() => {})
      .finally(() => setMeLoading(false));
  }, []);

  const handleLogin = useCallback((p: PlayerInfo) => {
    setPlayer(p);
    setRefreshKey((k) => k + 1);
    toast({
      title: "Signed in",
      description: `Welcome, ${p.name}! Your scores now count on the global ranking.`,
    });
  }, [toast]);

  const handleLogout = useCallback(() => {
    setPlayer(null);
    setRefreshKey((k) => k + 1);
  }, []);

  const handleError = useCallback(
    (msg: string) => {
      toast({ title: "Login failed", description: msg, variant: "destructive" });
    },
    [toast]
  );

  // Submit score to the server after a game over
  const handleGameOver = useCallback(
    async (score: number, durationMs: number): Promise<{ rank?: number } | null> => {
      const prev = scoreRef.current;
      scoreRef.current = { best: Math.max(prev.best, score), lastSubmitAt: Date.now() };
      if (!player) return null;
      try {
        const res = await fetch("/api/scores", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ score, durationMs }),
        });
        if (!res.ok) {
          const d = await res.json().catch(() => null);
          if (res.status !== 429) {
            toast({
              title: "Score not saved",
              description: d?.error || "Something went wrong",
              variant: "destructive",
            });
          }
          return null;
        }
        const data = await res.json();
        setRefreshKey((k) => k + 1);
        return { rank: data.rank };
      } catch {
        return null;
      }
    },
    [player, toast]
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#0a0f1e] text-white overflow-x-hidden">
      {/* Animated backdrop glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-40"
        style={{
          background:
            "radial-gradient(600px circle at 15% 10%, rgba(57,255,136,0.07), transparent 55%), radial-gradient(700px circle at 85% 85%, rgba(255,45,120,0.06), transparent 55%)",
        }}
      />

      <header className="relative border-b border-white/10 bg-black/20 backdrop-blur-sm">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center shadow-[0_0_16px_rgba(57,255,136,0.25)]">
              <Gamepad2 className="h-5 w-5 text-emerald-400" />
            </div>
            <div className="leading-tight">
              <h1 className="font-black tracking-tight text-lg">
                <span className="text-emerald-400">NEON</span>{" "}
                <span className="text-pink-500">SNAKE</span>
              </h1>
              <p className="text-[10px] uppercase tracking-[0.2em] text-white/35">
                Arcade · Rankings
              </p>
            </div>
          </div>
          <AuthPanel
            player={player}
            onLogin={handleLogin}
            onLogout={handleLogout}
            onError={handleError}
          />
        </div>
      </header>

      <main className="relative flex-1 w-full max-w-6xl mx-auto px-4 py-6">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(280px,1fr)] items-start">
          <SnakeGame onGameOver={handleGameOver} canSubmitScore={!!player} />
          <Leaderboard refreshKey={refreshKey} myId={player?.id ?? null} />
        </div>

        {!player && !meLoading && (
          <p className="mt-4 text-center text-xs text-white/35 lg:hidden">
            Tip: tap the avatar area in the header to sign in and save your scores.
          </p>
        )}
      </main>

      <footer className="relative mt-auto border-t border-white/10 bg-black/20 backdrop-blur-sm">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-white/30">
          <p>
            NEON SNAKE — HTML5 canvas · vanilla game engine · Google auth · global
            leaderboard
          </p>
          <p className="flex items-center gap-3">
            <span>Space = pause</span>
            <span className="hidden sm:inline">·</span>
            <span className="hidden sm:inline">WASD / Arrows = move</span>
          </p>
        </div>
      </footer>
    </div>
  );
}
