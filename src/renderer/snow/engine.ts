import type { Quality, SnowSettings } from '../../shared/settings.ts';
import { COLUMN, SnowWorld, type Pointer } from './physics.ts';
import { createSprites } from './sprites.ts';

const PROFILES: Record<Quality, { dpr: number; fps: number }> = {
  low: { dpr: 1, fps: 30 },
  medium: { dpr: 1.5, fps: 60 },
  high: { dpr: 3, fps: 0 }
};

export class SnowEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly world: SnowWorld;
  private readonly pointer: Pointer = { active: false, x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0 };
  private settings: SnowSettings;
  private sprites = createSprites(true);
  private dark = true;
  private ratio = 1;
  private frame = 0;
  private last = 0;
  private suspended = false;
  private lastMove = 0;
  private drawn = 0;
  private outline = new Float32Array(0);
  private fpsSince = 0;
  fps = 0;

  constructor(canvas: HTMLCanvasElement, settings: SnowSettings) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.settings = { ...settings };
    this.world = new SnowWorld(settings, window.innerWidth, window.innerHeight);
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.watchPixelRatio();
    window.addEventListener('pointermove', (event) => this.move(event), { passive: true });
    window.addEventListener('pointerdown', (event) => this.move(event), { passive: true });
    document.documentElement.addEventListener('pointerleave', () => { this.pointer.active = false; });
    window.addEventListener('blur', () => { this.pointer.active = false; });
  }

  get running(): boolean { return this.frame !== 0; }
  get count(): number { return this.settings.enabled ? this.world.flakes.length : 0; }
  /** Read-only view used by diagnostics and tests. */
  get snapshot(): SnowWorld { return this.world; }

  configure(settings: SnowSettings, dark: boolean): void {
    const qualityChanged = settings.quality !== this.settings.quality;
    if (this.settings.enabled && !settings.enabled) this.world.reset();
    this.settings = { ...settings };
    this.world.setParams(settings);
    if (dark !== this.dark) {
      this.dark = dark;
      this.sprites = createSprites(dark);
    }
    if (qualityChanged) this.resize();
    this.schedule();
  }

  /** Stops the loop completely while the window cannot be seen. */
  setSuspended(suspended: boolean): void {
    this.suspended = suspended;
    this.schedule();
  }

  reset(): void {
    this.world.reset();
  }

  private schedule(): void {
    const shouldRun = this.settings.enabled && !this.suspended;
    if (shouldRun && !this.frame) {
      this.last = 0;
      this.frame = requestAnimationFrame(this.tick);
    } else if (!shouldRun && this.frame) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      this.fps = 0;
    }
    if (!this.settings.enabled) this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  private watchPixelRatio(): void {
    // Fires when the window moves to a monitor with another scale factor.
    matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener('change', () => {
      this.resize();
      this.watchPixelRatio();
    }, { once: true });
  }

  private resize(): void {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.ratio = Math.min(window.devicePixelRatio || 1, PROFILES[this.settings.quality].dpr);
    this.canvas.width = Math.round(width * this.ratio);
    this.canvas.height = Math.round(height * this.ratio);
    this.world.resize(width, height);
  }

  private move(event: PointerEvent): void {
    const p = this.pointer;
    const elapsed = Math.max(8, event.timeStamp - this.lastMove) / 1000;
    if (p.active && event.timeStamp - this.lastMove < 120) {
      p.vx += ((event.clientX - p.x) / elapsed - p.vx) * 0.5;
      p.vy += ((event.clientY - p.y) / elapsed - p.vy) * 0.5;
    } else {
      p.vx = p.vy = 0;
      p.px = event.clientX;
      p.py = event.clientY;
    }
    p.x = event.clientX;
    p.y = event.clientY;
    p.active = true;
    this.lastMove = event.timeStamp;
  }

  private readonly tick = (time: number): void => {
    this.frame = requestAnimationFrame(this.tick);
    const { fps } = PROFILES[this.settings.quality];
    if (this.last && fps && time - this.last < 1000 / fps - 2) return;
    const dt = this.last ? (time - this.last) / 1000 : 1 / 60;
    this.last = time;

    this.world.update(dt, this.pointer);
    this.pointer.px = this.pointer.x;
    this.pointer.py = this.pointer.y;
    const decay = Math.exp(-dt * 8);
    this.pointer.vx *= decay;
    this.pointer.vy *= decay;
    this.draw();

    this.drawn += 1;
    if (time - this.fpsSince >= 1000) {
      this.fps = Math.round((this.drawn * 1000) / (time - this.fpsSince));
      this.fpsSince = time;
      this.drawn = 0;
    }
  };

  private draw(): void {
    const { ctx, world, ratio } = this;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, world.width, world.height);
    this.drawPile();
    this.drawBalls();
    for (const f of world.flakes) {
      const sprite = this.sprites[f.kind]![f.variant]!;
      const size = f.r * 2.4;
      const cos = Math.cos(f.rot) * ratio;
      const sin = Math.sin(f.rot) * ratio;
      ctx.globalAlpha = f.alpha;
      ctx.setTransform(cos, sin, -sin, cos, f.x * ratio, f.y * ratio);
      ctx.drawImage(sprite, -size / 2, -size / 2, size, size);
    }
    ctx.globalAlpha = 1;
  }

  /** Averages neighbouring columns for drawing only; the simulation keeps its own values. */
  private smoothed(pile: Float32Array): Float32Array {
    if (this.outline.length !== pile.length) this.outline = new Float32Array(pile.length);
    const reach = 5;
    const last = pile.length - 1;
    for (let i = 0; i <= last; i += 1) {
      let sum = 0;
      let weight = 0;
      for (let o = -reach; o <= reach; o += 1) {
        const share = reach + 1 - Math.abs(o);
        sum += pile[Math.min(last, Math.max(0, i + o))]! * share;
        weight += share;
      }
      this.outline[i] = sum / weight;
    }
    return this.outline;
  }

  private drawBalls(): void {
    const { ctx, world } = this;
    for (const ball of world.balls) {
      const y = world.ballY(ball);
      const shade = ctx.createRadialGradient(ball.x - ball.r * 0.35, y - ball.r * 0.4, ball.r * 0.1, ball.x, y, ball.r);
      shade.addColorStop(0, '#ffffff');
      shade.addColorStop(1, this.dark ? '#9dc2e6' : '#a9c9e8');
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.arc(ball.x, y, ball.r, 0, Math.PI * 2);
      ctx.fill();
      if (!this.dark) {
        ctx.strokeStyle = 'rgba(100,150,200,0.7)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      // Packed clumps turn with the ball so the rolling is visible.
      ctx.fillStyle = 'rgba(120,165,210,0.45)';
      for (const [angle, distance] of [[0, 0.55], [2.2, 0.68], [4.1, 0.4]] as const) {
        ctx.beginPath();
        ctx.arc(ball.x + Math.cos(angle + ball.rot) * ball.r * distance, y + Math.sin(angle + ball.rot) * ball.r * distance, ball.r * 0.13, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawPile(): void {
    const { ctx, world } = this;
    if (!world.pile.some((depth) => depth > 0.4)) return;
    const pile = this.smoothed(world.pile);
    const surface = new Path2D();
    // Quadratic curves through column midpoints give a soft outline.
    surface.moveTo(0, world.height - pile[0]! + 0.5);
    for (let i = 1; i < pile.length - 1; i += 1) {
      const y = world.height - pile[i]!;
      const nextY = world.height - pile[i + 1]!;
      surface.quadraticCurveTo(i * COLUMN, y + 0.5, (i + 0.5) * COLUMN, (y + nextY) / 2 + 0.5);
    }
    surface.lineTo(world.width, world.height - pile[pile.length - 1]! + 0.5);
    const body = new Path2D(surface);
    body.lineTo(world.width, world.height + 2);
    body.lineTo(0, world.height + 2);
    body.closePath();
    const gradient = ctx.createLinearGradient(0, world.height - Math.max(20, world.maxDepth), 0, world.height);
    const [top, bottom] = this.dark
      ? ['rgba(236,247,255,0.92)', 'rgba(146,188,226,0.55)']
      : ['rgba(255,255,255,0.98)', 'rgba(168,200,232,0.85)'];
    gradient.addColorStop(0, top!);
    gradient.addColorStop(1, bottom!);
    ctx.fillStyle = gradient;
    ctx.fill(body);
    ctx.strokeStyle = this.dark ? 'rgba(255,255,255,0.85)' : 'rgba(110,160,210,0.6)';
    ctx.lineWidth = 1.2;
    ctx.stroke(surface);
  }
}
