import {
  Color,
  DynamicDrawUsage,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
} from 'three';

/** Ground under a ball: height and surface normal, or null off the map. */
export type BallGround = (x: number, z: number) => { height: number; normal: { x: number; y: number; z: number } } | null;

export interface SnowballsOptions {
  /** Hard cap on live balls. The pool never grows; the oldest is reused. */
  maxBalls?: number;
}

/** One ball or clump of snow. */
export interface BallSpawn {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Starting radius, metres. */
  radius: number;
  /** Radius gained per metre rolled in loose snow (0 for a chunk that does not grow). */
  grow: number;
  /** Largest the ball may grow to, metres. */
  maxRadius?: number;
  /** Seconds before it fades out, whatever it is doing. */
  life: number;
  /**
   * Breaks apart when it lands (snow off a branch, a clump thrown out of a
   * landing) unless it lands on a slope steep enough to keep rolling.
   */
  fragile?: boolean;
}

interface Ball {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  grow: number;
  maxRadius: number;
  age: number;
  life: number;
  fragile: boolean;
  airborne: boolean;
  /** Metres rolled since the last dot in the snow. */
  sinceDot: number;
  /** Seconds spent nearly still; a ball that stops settles and fades. */
  still: number;
  /** Shrinks to nothing over this many seconds once it has stopped or broken up. */
  fade: number;
  spin: Quaternion;
  squash: Vector3;
  alive: boolean;
  born: number;
}

const GRAVITY = 9.81;
/**
 * Rolling resistance of a ball in snow, as a share of its weight. With the 5/7
 * rolling share, 0.24 stops a small ball on anything under about 19 degrees,
 * roughly where real roller balls give up. Bigger balls plough deeper, so they
 * stop on steeper ground (see `roll`).
 */
const ROLL_RESIST = 0.24;
/** Share of slope gravity that becomes rolling acceleration (a solid sphere is 5/7). */
const ROLL_SHARE = 5 / 7;
/** How far a ball's centre sits above the snow surface, as a share of its radius (it rides part buried). */
const RIDE = 0.62;

/**
 * Snowballs and clumps: little spheres of snow that break off the outside of
 * a turn in deep snow, roll down the fall line growing as they go, leave a
 * line of dots and settle or break apart. Also used for clumps thrown out of
 * a deep landing and snow dropping off branches. Visual only: nothing reads
 * them back into the sim.
 *
 * One instanced draw call (plus one in the shadow pass when shadows are on).
 */
export class Snowballs {
  readonly object: InstancedMesh;
  /** A ball pressed a dot into the snow at (x, z) with this radius. */
  onDot: ((x: number, z: number, radius: number) => void) | null = null;
  /** A ball broke apart at (x, y, z). `radius` is its size, `vx`/`vz` its speed along the ground. */
  onBreak: ((x: number, y: number, z: number, radius: number, vx: number, vz: number) => void) | null = null;

  private readonly pool: Ball[] = [];
  private readonly max: number;
  private births = 0;
  private live = 0;
  private readonly matrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly scale = new Vector3();
  private readonly axis = new Vector3();
  private readonly turn = new Quaternion();
  private readonly tone = new Color();

  constructor(options: SnowballsOptions = {}) {
    this.max = Math.max(1, options.maxBalls ?? 24);
    // A lumpy ball: a low icosphere with its vertices pushed in and out a little.
    const geometry = new IcosahedronGeometry(1, 1);
    const positions = geometry.getAttribute('position');
    const p = new Vector3();
    for (let i = 0; i < positions.count; i += 1) {
      p.fromBufferAttribute(positions, i);
      const lump = 1 + 0.13 * Math.sin(p.x * 5.1 + p.y * 3.7) * Math.cos(p.z * 4.3 - p.x * 2.2);
      p.multiplyScalar(lump);
      positions.setXYZ(i, p.x, p.y, p.z);
    }
    geometry.computeVertexNormals();
    // A little cool emissive lifts the shaded side: snow scatters light into itself, so a
    // ball's shadow side is pale blue, not the grey plain Lambert gives it.
    const material = new MeshLambertMaterial({ color: new Color(0.9, 0.93, 0.97), emissive: new Color(0.2, 0.24, 0.3) });
    this.object = new InstancedMesh(geometry, material, this.max);
    this.object.name = 'snowballs';
    this.object.instanceMatrix.setUsage(DynamicDrawUsage);
    this.object.count = 0;
    this.object.frustumCulled = false;
    this.object.castShadow = true;
    for (let i = 0; i < this.max; i += 1) {
      this.pool.push({
        x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, radius: 0, grow: 0, maxRadius: 0, age: 0, life: 0,
        fragile: false, airborne: false, sinceDot: 0, still: 0, fade: 0,
        spin: new Quaternion(), squash: new Vector3(1, 1, 1), alive: false, born: 0,
      });
      // Snow in the shade of the ball reads bluer; a little per-ball tone breaks up a group.
      this.object.setColorAt(i, this.tone.setRGB(1, 1, 1));
    }
  }

