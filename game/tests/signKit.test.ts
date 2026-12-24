import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RUN_COLOURS, SIGN_FONT, boardSymbol, fitText, signFont, type SignContext } from '../src/ui/signKit'
import { parkSignDetail } from '../src/world/park'

const src = new URL('../src/', import.meta.url).pathname
const read = (path: string) => readFileSync(join(src, path), 'utf8')
const files = (dir: string): string[] =>
  readdirSync(join(src, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : []))

describe('the sign kit', () => {
  it('paints signs in the menus’ own typeface', () => {
    const css = read('ui/theme.css').match(/--font:\s*([^;]+);/)?.[1]
    expect(css).toBe(SIGN_FONT)
  })

  it('is the only place a world sign picks a font', () => {
    const offenders = [...files('render'), ...files('ui')]
      .filter((f) => !f.endsWith('signKit.ts'))
      .flatMap((f) => read(f).split('\n').map((line, i) => [f, i + 1, line] as const))
      .filter(([, , line]) => /\.font\s*=\s*[`'"]/.test(line) || /Georgia|Helvetica|serif'/.test(line))
      .map(([f, n, line]) => `${f}:${n} ${line.trim()}`)
    expect(offenders).toEqual([])
  })

  it('uses the same run colours as the menus', () => {
    const css = read('ui/theme.css')
    const v = (name: string) => css.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`))?.[1]
    expect(v('run-green')).toBe(RUN_COLOURS.novice)
    expect(v('run-blue')).toBe(RUN_COLOURS.intermediate)
    expect(v('run-black')).toBe(RUN_COLOURS.advanced)
  })

  it('paints freeride lines as double black on the hill', () => {
    expect(boardSymbol('freeride')).toEqual({ shape: 'double', color: RUN_COLOURS.expert })
    expect(boardSymbol('novice')?.shape).toBe('circle')
    expect(boardSymbol(null)).toBeNull()
  })

  it('shrinks a name to fit instead of squeezing it', () => {
    const g = { font: '', measureText: (t: string) => ({ width: t.length * Number(/(\d+)px/.exec(g.font)![1]) * 0.6 }) } as unknown as SignContext
    expect(fitText(g, 'Juniper', 400, 60)).toBe(60)
    const px = fitText(g, "Grandmother's Trail", 400, 60, 20)
    expect(px).toBeLessThan(60)
    expect(g.measureText("Grandmother's Trail").width).toBeLessThanOrEqual(400)
    expect(g.font).toBe(signFont(px))
  })
})

describe('park entry boards', () => {
  const spec = (kind: string) => ({ spec: { kind } as never })
  it('say what is in the park, not the park’s name again', () => {
    expect(parkSignDetail([spec('roller'), spec('kicker'), spec('box'), spec('rail'), spec('kicker'), spec('downRail')])).toBe('Rollers · Jumps · Boxes · Rails')
    expect(parkSignDetail([])).toBe('Terrain park')
  })
})
