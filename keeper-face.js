/*
  keeper-face.js — expressions for El Macwon's scanned head (loadKeeperHead in toyhead.js, made by export_keeper_head.py).

  const face = createKeeperFace(keeperHead)    keeperHead = the group that holds the head (it may still be loading)
  face.to(name, seconds = 0.2, amount = 1)     glide to an expression from whatever the face is doing now
  face.look(x, y)                              where the eyes point, -1..1 (x = his left, y = up)
  face.update(dt)                              once per frame
  face.reset()                                 back to neutral at once

  How it works: the scan has real lips with a mouth behind them and real eyelids round eyeballs, so nothing has to be cut.
  Every "muscle" is a soft field of small movements, worked out once per point; POSES gives their strengths. The eyelids turn
  round the eyeball instead, so they always lie on it. Points and normals are only worked out again while something moves.
*/
import * as THREE from './lib/three.module.js'
import { clamp, smooth, mix } from './toykit.js'

export const EXPRESSIONS = ['neutral', 'smug', 'sneer', 'laugh', 'shout', 'fakeSad', 'blow', 'aim', 'shock', 'rage']

/* ---------- poses: strength of every muscle ---------- */
// skin muscles, each with its field of movements; L = his left (x > 0), R = his right
const M = ['jaw', 'up', 'upL', 'upR', 'low', 'wide', 'round', 'cornL', 'cornR', 'pout', 'press', 'puffL', 'puffR', 'cheekL', 'cheekR', 'nose', 'inL', 'inR', 'outL', 'outR', 'pinch']
// everything else: eyelids, eyes, and how much the face trembles or bobs with laughter
const KEYS = [...M, 'openL', 'openR', 'shutL', 'shutR', 'lowL', 'lowR', 'eyeX', 'quiver', 'bob']
const NM = M.length, ID = Object.fromEntries(KEYS.map((k, i) => [k, i]))
// All zero is the scan as it is. Everything stays small on purpose: he must be himself in every frame. A name without L or R sets both sides
const POSES = {
  neutral: { outL: 0.16, cornL: 0.14 }, // a hint of attitude
  smug: { inL: 0.15, outL: 0.45, inR: -0.12, cornL: 0.85, wide: 0.12, press: 0.25, cheekL: 0.4, shut: 0.2, low: 0, lowL: 0.4, lowR: 0.3 },
  sneer: { in: -0.3, outL: 0.15, pinch: 0.25, nose: 0.4, upL: 0.1, cornL: 0.5, cornR: -0.25, press: 0.2, cheekL: 0.35, shut: 0.14, lowL: 0.45, lowR: 0.3 },
  laugh: { corn: 0.7, wide: 0.25, press: 0.2, cheek: 0.5, out: 0.12, shut: 0.25, low: 0, lowL: 0.5, lowR: 0.5, bob: 0.5 }, // mouth closed: open it looks wrong
  shout: { jaw: 0.2, round: 0.15, up: 0.2, low: 0.1, in: -0.3, pinch: 0.25, nose: 0.2, lowL: 0.2, lowR: 0.2 },
  fakeSad: { in: 0.6, out: -0.15, pinch: 0.2, corn: -0.55, pout: 0.35, shut: 0.06 },
  blow: { round: 0.95, pout: 0.25, puff: 0.35, jaw: 0.06, low: 0.3, up: 0.38, in: 0.12, out: 0.12 },
  aim: { shutR: 0.72, lowR: 0.6, cheekR: 0.4, cornR: 0.25, inR: -0.2, outR: -0.2, outL: 0.25, press: 0.4, pinch: 0.15, lowL: 0.15 },
  shock: { jaw: 0.14, up: 0.12, low: 0.05, round: 0.45, in: 0.45, out: 0.5, open: 0.28 },
  rage: { in: -0.6, outL: 0.05, pinch: 0.5, nose: 0.45, press: 0.6, corn: -0.3, low: 0, cheek: 0.15, shut: 0.12, lowL: 0.45, lowR: 0.45, quiver: 0.12 },
}
const VEC = {}
for (const name in POSES) {
  const v = VEC[name] = new Float32Array(KEYS.length)
  for (const [k, a] of Object.entries(POSES[name])) if (k in ID) v[ID[k]] = a; else if (k + 'L' in ID) { v[ID[k + 'L']] = a; v[ID[k + 'R']] = a }
}

