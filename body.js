/*
  body.js — smooth vinyl toy bodies for the rig in rig.js.

  Shirt with sleeves, shorts, legs, socks, boots, arms and hands are built as rows of points in the rest pose and
  skinned to the rig's joints. Shirt and shorts are one closed surface each, so there are no seams to open up.
  Creases (under hems, cuffs, chin, between fingers) get their occlusion here, once; see toykit.js for the material.
*/
import * as THREE from './lib/three.module.js'
import { V, Builder, toyMaterial, smooth, mix, clamp, col, ballShade, smin, rodDist, shoulderDist, shoulderRig } from './toykit.js'

// a helper joint that turns only part of the way with its source, so shoulders, hips, knees and elbows stay round when they bend
const _id = new THREE.Quaternion()
class PartJoint extends THREE.Object3D {
  constructor (src, part) { super(); this.src = src; this.part = part; this.name = src.name + part; this.position.copy(src.position) }
  updateMatrixWorld (force) { this.position.copy(this.src.position); this.quaternion.slerpQuaternions(_id, this.src.quaternion, this.part); super.updateMatrixWorld(force) }
}
// weights along a bend: k = 0 before the joint, 1 after it, in between carried by the half joint
const bend = (a, j, k) => [[a, (1 - k) * (1 - k)], [j + 'H', 2 * k * (1 - k)], [j, k * k]]
// the shoulder turns furthest, so it gets three steps in between
const shoulder = (j, k) => { const t = clamp(k, 0, 1) * 4, i = Math.min(3, Math.floor(t)), n = ['chest', j + 'A', j + 'H', j + 'B', j]; return [[n[i], 1 - t + i], [n[i + 1], t - i]] }
const SLEEVE_POSE = 0.5 // the sleeves are modelled with the arms held this far out, then folded back to the rest pose

/**
 * dressHuman(R, o): builds the skinned body for a rig that has just been created (rest pose, root at origin).
 *  o.build   { limb, torso, foot, boot, hand }  thickness factors: a lanky figure is < 1, a stocky keeper > 1
 *            muscle  0 = plain toy limbs … 1 = the thighs, calves, upper and lower arms and chest of an athlete
 *  o.folds   height of the soft creases in the shirt, in metres (0 = none)
 */