  /** Live balls, for the perf overlay and headless checks. */
  get alive(): number {
    return this.live;
  }

  /** Free slots, so a caller can ration a burst. */
  get free(): number {
    return this.max - this.live;
  }

  spawn(s: BallSpawn): void {
    const ball = this.acquire();
    ball.x = s.x;
    ball.y = s.y;
    ball.z = s.z;
    ball.vx = s.vx;
    ball.vy = s.vy;
    ball.vz = s.vz;
    ball.radius = s.radius;
    ball.grow = s.grow;
    ball.maxRadius = Math.max(s.radius, s.maxRadius ?? s.radius * 4);
    ball.age = 0;
    ball.life = s.life;
    ball.fragile = s.fragile ?? false;
    ball.airborne = true;
    ball.sinceDot = 0;
    ball.still = 0;
    ball.fade = 0;
    ball.spin.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    ball.squash.set(0.92 + Math.random() * 0.16, 0.86 + Math.random() * 0.14, 0.92 + Math.random() * 0.16);
    ball.alive = true;
    ball.born = this.births++;
    const shade = 0.94 + Math.random() * 0.06;
    this.object.setColorAt(this.pool.indexOf(ball), this.tone.setRGB(shade, shade, shade * 1.01));
    if (this.object.instanceColor) this.object.instanceColor.needsUpdate = true;
  }

  clear(): void {
    for (const ball of this.pool) ball.alive = false;
    this.live = 0;
    this.object.count = 0;
  }

  update(dt: number, ground: BallGround | null): void {
    const step = Math.min(Math.max(dt, 0), 0.05);
    this.groundHeight = ground;
    let n = 0;
    for (let i = 0; i < this.pool.length; i += 1) {
      const ball = this.pool[i];
      if (!ball.alive) continue;
      ball.age += step;
      const below = ground?.(ball.x, ball.z) ?? null;
      if (!below || ball.age >= ball.life + 0.6) {
        ball.alive = false;
        continue;
      }
      if (ball.fade > 0 || ball.age >= ball.life) {
        // Settled or broken: sink and shrink away where it is.
        ball.fade += step;
        if (ball.fade >= 0.6) {
          ball.alive = false;
          continue;
        }
      } else if (ball.airborne) {
        this.fly(ball, step, below);
      } else {
        this.roll(ball, step, below);
      }
      if (!ball.alive) continue;
      // Spin with the distance rolled; airborne balls keep their tumble.
      const speed = Math.hypot(ball.vx, ball.vz);
      if (speed > 1e-3 && ball.fade === 0) {
        this.axis.set(ball.vz / speed, 0, -ball.vx / speed);
        this.turn.setFromAxisAngle(this.axis, (speed * step) / Math.max(ball.radius, 0.02));
        ball.spin.premultiply(this.turn);
      }
      const shrink = ball.fade > 0 ? 1 - ball.fade / 0.6 : Math.min(1, ball.age / 0.08);
      const r = ball.radius * shrink;
      this.position.set(ball.x, ball.y - (ball.fade > 0 ? ball.radius * ball.fade * 0.6 : 0), ball.z);
      this.scale.copy(ball.squash).multiplyScalar(Math.max(r, 1e-4));
      this.matrix.compose(this.position, ball.spin, this.scale);
      // Pack live balls at the front of the instance buffer, keeping colour with the slot.
      if (n !== i) this.swap(n, i);
      this.object.setMatrixAt(n, this.matrix);
      n += 1;
    }
    this.live = n;
    this.object.count = n;
    if (n > 0) this.object.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.object.geometry.dispose();
    (this.object.material as MeshLambertMaterial).dispose();
    this.object.dispose();
  }

  private fly(ball: Ball, step: number, below: { height: number; normal: { x: number; y: number; z: number } }): void {
    ball.vy -= GRAVITY * step;
    const drag = Math.exp(-0.25 * step);
    ball.vx *= drag;
    ball.vz *= drag;
    ball.x += ball.vx * step;
    ball.y += ball.vy * step;
    ball.z += ball.vz * step;
    const rest = below.height + ball.radius * RIDE;
    if (ball.y > rest) return;
    const n = below.normal;
    const fall = -ball.vy;
    ball.y = rest;
    // A fragile clump bursts where it lands unless the slope is steep enough to carry it on.
    if (ball.fragile && (n.y > 0.9 || fall > 4)) {
      this.dot(ball);
      this.break(ball);
      return;
    }
    ball.airborne = false;
    // Landing in snow eats most of the speed into the slope and some along it.
    ball.vx *= 0.55;
    ball.vz *= 0.55;
    ball.vy = -(n.x * ball.vx + n.z * ball.vz) / Math.max(0.15, n.y);
    this.dot(ball);
  }

