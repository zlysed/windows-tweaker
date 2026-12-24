/** DOM-free snow simulation. Units: CSS pixels and seconds. */
import type { SnowSettings } from '../../shared/settings.ts';

export const FlakeKind = { Dot: 0, Clump: 1, Plate: 2, Dendrite: 3 } as const;

export interface Flake {
  x: number; y: number; vx: number; vy: number;
  /** Base radius before the size setting. */
  base: number;
  r: number;
  kind: number;
  variant: number;
  rot: number; spin: number;
  phase: number; sway: number;
  alpha: number;
  weight: number;
  /** Kicked up from the snow layer; removed instead of respawned. */
  extra: boolean;
}

export interface Pointer {
  active: boolean;
  x: number; y: number;
  /** Position at the previous frame, so fast sweeps do not skip flakes. */
  px: number; py: number;
  vx: number; vy: number;
}

export interface Snowball {
  x: number;
  vx: number;
  r: number;
  rot: number;
}

export const COLUMN = 4;
export const BURST_RADIUS = 38;
/** Cursor speed (px/s) from which a sweep scatters snow instead of rolling it. */
const SCATTER_SPEED = 900;
const MAX_BALLS = 3;
const MAX_EXTRA = 140;
const STEP = 1 / 60;

export class SnowWorld {
  readonly flakes: Flake[] = [];
  width = 1;
  height = 1;
  pile = new Float32Array(2);
  readonly balls: Snowball[] = [];
  private time = 0;
  private extras = 0;
  private flip = false;
  private params: SnowSettings;
  private readonly random: () => number;
  private gridHead = new Int32Array(0);
  private gridNext = new Int32Array(0);

  constructor(params: SnowSettings, width: number, height: number, random: () => number = Math.random) {
    this.params = { ...params };
    this.random = random;
    this.resize(width, height);
    this.syncCount(true);
  }

  get maxDepth(): number {
    return this.params.accumulation === 0 ? 0 : 8 + this.params.accumulation * 0.6;
  }

  /** Uneven limit per column, so a full layer still looks drifted instead of clipped. */
  private capAt(column: number): number {
    const x = column * COLUMN;
    return this.maxDepth * (0.82 + 0.13 * Math.sin(x * 0.006) + 0.05 * Math.sin(x * 0.015 + 2));
  }

  setParams(params: SnowSettings): void {
    const sizeChanged = params.size !== this.params.size;
    this.params = { ...params };
    if (sizeChanged) for (const flake of this.flakes) flake.r = flake.base * (params.size / 100);
    this.syncCount(false);
  }

  resize(width: number, height: number): void {
    const next = new Float32Array(Math.ceil(Math.max(1, width) / COLUMN) + 1);
    const old = this.pile;
    for (let i = 0; i < next.length; i += 1) {
      next[i] = old[Math.round((i / Math.max(1, next.length - 1)) * (old.length - 1))] ?? 0;
    }
    this.pile = next;
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    for (const flake of this.flakes) {
      flake.x = Math.min(flake.x, this.width - flake.r);
      flake.y = Math.min(flake.y, this.height - flake.r);
    }
  }

  reset(): void {
    this.pile.fill(0);
    this.balls.length = 0;
    this.flakes.length = 0;
    this.extras = 0;
    this.syncCount(true);
  }

  surfaceY(x: number): number {
    const position = Math.min(this.pile.length - 1.001, Math.max(0, x / COLUMN));
    const index = Math.floor(position);
    const t = position - index;
    return this.height - (this.pile[index]! * (1 - t) + this.pile[index + 1]! * t);
  }

  private range(min: number, max: number): number {
    return min + this.random() * (max - min);
  }

  private spawn(flake: Flake | null, anywhere: boolean): Flake {
    const roll = this.random();
    const kind = roll < 0.5 ? FlakeKind.Dot : roll < 0.72 ? FlakeKind.Clump : roll < 0.86 ? FlakeKind.Plate : FlakeKind.Dendrite;
    const [min, max] = ([[1.1, 2.4], [2, 3.4], [2.8, 4.6], [4, 7]] as const)[kind]!;
    const base = this.range(min, max);
    const target = flake ?? ({} as Flake);
    target.base = base;
    target.r = base * (this.params.size / 100);
    target.kind = kind;
    target.variant = this.random() < 0.5 ? 0 : 1;
    target.x = this.range(0, this.width);
    target.y = anywhere ? this.range(0, this.height * 0.92) : this.range(-60, -8);
    target.vx = this.range(-8, 8);
    target.vy = this.range(15, 40);
    target.rot = this.range(0, Math.PI * 2);
    target.spin = this.range(-0.9, 0.9);
    target.phase = this.range(0, Math.PI * 2);
    target.sway = this.range(8, 26);
    target.alpha = this.range(0.55, 0.95);
    target.weight = this.range(0.75, 1.25);
    target.extra = false;
    return target;
  }

