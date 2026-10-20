// Neon Snake — canvas game engine
// Fixed-timestep logic + interpolated rendering for smooth motion.

export type GameState = "idle" | "running" | "paused" | "gameover";
export type Dir = { x: number; y: number };

export interface EngineCallbacks {
  onScore?: (score: number) => void;
  onGameOver?: (score: number) => void;
  onStateChange?: (state: GameState) => void;
  onEat?: (kind: "normal" | "bonus") => void;
  onSpeed?: (multiplier: number) => void;
}

const GRID = 21;
const BASE_INTERVAL = 160;
const MIN_INTERVAL = 70;
const SPEEDUP_PER_FOOD = 4;
const BONUS_EVERY = 5; // spawn a bonus fruit after every N normal foods
const BONUS_LIFETIME_MS = 6000;
const BONUS_POINTS = 50;
const NORMAL_POINTS = 10;

interface Cell {
  x: number;
  y: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface SoundFX {
  ctx: AudioContext | null;
  enabled: boolean;
}

export class SnakeEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private cb: EngineCallbacks;

  private cells: Cell[] = [];
  private prevCells: Cell[] = [];
  private dir: Dir = { x: 1, y: 0 };
  private dirQueue: Dir[] = [];
  private food: Cell = { x: 0, y: 0 };
  private bonus: Cell | null = null;
  private bonusExpireAt = 0;
  private foodsEaten = 0;
  private growth = 0;
  private score = 0;
  private interval = BASE_INTERVAL;
  private accumulator = 0;
  private lastTime = 0;
  private raf = 0;
  private particles: Particle[] = [];
  private shake = 0;
  private deathAt = 0;

  private state: GameState = "idle";
  private activeMs = 0;
  private runMs = 0;
  private sfx: SoundFX = { ctx: null, enabled: true };
  private resizeObserver: ResizeObserver | null = null;

  constructor(canvas: HTMLCanvasElement, cb: EngineCallbacks) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D not supported");
    this.ctx = ctx;
    this.cb = cb;
    this.resize();
    this.resetWorld();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  // ---------- public API ----------

  start(): void {
    if (this.state === "running" || this.state === "paused") return;
    if (this.state === "idle" || this.state === "gameover") this.resetWorld();
    this.setState("running");
    this.lastTime = performance.now();
    this.initAudio();
  }

  togglePause(): void {
    if (this.state === "running") this.setState("paused");
    else if (this.state === "paused") {
      this.setState("running");
      this.lastTime = performance.now();
    }
  }

  setDirection(d: Dir): void {
    if (this.state !== "running") return;
    const last = this.dirQueue.length
      ? this.dirQueue[this.dirQueue.length - 1]
      : this.dir;
    // Ignore 180° reversals and duplicates
    if (last.x === -d.x && last.y === -d.y) return;
    if (last.x === d.x && last.y === d.y) return;
    if (this.dirQueue.length < 2) this.dirQueue.push(d);
  }

  setSoundEnabled(on: boolean): void {
    this.sfx.enabled = on;
  }

  getState(): GameState {
    return this.state;
  }

  /** Active play time (excluding pauses) of the last completed run, in ms. */
  getRunMs(): number {
    return this.runMs;
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    if (this.sfx.ctx) {
      void this.sfx.ctx.close().catch(() => {});
      this.sfx.ctx = null;
    }
  }

  // ---------- world ----------

  private resetWorld(): void {
    const mid = Math.floor(GRID / 2);
    this.cells = [
      { x: mid, y: mid },
      { x: mid - 1, y: mid },
      { x: mid - 2, y: mid },
    ];
    this.prevCells = this.cells.map((c) => ({ ...c }));
    this.dir = { x: 1, y: 0 };
    this.dirQueue = [];
    this.foodsEaten = 0;
    this.growth = 0;
    this.score = 0;
    this.interval = BASE_INTERVAL;
    this.accumulator = 0;
    this.activeMs = 0;
    this.particles = [];
    this.bonus = null;
    this.shake = 0;
    this.spawnFood();
    this.cb.onScore?.(0);
    this.cb.onSpeed?.(1);
  }

  private setState(s: GameState): void {
    if (this.state === s) return;
    this.state = s;
    this.cb.onStateChange?.(s);
  }

  private spawnFood(): void {
    this.food = this.randomFreeCell();
  }

  private randomFreeCell(): Cell {
    const occupied = new Set(this.cells.map((c) => `${c.x},${c.y}`));
    if (this.bonus) occupied.add(`${this.bonus.x},${this.bonus.y}`);
    const free: Cell[] = [];
    for (let x = 0; x < GRID; x++) {
      for (let y = 0; y < GRID; y++) {
        if (!occupied.has(`${x},${y}`)) free.push({ x, y });
      }
    }
    return free[Math.floor(Math.random() * free.length)] ?? { x: 0, y: 0 };
  }

  // ---------- logic tick ----------

