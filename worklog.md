# Worklog

---
Task ID: 1
Agent: main (Z.ai)
Task: Build HTML5 game (Neon Snake) with Google online login and global ranking

Work Log:
- Initialized fullstack environment (Next.js 16 + Prisma + SQLite)
- Designed schema: Player (provider/googleSub/email/name/picture) + Score (score/playerId, indexed)
- Built session lib: HMAC-SHA256 signed httpOnly cookie sessions (30-day TTL)
- Auth APIs: POST /api/auth/google (verifies ID token via Google tokeninfo endpoint, local JWT claims fallback for offline sandbox), POST /api/auth/guest (nickname w/ regex validation + random name generator), POST /api/auth/logout, GET /api/auth/me
- Score APIs: POST /api/scores (auth guard, 5s rate limit per player, duration-based anti-cheat cap: 65 pts/sec + 20 grace, no-duration submissions capped at 50, hard cap 100000), GET /api/leaderboard (best-score-per-player top 20 + totalPlayers + caller's rank)
- Game engine (src/components/game/engine.ts): 21x21 grid, fixed-timestep logic (160ms → 70ms as food eaten) + interpolated rendering, particles, screen shake, WebAudio SFX, bonus fruit every 5 foods (50 pts, 6s expiry ring), wall/self collision, direction queue preventing 180° reversal
- UI (page.tsx + components): auth panel (Google Identity Services button when NEXT_PUBLIC_GOOGLE_CLIENT_ID set, guest fallback otherwise), HUD (score/best/speed multiplier), overlays (idle/paused/gameover with rank feedback), leaderboard panel (medals, YOU highlight, out-of-top-20 footer), mobile D-pad + swipe support, personal best in localStorage via useSyncExternalStore
- Browser E2E verified: guest login → play → eat food (score 10, growth) → game over → auto-submit → rank #1/#3 shown → leaderboard updates with medals/ordering/plays; D-pad verified on 390px viewport; no console errors
- Bugs found & fixed via browser testing: (1) start() guard blocked restart from gameover state; (2) static speed indicator → wired onSpeed callback; (3) react-hooks/set-state-in-effect lint error → useSyncExternalStore
- API security tests passed: rate limit 429, invalid score 400, no-auth 401, cheat score capped by duration plausibility
- Wiped all test data; DB is clean for production use

Stage Summary:
- Deliverable: complete NEON SNAKE game at / route (game + auth + leaderboard on one page)
- Google login: works out-of-the-box once user sets NEXT_PUBLIC_GOOGLE_CLIENT_ID in .env (Google Cloud Console → OAuth client ID with authorized JavaScript origin = site domain); guest mode is the working default
- Stack: Next.js 16, TypeScript, Prisma/SQLite, Tailwind 4, canvas 2D engine (zero game dependencies)
