"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LogOut, UserRound, Loader2 } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";

export interface PlayerInfo {
  id: string;
  name: string;
  picture: string | null;
  provider: "google" | "guest" | string;
}

interface GoogleIdApi {
  accounts: {
    id: {
      initialize: (config: {
        client_id: string;
        callback: (resp: { credential: string }) => void;
      }) => void;
      renderButton: (
        el: HTMLElement,
        opts: { theme?: string; size?: string; width?: number; text?: string }
      ) => void;
      prompt: () => void;
    };
  };
}

declare global {
  interface Window {
    google?: GoogleIdApi;
  }
}

const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "";

export function AuthPanel({
  player,
  onLogin,
  onLogout,
  onError,
}: {
  player: PlayerInfo | null;
  onLogin: (p: PlayerInfo) => void;
  onLogout: () => void;
  onError: (msg: string) => void;
}) {
  const [guestName, setGuestName] = useState("");
  const [busy, setBusy] = useState<"google" | "guest" | null>(null);
  const googleBtnRef = useRef<HTMLDivElement>(null);
  const gsLoaded = useRef(false);

  const sendCredential = useCallback(
    async (credential: string) => {
      setBusy("google");
      try {
        const res = await fetch("/api/auth/google", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ credential }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || "Google login failed");
        onLogin(data.player);
      } catch (e) {
        onError(e instanceof Error ? e.message : "Google login failed");
      } finally {
        setBusy(null);
      }
    },
    [onLogin, onError]
  );

  // Load Google Identity Services script and render the button
  useEffect(() => {
    if (player || !CLIENT_ID) return;
    const render = () => {
      if (!window.google || gsLoaded.current) return;
      window.google.accounts.id.initialize({
        client_id: CLIENT_ID,
        callback: (resp) => void sendCredential(resp.credential),
      });
      if (googleBtnRef.current) {
        window.google.accounts.id.renderButton(googleBtnRef.current, {
          theme: "filled_black",
          size: "large",
          width: 280,
          text: "continue_with",
        });
        gsLoaded.current = true;
      }
    };

    const existing = document.getElementById("gsi-script");
    if (existing) {
      render();
      return;
    }
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.id = "gsi-script";
    s.async = true;
    s.defer = true;
    s.onload = render;
    document.head.appendChild(s);
  }, [player, sendCredential]);

  const guestLogin = useCallback(async () => {
    setBusy("guest");
    try {
      const res = await fetch("/api/auth/guest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: guestName.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Guest login failed");
      onLogin(data.player);
    } catch (e) {
      onError(e instanceof Error ? e.message : "Guest login failed");
    } finally {
      setBusy(null);
    }
  }, [guestName, onLogin, onError]);

  const doLogout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    onLogout();
  }, [onLogout]);

  if (player) {
    return (
      <div className="flex items-center gap-3 rounded-full border border-emerald-500/30 bg-emerald-500/5 pl-1.5 pr-2 py-1.5">
        <Avatar className="h-8 w-8 border border-emerald-400/40">
          {player.picture ? (
            <AvatarImage src={player.picture} alt={player.name} />
          ) : null}
          <AvatarFallback className="bg-emerald-900/60 text-emerald-300 text-xs">
            {player.name.slice(0, 2).toUpperCase()}
          </AvatarFallback>
        </Avatar>
        <div className="flex flex-col leading-tight">
          <span className="text-sm font-semibold text-emerald-100 max-w-[140px] truncate">
            {player.name}
          </span>
          <span className="text-[10px] uppercase tracking-wider text-emerald-500/80">
            {player.provider === "google" ? "Google account" : "Guest"}
          </span>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-emerald-300 hover:bg-emerald-500/10 hover:text-emerald-100"
          onClick={doLogout}
          aria-label="Log out"
        >
          <LogOut className="h-4 w-4" />
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 w-full max-w-sm">
      <p className="text-sm font-medium text-emerald-100">
        Sign in to save your score &amp; climb the ranks
      </p>

      {CLIENT_ID ? (
        <div ref={googleBtnRef} className="flex justify-center min-h-[44px]" />
      ) : (
        <div className="flex items-center gap-2 text-xs text-amber-300/90 bg-amber-400/10 border border-amber-400/20 rounded-lg px-3 py-2">
          <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z" />
            <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09L2.18 7.07C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.86-3c-1.08.72-2.45 1.16-3.42 1.16-2.86 0-5.29-1.93-6.16-4.53l-3.66 2.84C3.99 20.53 7.7 23 12 23z" />
          </svg>
          <span>
            Google login off — add{" "}
            <code className="text-amber-200">NEXT_PUBLIC_GOOGLE_CLIENT_ID</code>{" "}
            to enable
          </span>
        </div>
      )}

      <div className="flex items-center gap-2 text-[10px] uppercase tracking-widest text-white/30">
        <span className="h-px w-8 bg-white/10" />
        or
        <span className="h-px w-8 bg-white/10" />
      </div>

      <div className="flex w-full gap-2">
        <div className="relative flex-1">
          <UserRound className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-emerald-400/60" />
          <Input
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && guestLogin()}
            placeholder="Pick a nickname"
            maxLength={20}
            className="pl-8 bg-black/30 border-white/10 focus-visible:ring-emerald-400/40 text-sm"
            aria-label="Nickname for guest play"
          />
        </div>
        <Button
          onClick={guestLogin}
          disabled={busy !== null}
          className="bg-emerald-500 hover:bg-emerald-400 text-emerald-950 font-semibold"
        >
          {busy === "guest" ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            "Play as guest"
          )}
        </Button>
      </div>
      {busy === "google" && (
        <Badge variant="outline" className="border-emerald-400/30 text-emerald-300">
          Verifying with Google…
        </Badge>
      )}
    </div>
  );
}