  private tick(): void {
    // Apply queued direction
    if (this.dirQueue.length) {
      const d = this.dirQueue.shift()!;
      this.dir = d;
    }

    this.prevCells = this.cells.map((c) => ({ ...c }));

    const head = this.cells[0];
    const nx = head.x + this.dir.x;
    const ny = head.y + this.dir.y;

    // Wall collision
    if (nx < 0 || ny < 0 || nx >= GRID || ny >= GRID) {
      this.die();
      return;
    }

    const willGrow = this.growth > 0;
    // Self collision (tail cell is excluded when it will move away)
    const bodyToCheck = willGrow ? this.cells : this.cells.slice(0, -1);
    if (bodyToCheck.some((c) => c.x === nx && c.y === ny)) {
      this.die();
      return;
    }

    this.cells.unshift({ x: nx, y: ny });
    if (willGrow) {
      this.growth--;
    } else {
      this.cells.pop();
    }

    // Eat normal food
    if (nx === this.food.x && ny === this.food.y) {
      this.eat("normal");
    }
    // Eat bonus
    if (this.bonus && nx === this.bonus.x && ny === this.bonus.y) {
      this.eat("bonus");
    }

    // Expire bonus
    if (this.bonus && performance.now() > this.bonusExpireAt) {
      this.bonus = null;
    }
  }

  private eat(kind: "normal" | "bonus"): void {
    const cell = kind === "normal" ? this.food : this.bonus!;
    this.spawnParticles(
      cell.x + 0.5,
      cell.y + 0.5,
      kind === "normal" ? "#ff2d78" : "#ffd23f"
    );
    this.beep(kind === "normal" ? 660 : 880, kind === "bonus" ? 0.18 : 0.08, kind === "bonus");
    this.foodsEaten++;
    this.growth += kind === "normal" ? 1 : 2;
    this.score += kind === "normal" ? NORMAL_POINTS : BONUS_POINTS;
    this.interval = Math.max(MIN_INTERVAL, BASE_INTERVAL - this.foodsEaten * SPEEDUP_PER_FOOD);
    this.cb.onSpeed?.(BASE_INTERVAL / this.interval);
    this.cb.onScore?.(this.score);
    this.cb.onEat?.(kind);

    if (kind === "normal") {
      this.spawnFood();
      if (this.foodsEaten % BONUS_EVERY === 0 && !this.bonus) {
        this.bonus = this.randomFreeCell();
        this.bonusExpireAt = performance.now() + BONUS_LIFETIME_MS;
      }
    } else {
      this.bonus = null;
    }
  }

  private die(): void {
    this.runMs = this.activeMs;
    this.shake = 1;
    this.deathAt = performance.now();
    this.spawnParticles(
      this.cells[0].x + 0.5,
      this.cells[0].y + 0.5,
      "#39ff88",
      26
    );
    this.beep(160, 0.4, false, true);
    this.setState("gameover");
    this.cb.onGameOver?.(this.score);
  }

  // ---------- particles ----------

