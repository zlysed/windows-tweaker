/** Flake shapes are painted once and then reused, which is far cheaper than per-frame paths and shadows. */
const SIZE = 64;
const C = SIZE / 2;

function glow(ctx: CanvasRenderingContext2D, radius: number, inner: number, rgb: string): void {
  const gradient = ctx.createRadialGradient(C, C, 0, C, C, radius);
  gradient.addColorStop(0, `rgba(${rgb},${inner})`);
  gradient.addColorStop(0.45, `rgba(${rgb},${inner * 0.55})`);
  gradient.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, SIZE, SIZE);
}

function arms(ctx: CanvasRenderingContext2D, length: number, width: number, branches: ReadonlyArray<readonly [number, number]>): void {
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  for (let arm = 0; arm < 6; arm += 1) {
    ctx.save();
    ctx.translate(C, C);
    ctx.rotate((arm * Math.PI) / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -length);
    for (const [at, reach] of branches) {
      ctx.moveTo(-reach, -length * at - reach);
      ctx.lineTo(0, -length * at);
      ctx.lineTo(reach, -length * at - reach);
    }
    ctx.stroke();
    ctx.restore();
  }
}

function hexagon(ctx: CanvasRenderingContext2D, radius: number): void {
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const angle = (i * Math.PI) / 3;
    ctx.lineTo(C + Math.sin(angle) * radius, C - Math.cos(angle) * radius);
  }
  ctx.closePath();
}

export function createSprites(dark: boolean): HTMLCanvasElement[][] {
  const rgb = dark ? '232,245,255' : '86,142,204';
  const paint = (draw: (ctx: CanvasRenderingContext2D, variant: number) => void) =>
    [0, 1].map((variant) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = SIZE;
      const ctx = canvas.getContext('2d')!;
      ctx.strokeStyle = ctx.fillStyle = `rgb(${rgb})`;
      draw(ctx, variant);
      return canvas;
    });

  return [
    paint((ctx, v) => glow(ctx, v ? 26 : 30, 1, rgb)),
    paint((ctx, v) => {
      glow(ctx, 30, 0.35, rgb);
      ctx.fillStyle = `rgba(${rgb},0.8)`;
      const blobs = v ? [[-6, -3, 11], [7, 1, 9], [-1, 8, 8], [3, -8, 6]] : [[0, 0, 12], [9, -6, 7], [-8, 6, 8], [-7, -8, 5]];
      for (const [x, y, r] of blobs) {
        ctx.beginPath();
        ctx.arc(C + x!, C + y!, r!, 0, Math.PI * 2);
        ctx.fill();
      }
    }),
    paint((ctx, v) => {
      glow(ctx, 31, 0.22, rgb);
      hexagon(ctx, v ? 17 : 14);
      ctx.fillStyle = `rgba(${rgb},0.3)`;
      ctx.fill();
      ctx.lineWidth = 2.6;
      ctx.stroke();
      arms(ctx, v ? 24 : 27, 2.6, v ? [] : [[0.72, 4]]);
    }),
    paint((ctx, v) => {
      glow(ctx, 31, 0.18, rgb);
      arms(ctx, 29, 3, v ? [[0.4, 7], [0.68, 5]] : [[0.55, 9], [0.82, 4]]);
      hexagon(ctx, 5);
      ctx.fill();
    })
  ];
}
