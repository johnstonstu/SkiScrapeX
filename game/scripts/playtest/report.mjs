/**
 * Pure helpers for the headless playtest: turn a scenario's per-frame samples
 * into metrics, sort console output into errors and known capture noise,
 * compare a run with a baseline run and write the markdown report. No browser
 * and no file access here, so tests/playtestReport.test.ts can cover it.
 */

/** One sample per frame, in this order. */
export const FRAME_FIELDS = ['t', 'x', 'y', 'z', 'grounded', 'speed', 'mode', 'crashed', 'drawCalls', 'challenge', 'washout', 'skid', 'gliding', 'boosting', 'tuck', 'heading', 'view_roll', 'view_pitch']

/** Console lines that come from headless Chromium and SwiftShader, not from the game. */
export const NOISE = [
  /GPU stall due to ReadPixels/,
  /KHR_parallel_shader_compile/,
  /wake lock/i,
  /GL Driver Message/,
  /AudioContext was not allowed to start/,
]

/** Other WebGL validation warnings: reported, not flagged. */
export const GL_WARNING = /GL_INVALID_|WebGL: INVALID_|CONTEXT_LOST/

/**
 * A picture that never reached the GPU, so whatever wears it stays flat. Up to
 * 0.9.78 this pair came and went from run to run and was put down to SwiftShader;
 * it was outfit maps arriving after the rider's first draw and failing to upload
 * (`attachLazyMaps` in render/rider/riderSkin.ts). Counted as an error.
 */
export const TEXTURE_FAIL = /Texture is immutable|Offset overflows texture dimensions/

/**
 * Metrics for one scenario. `samples` are frame rows (see FRAME_FIELDS),
 * `fps` the virtual frame rate, `from` the time in seconds the bot takes over.
 */
export function summarize(samples, { fps, from = 0, stuckSeconds = 2, stuckSpeed = 1, tricks = [] }) {
  const rows = samples.filter((r) => r[0] >= from)
  let distance = 0, air = 0, crashes = 0, top = 0, sum = 0, maxDraw = 0, stuck = 0, still = 0, longestAir = 0, airRun = 0
  // Feel signals (frames recorded since the playtest's second version; older baselines lack them).
  let washouts = 0, skidSum = 0, skidN = 0, glide = 0, boost = 0
  // View steadiness on the snow (frames carry the picture's roll and pitch since the third version).
  let rollMax = 0, rollSum = 0, nodSum = 0, viewN = 0
  const stuckAt = []
  for (let i = 0; i < rows.length; i++) {
    const [t, x, , z, grounded, speed, , crashed, draw, , washout, skid, gliding, boosting] = rows[i]
    const prev = rows[i - 1]
    if (washout && !(prev && prev[10])) washouts++
    if (grounded && !crashed && speed > 3 && typeof skid === 'number') { skidSum += skid; skidN++ }
    if (gliding > 0.05) glide++
    if (boosting) boost++
    const roll = rows[i][16], pitch = rows[i][17]
    if (typeof roll === 'number' && grounded && !crashed && prev && prev[4] && typeof prev[17] === 'number') {
      rollMax = Math.max(rollMax, Math.abs(roll))
      rollSum += Math.abs(roll)
      nodSum += Math.abs(pitch - prev[17]) * fps
      viewN++
    }
    if (prev) distance += Math.hypot(x - prev[1], z - prev[3])
    if (!grounded) { air += 1 / fps; airRun += 1 / fps; longestAir = Math.max(longestAir, airRun) } else airRun = 0
    if (crashed && !(prev && prev[7])) crashes++
    top = Math.max(top, speed)
    sum += speed
    maxDraw = Math.max(maxDraw, draw)
    if (speed < stuckSpeed && !crashed) {
      still++
      if (still === Math.round(stuckSeconds * fps)) { stuck++; stuckAt.push({ t: +(t - stuckSeconds + 1 / fps).toFixed(2), x: Math.round(x), z: Math.round(z) }) }
    } else still = 0
  }
  const last = rows.at(-1)
  return {
    seconds: rows.length ? +(rows.at(-1)[0] - rows[0][0]).toFixed(2) : 0,
    distance_m: +distance.toFixed(1),
    top_speed_kmh: +(top * 3.6).toFixed(1),
    avg_speed_kmh: +((rows.length ? sum / rows.length : 0) * 3.6).toFixed(1),
    airtime_s: +air.toFixed(2),
    longest_air_s: +longestAir.toFixed(2),
    crashes,
    stuck_windows: stuck,
    stuck_at: stuckAt,
    max_draw_calls: maxDraw,
    end_mode: last?.[6] ?? null,
    end_challenge: last?.[9] ?? null,
    ...(rows[0]?.length > 10
      ? {
          washouts,
          avg_skid: skidN ? +(skidSum / skidN).toFixed(2) : null,
          glide_s: +(glide / fps).toFixed(2),
          boost_s: +(boost / fps).toFixed(2),
        }
      : {}),
    ...(viewN
      ? {
          view_roll_max: +rollMax.toFixed(1),
          view_roll_avg: +(rollSum / viewN).toFixed(1),
          view_nod: +(nodSum / viewN).toFixed(1),
        }
      : {}),
    ...trickSummary(tricks.filter((k) => k.t >= from)),
  }
}