/* ---------- where things are on the head, in its own units (chin y = 0, z = to the front) ---------- */
const MX = 0.002, MW = 0.047 // middle and half width of the mouth
const JAW = [-0.043, -0.012] // one unit of jaw: down, back
const table = (a, x) => { const f = clamp(x, 0, 1) * (a.length - 1), i = Math.min(a.length - 2, Math.floor(f)); return a[i] + (a[i + 1] - a[i]) * (f - i) }

/* ---------- muscles: how far one unit of each moves a point ---------- */
function muscles (px, py, pz, low, bag, neck, lipAt, height, out) {
  const ax = Math.abs(px), s = px > 0 ? 1 : -1, free = (1 - neck) ** 2, face = bag ? 1 : smooth(0.0, 0.07, pz) * free, g = (d, w) => Math.exp(-((d / w) ** 2)), left = smooth(-0.016, 0.016, px)
  const deep = bag ? smooth(0.085, 0.13, pz) : 1 // the back of the mouth stays where it is
  const set = (k, a, b, c) => { if (Math.abs(a) + Math.abs(b) + Math.abs(c) > 2e-5) out(ID[k], a, b, c) }
  // slides along the skin instead of cutting through it
  const slide = (k, a, b, c = 0) => { let h = 0; if (bag || pz > 0.05) { const z0 = height(px, py), z1 = height(px + a, py + b); if (z0 > 0 && z1 > 0) h = clamp(z1 - z0, -0.02, 0.02) } set(k, a, b, c + h * face * deep) }
  const t = (px - MX) / MW, E = Math.sqrt(Math.max(0, 1 - t * t)), P4 = Math.max(0, 1 - t ** 4), dy = py - lipAt(px)
  { // jaw: lower lip and chin in one piece; the cheeks stretch between it and the cheekbones
    const r0 = clamp(Math.abs(dy) / (low ? 0.036 : 0.056), 0, 1), r = r0 * 0.6 + smooth(0, 1, r0) * 0.4
    const w = (low ? mix(0.5 + 0.5 * E, 1, r) : (0.5 - 0.5 * E) * (1 - r)) * (bag ? deep : smooth(-0.03, 0.125, pz) * free); set('jaw', 0, JAW[0] * w, JAW[1] * w)
  }
  const fu = (1 - smooth(0, 0.030, dy)) * deep, fl = (1 - smooth(0, 0.034, -dy)) * deep, th = g(t, 0.72)
  if (!low) {
    set('up', 0, 0.0125 * P4 * fu, 0.0015 * P4 * fu); const sd = 0.0135 * fu * Math.exp(-(((Math.abs(t) - 0.52) / 0.42) ** 2)); if (px > MX) set('upL', 0, sd * smooth(0, 0.2, t), 0.002 * sd); else set('upR', 0, sd * smooth(0, 0.2, -t), 0.002 * sd)
    set('press', 0, -0.0015 * P4 * fu, -0.004 * P4 * fu); set('pout', 0, 0.003 * th * fu, 0.0015 * th * g(dy, 0.018) * deep)
  } else { set('low', 0, -0.0125 * P4 * fl, 0.001 * P4 * fl); set('press', 0, 0.0015 * P4 * fl, -0.004 * P4 * fl); const q = th * g(dy + 0.009, 0.018) * deep; set('pout', 0, 0.0085 * q, 0.0105 * q) }
  {
    const o = Math.abs(t) < 1 ? t : Math.sign(t) * Math.max(0, 1 - smooth(0, 1, (Math.abs(t) - 1) * MW / 0.058)), v = g(dy, 0.036) * face
    slide('wide', 0.0145 * o * v, 0, -0.003 * Math.abs(o) * v); slide('round', -0.0262 * o * v, 0, 0.0135 * g(t, 0.8) * g(dy, 0.022))
    const c = Math.exp(-(((ax - MW) / 0.026) ** 2) - ((dy - 0.003) / 0.028) ** 2) * face; slide(px > 0 ? 'cornL' : 'cornR', s * 0.004 * c, 0.0145 * c)
  }
  if (!bag) {
    const c = g(ax - 0.074, 0.032) * g(py - 0.106, 0.025) * face; set(s > 0 ? 'cheekL' : 'cheekR', s * 0.003 * c, 0.0085 * c, 0.0095 * c)
    const p = g(ax - 0.074, 0.030) * g(py - 0.062, 0.027) * face * smooth(0, 0.045, py); set(s > 0 ? 'puffL' : 'puffR', s * 0.017 * p, 0, 0.012 * p)
    const w = g(ax - 0.021, 0.018) * g(py - 0.112, 0.021) * face; set('nose', s * 0.0025 * w, 0.0055 * w, 0.001 * w)
    // brows: inner and outer end, and the pinch between them; both sides share the middle, so the bridge of the nose does not tear
    const vy = (py > 0.193 ? g(py - 0.193, 0.036) : g(py - 0.193, 0.019)) * face, i = g(ax - 0.026, 0.026) * vy, o = g(ax - 0.074, 0.028) * vy
    slide('inL', 0, 0.0125 * i * left); slide('inR', 0, 0.0125 * i * (1 - left)); slide(s > 0 ? 'outL' : 'outR', 0, 0.0135 * o)
    set('pinch', -s * 0.0062 * g(ax - 0.029, 0.021) * vy * smooth(0, 0.014, ax), 0, 0.0042 * g(ax, 0.036) * vy)
  }
}