  private spawnParticles(gx: number, gy: number, color: string, count = 14): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.03 + Math.random() * 0.12;
      const maxLife = 350 + Math.random() * 350;
      this.particles.push({
        x: gx,
        y: gy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: maxLife,
        maxLife,
        color,
        size: 1.5 + Math.random() * 3,
      });
    }
  }

  // ---------- sound ----------

  private initAudio(): void {
    if (this.sfx.ctx) return;
    try {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (Ctor) this.sfx.ctx = new Ctor();
    } catch {
      /* audio unavailable */
    }
  }

  private beep(freq: number, duration: number, double = false, descending = false): void {
    if (!this.sfx.enabled || !this.sfx.ctx) return;
    const ctx = this.sfx.ctx;
    const play = (f: number, start: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "square";
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0.06, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur);
    };
    const t = ctx.currentTime;
    if (descending) {
      play(freq, t, duration);
      play(freq * 0.6, t + duration * 0.5, duration);
    } else {
      play(freq, t, duration);
      if (double) play(freq * 1.5, t + duration * 0.7, duration);
    }
  }

  // ---------- render loop ----------

  private loop(time: number): void {
    this.raf = requestAnimationFrame(this.loop);

    if (this.state === "running") {
      const dt = Math.min(100, time - this.lastTime);
      this.lastTime = time;
      this.activeMs += dt;
      this.accumulator += dt;
      while (this.accumulator >= this.interval && this.state === "running") {
        this.accumulator -= this.interval;
        this.tick();
      }
      if (this.bonus && time > this.bonusExpireAt) this.bonus = null;
    }

    this.draw(time);
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const size = Math.max(200, Math.min(rect.width, rect.height || rect.width));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(size * dpr);
    this.canvas.height = Math.round(size * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public refreshSize(): void {
    this.resize();
  }

  private draw(time: number): void {
    const ctx = this.ctx;
    const sizeCss = this.canvas.width / Math.min(2, window.devicePixelRatio || 1);
    const cell = sizeCss / GRID;

    ctx.save();
    // Screen shake
    if (this.shake > 0) {
      const sinceDeath = time - this.deathAt;
      this.shake = Math.max(0, 1 - sinceDeath / 350);
      const mag = this.shake * 6;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    // Background
    const bg = ctx.createLinearGradient(0, 0, sizeCss, sizeCss);
    bg.addColorStop(0, "#0b1020");
    bg.addColorStop(1, "#10182e");
    ctx.fillStyle = bg;
    ctx.fillRect(-10, -10, sizeCss + 20, sizeCss + 20);

    // Grid
    ctx.strokeStyle = "rgba(94, 234, 212, 0.06)";
    ctx.lineWidth = 1;
    for (let i = 1; i < GRID; i++) {
      ctx.beginPath();
      ctx.moveTo(i * cell, 0);
      ctx.lineTo(i * cell, sizeCss);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i * cell);
      ctx.lineTo(sizeCss, i * cell);
      ctx.stroke();
    }

    // Particles
    const dt = 16;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.96;
      p.vy *= 0.96;
      ctx.globalAlpha = p.life / p.maxLife;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x * cell, p.y * cell, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Food (pulsing)
    const pulse = 1 + Math.sin(time / 180) * 0.12;
    this.drawGlowCircle(
      (this.food.x + 0.5) * cell,
      (this.food.y + 0.5) * cell,
      cell * 0.32 * pulse,
      "#ff2d78",
      "#ff2d78"
    );

    // Bonus (with expiry ring)
    if (this.bonus) {
      const remaining = (this.bonusExpireAt - time) / BONUS_LIFETIME_MS;
      const blinking = remaining < 0.33 && Math.floor(time / 120) % 2 === 0;
      if (!blinking) {
        const bx = (this.bonus.x + 0.5) * cell;
        const by = (this.bonus.y + 0.5) * cell;
        this.drawGlowCircle(bx, by, cell * 0.36 * pulse, "#ffd23f", "#ffd23f");
        // expiry ring
        ctx.strokeStyle = "rgba(255, 210, 63, 0.7)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(
          bx,
          by,
          cell * 0.48,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * Math.max(0, remaining)
        );
        ctx.stroke();
      }
    }

    // Snake (interpolated)
    const t =
      this.state === "running"
        ? Math.min(1, this.accumulator / this.interval)
        : 1;
    const n = this.cells.length;
    for (let i = n - 1; i >= 0; i--) {
      const cur = this.cells[i];
      const prev = this.prevCells[Math.min(i, this.prevCells.length - 1)] ?? cur;
      const ix = (prev.x + (cur.x - prev.x) * t + 0.5) * cell;
      const iy = (prev.y + (cur.y - prev.y) * t + 0.5) * cell;

      if (i === 0) {
        this.drawSnakeHead(ix, iy, cell, time);
      } else {
        const fade = 1 - (i / n) * 0.55;
        this.drawGlowRect(
          ix - cell * 0.38,
          iy - cell * 0.38,
          cell * 0.76,
          cell * 0.76,
          cell * 0.3,
          `rgba(57, 255, 136, ${0.28 * fade})`,
          `rgba(57, 255, 136, ${0.95 * fade})`
        );
      }
    }

    ctx.restore();
  }

  private drawGlowRect(
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    fill: string,
    stroke: string
  ): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.shadowColor = "rgba(57, 255, 136, 0.55)";
    ctx.shadowBlur = 10;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  private drawSnakeHead(x: number, y: number, cell: number, time: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.shadowColor = "rgba(57, 255, 136, 0.8)";
    ctx.shadowBlur = 16;
    const grad = ctx.createLinearGradient(x - cell / 2, y - cell / 2, x + cell / 2, y + cell / 2);
    grad.addColorStop(0, "#5effa8");
    grad.addColorStop(1, "#2fe57f");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(x - cell * 0.42, y - cell * 0.42, cell * 0.84, cell * 0.84, cell * 0.32);
    ctx.fill();

    // Eyes follow direction
    const d = this.dir;
    const ex = d.x * cell * 0.16;
    const ey = d.y * cell * 0.16;
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#08130b";
    const blink = Math.floor(time / 3200) % 4 === 0 && (time % 3200) < 160;
    const eyeH = blink ? cell * 0.04 : cell * 0.13;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(
        x + ex + (d.x === 0 ? side * cell * 0.16 : 0),
        y + ey + (d.y === 0 ? side * cell * 0.16 : 0),
        cell * 0.1,
        eyeH,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
    ctx.restore();
  }

  private drawGlowCircle(
    x: number,
    y: number,
    r: number,
    glowColor: string,
    fillColor: string
  ): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 18;
    ctx.fillStyle = fillColor;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath();
    ctx.arc(x - r * 0.25, y - r * 0.3, r * 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