/** Tricks and rails scored in the run, with how they landed. */
export function trickSummary(tricks) {
  if (!tricks.length) return {}
  const grades = {}
  for (const k of tricks) grades[k.grade] = (grades[k.grade] ?? 0) + 1
  return {
    tricks: tricks.length,
    landings: Object.entries(grades).map(([g, n]) => `${n} ${g}`).join(', '),
    trick_points: tricks.reduce((n, k) => n + (k.points ?? 0), 0),
    trick_list: tricks.map((k) => `${k.t}s ${k.name} (${k.grade}, ${k.points})`),
  }
}

/** Group console lines by message (addresses masked) and sort them into error, gl-warning, warning and noise. */
export function classifyConsole(lines) {
  const groups = new Map()
  for (const { type, text } of lines) {
    const message = text.replace(/0x[0-9a-f]+/gi, '0x…').slice(0, 300)
    const kind = NOISE.some((r) => r.test(message)) ? 'noise'
      : type === 'pageerror' || type === 'error' || type === 'requestfailed' || TEXTURE_FAIL.test(message) ? 'error'
      : GL_WARNING.test(message) ? 'gl-warning' : 'warning'
    const key = kind + '|' + message
    const g = groups.get(key) ?? { kind, message, count: 0 }
    g.count++
    groups.set(key, g)
  }
  const out = [...groups.values()]
  const count = (k) => out.filter((g) => g.kind === k).reduce((n, g) => n + g.count, 0)
  return { errors: count('error'), glWarnings: count('gl-warning'), warnings: count('warning'), noise: count('noise'), messages: out.filter((g) => g.kind !== 'noise') }
}

/**
 * How far a metric may move before the report flags it. Bots on unseeded
 * snow and NPCs wander a little run to run: 0.9.71 vs 0.9.62 differed by up
 * to 2.6% in distance and 9% in top speed with no physics change.
 */
export const THRESHOLDS = {
  distance_m: { drop: 0.1 },
  avg_speed_kmh: { drop: 0.1, rise: 0.15 },
  top_speed_kmh: { drop: 0.15, rise: 0.15 },
  airtime_s: { abs: 0.75 },
  max_draw_calls: { rise: 0.04 },
}