  private syncCount(anywhere: boolean): void {
    let regular = this.flakes.length - this.extras;
    while (regular < this.params.count) {
      this.flakes.push(this.spawn(null, anywhere || this.random() < 0.6));
      regular += 1;
    }
    for (let i = this.flakes.length - 1; i >= 0 && regular > this.params.count; i -= 1) {
      if (this.flakes[i]!.extra) continue;
      this.flakes.splice(i, 1);
      regular -= 1;
    }
  }

  private remove(index: number): void {
    if (this.flakes[index]!.extra) this.extras -= 1;
    this.flakes[index] = this.flakes[this.flakes.length - 1]!;
    this.flakes.pop();
  }

  update(dt: number, pointer: Pointer): void {
    let remaining = Math.min(0.1, Math.max(0, dt));
    while (remaining > 1e-6) {
      const step = Math.min(STEP, remaining);
      this.step(step, pointer);
      remaining -= step;
    }
  }

  private step(dt: number, pointer: Pointer): void {
    this.time += dt;
    const p = this.params;
    const gravity = p.gravity / 100;
    const speed = p.speed / 100;
    const gust = Math.sin(this.time * 0.37) * 0.35 + Math.sin(this.time * 0.91) * 0.15;
    const wind = (p.wind / 100) * 120 * (1 + gust);

    for (let i = this.flakes.length - 1; i >= 0; i -= 1) {
      const f = this.flakes[i]!;
      // Gravity against drag gives each flake its own terminal velocity.
      const terminal = (30 + f.base * 9) * f.weight * speed * Math.sqrt(gravity);
      const g = 90 * gravity;
      f.vy += (g - (g / terminal) * f.vy) * dt;
      const air = 2.4 / (0.7 + f.base * 0.25);
      const sway = Math.sin(this.time * 1.3 + f.phase) * f.sway;
      f.vx += (wind + sway - f.vx) * Math.min(1, air * dt);
      this.pushByPointer(f, pointer, dt);
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.rot += (f.spin + f.vx * 0.006) * dt;

      if (f.x < f.r) { f.x = f.r; f.vx = Math.abs(f.vx) * 0.5; }
      else if (f.x > this.width - f.r) { f.x = this.width - f.r; f.vx = -Math.abs(f.vx) * 0.5; }
      if (f.vy < 0 && f.y < f.r && f.y > -f.r) { f.y = f.r; f.vy = -f.vy * 0.4; }
      if (f.y < -120) { f.y = -120; f.vy = Math.max(0, f.vy); }

      const floor = this.surfaceY(f.x) - f.r * 0.5;
      if (f.y >= floor) {
        if (f.vy > 170) {
          f.y = floor;
          f.vy *= -0.25;
          f.vx *= 0.6;
          continue;
        }
        this.deposit(f);
        if (f.extra) this.remove(i);
        else this.spawn(f, false);
      }
    }

    this.collide();
    this.rollBalls(dt, pointer);
    this.settle(dt);
    this.disturbPile(pointer);
  }

  private pushByPointer(f: Flake, pointer: Pointer, dt: number): void {
    const strength = this.params.repulsion / 100;
    if (!pointer.active || strength === 0) return;
    const sx = pointer.x - pointer.px;
    const sy = pointer.y - pointer.py;
    const length = sx * sx + sy * sy;
    const t = length > 0 ? Math.min(1, Math.max(0, ((f.x - pointer.px) * sx + (f.y - pointer.py) * sy) / length)) : 0;
    const dx = f.x - (pointer.px + sx * t);
    const dy = f.y - (pointer.py + sy * t);
    const pace = Math.min(2500, Math.hypot(pointer.vx, pointer.vy));
    const radius = 75 + pace * 0.035;
    const distSq = dx * dx + dy * dy;
    if (distSq >= radius * radius) return;
    const dist = Math.sqrt(distSq);
    const nx = dist > 0.01 ? dx / dist : 0;
    const ny = dist > 0.01 ? dy / dist : -1;
    const falloff = 1 - dist / radius;
    const force = strength * (650 + pace * 2.2) * falloff;
    f.vx += (nx * force + pointer.vx * falloff * 2.2 * strength) * dt;
    f.vy += (ny * force + pointer.vy * falloff * 2.2 * strength) * dt;
    // Solid core: a flake never sits under the cursor tip.
    const core = 16 * Math.min(1, strength) + f.r;
    if (dist < core) {
      f.x += nx * (core - dist);
      f.y += ny * (core - dist);
    }
  }

