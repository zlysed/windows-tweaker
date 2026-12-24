import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BURST_RADIUS, SnowWorld, type Pointer } from '../src/renderer/snow/physics.ts';
import { DEFAULT_SETTINGS } from '../src/shared/settings.ts';

const idle: Pointer = { active: false, x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0 };
const make = (overrides = {}) => {
  let seed = 1;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const params = { ...DEFAULT_SETTINGS.snow, ...overrides };
  return { params, world: new SnowWorld(params, 800, 600, random) };
};
const run = (world: SnowWorld, seconds: number, pointer = idle) => {
  for (let i = 0; i < seconds * 60; i += 1) world.update(1 / 60, pointer);
};
const depth = (world: SnowWorld) => world.pile.reduce((a, b) => a + b, 0) / world.pile.length;
const meanFall = (world: SnowWorld) => world.flakes.reduce((a, f) => a + f.vy, 0) / world.flakes.length;

test('keeps the particle count and stays inside the side walls', () => {
  const { world, params } = make({ wind: 100 });
  run(world, 20);
  assert.equal(world.flakes.length, params.count);
  for (const f of world.flakes) {
    assert.ok(Number.isFinite(f.x + f.y + f.vx + f.vy));
    assert.ok(f.x >= -1 && f.x <= 801, `x=${f.x}`);
    assert.ok(f.y <= 600);
  }
});

test('snow accumulates, respects its limit and melts when switched off', () => {
  const { world, params } = make({ count: 500, accumulation: 60 });
  run(world, 60);
  assert.ok(depth(world) > 8, `depth ${depth(world)}`);
  assert.ok(Math.max(...world.pile) <= world.maxDepth + 1);
  world.setParams({ ...params, accumulation: 0 });
  run(world, 5);
  assert.ok(Math.max(...world.pile) < 0.01);
});

test('speed and gravity both change how fast flakes fall', () => {
  const measure = (overrides: object) => {
    const { world } = make({ collision: 0, ...overrides });
    run(world, 3);
    return meanFall(world);
  };
  assert.ok(measure({ speed: 200 }) > measure({ speed: 50 }) * 1.8);
  assert.ok(measure({ gravity: 250 }) > measure({ gravity: 20 }) * 1.8);
});

test('wind pushes flakes sideways in the chosen direction', () => {
  for (const wind of [-80, 80]) {
    const { world } = make({ wind, collision: 0 });
    run(world, 3);
    const mean = world.flakes.reduce((a, f) => a + f.vx, 0) / world.flakes.length;
    assert.equal(Math.sign(mean), Math.sign(wind));
  }
});

test('cursor clears its surroundings, and repulsion 0 disables that', () => {
  const near = (repulsion: number) => {
    const { world } = make({ count: 600, repulsion, collision: 0 });
    const pointer: Pointer = { active: true, x: 400, y: 300, px: 400, py: 300, vx: 0, vy: 0 };
    run(world, 2, pointer);
    return world.flakes.filter((f) => Math.hypot(f.x - 400, f.y - 300) < 30).length;
  };
  assert.ok(near(0) > 0);
  assert.equal(near(150), 0);
});

test('a fast sweep pushes harder than a slow one and reaches skipped flakes', () => {
  const push = (pace: number) => {
    const { world } = make({ count: 20, collision: 0, wind: 0 });
    const f = world.flakes[0]!;
    Object.assign(f, { x: 400, y: 330, vx: 0, vy: 0 });
    world.update(1 / 60, { active: true, px: 100, py: 300, x: 700, y: 300, vx: pace, vy: 0 });
    return Math.hypot(f.vx, f.vy);
  };
  assert.ok(push(2000) > push(100) * 2);
});

test('colliding flakes are pushed apart, strength 0 leaves them alone', () => {
  for (const collision of [0, 100]) {
    const { world } = make({ count: 20, collision, wind: 0 });
    world.flakes.forEach((f, i) => Object.assign(f, { x: 30 + i * 38, y: 100, vx: 0, vy: 0 }));
    const [a, b] = [world.flakes[0]!, world.flakes[1]!];
    Object.assign(a, { x: 500, y: 300 });
    Object.assign(b, { x: 501, y: 300 });
    world.update(1 / 60, idle);
    const gap = Math.hypot(a.x - b.x, a.y - b.y);
    if (collision) assert.ok(gap > (a.r + b.r) * 0.9, `gap ${gap}`);
    else assert.ok(gap < 3);
  }
});

test('sweeping through the snow layer kicks flakes up, which later disappear', () => {
  const { world, params } = make({ accumulation: 80 });
  world.pile.fill(40);
  for (let i = 0; i < 40; i += 1) {
    world.update(1 / 60, { active: true, px: 200 + i * 9, py: 585, x: 209 + i * 9, y: 585, vx: 1500, vy: 0 });
  }
  assert.ok(world.flakes.length > params.count);
  run(world, 40);
  assert.equal(world.flakes.length, params.count);
});

test('count changes and resizing are applied cleanly', () => {
  const { world, params } = make();
  world.setParams({ ...params, count: 50 });
  assert.equal(world.flakes.length, 50);
  run(world, 10);
  world.resize(300, 200);
  run(world, 1);
  for (const f of world.flakes) assert.ok(f.x <= 301);
});

test('dragging steadily along the bottom rolls one snowball until it bursts', () => {
  const { world, params } = make({ accumulation: 55 });
  run(world, 90);
  let x = 60;
  let direction = 1;
  let largest = 0;
  let burst = false;
  for (let i = 0; i < 2400 && !burst; i += 1) {
    if (x > 740 || x < 60) direction *= -1;
    const next = x + direction * 5;
    world.update(1 / 60, { active: true, px: x, py: 590, x: next, y: 590, vx: direction * 300, vy: 0 });
    x = next;
    const size = Math.max(0, ...world.balls.map((ball) => ball.r));
    burst = largest > BURST_RADIUS - 4 && size < largest / 2;
    largest = Math.max(largest, size);
  }
  assert.ok(burst, `largest ${largest}`);
  assert.ok(world.flakes.length > params.count);
});

test('no snowball without a snow layer or with a fast sweep', () => {
  const { world } = make({ accumulation: 80 });
  world.update(1 / 60, { active: true, px: 100, py: 598, x: 105, y: 598, vx: 300, vy: 0 });
  assert.equal(world.balls.length, 0);
  world.pile.fill(40);
  world.update(1 / 60, { active: true, px: 100, py: 580, x: 140, y: 580, vx: 2000, vy: 0 });
  assert.equal(world.balls.length, 0);
});