/** Compare one scenario's metrics and console with the baseline's. Returns flags, worst first. */
export function compareScenario(base, cur) {
  const flags = []
  if (!base) return [{ level: 'info', text: 'No baseline for this scenario' }]
  const bm = base.metrics, cm = cur.metrics
  if (cur.console.errors > 0) flags.push({ level: 'broken', text: `${cur.console.errors} console or page error(s)` })
  if (cm.crashes > bm.crashes) flags.push({ level: 'regressed', text: `crashes ${bm.crashes} -> ${cm.crashes}` })
  if (cm.stuck_windows > bm.stuck_windows) flags.push({ level: 'regressed', text: `stuck windows ${bm.stuck_windows} -> ${cm.stuck_windows}` })
  if (cm.stuck_windows < bm.stuck_windows) flags.push({ level: 'improved', text: `stuck windows ${bm.stuck_windows} -> ${cm.stuck_windows}` })
  if (typeof bm.washouts === 'number' && typeof cm.washouts === 'number' && cm.washouts !== bm.washouts) flags.push({ level: cm.washouts > bm.washouts ? 'changed' : 'improved', text: `edge washouts ${bm.washouts} -> ${cm.washouts}` })
  for (const [k, th] of Object.entries(THRESHOLDS)) {
    const a = bm[k], b = cm[k]
    if (typeof a !== 'number' || typeof b !== 'number') continue
    const rel = a ? (b - a) / a : (b ? 1 : 0)
    const label = `${k} ${a} -> ${b}`
    if (th.abs !== undefined) { if (Math.abs(b - a) > th.abs) flags.push({ level: 'changed', text: label }) ; continue }
    if (th.drop !== undefined && rel < -th.drop) flags.push({ level: k === 'max_draw_calls' ? 'improved' : 'regressed', text: `${label} (${(rel * 100).toFixed(0)}%)` })
    if (th.rise !== undefined && rel > th.rise) flags.push({ level: k === 'max_draw_calls' ? 'regressed' : 'changed', text: `${label} (+${(rel * 100).toFixed(0)}%)` })
  }
  const known = new Set(base.console.messages.map((m) => m.message))
  for (const m of cur.console.messages) if (m.kind !== 'gl-warning' && !known.has(m.message)) flags.push({ level: m.kind === 'error' ? 'broken' : 'changed', text: `new ${m.kind}: ${m.message.slice(0, 140)}` })
  if (cur.console.glWarnings && !base.console.glWarnings) flags.push({ level: 'info', text: `${cur.console.glWarnings} WebGL warnings (listed under the scenario; not new errors)` })
  const order = { broken: 0, regressed: 1, changed: 2, improved: 3, info: 4 }
  return flags.sort((p, q) => order[p.level] - order[q.level])
}

/** The overall verdict for the report's first line. */
export function verdict(scenarios, smoke, hasBaseline = true) {
  const levels = scenarios.flatMap((s) => (s.flags ?? []).map((f) => f.level))
  if (smoke && smoke.ok === false) levels.push('broken')
  if (scenarios.some((s) => s.failed || s.console?.errors > 0)) levels.push('broken')
  if (levels.includes('broken')) return 'BROKEN: something errors or fails to run; fix before anyone plays it'
  if (levels.includes('regressed')) return 'CHECK: no errors, but some numbers got worse than the baseline'
  return hasBaseline ? 'OK: no errors and no regressions against the baseline' : 'OK: no errors (no baseline to compare with)'
}

const cell = (v) => (v === null || v === undefined ? '' : String(v))