  private deposit(f: Flake): void {
    const max = this.maxDepth;
    if (max === 0) return;
    const centre = Math.round(f.x / COLUMN);
    const area = f.r * f.r * (2 + this.params.accumulation * 0.09);
    const spread = 9;
    for (let o = -spread; o <= spread; o += 1) {
      const i = centre + o;
      if (i < 0 || i >= this.pile.length) continue;
      const share = (spread + 1 - Math.abs(o)) / ((spread + 1) * (spread + 1));
      const height = this.pile[i]!;
      this.pile[i] = Math.max(height, Math.min(this.capAt(i), height + (area / COLUMN) * share));
    }
  }

  /** Avalanche steep slopes and let the layer shrink when the limit is lowered. */
  private settle(dt: number): void {
    const pile = this.pile;
    const slope = 1.1;
    this.flip = !this.flip;
    for (let n = 0; n < pile.length - 1; n += 1) {
      const i = this.flip ? n : pile.length - 2 - n;
      const difference = pile[i]! - pile[i + 1]!;
      // Steep steps slide at once; gentle ones round off slowly.
      const moved = Math.abs(difference) > slope
        ? (Math.abs(difference) - slope) * 0.25 * Math.sign(difference)
        : difference * Math.min(0.25, dt * 9);
      pile[i] = pile[i]! - moved;
      pile[i + 1] = pile[i + 1]! + moved;
    }
    for (let i = 0; i < pile.length; i += 1) {
      const cap = this.capAt(i);
      if (pile[i]! > cap) pile[i] = Math.max(cap, pile[i]! - 40 * dt);
    }
  }

  private disturbPile(pointer: Pointer): void {
    const strength = this.params.repulsion / 100;
    if (!pointer.active || strength === 0) return;
    if (Math.hypot(pointer.vx, pointer.vy) < SCATTER_SPEED || pointer.y < this.surfaceY(pointer.x) - 10) return;
    const centre = Math.round(pointer.x / COLUMN);
    let lifted = 0;
    for (let o = -6; o <= 6; o += 1) {
      const i = centre + o;
      if (i < 0 || i >= this.pile.length) continue;
      const take = Math.min(this.pile[i]!, strength * 1.6 * (1 - Math.abs(o) / 7));
      this.pile[i] = this.pile[i]! - take;
      lifted += take;
    }
    if (lifted > 2 && this.extras < MAX_EXTRA && this.random() < 0.5) {
      const f = this.spawn(null, false);
      f.x = Math.min(this.width - f.r, Math.max(f.r, pointer.x + this.range(-18, 18)));
      f.y = this.surfaceY(f.x) - f.r - 4;
      f.vx = pointer.vx * 0.15 + this.range(-60, 60);
      f.vy = -this.range(60, 190);
      f.extra = true;
      this.flakes.push(f);
      this.extras += 1;
    }
  }

  ballY(ball: Snowball): number {
    return this.surfaceY(ball.x) - ball.r * 0.8;
  }

  private rollBalls(dt: number, pointer: Pointer): void {
    if (this.maxDepth === 0) {
      this.balls.length = 0;
      return;
    }
    const pace = Math.abs(pointer.vx);
    const pushing = pointer.active && pace > 40 && Math.hypot(pointer.vx, pointer.vy) < SCATTER_SPEED;
    let held = false;
    for (let i = this.balls.length - 1; i >= 0; i -= 1) {
      const ball = this.balls[i]!;
      // Anywhere from just above the ball down to the window edge grabs it.
      if (pushing && !held && Math.abs(pointer.x - ball.x) < ball.r + 45 && pointer.y > this.ballY(ball) - ball.r - 22) {
        held = true;
        // The ball is drawn towards a spot just ahead of the cursor, so it cannot be left behind.
        const target = pointer.x + Math.sign(pointer.vx) * ball.r * 0.5;
        ball.vx = pointer.vx + (target - ball.x) * 10;
      }
      ball.vx *= Math.exp(-1.4 * dt);
      const from = ball.x;
      ball.x += ball.vx * dt;
      if (ball.x < ball.r || ball.x > this.width - ball.r) {
        ball.x = Math.min(this.width - ball.r, Math.max(ball.r, ball.x));
        ball.vx *= -0.4;
      }
      const travelled = ball.x - from;
      ball.rot += travelled / ball.r;
      this.gather(ball, Math.abs(travelled));
      if (ball.r >= BURST_RADIUS) {
        this.burst(ball);
        this.balls.splice(i, 1);
      }
    }
    // Start a new ball just ahead of a cursor that ploughs through the layer.
    if (!pushing || held) return;
    const ground = this.surfaceY(pointer.x);
    if (this.height - ground < 6 || pointer.y < ground - 8) return;
    if (this.balls.length >= MAX_BALLS) this.balls.shift();
    const r = 7;
    const x = Math.min(this.width - r, Math.max(r, pointer.x + Math.sign(pointer.vx) * 10));
    this.balls.push({ x, vx: pointer.vx, r, rot: 0 });
  }

