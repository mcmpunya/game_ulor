"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { SnakeEngine, type GameState, type Dir } from "./engine";
import { Button } from "@/components/ui/button";
import { Play, Pause, Volume2, VolumeX, RotateCcw, Zap, ChevronUp, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

const BEST_KEY = "neon-snake-best";

// Personal best stored in localStorage, exposed via useSyncExternalStore
function subscribeBest(cb: () => void) {
  window.addEventListener("best-change", cb);
  return () => window.removeEventListener("best-change", cb);
}
function getBestSnapshot(): number {
  const v = parseInt(localStorage.getItem(BEST_KEY) || "0", 10);
  return Number.isNaN(v) ? 0 : v;
}
function getServerBest(): number {
  return 0;
}
function writeBest(v: number) {
  localStorage.setItem(BEST_KEY, String(v));
  window.dispatchEvent(new Event("best-change"));
}

export function SnakeGame({
  onGameOver,
  canSubmitScore,
}: {
  onGameOver: (score: number, durationMs: number) => Promise<{ rank?: number } | null>;
  canSubmitScore: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<SnakeEngine | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const [state, setState] = useState<GameState>("idle");
  const [score, setScore] = useState(0);
  const best = useSyncExternalStore(subscribeBest, getBestSnapshot, getServerBest);
  const [soundOn, setSoundOn] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [lastRank, setLastRank] = useState<number | null>(null);
  const [isNewBest, setIsNewBest] = useState(false);

  // Create engine once
  useEffect(() => {
    if (!canvasRef.current) return;
    const engine = new SnakeEngine(canvasRef.current, {
      onScore: (s) => setScore(s),
      onSpeed: (m) => setSpeed(m),
      onStateChange: (s) => setState(s),
      onGameOver: (s) => {
        // Update local best
        if (s > getBestSnapshot()) {
          writeBest(s);
          setIsNewBest(true);
        } else {
          setIsNewBest(false);
        }
        setLastRank(null);
        void onGameOver(s, engine.getRunMs()).then((r) => {
          if (r?.rank) setLastRank(r.rank);
        });
      },
    });
    engineRef.current = engine;

    const ro = new ResizeObserver(() => engine.refreshSize());
    if (wrapRef.current) ro.observe(wrapRef.current);

    return () => {
      ro.disconnect();
      engine.destroy();
      engineRef.current = null;
    };
  }, [onGameOver]);

  // Keyboard controls
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine) return;
      const key = e.key.toLowerCase();
      const dirs: Record<string, Dir> = {
        arrowup: { x: 0, y: -1 },
        w: { x: 0, y: -1 },
        arrowdown: { x: 0, y: 1 },
        s: { x: 0, y: 1 },
        arrowleft: { x: -1, y: 0 },
        a: { x: -1, y: 0 },
        arrowright: { x: 1, y: 0 },
        d: { x: 1, y: 0 },
      };
      if (dirs[key]) {
        e.preventDefault();
        engine.setDirection(dirs[key]);
      } else if (key === " " || key === "p") {
        e.preventDefault();
        if (engine.getState() === "idle" || engine.getState() === "gameover") {
          engine.start();
        } else {
          engine.togglePause();
        }
      }
    };
    window.addEventListener("keydown", onKey, { passive: false });
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Touch swipe
  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    touchStart.current = { x: t.clientX, y: t.clientY };
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (!touchStart.current) return;
    const t = e.touches[0];
    const dx = t.clientX - touchStart.current.x;
    const dy = t.clientY - touchStart.current.y;
    if (Math.abs(dx) < 24 && Math.abs(dy) < 24) return;
    const engine = engineRef.current;
    if (!engine) return;
    if (Math.abs(dx) > Math.abs(dy)) {
      engine.setDirection({ x: dx > 0 ? 1 : -1, y: 0 });
    } else {
      engine.setDirection({ x: 0, y: dy > 0 ? 1 : -1 });
    }
    touchStart.current = { x: t.clientX, y: t.clientY };
  };

  const startGame = useCallback(() => {
    engineRef.current?.start();
    canvasRef.current?.focus();
  }, []);

  return (
    <section
      aria-label="Neon Snake game"
      className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 flex flex-col gap-4"
    >
      {/* HUD */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/5 px-3 py-1.5 text-center min-w-[72px]">
            <p className="text-[10px] uppercase tracking-widest text-emerald-500/70">Score</p>
            <p className="font-mono text-lg font-bold text-emerald-300 tabular-nums leading-none mt-0.5">
              {score}
            </p>
          </div>
          <div className="rounded-xl border border-amber-400/20 bg-amber-500/5 px-3 py-1.5 text-center min-w-[72px]">
            <p className="text-[10px] uppercase tracking-widest text-amber-500/70">Best</p>
            <p className="font-mono text-lg font-bold text-amber-300 tabular-nums leading-none mt-0.5">
              {best}
            </p>
          </div>
          <div className="hidden sm:block rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-center min-w-[72px]">
            <p className="text-[10px] uppercase tracking-widest text-white/40">Speed</p>
            <p className="font-mono text-lg font-bold text-white/80 tabular-nums leading-none mt-0.5">
              x{speed.toFixed(1)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            className="h-9 w-9 border-white/10 bg-black/30 hover:bg-white/10"
            onClick={() => {
              setSoundOn((s) => {
                engineRef.current?.setSoundEnabled(!s);
                return !s;
              });
            }}
            aria-label={soundOn ? "Mute sound" : "Unmute sound"}
          >
            {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="h-9 w-9 border-white/10 bg-black/30 hover:bg-white/10"
            onClick={() => engineRef.current?.togglePause()}
            disabled={state !== "running" && state !== "paused"}
            aria-label={state === "paused" ? "Resume" : "Pause"}
          >
            {state === "paused" ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
          </Button>
        </div>
      </div>

      {/* Canvas + overlays */}
      <div
        ref={wrapRef}
        className="relative w-full aspect-square max-h-[62vh] mx-auto w-full max-w-[560px] rounded-xl overflow-hidden border border-emerald-400/20 shadow-[0_0_40px_rgba(57,255,136,0.08)]"
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
      >
        <canvas
          ref={canvasRef}
          className="block w-full h-full outline-none"
          tabIndex={0}
          aria-label="Snake game canvas"
        />

        {state === "idle" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/60 backdrop-blur-[2px] px-6 text-center">
            <h2 className="text-3xl sm:text-4xl font-black tracking-tight">
              <span className="text-emerald-400 drop-shadow-[0_0_12px_rgba(57,255,136,0.6)]">NEON</span>{" "}
              <span className="text-pink-500 drop-shadow-[0_0_12px_rgba(255,45,120,0.6)]">SNAKE</span>
            </h2>
            <p className="text-sm text-white/60 max-w-xs">
              Eat the fruit, chase the golden bonus, don&apos;t hit the walls — or yourself.
            </p>
            <Button
              onClick={startGame}
              size="lg"
              className="bg-emerald-500 hover:bg-emerald-400 text-emerald-950 font-bold text-base h-12 px-8 shadow-[0_0_24px_rgba(57,255,136,0.35)]"
            >
              <Play className="h-5 w-5 mr-2" /> Start Game
            </Button>
            <p className="text-xs text-white/30">
              Arrow keys / WASD · swipe on mobile · Space to pause
            </p>
          </div>
        )}

        {state === "paused" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/60 backdrop-blur-[2px]">
            <Pause className="h-10 w-10 text-emerald-300" />
            <p className="text-xl font-bold text-emerald-200">Paused</p>
            <Button
              onClick={() => engineRef.current?.togglePause()}
              className="bg-emerald-500 hover:bg-emerald-400 text-emerald-950 font-semibold"
            >
              <Play className="h-4 w-4 mr-2" /> Resume
            </Button>
          </div>
        )}

        {state === "gameover" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/70 backdrop-blur-[2px] px-6 text-center">
            <p className="text-2xl font-black tracking-tight text-pink-500 drop-shadow-[0_0_10px_rgba(255,45,120,0.5)]">
              GAME OVER
            </p>
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-4xl font-black text-emerald-300 tabular-nums">
                {score}
              </span>
              <span className="text-sm text-white/40">pts</span>
            </div>
            {isNewBest && (
              <div className="flex items-center gap-1.5 text-amber-300 text-sm font-bold">
                <Zap className="h-4 w-4" /> New personal best!
              </div>
            )}
            {canSubmitScore ? (
              lastRank ? (
                <p className="text-xs text-white/50">
                  Saved — global rank{" "}
                  <span className="text-emerald-300 font-bold">#{lastRank}</span>
                </p>
              ) : (
                <p className="text-xs text-white/50">Saving score…</p>
              )
            ) : (
              <p className="text-xs text-amber-300/80">
                Sign in to save your score on the global ranking
              </p>
            )}
            <Button
              onClick={startGame}
              size="lg"
              className="mt-1 bg-emerald-500 hover:bg-emerald-400 text-emerald-950 font-bold h-11 px-8 shadow-[0_0_24px_rgba(57,255,136,0.35)]"
            >
              <RotateCcw className="h-4 w-4 mr-2" /> Play Again
            </Button>
          </div>
        )}
      </div>

      {/* Mobile D-pad */}
      <div className="sm:hidden flex flex-col items-center gap-1.5 select-none" aria-label="Touch controls">
        <button
          className="dpad-btn"
          onClick={() => engineRef.current?.setDirection({ x: 0, y: -1 })}
          aria-label="Move up"
        >
          <ChevronUp className="h-6 w-6" />
        </button>
        <div className="flex gap-1.5">
          <button
            className="dpad-btn"
            onClick={() => engineRef.current?.setDirection({ x: -1, y: 0 })}
            aria-label="Move left"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
          <button
            className="dpad-btn"
            onClick={() => engineRef.current?.setDirection({ x: 0, y: 1 })}
            aria-label="Move down"
          >
            <ChevronDown className="h-6 w-6" />
          </button>
          <button
            className="dpad-btn"
            onClick={() => engineRef.current?.setDirection({ x: 1, y: 0 })}
            aria-label="Move right"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        </div>
      </div>
    </section>
  );
}