export function dressHuman (R, o) {
  const { s, thigh, shin, upper, fore, chestLen, neckLen } = R.dims
  const b = { limb: 1, torso: 1, ...(o.build || {}) }
  const mu = b.muscle || 0, c = o.colors, L = b.limb * s, T = b.torso * s
  const skin = col(c.skin), kit = col(c.kit), shorts = col(c.shorts), socks = col(c.socks), boots = col(c.boots)
  const trim = col(c.kit2 ?? 0xffffff), cuff = col(o.cuffs ?? c.kit2 ?? 0xffffff), hand = col(c.gloves ?? c.skin), sockTop = col(c.sockTop ?? 0xffffff), hem = col(c.shortsTrim ?? c.kit2 ?? c.shorts)
  const sole = col(c.sole ?? c.kit2 ?? 0xffffff), lace = col(c.laces ?? 0xffffff)
  // a warmer, slightly redder skin where blood sits close to the surface
  const rosy = skin.clone().lerp(col(0xd8583c), 0.2)
  const joints = { ...R.j }
  for (const n of ['lSh', 'rSh', 'lEl', 'rEl', 'lHip', 'rHip', 'lKnee', 'rKnee']) { for (const [k, part] of n.endsWith('Sh') ? [['A', 0.25], ['H', 0.5], ['B', 0.75]] : [['H', 0.5]]) { const h = new PartJoint(R.j[n], part); R.j[n].parent.add(h); joints[n + k] = h } }
  R.root.updateMatrixWorld(true)
  const at = (n) => R.j[n].getWorldPosition(V())
  const names = Object.keys(joints), B = new Builder(names)

  /* ---------- shirt: torso and both sleeves in one surface ---------- */
  const hipsP = at('hips'), chestP = at('chest'), spineP = at('spine'), neckP = at('neck')
  const nr = o.neckR ?? 0.047, open = Math.max(0.062, nr * 1.12) // neck radius, shirt opening
  const y0 = hipsP.y - 0.085 * s, yTop = chestP.y + chestLen * 1.02, H = yTop - y0
  const shP = { 1: at('lSh'), [-1]: at('rSh') }
  const wTorso = (y) => {
    const a = smooth(spineP.y - 0.05 * s, spineP.y + 0.09 * s, y), k = smooth(chestP.y - 0.07 * s, chestP.y + 0.07 * s, y)
    return [['hips', 1 - a], ['spine', a * (1 - k)], ['chest', a * k]]
  }
  // the shirt gives a little towards a raised arm and, at the hem, towards a raised leg
  const wShirt = (p) => {
    const sd = p.x >= 0 ? 1 : -1, q = sd > 0 ? 'l' : 'r', S = shP[sd]
    const k = 0.3 * smooth(0.15 * s, 0.05 * s, Math.hypot(p.x - S.x, p.y - S.y, p.z * 0.8)) * smooth(0.112 * s, 0.15 * s, Math.abs(p.x)) * mix(1, 0.4, smooth(-0.02 * s, 0.02 * s, p.y - S.y))
    if (k > 0.001) return shoulder(q + 'Sh', k)
    const leg = 0.95 * (p.z > 0 ? 1 : 0.5) * smooth(hipsP.y + 0.02 * s, y0, p.y), w = wTorso(p.y), l = smooth(-0.075 * s, 0.075 * s, p.x)
    if (leg > 0) { w[0][1] *= 1 - leg; w.push(['lHipH', leg * l], ['rHipH', leg * (1 - l)]) }
    return w.filter((x) => x[1] > 0)
  }
  const prof = [[0, 0.194 - 0.009 * mu], [0.06, 0.186 - 0.006 * mu], [0.2, 0.160 + 0.003 * mu], [0.38, 0.142 + 0.005 * mu], [0.58, 0.152 + 0.004 * mu], [0.74, 0.166 + 0.006 * mu], [0.84, 0.170 + 0.004 * mu], [0.90, 0.158], [0.95, 0.122 + (open - 0.062) * 0.6], [0.985, open + 0.018], [1, open]]
  const rAt = (u) => { let i = 0; while (i < prof.length - 2 && u > prof[i + 1][0]) i++; const [a, ra] = prof[i], [d, rd] = prof[i + 1]; return mix(ra, rd, smooth(a, d, u) * 0.5 + 0.5 * clamp((u - a) / (d - a), 0, 1)) * T }
  const zf = (u) => mix(0.80, 0.70, Math.min(1, u * 2)) + 0.22 * smooth(0.9, 1, u)
  const pw = (x) => Math.sign(x) * Math.pow(Math.abs(x), 0.94)
  const surf = (u, a, k = 1) => { const r = rAt(clamp(u, 0, 1)) * k; return V(pw(Math.cos(a)) * r, y0 + u * H, pw(Math.sin(a)) * r * zf(u)) } // a = 0 is the wearer's left, a = 90° the front
  let sleeves
  const N = 36, bandOf = (y) => o.chestBand ? ((y - chestP.y) / s - 0.178) / 0.048 : 9
  {
    const rows = [], put = (u, k, ao, cc = kit) => { const row = []; for (let j = 0; j < N; j++) { const p = surf(...round(u, j), k); row.push(B.vert(p, cc, 'vinyl', ao, wShirt(p), -1, bandOf(p.y))) } rows.push(row) }
    const e = s / H, from = B.count
    const uAt = (y) => (y - y0) / H, h0 = uAt(shP[1].y - 0.073 * T), h1 = uAt(shP[1].y + 0.022 * s)
    // the arm holes are cut out of the grid as squares; this bends the grid round them into ovals
    const round = (u, j) => {
      const m = Math.round(j / (N / 2)) * N / 2, X = (j - m) / 4, Y = (u - (h0 + h1) / 2) / ((h1 - h0) / 2), far = Math.max(Math.abs(X), Math.abs(Y)), l = Math.hypot(X, Y)
      const f = l > 0.01 ? mix(1, Math.pow(far / l, 0.8), smooth(2.4, 1, far)) : 1
      return [clamp((h0 + h1) / 2 + Y * f * (h1 - h0) / 2, 0, 1), (m + X * f * 4) / N * Math.PI * 2]
    }
    // lining, rounded hem, stitched groove
    for (const [y, k, ao] of [[0.05, 0.01, 0.1], [0.05, 0.86, 0.1], [0.02, 0.925, 0.25], [0.003, 0.945, 0.5], [-0.003, 0.97, 0.85], [-0.0015, 0.995, 1], [0.004, 1.01, 1], [0.013, 1.012, 1], [0.019, 1.006, 0.95], [0.0215, 0.992, 0.62], [0.0245, 1.0, 0.95], [0.03, 1.002, 1]]) put(y * e, k, ao)
    for (let i = 1; i < 12; i++) put(mix(0.03 * e, h0, i / 12), 1, 1)
    const r0 = rows.length; for (let i = 0; i <= 6; i++) put(mix(h0, h1, i / 6), 1, 1)
    const r1 = rows.length - 1
    for (let i = 1; i <= 6; i++) put(mix(h1, 1, i / 6), 1, 1)
    for (const [k, ao] of [[0.93, 0.5], [0.8, 0.2]]) put(1 - 0.004 * e, k, ao)
    const hole = (j) => { for (const m of [0, N / 2]) { const d = (j - m + N * 1.5) % N - N / 2; if (d >= -4 && d < 4) return true } return false }
    const mids = rows.map((r) => V(0, B.p[r[0]].y, 0))
    B.strip(rows, mids, { skip: (i, j) => i >= r0 && i < r1 && hole(j) })
    const torsoTo = B.count
    // sleeves grow out of the arm holes
    for (const side of [1, -1]) {
      const p = side > 0 ? 'l' : 'r', S = shP[side], A = SLEEVE_POSE, d = V(side * Math.sin(A), -Math.cos(A), 0), up = V(side * Math.cos(A), Math.sin(A), 0), zz = V(0, 0, 1)
      const J = (k) => ((side > 0 ? 0 : N / 2) + side * k + N) % N, loop = []
      for (let k = 0; k < 4; k++) loop.push(rows[r1][J(k)])
      for (let i = r1; i > r0; i--) loop.push(rows[i][J(4)])
      for (let k = 4; k > -4; k--) loop.push(rows[r0][J(k)])
      for (let i = r0; i < r1; i++) loop.push(rows[i][J(-4)])
      for (let k = -4; k < 0; k++) loop.push(rows[r1][J(k)])
      const n = loop.length, sr = [], sm = []
      const wS = (k) => shoulder(p + 'Sh', k)
      const ring = (t, r, cc, ao, k = 1) => {
        const prev = sr[sr.length - 1], C = V().copy(S).addScaledVector(d, t * s)
        const mk = (q, dup) => { const row = []; for (let j = 0; j < n; j++) { const a = j / n * Math.PI * 2; row.push(B.vert(V().copy(C).addScaledVector(up, Math.cos(a) * r * T).addScaledVector(zz, Math.sin(a) * r * T * 1.04), q, 'vinyl', ao, wS(k), dup ? dup[j] : -1)) } sr.push(row); sm.push(C); return row }
        mk(cc, prev && B.c[prev[0]] !== cc ? mk(B.c[prev[0]]) : null)
      }
      // the seam: same points and normals as the torso, but without its stripes
      const sleeveFrom = B.count, hc = V(); loop.forEach((i) => hc.add(B.p[i])); hc.divideScalar(n)
      sr.push(loop.map((i) => B.vert(B.p[i], kit, 'vinyl', 0.8, wShirt(B.p[i]), i))); sm.push(hc)
      const R1 = 0.0672, C1 = V().copy(S).addScaledVector(d, 0.012 * s)
      for (const t of [0.16, 0.36, 0.58, 0.8]) {
        const t2 = t * t, t3 = t2 * t, h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = 1 - h00, h11 = t3 - t2, len = 0.042 * s, row = []
        for (let j = 0; j < n; j++) {
          const a = j / n * Math.PI * 2, e1 = V().copy(C1).addScaledVector(up, Math.cos(a) * R1 * T).addScaledVector(zz, Math.sin(a) * R1 * T * 1.04), q = B.p[loop[j]]
          const k = mix(0.3, 0.78, t)
          row.push(B.vert(V().addScaledVector(q, h00).addScaledVector(V(side * (0.85 + 0.15 * Math.cos(a)), -0.35 + 0.1 * Math.cos(a), 0), h10 * len).addScaledVector(e1, h01).addScaledVector(d, h11 * len), kit, 'vinyl', 1, wS(k)))
        }
        sr.push(row); sm.push(V().copy(hc).lerp(C1, t))
      }
      const E = upper * 0.56 / s
      ring(0.012, R1, kit, 1, 0.85); ring(0.04, 0.0676, kit, 1, 0.95); ring(0.075, 0.068, kit, 1); ring(mix(0.075, E - 0.03, 0.5), 0.069, kit, 1); ring(E - 0.03, 0.0705, kit, 1); ring(E - 0.0225, 0.0705, kit, 0.6)
      ring(E - 0.021, 0.0738, cuff, 0.95); ring(E - 0.016, 0.0765, cuff, 1); ring(E - 0.006, 0.077, cuff, 1); ring(E - 0.0005, 0.0752, cuff, 1); ring(E + 0.0015, 0.0718, cuff, 0.9); ring(E - 0.002, 0.068, cuff, 0.5); ring(E - 0.02, 0.064, cuff, 0.2); ring(E - 0.045, 0.06, kit, 0.08)
      B.strip(sr, sm)
      // iron the shoulder: from the seam a little way into chest and sleeve
      B.relax([from, B.count], (q) => 0.6 * smooth(0.075 * s, 0.04 * s, Math.hypot(q.x - side * (Math.abs(hc.x + C1.x) / 2 + 0.012 * s), (q.y - S.y + 0.012 * s) * 0.9, q.z * 0.75)), 7)
      // settle it on the soft shoulder surface (toykit.js), and note how much each point follows that surface later on
      const q = V(), g = V(), jS = V(Math.abs(S.x - chestP.x) / s, (S.y - chestP.y) / s, 0), jD = V(Math.sin(A), -Math.cos(A), 0), f = (x, y, z) => shoulderDist(x, y, z, jS, jD, T / s), e = 0.0025, edge = (open + 0.002) * 1.3 * T / s // where the collar ends
      for (let i = from; i < B.count; i++) {
        const P0 = B.p[i], twin = B.same[i]; if (P0.x * side <= 0 || B.cloth[i]) continue
        if (twin >= 0) { P0.copy(B.p[twin]); if (B.cloth[twin]) B.cloth[i] = [...B.cloth[twin]]; continue } // both sides of a seam move as one
        q.set(P0.x * side, P0.y - chestP.y, P0.z).divideScalar(s)
        const along = (q.x - jS.x) * jD.x + (q.y - jS.y) * jD.y, m = i >= sleeveFrom ? smooth(0.135, 0.06, along) : smooth(0.165, 0.1, q.distanceTo(jS)) * smooth(edge - 0.002, edge + 0.028, q.x)
        if (m <= 0) continue
        let move = 0; g.copy(q)
        for (let k = 0; k < 3; k++) {
          const v = f(g.x, g.y, g.z); if (!k) move = m * smooth(-0.05, -0.026, v) * smooth(0.15, 0.1, v)
          const gx = f(g.x + e, g.y, g.z) - v, gy = f(g.x, g.y + e, g.z) - v, gz = f(g.x, g.y, g.z + e) - v, l = v / (Math.sqrt(gx * gx + gy * gy + gz * gz) || 1)
          g.x -= gx * l; g.y -= gy * l; g.z -= gz * l
        }
        q.lerp(g, move); P0.set(q.x * side * s, q.y * s + chestP.y, q.z * s); B.cloth[i] = [m, 0]
      }
      for (const i of loop) B.f[i][0] = 0.88 // a fine seam round the arm hole
    }
    sleeves = [from, B.count]
    if (o.folds) for (let i = from; i < torsoTo; i++) (B.cloth[i] ||= [0, 0])[1] = o.folds * (B.f[i][0] > 0.5 ? 1 : 0)
  }
  // collar: a thick rolled band, a little lower at the throat
  const lean = o.neckLean ?? 0, cr = (open + 0.002) * T, dip = (q, a) => { q.y -= 0.006 * s * Math.max(0, Math.sin(a)) }
  const chestW = [['chest', 1]]
  B.loft([[0.96, -0.042, 0.3], [1.17, -0.035, 0.4], [1.285, -0.026, 0.6], [1.33, -0.015, 0.88], [1.32, -0.005, 1], [1.26, 0.008, 1], [1.17, 0.0165, 1], [1.07, 0.018, 0.95], [0.985, 0.012, 0.65], [0.95, 0.000, 0.3], [0.93, -0.02, 0.12]].map(([k, y, ao]) => ({ p: V(0, yTop + (y - 0.002) * s, lean * s * 0.4), rx: cr * k, rz: cr * k * mix(0.98, 0.9, smooth(1, 1.25, k)), c: trim, ao, w: chestW, fix: dip })), { seg: 24 })

  /* ---------- neck ---------- */
  const wNeck = (y) => { const k = smooth(neckP.y - 0.02 * s, neckP.y + 0.03 * s, y), h = smooth(neckP.y + neckLen * 0.6, neckP.y + neckLen * 1.2, y); return [['chest', 1 - k], ['neck', k * (1 - h)], ['head', k * h]] }
  // flares into the shoulders, narrows at the throat, opens again under the jaw and ends inside the skull
  const nl = neckLen / s
  B.loft([[-0.055, 1.30, 0.1], [-0.025, 1.16, 0.15], [-0.005, 1.08, 0.35], [0.012, 1.04, 0.7], [0.03, 1.015, 0.95], [nl * 0.45, 1, 1], [nl * 0.8, 1, 0.85], [nl + 0.01, 1.03, 0.6], [nl + 0.045, 1.08, 0.4], [nl + 0.085, 1.0, 0.3]].map(([y, r, ao]) => ({
    p: V(0, neckP.y + y * s, lean * s * smooth(-0.02, nl + 0.05, y)), rx: nr * r * T, rz: nr * r * T * 1.08, c: skin, m: 'skin', ao, w: wNeck(neckP.y + y * s),
  })), { seg: 20 })
  // the head shades neck, collar and shoulders
  const headP = at('head'); B.shade([0, B.count], ballShade(V(0, headP.y + (o.headY ?? 0.17), 0.02 * s), (o.headR ?? 0.165) * 1.08, 1))

  /* ---------- shorts: one surface that splits into two legs ---------- */
  const hipY = at('lHip').y, hipX = at('lHip').x, hem0 = hipY - thigh * 0.56, crotch = hipsP.y - 0.172 * s
  const slit = Math.min(0.014 * s, hipX - 0.0675 * L - 0.009 * s) // how far the inner wall of each shorts leg stays from the middle
  {
    const M = 32, q = M / 4, rows = [], mids = []
    const wSeat = (p, below = 0) => {
      const sd = p.x >= 0 ? 'l' : 'r', k = Math.max(smooth(hipY + 0.015 * s, hipY - 0.15 * s, p.y) * smooth(0.004 * s, 0.06 * s, Math.abs(p.x)), below)
      return bend('hips', sd + 'Hip', k)
    }
    const seat = [[0.045, 0.012, 0.01, 0.3], [0.045, 0.122 * T / s, 0.1, 0.3], [0.01, 0.136 * T / s, 0.106, 0.3], [-0.03, 0.147 * T / s, 0.110, 0.3], [-0.06, 0.158 * T / s, 0.113, 0.3]]
    for (const [y, r] of [[-0.085, 0.083], [-0.1, 0.0855], [-0.115, 0.0875], [-0.135, 0.09], [-0.155, 0.093]]) seat.push([y, hipX / s + r * T / s, 0.114, 1])
    for (const [y, rx, rz, ao] of seat) {
      const row = []
      for (let j = 0; j < M; j++) { const a = j / M * Math.PI * 2, e = (x) => Math.sign(x) * Math.pow(Math.abs(x), 0.88), p = V(e(Math.cos(a)) * Math.min(rx * s, y > -0.085 ? 0.172 * T : 9), hipsP.y + y * s, e(Math.sin(a)) * rz * T * (Math.sin(a) < 0 ? 1.06 : 1)); row.push(B.vert(p, shorts, 'vinyl', ao, wSeat(p))) }
      rows.push(row); mids.push(V(0, hipsP.y + y * s, 0))
    }
    B.strip(rows, mids)
    // the crotch: a short bridge from front to back that both legs share
    const last = rows[rows.length - 1], front = last[q], back = last[3 * q], m = 7, bridge = []
    for (let i = 1; i <= m; i++) { const t = i / (m + 1), p = V(0, mix(B.p[front].y, crotch, Math.pow(Math.sin(t * Math.PI), 0.5)), mix(B.p[front].z, B.p[back].z, t)); bridge.push(B.vert(p, shorts, 'vinyl', 0.75, [['hips', 1]])) } // front → back
    for (const side of [1, -1]) {
      const top = []
      for (let i = 0; i <= 2 * q; i++) top.push(last[(q - side * i + M) % M])
      for (let i = m - 1; i >= 0; i--) top.push(bridge[i])
      const n = top.length, lr = [top], lm = [V(side * hipX, hipsP.y - 0.155 * s, 0)], half = 122 * Math.PI / 180
      const yS = hipsP.y - 0.155 * s, p = side > 0 ? 'l' : 'r'
      const ring = (y, r, cc, ao, t = 1, inset = 0) => {
        const prev = lr[lr.length - 1], C = V(side * hipX, y, 0)
        const mk = (cq, dup) => {
          const row = []
          for (let j = 0; j < n; j++) {
            const f = j <= 2 * q ? mix(half, -half, j / (2 * q)) : -half - (2 * Math.PI - 2 * half) * (j - 2 * q) / (m + 1)
            // the inner sides are flattened, so the legs pass each other without cutting in
            const gap = mix(0.001 * s, slit, smooth(crotch, mix(crotch, hem0, 0.7), y)) + inset * T, x = hipX + Math.cos(f) * r * T
            const P1 = V(side * (gap + Math.log(1 + Math.exp((x - gap) / (0.006 * s))) * 0.006 * s), y, Math.sin(f) * r * T * 1.08)
            if (t < 1) { const P0 = B.p[top[j]], drop = P0.y - yS; P1.set(mix(P0.x, P1.x, t), y + drop * (1 - t), mix(P0.z, P1.z, t)) }
            const inner = smooth(0.05 * s, 0.01 * s, side * P1.x), near = smooth(crotch - 0.07 * s, crotch + 0.005 * s, P1.y)
            const k = Math.max(smooth(hipY + 0.015 * s, hipY - 0.15 * s, P1.y) * smooth(0.004 * s, 0.06 * s, side * P1.x), smooth(crotch + 0.012 * s, crotch - 0.07 * s, P1.y))
            row.push(B.vert(P1, cq, 'vinyl', ao * (1 - 0.45 * inner * (0.35 + 0.65 * near)), bend('hips', p + 'Hip', k), dup ? dup[j] : -1))
          }
          lr.push(row); lm.push(C); return row
        }
        mk(cc, B.c[prev[0]] !== cc ? mk(B.c[prev[0]]) : null)
      }
      const yy = (t) => mix(yS, hem0, t)
      ring(yy(0.1), 0.0955, shorts, 1, 0.3); ring(yy(0.22), 0.097, shorts, 1, 0.65); ring(yy(0.36), 0.0985, shorts, 1, 0.92)
      ring(yy(0.52), 0.101, shorts, 1); ring(yy(0.7), 0.105, shorts, 1); ring(yy(0.86), 0.1085, shorts, 1)
      ring(hem0 + 0.0165 * s, 0.1105, shorts, 0.95); ring(hem0 + 0.014 * s, 0.1095, shorts, 0.62)
      ring(hem0 + 0.012 * s, 0.112, hem, 0.95); ring(hem0 + 0.007 * s, 0.114, hem, 1); ring(hem0 + 0.001 * s, 0.1135, hem, 1); ring(hem0 - 0.002 * s, 0.110, hem, 0.95, 1, 0.003)
      ring(hem0 - 0.0005 * s, 0.105, hem, 0.6, 1, 0.004); ring(hem0 + 0.012 * s, 0.1, hem, 0.28, 1, 0.004); ring(hem0 + 0.035 * s, 0.094, shorts, 0.12, 1, 0.004); ring(hem0 + 0.04 * s, 0.03, shorts, 0.08, 1, 0.04)
      B.strip(lr, lm)
    }
    // the shirt hem throws a soft shade on the shorts
    B.shade([rows[0][0], B.count], (p) => mix(0.25, 1, smooth(y0 + 0.02 * s, y0 - 0.075 * s, p.y)))
  }

  for (const side of [1, -1]) {
    const p = side > 0 ? 'l' : 'r'
    /* ---------- leg ---------- */
    const Hp = at(p + 'Hip'), Kn = at(p + 'Knee'), An = at(p + 'Ank'), Tp = at(p + 'Toe')
    const wLeg = (y) => {
      const k = smooth(Kn.y + 0.085 * s, Kn.y - 0.085 * s, y), a = smooth(An.y + 0.05 * s, An.y - 0.015 * s, y), w = bend(p + 'Hip', p + 'Knee', k)
      if (a > 0) { w[2][1] *= 1 - a; w.push([p + 'Ank', a]) }
      return w.filter((x) => x[1] > 0)
    }
    const sockY = Kn.y - shin * 0.2
    const leg = []
    const quad = (y) => 1 + mu * (0.17 * smooth(Kn.y + 0.05 * s, Kn.y + 0.16 * s, y) - 0.03 * smooth(Kn.y + 0.07 * s, Kn.y, y)) // the thigh swells above the knee
    const ring = (y, r, dz = 0, ao = 1, tint = 0, rz = 1.05) => leg.push({ p: V(Hp.x, y, (dz + 0.004 * mu * smooth(Kn.y + 0.05 * s, Kn.y + 0.14 * s, y)) * s), rx: r * L * quad(y), rz: r * L * rz * quad(y), c: tint ? rosy : skin, m: 'skin', ao, w: wLeg(y) })
    ring(hem0 + 0.034 * s, 0.02, 0, 0.1); ring(hem0 + 0.033 * s, 0.066, 0, 0.1); ring(hem0 + 0.018 * s, 0.0672, 0, 0.15); ring(hem0, 0.0668, 0, 0.25); ring(hem0 - 0.018 * s, 0.066, 0.001, 0.55); ring(hem0 - 0.036 * s, 0.0652, 0.002, 0.85); ring(hem0 - 0.055 * s, 0.0643, 0.002)
    for (const [k, r, dz, rz] of [[0.76, 0.0605, 0.002, 1.05], [0.85, 0.0565, 0.001, 1.05], [0.915, 0.0555, 0.003, 1.08]]) if (Hp.y - thigh * k < hem0 - 0.06 * s) ring(Hp.y - thigh * k, r, dz, 1, 0, rz)
    // the kneecap: a soft rounded bump with a hint of a dimple above and below
    ring(Kn.y + 0.026 * s, 0.0565, 0.006, 1, 0, 1.12); ring(Kn.y + 0.008 * s, 0.058, 0.0075, 1, 0, 1.13); ring(Kn.y - 0.012 * s, 0.0575, 0.007, 1, 0, 1.12); ring(Kn.y - 0.032 * s, 0.0545, 0.003, 0.95, 0, 1.08)
    ring(Kn.y - shin * 0.12, 0.0525, 0); ring(sockY + 0.042 * s, 0.0525, -0.002, 0.8); ring(sockY + 0.024 * s, 0.0525, -0.003, 0.35); ring(sockY + 0.005 * s, 0.052, -0.003, 0.15)
    const skin0 = B.count
    B.loft(leg, { seg: 16 })
    // under the shorts a strong thigh is flattened on the inside like the shorts are, or it would show through their inner wall
    for (let i = skin0; i < B.count; i++) { const P = B.p[i], d = slit + 0.008 * s - side * P.x; if (d > 0) P.x += side * d * smooth(hem0 - 0.06 * s, hem0 - 0.006 * s, P.y) }
    // a thick rolled-over sock with a soft fold at the ankle
    const calf = (y) => { const k = (Kn.y - y) / shin; return mu * (0.17 * Math.exp(-Math.pow((k - 0.36) / 0.17, 2)) - 0.07 * smooth(0.6, 0.85, k)) } // high, full calf and a slim ankle
    const sock = [], sring = (y, r, cc, dz = 0, ao = 1) => sock.push({ p: V(Hp.x, y, (dz - 0.05 * Math.max(0, calf(y))) * s), rx: r * L * (1 + calf(y)), rz: r * L * 1.07 * (1 + calf(y)), c: cc, m: 'sock', ao, w: wLeg(y) })
    for (const [y, r, ao, dz] of [[0.006, 0.0525, 0.2, -3], [0.018, 0.0545, 0.55, -3], [0.0245, 0.0595, 0.9, -3], [0.0265, 0.065, 1, -3], [0.0225, 0.0705, 1, -3], [0.013, 0.0738, 1, -3], [-0.003, 0.0748, 1, -3.5], [-0.019, 0.074, 1, -4], [-0.029, 0.0708, 0.92, -4], [-0.034, 0.0665, 0.6, -4], [-0.0345, 0.063, 0.35, -5]]) sring(sockY + y * s, r, sockTop, dz / 1000, ao)
    sring(sockY - 0.037 * s, 0.0645, socks, -0.005, 0.38); sring(sockY - 0.05 * s, 0.067, socks, -0.006, 0.8); sring(sockY - 0.066 * s, 0.068, socks, -0.008, 1)
    for (const [k, r, dz, ao] of [[0.42, 0.0675, -0.010, 1], [0.5, 0.0655, -0.010, 1], [0.6, 0.059, -0.007, 1], [0.7, 0.0525, -0.004, 1], [0.79, 0.0478, -0.002, 1]]) sring(Kn.y - shin * k, r, socks, dz, ao)
    const aY = An.y / s
    for (const [y, r, dz, ao] of [[0.052, 0.0462, 0, 1], [0.043, 0.0482, 0.001, 0.95], [0.036, 0.0475, 0.001, 0.7], [0.031, 0.0462, 0.001, 0.62], [0.025, 0.0484, 0.002, 0.9], [0.017, 0.0488, 0.002, 0.7], [0.008, 0.047, 0.003, 0.35], [-0.02, 0.044, 0.004, 0.15]]) sring((aY + y) * s, r, socks, dz, ao)
    B.loft(sock, { seg: 16 })
    /* ---------- boot ---------- */
    const f = b.foot ?? 1, fw = b.boot ?? 1, by = An.y - 0.085 * s, bw = (z) => { const k = smooth(Tp.z - 0.03 * s, Tp.z + 0.02 * s, z); return [[p + 'Ank', 1 - k], [p + 'Toe', k]] }
    const Y = V(0, 1, 0), X = V(1, 0, 0), low = (a) => mix(1, 0.45, smooth(-0.35, -0.9, Math.sin(a)))
    const shoe = [[-0.0615, 0.0002, 0.0002, 0.036], [-0.061, 0.014, 0.018, 0.037], [-0.056, 0.029, 0.030, 0.041], [-0.044, 0.039, 0.043, 0.050], [-0.022, 0.0445, 0.052, 0.0565], [0.002, 0.0455, 0.054, 0.058], [0.022, 0.0445, 0.0495, 0.0535], [0.042, 0.0445, 0.043, 0.047], [0.066, 0.046, 0.0375, 0.042], [0.092, 0.0485, 0.034, 0.0385], [0.118, 0.0505, 0.0315, 0.0365],
      [0.1255, 0.0505, 0.0305, 0.0355], [0.129, 0.0522, 0.032, 0.0365], [0.146, 0.0522, 0.0312, 0.035], [0.166, 0.0488, 0.0285, 0.0325], [0.183, 0.0425, 0.0245, 0.029], [0.196, 0.0325, 0.0185, 0.0255], [0.2035, 0.0195, 0.0115, 0.0225], [0.2062, 0.0002, 0.0002, 0.021]]
    B.loft(shoe.map(([z, rx, rz, y], i) => ({ p: V(Hp.x, by + y * s, z * s * f), rx: rx * s * fw, rz: rz * s, u: X, v: Y, c: boots, m: 'gloss', ao: i === 11 ? (a) => 0.5 * low(a) : low, w: bw(z * s * f) })), { seg: 16 })
    // collar of the boot round the ankle
    B.loft([[0.052, 0.084, 0.6], [0.0565, 0.09, 0.95], [0.0575, 0.097, 1], [0.0545, 0.1035, 1], [0.050, 0.105, 0.8], [0.0465, 0.1, 0.35], [0.045, 0.09, 0.15]].map(([r, y, ao]) => ({ p: V(Hp.x, by + y * s, 0.001 * s), rx: r * L * 0.93 + 0.002 * s, rz: r * L * 1.02 + 0.002 * s, c: boots, m: 'gloss', ao, w: [[p + 'Ank', 1]], fix: (q, a) => { q.y += 0.006 * s * Math.cos(a * 2 + Math.PI) } })), { seg: 16 })
    // tongue and laces
    const ank = [[p + 'Ank', 1]], onTop = (z) => { let i = 0; while (i < shoe.length - 2 && z > shoe[i + 1][0]) i++; const t = (z - shoe[i][0]) / (shoe[i + 1][0] - shoe[i][0]); return mix(shoe[i][2] + shoe[i][3], shoe[i + 1][2] + shoe[i + 1][3], t) }
    B.rod([0.036, 0.05, 0.075, 0.1].map((z) => V(Hp.x, by + (onTop(z) - 0.004) * s, z * s * f)), [0.0085, 0.0085, 0.008, 0.006].map((r) => r * s), boots, 'gloss', ank, { seg: 8, flat: 2.3, ao: 0.8 })
    for (let i = 0; i < 4; i++) {
      const z = 0.045 + i * 0.0175, w = 0.0235 - i * 0.0012, pt = (x, dz, dy) => V(Hp.x + x * s, by + (onTop(z + dz) + dy) * s, (z + dz) * s * f)
      B.rod([pt(-w, -0.003, -0.0075), pt(-w * 0.5, -0.0015, 0.0035), pt(w * 0.5, 0.0015, 0.0035), pt(w, 0.003, -0.0075)], [0.0042, 0.0046, 0.0046, 0.0042].map((r) => r * s), lace, 'lace', ank, { seg: 5, side: Y })
    }
    // a rounded rubber sole
    const plan = (a, k, y) => { const zc = 0.0725, z = zc + Math.cos(a) * 0.141 * k, W = 0.0445 + 0.0095 * smooth(0.05, 0.13, z) - 0.004 * Math.exp(-Math.pow((z - 0.035) / 0.03, 2)); return V(Hp.x + Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.8) * W * k * s * fw, by + y * s, z * s * f) }
    const sr = [], sm = []
    for (const [k, y, ao] of [[0.01, 0.0005, 0.5], [0.9, 0.0005, 0.5], [0.965, 0.002, 0.7], [1.0, 0.0065, 0.95], [1.01, 0.012, 1], [1.0, 0.0165, 1], [0.97, 0.0188, 0.75], [0.92, 0.0188, 0.4], [0.7, 0.018, 0.3]]) { const row = []; for (let j = 0; j < 20; j++) { const q = plan((j + 0.5) / 20 * Math.PI * 2, k, y); row.push(B.vert(q, sole, 'sole', ao, bw(q.z))) } sr.push(row); sm.push(V(Hp.x, by + y * s, 0.07 * s)) }
    B.strip(sr, sm)

    /* ---------- arm ---------- */
    const Sh = at(p + 'Sh'), El = at(p + 'El'), Wr = at(p + 'Wr'), sleeveEnd = Sh.y - upper * 0.56
    const long = o.longSleeves, ac = long ? kit : skin, am = long ? 'vinyl' : 'skin', thick = long ? 1.18 : 1
    const wArm = (y) => { const k = smooth(El.y + 0.065 * s, El.y - 0.065 * s, y), h = smooth(Wr.y + 0.03 * s, Wr.y - 0.01 * s, y), w = bend(p + 'Sh', p + 'El', k); if (h > 0) { w[2][1] *= 1 - h; w.push([p + 'Wr', h]) } return w.filter((x) => x[1] > 0) }
    const arm = [[Sh.y - upper * 0.28, 0.02, 0.1], [Sh.y - upper * 0.3, 0.046, 0.1], [sleeveEnd + 0.012 * s, 0.0445, 0.18], [sleeveEnd - 0.003 * s, 0.0438, 0.3], [sleeveEnd - 0.018 * s, 0.0432, 0.62], [sleeveEnd - 0.035 * s, 0.0422, 0.88], [sleeveEnd - 0.055 * s, 0.041, 1], [Sh.y - upper * 0.86, 0.0385, 1], [El.y + 0.018 * s, 0.0378, 1], [El.y - 0.004 * s, 0.0382, 1], [El.y - 0.024 * s, 0.0388, 1], [El.y - fore * 0.17, 0.0402, 1], [El.y - fore * 0.32, 0.040, 1], [El.y - fore * 0.5, 0.0362, 1], [El.y - fore * 0.68, 0.0318, 1], [El.y - fore * 0.84, 0.0284, 1], [Wr.y + 0.012 * s, 0.0272, 1], ...(c.gloves ? [[Wr.y - 0.004 * s, 0.0268, 1], [Wr.y - 0.02 * s, 0.024, 0.8], [Wr.y - 0.024 * s, 0.01, 0.5]] : [])]
    const beef = (y) => { const u = (Sh.y - y) / upper, w = (El.y - y) / fore; return 1 + mu * (0.1 * Math.exp(-Math.pow((u - 0.62) / 0.22, 2)) + 0.17 * Math.exp(-Math.pow((w - 0.25) / 0.2, 2)) - 0.04 * smooth(0.7, 1, w)) } // biceps, a full forearm, a slim wrist
    const armRings = arm.map(([y, r, ao]) => ({ p: V(Sh.x, y, y < El.y + 0.03 * s && y > El.y - 0.03 * s ? -0.0015 * s : 0), rx: r * L * thick * beef(y), rz: r * L * thick * 1.03 * beef(y), c: ac, m: am, ao, w: wArm(y) }))
    /* ---------- hand: palm faces the thigh, thumb forward; fingers melt into the palm ---------- */
    const g = (c.gloves ? 1.42 : 1.06) * s * (b.hand ?? 1), hm = c.gloves ? 'rubber' : 'skin', wb = [[p + 'Wr', 1]], fat = c.gloves ? 1.1 : 1
    const h = (x, y, z) => V(Sh.x - side * x * g, Wr.y - y * g, z * g) // x: towards the palm, y: down to the finger tips, z: to the thumb
    const palmRings = [...(c.gloves ? [[0.002, 0.003, 0.004]] : []), [0.004, 0.0185, 0.022], [0.013, 0.0185, 0.0245], [0.024, 0.0185, 0.029], [0.038, 0.019, 0.0345], [0.056, 0.0185, 0.0375], [0.070, 0.0165, 0.0375], [0.080, 0.013, 0.034], [0.087, 0.003, 0.02]].map(([y, rx, rz]) => ({ p: h(0, y, 0), rx: rx * g, rz: rz * g, c: hand, m: hm, w: wb }))
    // a bare arm runs on into the palm; a glove is a part of its own
    let from
    if (c.gloves) { B.loft(armRings, { seg: 16 }); from = B.count; B.loft(palmRings, { seg: 16 }) } else { from = B.count + armRings.length * 16; B.loft([...armRings, ...palmRings], { seg: 16 }) }
    const fingers = [0.050, 0.058, 0.054, 0.043].map((l, i) => {
      const z = 0.0283 - i * 0.0189, fan = 1.2, r = (i === 3 ? 0.0084 : 0.0092) * fat
      return { p: [h(0, 0.054, z * 0.86), h(0.0005, 0.066 + l * 0.42, z * 1.08), h(0.006, 0.066 + l * 0.78, z * (1 + (fan - 1) * 0.75)), h(0.0135, 0.066 + l * 1.06, z * fan)], r: [r * 0.8, r, r * 0.95, r * 0.86] }
    })
    fingers.push({ p: [h(0.001, 0.032, 0.010), h(0.010, 0.045, 0.0385), h(0.0135, 0.060, 0.0495), h(0.0165, 0.076, 0.0535)], r: [0.0125, 0.0138, 0.0112, 0.0094].map((r) => r * fat) })
    const rods = []
    for (const F of fingers) { const r = F.r.map((x) => x * g); B.rod(F.p, r, hand, hm, wb, { seg: 9 }); for (let i = 0; i < 3; i++) rods.push(rodDist(F.p[i], F.p[i + 1], r[i], r[i + 1])) }
    const wrist = rodDist(V(Wr.x, Wr.y + 0.05 * g, 0), V(Wr.x, Wr.y + 0.004 * g, 0), 0.029 * L * thick, 0.0268 * L * thick), px = Sh.x, py = Wr.y - 0.043 * g
    const palm = (x, y, z) => { const t = clamp((py - y) / (0.043 * g), -1, 1), hw = (0.0205 + 0.0065 * t) * g, qx = Math.max(Math.abs(x - px) - 0.003 * g, 0), qy = Math.max(Math.abs(y - py) - 0.024 * g, 0), qz = Math.max(Math.abs(z) - hw, 0); return Math.sqrt(qx * qx + qy * qy + qz * qz) - (0.0142 - 0.0032 * t) * g }
    const sdf = (x, y, z) => { let d = smin(palm(x, y, z), wrist(x, y, z), 0.02 * g), e = 1; for (const F of rods) e = Math.min(e, F(x, y, z)); d = smin(d, e, 0.015 * g); return d }
    B.melt([from, B.count], sdf, 0.0045 * g, 0.012 * g)
    if (c.gloves) {
      // a padded cuff with a strap
      const y1 = Wr.y + 0.034 * s, gr = (k, y, ao, cc, m) => ({ p: V(Sh.x, y1 - y * g, 0), rx: k * g * 0.95, rz: k * g * 1.02, c: cc, m, ao, w: [[p + 'El', smooth(0.03, 0, y)], [p + 'Wr', smooth(0, 0.03, y) + 0.001]] })
      B.loft([[0.0235, 0.004, 0.2], [0.0255, -0.001, 0.6], [0.029, -0.002, 1], [0.031, 0.002, 1], [0.0305, 0.008, 0.95], [0.0292, 0.0095, 0.6]].map(([k, y, ao]) => gr(k, y, ao, hand, 'rubber')).concat([[0.031, 0.0105, 0.9], [0.0322, 0.014, 1], [0.0322, 0.021, 1], [0.031, 0.0245, 0.9]].map(([k, y, ao]) => gr(k, y, ao, trim, 'vinyl')), [[0.0285, 0.0255, 0.6], [0.0285, 0.031, 0.9], [0.0275, 0.038, 0.8], [0.02, 0.043, 0.6]].map(([k, y, ao]) => gr(k, y, ao, hand, 'rubber'))), { seg: 16 })
    }
  }

  /* ---------- fold the sleeves back to the rest pose, bind ---------- */
  B.normals()
  const inv = names.map((n) => joints[n].matrixWorld.clone().invert())
  R.j.lSh.rotation.z = SLEEVE_POSE; R.j.rSh.rotation.z = -SLEEVE_POSE; R.root.updateMatrixWorld(true)
  const moved = names.map((n, i) => new THREE.Matrix4().multiplyMatrices(joints[n].matrixWorld, inv[i])), armBones = new Set(names.filter((n) => /^[lr]Sh/.test(n)).map((n) => B.idx[n])), fm = new THREE.Matrix4()
  R.j.lSh.rotation.z = R.j.rSh.rotation.z = 0; R.root.updateMatrixWorld(true)
  const fold = (p, n, si, sw, at) => {
    let any = false; fm.elements.fill(0)
    for (let k = at; k < at + 4; k++) { const w = sw[k]; if (!w) continue; if (armBones.has(si[k])) any = true; const e = moved[si[k]].elements; for (let q = 0; q < 16; q++) fm.elements[q] += e[q] * w }
    if (any) { fm.invert(); p.applyMatrix4(fm); n.transformDirection(fm) }
  }
  for (let i = sleeves[0]; i < sleeves[1]; i++) fold(B.p[i], B.n[i], B.si, B.sw, i * 4)
  const skeleton = new THREE.Skeleton(names.map((n) => joints[n]))
  const skinned = (g, material) => { const m = new THREE.SkinnedMesh(g, material); m.receiveShadow = true; m.frustumCulled = false; R.root.add(m); m.updateMatrixWorld(true); m.bind(skeleton, new THREE.Matrix4()); return m }
  const rig = shoulderRig(R, T / s), body = skinned(B.geometry(), toyMaterial({ bands: o.chestBand, half: 0.104 * T, rig, chest: chestP })); body.castShadow = true
  body.onBeforeRender = rig.update
  R.meshes.push(body)

  /*
    R.print(map, a0, yc, w, h): a slightly raised print that follows the shirt, centred at angle a0 (0 = front),
    height yc above the chest joint. Prints with the same picture share one mesh.
  */
  const prints = new Map()
  R.print = (map, a0, yc, w, h) => {
    let P = prints.get(map)
    if (!P) {
      P = { p: [], n: [], t: [], si: [], sw: [], i: [] }
      const relief = raised(map)
      P.mesh = skinned(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ map: relief.map, bumpMap: relief.bump, bumpScale: 1.6, transparent: true, roughness: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }))
      prints.set(map, P)
    }
    // a big number stays on the back instead of running round to the sides
    const fit = Math.min(1, 1.62 * rAt(0.6) / w), nx = 16, ny = 8, base = P.p.length / 3, q = V(), t1 = V(), t2 = V()
    w *= fit; h *= fit
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const u = (chestP.y + yc * s + (j / ny - 0.5) * h - y0) / H, r = rAt(u), a = Math.PI / 2 - a0 - (i / nx - 0.5) * w / (r * (1 + zf(u)) / 2)
        q.copy(surf(u, a)); t1.copy(surf(u, a - 0.02)).sub(q); t2.copy(surf(u + 0.01, a)).sub(q); t1.cross(t2).normalize()
        const ws = wShirt(q), sum = ws.reduce((x, y) => x + y[1], 0); q.addScaledVector(t1, 0.0014)
        for (let k = 0; k < 4; k++) { P.si.push(ws[k] ? B.idx[ws[k][0]] : 0); P.sw.push(ws[k] ? ws[k][1] / sum : 0) }
        fold(q, t1, P.si, P.sw, P.si.length - 4)
        P.p.push(q.x, q.y, q.z); P.n.push(t1.x, t1.y, t1.z); P.t.push(i / nx, j / ny)
        if (i < nx && j < ny) { const k = base + j * (nx + 1) + i; P.i.push(k, k + 1, k + nx + 2, k, k + nx + 2, k + nx + 1) }
      }
    }
    const g = P.mesh.geometry
    g.setAttribute('position', new THREE.Float32BufferAttribute(P.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(P.t, 2))
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(P.si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(P.sw, 4)); g.setIndex(P.i)
    return P.mesh
  }
  return R.meshes
}

