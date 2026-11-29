import { describe, expect, it } from 'vitest'
import { Snowballs, type BallGround } from '../src/fx/particles/Snowballs'

/** A plane falling toward +Z at `deg` degrees. */
function plane(deg: number): BallGround {
  const a = (deg * Math.PI) / 180
  const normal = { x: 0, y: Math.cos(a), z: Math.sin(a) }
  return (_x, z) => ({ height: -Math.tan(a) * z, normal })
}

function run(balls: Snowballs, ground: BallGround, seconds: number) {
  for (let t = 0; t < seconds; t += 1 / 60) balls.update(1 / 60, ground)
}

describe('snowballs', () => {
  it('rolls down a steep slope, grows and leaves dots behind', () => {
    const balls = new Snowballs({ maxBalls: 4 })
    const dots: number[] = []
    balls.onDot = (_x, z) => dots.push(z)
    balls.spawn({ x: 0, y: 0.1, z: 0, vx: 0.5, vy: 0.5, vz: 0, radius: 0.05, grow: 0.02, maxRadius: 0.25, life: 10 })
    run(balls, plane(35), 3)
    expect(balls.alive).toBe(1)
    expect(dots.length).toBeGreaterThan(5)
    // Downhill, in order.
    expect(dots[dots.length - 1]).toBeGreaterThan(4)
    for (let i = 1; i < dots.length; i++) expect(dots[i]).toBeGreaterThanOrEqual(dots[i - 1] - 0.01)
  })

  it('stops on a gentle slope instead of rolling forever', () => {
    const balls = new Snowballs({ maxBalls: 2 })
    let last = 0
    balls.onDot = (_x, z) => { last = z }
    balls.spawn({ x: 0, y: 0.1, z: 0, vx: 0, vy: 0, vz: 3, radius: 0.06, grow: 0, life: 20 })
    run(balls, plane(10), 6)
    const settled = last
    run(balls, plane(10), 2)
    expect(last).toBe(settled)
    expect(settled).toBeLessThan(6)
    // A stopped ball fades out within a few seconds.
    run(balls, plane(10), 6)
    expect(balls.alive).toBe(0)
  })

  it('a fragile clump breaks where it lands on gentle snow', () => {
    const balls = new Snowballs({ maxBalls: 2 })
    const breaks: number[] = []
    balls.onBreak = (_x, y) => breaks.push(y)
    balls.spawn({ x: 0, y: 4, z: 0, vx: 0, vy: 0, vz: 0, radius: 0.08, grow: 0, life: 5, fragile: true })
    run(balls, plane(5), 2)
    expect(breaks.length).toBe(1)
    expect(balls.alive).toBe(0)
  })

  it('never holds more than its pool', () => {
    const balls = new Snowballs({ maxBalls: 3 })
    for (let i = 0; i < 10; i++) balls.spawn({ x: i, y: 0.1, z: 0, vx: 0, vy: 0, vz: 0, radius: 0.05, grow: 0, life: 5 })
    balls.update(1 / 60, plane(30))
    expect(balls.alive).toBe(3)
    expect(balls.object.count).toBe(3)
  })
})