  /** Moves snow from under the ball into the ball. */
  private gather(ball: Snowball, distance: number): void {
    if (distance <= 0) return;
    const from = Math.max(0, Math.floor((ball.x - ball.r * 0.6) / COLUMN));
    const to = Math.min(this.pile.length - 1, Math.ceil((ball.x + ball.r * 0.6) / COLUMN));
    let area = 0;
    for (let i = from; i <= to; i += 1) {
      const take = Math.min(this.pile[i]!, distance * 0.18);
      this.pile[i] = this.pile[i]! - take;
      area += take * COLUMN;
    }
    ball.r = Math.sqrt(ball.r * ball.r + area * 0.22);
  }

  private burst(ball: Snowball): void {
    const y = this.ballY(ball);
    for (let i = 0; i < 70; i += 1) {
      const f = this.spawn(null, false);
      const angle = this.range(Math.PI, Math.PI * 2);
      const speed = this.range(80, 340);
      f.x = Math.min(this.width - f.r, Math.max(f.r, ball.x + Math.cos(angle) * ball.r));
      f.y = Math.min(y + Math.sin(angle) * ball.r, this.surfaceY(f.x) - f.r - 2);
      f.vx = Math.cos(angle) * speed + ball.vx * 0.3;
      f.vy = Math.sin(angle) * speed;
      f.extra = true;
      this.flakes.push(f);
      this.extras += 1;
    }
  }

  /** Spatial grid with reused typed arrays: no allocations per frame in the steady state. */
  private collide(): void {
    const strength = this.params.collision / 100;
    const count = this.flakes.length;
    if (strength === 0 || count < 2) return;
    const cell = 16 * Math.max(1, this.params.size / 100);
    const columns = Math.ceil(this.width / cell) + 2;
    const rows = Math.ceil((this.height + 130) / cell) + 2;
    if (this.gridHead.length < columns * rows) this.gridHead = new Int32Array(columns * rows);
    if (this.gridNext.length < count) this.gridNext = new Int32Array(count * 2);
    const head = this.gridHead;
    const next = this.gridNext;
    head.fill(-1, 0, columns * rows);
    for (let i = 0; i < count; i += 1) {
      const f = this.flakes[i]!;
      const gx = Math.min(columns - 2, Math.max(0, Math.floor(f.x / cell)));
      const gy = Math.min(rows - 2, Math.max(0, Math.floor((f.y + 130) / cell)));
      const slot = gy * columns + gx;
      // Only earlier flakes are linked, so every pair is visited once.
      for (let oy = -1; oy <= 1; oy += 1) {
        for (let ox = -1; ox <= 1; ox += 1) {
          const other = (gy + oy) * columns + gx + ox;
          if (other < 0 || other >= columns * rows) continue;
          for (let j = head[other]!; j !== -1; j = next[j]!) this.resolve(this.flakes[j]!, f, strength);
        }
      }
      next[i] = head[slot]!;
      head[slot] = i;
    }
  }

  private resolve(a: Flake, b: Flake, strength: number): void {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const min = a.r + b.r;
    const distSq = dx * dx + dy * dy;
    if (distSq >= min * min || distSq < 1e-6) return;
    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const ny = dy / dist;
    const massA = a.r * a.r;
    const massB = b.r * b.r;
    const shareA = massB / (massA + massB);
    const push = (min - dist) * (0.3 + strength * 0.7);
    a.x -= nx * push * shareA;
    a.y -= ny * push * shareA;
    b.x += nx * push * (1 - shareA);
    b.y += ny * push * (1 - shareA);
    const approach = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (approach >= 0) return;
    const impulse = -approach * (1 + strength);
    a.vx -= impulse * shareA * nx;
    a.vy -= impulse * shareA * ny;
    b.vx += impulse * (1 - shareA) * nx;
    b.vy += impulse * (1 - shareA) * ny;
    a.spin += (nx * 0.4 - ny * 0.2) * strength;
    a.spin = Math.max(-2, Math.min(2, a.spin));
  }
}