/** The markdown report a person or a tester agent reads first. */
export function markdown(report) {
  const { meta, scenarios, smoke } = report
  const L = []
  L.push(`# Playtest report: ${meta.label}${meta.baseline ? ` vs ${meta.baseline.label}` : ''}`, '')
  L.push(`**${report.verdict}**`, '')
  L.push(`${meta.date}. ${meta.renderer}, ${meta.width}x${meta.height}, ${meta.quality} graphics, ${meta.fps} fps virtual clock. Frame rate is not measured; draw calls are.`, '')
  if (meta.matchedStart) L.push('Both the game and the bot start on the virtual clock after shader preparation.', '')
  if (meta.tail) L.push(`Each route includes ${meta.tail} extra seconds after the usual finish.`, '')
  L.push('## Scenarios', '')
  const keys = ['distance_m', 'avg_speed_kmh', 'top_speed_kmh', 'airtime_s', 'crashes', 'stuck_windows', 'max_draw_calls', 'end_mode']
  L.push(`| Scenario | ${keys.join(' | ')} | errors | flags |`, `| --- | ${keys.map(() => '---').join(' | ')} | --- | --- |`)
  for (const s of scenarios) {
    if (s.failed) { L.push(`| ${s.name} | failed to run: ${s.failed} |`); continue }
    const b = s.baseline?.metrics
    const vals = keys.map((k) => (b && b[k] !== s.metrics[k] ? `${cell(b[k])} -> ${cell(s.metrics[k])}` : cell(s.metrics[k])))
    const flags = (s.flags ?? []).filter((f) => f.level !== 'info').map((f) => `${f.level}: ${f.text}`).join('; ')
    L.push(`| ${s.name} | ${vals.join(' | ')} | ${s.console.errors} | ${flags} |`)
  }
  L.push('')
  const feel = ['washouts', 'avg_skid', 'glide_s', 'boost_s', 'tricks', 'landings', 'end_challenge']
  if (scenarios.some((s) => s.metrics && feel.some((k) => s.metrics[k] !== undefined))) {
    L.push('Feel signals: edge washouts (sliding out), average skid while riding (0 carved, 1 sideways), seconds on a glide track or booster, tricks and how they landed.', '')
    L.push(`| Scenario | ${feel.join(' | ')} |`, `| --- | ${feel.map(() => '---').join(' | ')} |`)
    for (const s of scenarios) {
      if (s.failed) continue
      const b = s.baseline?.metrics
      L.push(`| ${s.name} | ${feel.map((k) => (b && b[k] !== undefined && b[k] !== s.metrics[k] ? `${cell(b[k])} -> ${cell(s.metrics[k])}` : cell(s.metrics[k]))).join(' | ')} |`)
    }
    L.push('')
  }
  // Only views that tilt (first person); the follow camera keeps the horizon level by construction.
  const view = ['view_roll_max', 'view_roll_avg', 'view_nod']
  const tilted = scenarios.filter((s) => !s.failed && (s.metrics?.view_roll_max > 1 || s.baseline?.metrics?.view_roll_max > 1))
  if (tilted.length) {
    L.push('View steadiness on the snow, degrees: the most and the average the horizon tilts, and how fast the view nods up and down (degrees per second).', '')
    L.push(`| Scenario | ${view.join(' | ')} |`, `| --- | ${view.map(() => '---').join(' | ')} |`)
    for (const s of tilted) {
      const b = s.baseline?.metrics
      L.push(`| ${s.name} | ${view.map((k) => (b && b[k] !== undefined && b[k] !== s.metrics[k] ? `${cell(b[k])} -> ${cell(s.metrics[k])}` : cell(s.metrics[k]))).join(' | ')} |`)
    }
    L.push('')
  }
  for (const s of scenarios) {
    if (s.failed) continue
    L.push(`### ${s.name}`, '', s.about, '')
    for (const k of s.metrics.trick_list ?? []) L.push(`- Trick at ${k}`)
    if (s.files.compareSheet) L.push(`- Side by side (baseline on top): \`${s.files.compareSheet}\``)
    if (s.files.compareClip) L.push(`- Clip side by side (baseline left): \`${s.files.compareClip}\``)
    if (s.files.sheet) L.push(`- Contact sheet: \`${s.files.sheet}\``)
    if (s.files.clip) L.push(`- Clip: \`${s.files.clip}\``)
    for (const k of s.files.keyframes ?? []) L.push(`- Still at ${k.t} s: \`${k.file}\``)
    if (s.metrics.end_hud) L.push(`- HUD title on the last frame: ${s.metrics.end_hud}${s.baseline?.metrics.end_hud && s.baseline.metrics.end_hud !== s.metrics.end_hud ? ` (baseline: ${s.baseline.metrics.end_hud})` : ''}`)
    for (const w of s.metrics.stuck_at) L.push(`- Stuck from ${w.t} s at x=${w.x}, z=${w.z}`)
    for (const m of s.console.messages) L.push(`- ${m.kind} x${m.count}: ${m.message}`)
    L.push('')
  }
  L.push('## Smoke pass', '')
  if (!smoke) L.push('Skipped.')
  else if (smoke.skipped) L.push(`Skipped: ${smoke.skipped}`)
  else {
    L.push(smoke.ok ? 'Title, free ski, pause, lift ride, event, park, test slopes and tutorial all ran with no page errors.' : `Page errors: ${smoke.errors}`)
    if (smoke.diff?.length) { L.push('', 'Differences from the baseline smoke pass:', ''); for (const d of smoke.diff) L.push(`- ${d}`) }
  }
  L.push('', '## Known limits', '', '- The virtual clock cannot measure frame rate. WebGL warnings are listed but not flagged, except a failed texture upload, which is an error.', '- Snow particles, NPCs and idle animations are not seeded, so small differences in puffs and background skiers are noise.', '- Bots steer a run centre line with arrow keys. They find breakage and regressions, not whether something feels good.')
  return L.join('\n') + '\n'
}

/**
 * Differences between two smoke-modes outputs that mean something: mode,
 * challenge, HUD title and which screens are open. Position and speed are
 * left out because the smoke pass runs on wall-clock time and drifts a few
 * metres between runs of the same build.
 */
export function diffSmoke(base, cur) {
  const out = []
  const strip = (v) => (v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => !['x', 'z', 'speed'].includes(k))) : v)
  for (const k of Object.keys(cur)) {
    if (k.startsWith('errors')) continue
    const a = JSON.stringify(strip(base?.[k])), b = JSON.stringify(strip(cur[k]))
    if (a !== b) out.push(`${k}: ${a ?? 'missing'} -> ${b}`)
  }
  return out
}