/* ---------- the acting mesh ---------- */
function makeActor (mesh) {
  const info = mesh.userData.face, { part, live, liveTris, uniforms: U, heights } = info, geo = mesh.geometry, aP = geo.attributes.position, aN = geo.attributes.normal, P = aP.array, N = aN.array, P0 = P.slice(), index = geo.index.array, fin = geo.attributes.fin.array, kind = geo.attributes.kind.array
  const { x0, x1, y: lipY } = info.lip, lipAt = (x) => table(lipY, (x - x0) / (x1 - x0))
  const [hx0, hx1, nx] = info.height.x, [hy0, hy1, ny] = info.height.y
  const height = (x, y) => { const fx = (x - hx0) / (hx1 - hx0) * (nx - 1), fy = (y - hy0) / (hy1 - hy0) * (ny - 1), i = Math.floor(fx), j = Math.floor(fy); if (i < 0 || j < 0 || i > nx - 2 || j > ny - 2) return 0; const u = fx - i, v = fy - j, k = j * nx + i, a = heights[k], b = heights[k + 1], c = heights[k + nx], d = heights[k + nx + 1]; return Math.min(a, b, c, d) < 0.001 ? 0 : (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v }
  const eyes = info.eyes.map((e) => ({ ...e, open: Math.max(...e.up.map((a, i) => a - e.lo[i])) }))

  const packs = M.map(() => ({ i: [], d: [] })), lids = [], teeth = []
  for (let i = 0; i < live; i++) {
    const k = part[i], x = P0[i * 3], y = P0[i * 3 + 1], z = P0[i * 3 + 2]
    if (k > 3) { if (k === 6) teeth.push(i); continue }
    let hold = 0
    if (k < 2) { // eyelids: place in the eye's own round coordinates
      const e = eyes[x > 0 ? 0 : 1], u = (x - e.c[0]) / e.r[0], v = (y - e.c[1]) / e.r[1], w = (z - e.c[2]) / e.r[2], rho = Math.hypot(v, w)
      if (Math.abs(u) < 1.35 && w > -0.2 && rho < 2.1) {
        const phi = Math.atan2(v, w), a = table(e.up, u * 0.5 + 0.5), b = table(e.lo, u * 0.5 + 0.5), top = phi > (a + b) / 2, d = top ? phi - a : b - phi, inner = u * u + rho * rho < 1.13
        const f = (inner ? 1 - 0.5 * smooth(0.5, 1, d) : 1 - smooth(0.05, top ? 0.52 : 0.72, d)) * (1 - smooth(0.9, 1.35, Math.abs(u)))
        hold = f; if (f > 0.002) { lids.push({ i, e: x > 0 ? 0 : 1, top, f, phi, rho: Math.max(rho, Math.sqrt(Math.max(0, 1.045 - u * u))), seam: mix(b, a, 0.24) - (top ? a + 0.05 : b - 0.05), B: clamp((a - b) / e.open, 0, 1) }); kind[i * 2 + 1] = top ? (inner && d < 0.14 && z > e.c[2] ? 1 : 0.92 * f) : 0.75 * f }
      }
    }
    muscles(x, y, z, k === 1 || k === 3, k === 2 || k === 3, fin[i * 4 + 3] / 255, lipAt, height, (m, a, b, c) => { const h = m >= ID.jaw && m <= ID.puffR ? 1 : 1 - hold; if (h > 0.01) { packs[m].i.push(i); packs[m].d.push(a * h, b * h, c * h) } })
  }
  geo.attributes.kind.needsUpdate = true
  for (const p of packs) { p.i = new Uint16Array(p.i); p.d = new Float32Array(p.d) }

  // points at one place that differ only in their piece of the photo share a normal
  const same = new Uint16Array(live), seen = new Map(); for (let i = 0; i < live; i++) { const k = Math.round(P0[i * 3] * 2e4) + ',' + Math.round(P0[i * 3 + 1] * 2e4) + ',' + Math.round(P0[i * 3 + 2] * 2e4) + ',' + part[i], j = seen.get(k); if (j === undefined) seen.set(k, i); same[i] = j ?? i }
  const T = new Uint16Array(liveTris * 3), whole = new Uint8Array(live).fill(1); for (let q = 0; q < T.length; q++) T[q] = index[q]
  // the edge of the moving part keeps the normals it came with
  const n = P0.length / 3
  for (let q = 0; q < T.length; q += 3) if (T[q] >= live || T[q + 1] >= live || T[q + 2] >= live) for (let k = 0; k < 3; k++) if (T[q + k] < live) whole[T[q + k]] = 0
  const N0 = N.slice(), acc = new Float32Array(n * 3), base = new Float32Array(live * 3)
  const normals = () => {
    acc.fill(0)
    for (let q = 0; q < T.length; q += 3) {
      const a = T[q] * 3, b = T[q + 1] * 3, c = T[q + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
      const i = T[q] < live ? same[T[q]] * 3 : a, j = T[q + 1] < live ? same[T[q + 1]] * 3 : b, k = T[q + 2] < live ? same[T[q + 2]] * 3 : c
      acc[i] += x; acc[i + 1] += y; acc[i + 2] += z; acc[j] += x; acc[j + 1] += y; acc[j + 2] += z; acc[k] += x; acc[k + 1] += y; acc[k + 2] += z
    }
  }
  const unit = (i, out) => { const o = same[i] * 3, l = Math.sqrt(acc[o] * acc[o] + acc[o + 1] * acc[o + 1] + acc[o + 2] * acc[o + 2]) || 1; out[0] = acc[o] / l; out[1] = acc[o + 1] / l; out[2] = acc[o + 2] / l }
  const n3 = [0, 0, 0]; normals(); for (let i = 0; i < live; i++) { unit(i, n3); base[i * 3] = n3[0]; base[i * 3 + 1] = n3[1]; base[i * 3 + 2] = n3[2] }
  aP.addUpdateRange(0, live * 3); aN.addUpdateRange(0, live * 3)
  mesh.frustumCulled = true

  /* one frame: w = strengths, gaze = where each eye looks */
  function pose (w, gx, gy) {
    P.set(P0.subarray(0, live * 3))
    for (let m = 0; m < NM; m++) { const a = w[m]; if (Math.abs(a) < 1e-4) continue; const { i: I, d } = packs[m]; for (let q = 0, o = 0; q < I.length; q++, o += 3) { const p = I[q] * 3; P[p] += d[o] * a; P[p + 1] += d[o + 1] * a; P[p + 2] += d[o + 2] * a } }
    const look = gy * 0.10
    for (let q = 0; q < lids.length; q++) {
      const l = lids[q], e = eyes[l.e], R = l.e, o = l.i * 3, shut = w[ID.shutL + R], open = w[ID.openL + R], low = w[ID.lowL + R]
      let d = l.top ? shut * l.seam + (open * 0.36 + look) * l.B * (1 - shut) : shut * l.seam + (-open * 0.20 + low * 0.17 + look * 0.5) * l.B * (1 - shut)
      d += shut * low * 0.30 * l.B; d *= l.f; const phi = l.phi + d, rho = l.rho > 1.05 ? mix(l.rho, 1.05, 0.85 * l.f * clamp(shut, 0, 1)) : l.rho, dy = (Math.sin(phi) * rho - Math.sin(l.phi) * l.rho) * e.r[1], dz = (Math.cos(phi) * rho - Math.cos(l.phi) * l.rho) * e.r[2]
      P[o + 1] += dy; P[o + 2] += dz + 0.0012 * l.f * (l.top ? smooth(0.2, 1, shut) : 0)
    }
    // the upper teeth stay with the skull; in a round or wide open mouth they stay out of sight
    const hide = Math.max(smooth(0.05, 0.35, w[ID.round]), smooth(0.32, 0.37, w[ID.jaw])), dy = 0.022 * hide - 0.005 * clamp((w[ID.cornL] + w[ID.cornR]) / 2, 0, 1); for (const i of teeth) { P[i * 3 + 1] = P0[i * 3 + 1] + dy; P[i * 3 + 2] = P0[i * 3 + 2] - 0.012 * hide }
    normals()
    for (let i = 0; i < live; i++) {
      const o = i * 3, a = same[i]; unit(i, n3)
      let x = n3[0], y = n3[1], z = n3[2]; if (!whole[i] || !whole[a]) { N[o] = N0[o]; N[o + 1] = N0[o + 1]; N[o + 2] = N0[o + 2]; continue }
      if (part[i] < 4) { x += N0[o] / 32767 - base[o]; y += N0[o + 1] / 32767 - base[o + 1]; z += N0[o + 2] / 32767 - base[o + 2] }
      const l = 32767 / (Math.sqrt(x * x + y * y + z * z) || 1); N[o] = x * l; N[o + 1] = y * l; N[o + 2] = z * l
    }
    aP.needsUpdate = aN.needsUpdate = true
    U.uLook.value.set(-clamp(gx + w[ID.eyeX], -1, 1) * 0.0055, -gy * 0.0025); U.uShut.value.set(clamp(w[ID.shutL], 0, 1), clamp(w[ID.shutR], 0, 1))
  }
  return { pose, stats: { live, liveTris, lids: lids.length, moves: packs.reduce((s, p) => s + p.i.length, 0) } }
}

/* ---------- the actor's direction ---------- */
export function createKeeperFace (head) {
  let actor = null, failed = false, swing = null, t = 1, dur = 1, clock = 0, gx = 0, gy = 0, sx = 0, sy = 0, dirty = true, blink = 0, nextBlink = 1.5, nextMood = 2.5, mood = 1
  const cur = VEC.neutral.slice(), from = cur.slice(), goal = cur.slice(), w = cur.slice(), small = new Float32Array(6), small0 = small.slice(), small1 = small.slice() // small: tiny movements while he waits
  const TINY = [ID.outL, ID.inR, ID.cornL, ID.cornR, ID.press, ID.lowR], SIZE = [0.14, 0.1, 0.13, 0.08, 0.2, 0.18]
  // hair: a weight on a spring, dragged along by the head
  const at = new THREE.Vector3(), was = new THREE.Vector3(), vel = new THREE.Vector3(), lag = new THREE.Vector3(), lagV = new THREE.Vector3(), v1 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), s1 = new THREE.Vector3(); let hang = false
  const setup = () => {
    if (actor || failed) return
    let mesh = null, hair = null; head.traverse((o) => { if (o.userData.face) mesh = o; if (o.userData.swing) hair = o }); if (!mesh) return
    try { const a = performance.now(); actor = makeActor(mesh); swing = hair && hair.userData.swing; face.stats = { ...actor.stats, ms: performance.now() - a } } catch (err) { failed = true; console.error('keeper-face', err) }
  }
  const sway = (dt) => {
    if (!swing || dt <= 0) return
    head.matrixWorld.decompose(v1, q1, s1); at.set(0, 0.32, 0).applyMatrix4(head.matrixWorld)
    if (!hang || at.distanceTo(was) > 0.6) { hang = true; was.copy(at); vel.set(0, 0, 0); lag.set(0, 0, 0); lagV.set(0, 0, 0); swing.set(0, 0, 0); return }
    const h = Math.min(dt, 0.04); v1.subVectors(at, was).divideScalar(dt); was.copy(at); s1.subVectors(v1, vel); vel.copy(v1)
    lagV.addScaledVector(s1, -0.10); lagV.addScaledVector(lag, -420 * h); lagV.multiplyScalar(Math.exp(-9 * h)); lag.addScaledVector(lagV, h)
    if (lag.length() > 0.014) lag.setLength(0.014)
    swing.copy(lag).applyQuaternion(q2.copy(q1).invert()); if (swing.y < -0.004) swing.y = -0.004 // never into the skull
  }
  const wave = (f, p) => Math.sin(clock * f + p) * 0.6 + Math.sin(clock * f * 1.73 + p * 2.1) * 0.4
  const face = {
    name: 'neutral', stats: null,
    to (name, seconds = 0.2, amount = 1) {
      const v = VEC[name]; if (!v) return
      from.set(cur); for (let i = 0; i < v.length; i++) goal[i] = VEC.neutral[i] + (v[i] - VEC.neutral[i]) * amount
      face.name = name; nextBlink = Math.max(nextBlink, 0.9); t = 0; dur = Math.max(0, seconds); dirty = true; if (!dur) { cur.set(goal); t = 1 }
    },
    look (x, y) { gx = clamp(x, -1, 1); gy = clamp(y, -1, 1) },
    reset () { cur.set(VEC.neutral); goal.set(cur); from.set(cur); t = 1; gx = gy = sx = sy = blink = 0; small.fill(0); small0.fill(0); small1.fill(0); mood = 1; dirty = true; face.name = 'neutral' },
    update (dt) {
      setup(); if (!actor) return
      clock += dt; sway(dt)
      if (t < 1) { t = Math.min(1, t + (dur ? dt / dur : 1)); const e = t * t * (3 - 2 * t); for (let i = 0; i < cur.length; i++) cur[i] = from[i] + (goal[i] - from[i]) * e; dirty = true }
      // life: blinks, and now and then a brow or a corner of the mouth moves a little
      const calm = face.name === 'neutral' && t >= 1
      if (blink > 0) { blink = Math.max(0, blink - dt / 0.18); dirty = true } else if ((nextBlink -= dt) < 0) { nextBlink = Math.random() < 0.18 ? 0.25 : 1.8 + Math.random() * 3.4; if (cur[ID.shutL] < 0.45 && cur[ID.shutR] < 0.45) blink = 1 }
      if (mood < 1) { mood = Math.min(1, mood + dt / 0.45); const e = mood * mood * (3 - 2 * mood); for (let i = 0; i < 6; i++) small[i] = mix(small0[i], small1[i], e); dirty = true } else if (calm && (nextMood -= dt) < 0) { nextMood = 1.2 + Math.random() * 2.6; mood = 0; small0.set(small); for (let i = 0; i < 6; i++) small1[i] = Math.random() < 0.5 ? 0 : SIZE[i] * (Math.random() * 1.6 - 0.6) }
      const f = 1 - Math.exp(-14 * dt), ox = sx, oy = sy; if (Math.abs(gx - sx) + Math.abs(gy - sy) > 0.004) { sx += (gx - sx) * f; sy += (gy - sy) * f; if (Math.abs(sx - ox) + Math.abs(sy - oy) > 0.0005) dirty = true }
      const quiver = cur[ID.quiver], bob = cur[ID.bob]; if (quiver > 0.01 || bob > 0.01) dirty = true
      if (!dirty) return
      dirty = false; w.set(cur); for (let i = 0; i < 6; i++) w[TINY[i]] += small[i] * (calm ? 1 : 1 - smooth(0, 1, t))
      if (quiver > 0) { w[ID.jaw] += 0.10 * quiver * wave(43, 0); w[ID.up] += 0.22 * quiver * wave(47, 2); w[ID.low] += 0.22 * quiver * wave(52, 1); w[ID.cheekL] += 0.4 * quiver * wave(41, 3); w[ID.cheekR] += 0.4 * quiver * wave(44, 5) }
      if (bob > 0) { const b = Math.sin(clock * 27) * bob; w[ID.jaw] = Math.max(0, w[ID.jaw] * (1 + 0.16 * b)); w[ID.cheekL] += 0.12 * b; w[ID.cheekR] += 0.12 * b; w[ID.outL] += 0.1 * b; w[ID.outR] += 0.1 * b }
      if (blink > 0) { const b = Math.sin(blink * Math.PI) ** 0.7; for (const k of [ID.shutL, ID.shutR]) w[k] = Math.max(w[k], b) }
      actor.pose(w, sx, sy)
    },
  }
  return face
}