  private roll(ball: Ball, step: number, below: { height: number; normal: { x: number; y: number; z: number } }): void {
    const n = below.normal;
    const ny = Math.max(0.15, n.y);
    // Slope gravity along the ground (its horizontal part), and resistance against the motion.
    let ax = GRAVITY * n.x * ny * ROLL_SHARE;
    let az = GRAVITY * n.z * ny * ROLL_SHARE;
    const speed = Math.hypot(ball.vx, ball.vz);
    // Bigger balls plough a deeper groove, so they slow sooner.
    // Horizontal share of the resistance along the slope (cos twice: weight onto the slope, then back to level).
    const resist = GRAVITY * ny * ny * (ROLL_RESIST + Math.min(0.08, ball.radius * 0.3));
    if (speed > 1e-3) {
      ax -= (ball.vx / speed) * resist;
      az -= (ball.vz / speed) * resist;
    } else {
      const pull = Math.hypot(ax, az);
      if (pull <= resist) {
        ax = 0;
        az = 0;
      } else {
        ax *= 1 - resist / pull;
        az *= 1 - resist / pull;
      }
    }
    const before = speed;
    ball.vx += ax * step;
    ball.vz += az * step;
    // Resistance can stop a ball but never push it backwards.
    if (before > 1e-3 && ball.vx * (ball.vx - ax * step) + ball.vz * (ball.vz - az * step) < 0) {
      ball.vx = 0;
      ball.vz = 0;
    }
    // Ploughing snow: drag grows with speed, so a ball tops out at a few metres a second.
    const drag = Math.exp(-(0.08 + 0.05 * Math.hypot(ball.vx, ball.vz)) * step);
    ball.vx *= drag;
    ball.vz *= drag;
    const moved = Math.hypot(ball.vx, ball.vz) * step;
    const lastHeight = below.height;
    ball.x += ball.vx * step;
    ball.z += ball.vz * step;
    // Grow as it picks up snow, slower as it nears its largest.
    if (ball.grow > 0) ball.radius = Math.min(ball.maxRadius, ball.radius + ball.grow * moved * (1 - ball.radius / ball.maxRadius) * 2);
    const next = this.groundOrNull(ball, lastHeight);
    ball.y = next + ball.radius * RIDE;
    ball.vy = (next - lastHeight) / Math.max(step, 1e-4);
    ball.sinceDot += moved;
    // Dots a little more than a ball apart: the lumps press in as it turns over.
    if (ball.sinceDot >= ball.radius * 2.4 + 0.06) {
      ball.sinceDot = 0;
      this.dot(ball);
    }
    if (Math.hypot(ball.vx, ball.vz) < 0.2) {
      ball.still += step;
      // Stopped: it stays as a small lump for a while, then goes.
      if (ball.still > 0.3 && ball.life - ball.age > 4) ball.life = ball.age + 4;
    } else ball.still = 0;
  }

  /** Height under the ball after it moved (keeps the last height if the sampler fails). */
  private groundHeight: BallGround | null = null;
  private groundOrNull(ball: Ball, fallback: number): number {
    return this.groundHeight?.(ball.x, ball.z)?.height ?? fallback;
  }

  private dot(ball: Ball): void {
    this.onDot?.(ball.x, ball.z, ball.radius);
  }

  private break(ball: Ball): void {
    this.onBreak?.(ball.x, ball.y, ball.z, ball.radius, ball.vx, ball.vz);
    ball.fade = 0.3;
    ball.vx = ball.vz = ball.vy = 0;
  }

  private acquire(): Ball {
    let oldest = this.pool[0];
    for (const ball of this.pool) {
      if (!ball.alive) return ball;
      if (ball.born < oldest.born) oldest = ball;
    }
    return oldest;
  }

  /** Keep the slot order in step with the instance buffer, colours included. */
  private swap(a: number, b: number): void {
    const t = this.pool[a];
    this.pool[a] = this.pool[b];
    this.pool[b] = t;
    const colors = this.object.instanceColor;
    if (colors) {
      const array = colors.array as Float32Array;
      for (let k = 0; k < 3; k += 1) {
        const v = array[a * 3 + k];
        array[a * 3 + k] = array[b * 3 + k];
        array[b * 3 + k] = v;
      }
      colors.needsUpdate = true;
    }
  }
}