// gives a flat picture a thickness: a soft shade round its edge and a height map with rounded edges
function raised (map) {
  const src = map.image, w = src.width, h = src.height
  const canvas = (cw, ch) => { const c = document.createElement('canvas'); c.width = cw; c.height = ch; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; return [c, g] }
  const tint = (color) => { const [c, g] = canvas(w, h); g.drawImage(src, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, w, h); return c }
  // blurs by shrinking and enlarging (canvas filters are missing on iPhones)
  const soft = (c, k) => { const [a, ga] = canvas(w / k, h / k); ga.drawImage(c, 0, 0, w / k, h / k); return a }
  const [out, g] = canvas(w, h), shade = soft(tint('#05060c'), w / 26)
  g.globalAlpha = 0.6; g.drawImage(shade, 0, h * 0.008, w, h); g.globalAlpha = 1; g.drawImage(src, 0, 0)
  const [height, gh] = canvas(w, h); gh.fillStyle = '#000'; gh.fillRect(0, 0, w, h); const white = tint('#fff')
  gh.globalAlpha = 0.6; gh.drawImage(soft(white, w / 42), 0, 0, w, h); gh.globalAlpha = 0.5; gh.drawImage(soft(white, w / 85), 0, 0, w, h)
  const t = new THREE.CanvasTexture(out); t.colorSpace = map.colorSpace; t.anisotropy = map.anisotropy
  return { map: t, bump: new THREE.CanvasTexture(height) }
}
