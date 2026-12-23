/*
  medics.js — the end of the ending: two medics fetch the striker with a stretcher.

  const M = createMedics({ P, medics, scene, face, camTo, on })
    M.start()         clock to 0: they come on from the right
    M.update(dt)      once per frame
    M.holdsPatient    true from the moment they touch him: from then on his whole body is posed here
    M.done            the picture is over
    M.reset()         everything away, his skeleton back to normal
  on(name) reports moments for sounds and captions: 'enter', 'putDown', 'yelp', 'heave', 'drop', 'off', 'step'

  Everything is a function of the clock: the feet follow a list of steps, the bodies follow curves, the stretcher hangs
  between the two carriers, and the hands are solved last, onto the real handles and onto his real shoulders and legs.
  Only his pose at the first touch is remembered, and blended away. So nothing depends on the frame rate.

  Bram (medics[0], front, feet end) is the clumsy one, Ada (medics[1], rear, head end) the keen one. World: he lies along x with
  his head towards +x, his left side to the camera (+z); the stretcher goes down behind him.
*/
import * as THREE from './lib/three.module.js'
import { Builder, toyMaterial, col } from './toykit.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion()
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
const bell = (t, at, w) => Math.exp(-(((t - at) / w) ** 2))
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1), Q0 = Q()
const E = -Math.PI / 2 // yaw of someone who faces the way they run, towards -x

/* ---------- the stretcher: x along the poles, y = 0 is the middle of a pole ---------- */
const SZ = 0.275, GRIP = 1.52, BED = 0.86, REST_Y = 0.2 // half width, handles, half length of the canvas, height of the poles on the ground
export function makeStretcher () {
  const F = new Builder(), steel = col(0xcfd6dc), rubber = col(0x23262c), white = col(0xf7f5ef), red = col(0xd8121b)
  for (const s of [-1, 1]) {
    const ring = (x, r, c, m) => ({ p: V(x, 0, s * SZ), rx: r, rz: r, u: Y, v: Z, c, m, ao: 1 })
    const half = (d) => [[1.375, 0.019, steel, 'vinyl'], [1.375, 0.025, rubber, 'rubber'], [1.4, 0.027, rubber, 'rubber'], [1.6, 0.026, rubber, 'rubber'], [1.622, 0.02, rubber, 'rubber'], [1.626, 0.001, rubber, 'rubber']].map(([x, r, c, m]) => ring(d * x, r, c, m))
    F.loft([...half(-1).reverse(), ...half(1)], { seg: 10 })
    for (const x of [-0.72, 0.72]) F.rod([V(x - 0.07, 0, s * SZ), V(x - 0.05, -0.17, s * SZ), V(x, -0.186, s * SZ), V(x + 0.05, -0.17, s * SZ), V(x + 0.07, 0, s * SZ)], [0.012, 0.013, 0.014, 0.013, 0.012], steel, 'vinyl', null, { seg: 7 })
  }
  for (const x of [-0.8, 0.8]) F.rod([V(x, -0.045, -SZ), V(x, -0.075, 0), V(x, -0.045, SZ)], [0.012, 0.012, 0.012], steel, 'vinyl', null, { seg: 7 })
  F.blob(V(0.7, 0.018, 0), 0.13, 0.045, 0.2, white, 'felt', { seg: 18, rows: 10, fix: (q, d) => { q.y *= 1 - 0.35 * Math.exp(-(q.z * q.z) / 0.012); q.x *= 1 + 0.14 * d.z * d.z } })
  // the canvas: modelled hanging 1 m deep, scaled to the sag of the moment
  const C = new Builder(), orange = col(0xff6b1a), dark = col(0xe2540c), rows = [[], []], nx = 20, nz = 10
  const deep = (u, v) => -(1 - v * v) * (0.35 + 0.65 * Math.pow(Math.sin(u * Math.PI), 0.7))
  for (const [k, up] of [[0, 1], [1, -1]]) {
    for (let i = 0; i <= nx; i++) {
      const row = [], u = i / nx
      for (let j = 0; j <= nz; j++) { const v = j / nz * 2 - 1, edge = u < 0.05 || u > 0.95; row.push(C.vert(V((u * 2 - 1) * BED, deep(u, v), v * SZ), edge ? white : up > 0 ? orange : dark, 'felt', up > 0 ? 1 : 0.7)) }
      rows[k].push(row)
    }
    C.strip(rows[k], up, { closed: false })
  }
  // red cross, a hair above the cloth
  const g = new THREE.Group(), mat = toyMaterial(), make = (B) => { const m = new THREE.Mesh(B.geometry(), mat); m.castShadow = m.receiveShadow = true; g.add(m); return m }
  for (const [w, l] of [[0.05, 0.15], [0.15, 0.05]]) {
    const r = [-1, 0, 1].map((a) => [-1, -0.5, 0, 0.5, 1].map((b) => { const x = -0.02 + a * w, z = b * l; return C.vert(V(x, deep((x / BED + 1) / 2, z / SZ) + 0.05, z), red, 'felt', 1) }))
    C.strip(r, 1, { closed: false })
  }
  make(F); const canvas = make(C)
  // sleeves in which the poles run
  g.userData = { sag (d) { canvas.scale.y = d }, tris: (F.i.length + C.i.length) / 3 }
  g.userData.sag(0.03)
  return g
}

/* ---------- smooth curves: keys [time, [values], [slopes]?]; never overshoot ---------- */
function track (k) {
  const n = k.length, dim = k[0][1].length, t = k.map((e) => e[0]), v = k.map((e) => e[1]), s = k.map((e) => e[2] || new Array(dim).fill(0))
  for (let i = 1; i < n - 1; i++) {
    if (k[i][2]) continue
    const h0 = t[i] - t[i - 1], h1 = t[i + 1] - t[i]
    for (let c = 0; c < dim; c++) {
      const d0 = (v[i][c] - v[i - 1][c]) / h0, d1 = (v[i + 1][c] - v[i][c]) / h1
      s[i][c] = d0 * d1 <= 0 ? 0 : 3 * (h0 + h1) / ((2 * h1 + h0) / d0 + (h1 + 2 * h0) / d1)
    }
  }
  const out = new Array(dim).fill(0); let last = 0
  return (time) => {
    if (time <= t[0]) { for (let c = 0; c < dim; c++) out[c] = v[0][c]; return out }
    if (time >= t[n - 1]) { for (let c = 0; c < dim; c++) out[c] = v[n - 1][c]; return out }
    let i = t[last] <= time ? last : 0; while (t[i + 1] <= time) i++; last = i
    const h = t[i + 1] - t[i], u = (time - t[i]) / h, u2 = u * u, u3 = u2 * u, a = 2 * u3 - 3 * u2 + 1, b = (u3 - 2 * u2 + u) * h, c1 = 3 * u2 - 2 * u3, d = (u3 - u2) * h
    for (let c = 0; c < dim; c++) out[c] = a * v[i][c] + b * s[i][c] + c1 * v[i + 1][c] + d * s[i + 1][c]
    return out
  }
}

/* ---------- two bones: sets both joints, returns the turn of the second bone in the world ---------- */
const n = V(), m = V(), bx = V(), by = V(), bz = V(), M4 = new THREE.Matrix4(), qa = Q(), qb = Q(), qc = Q(), e1 = new THREE.Euler()
function bones (J1, J2, qp, from, to, pole, l1, l2, knee, mid, end, q2) {
  n.subVectors(to, from); const len = clamp(n.length(), Math.abs(l1 - l2) + 0.06, (l1 + l2) * 0.9985); n.normalize()
  m.copy(pole).addScaledVector(n, -pole.dot(n)).normalize()
  const c = clamp((l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), -1, 1), s = Math.sqrt(1 - c * c)
  by.copy(n).multiplyScalar(-c).addScaledVector(m, -s); bz.copy(m).multiplyScalar(c).addScaledVector(n, -s).multiplyScalar(knee ? 1 : -1); bx.crossVectors(by, bz)
  q2.setFromRotationMatrix(M4.makeBasis(bx, by, bz)); J1.quaternion.copy(qa.copy(qp).invert()).multiply(q2)
  mid.set(0, -l1, 0).applyQuaternion(q2).add(from)
  const bend = Math.PI - Math.acos(clamp((l1 * l1 + l2 * l2 - len * len) / (2 * l1 * l2), -1, 1))
  J2.quaternion.setFromAxisAngle(X, knee ? bend : -bend); q2.multiply(J2.quaternion)
  end.set(0, -l2, 0).applyQuaternion(q2).add(mid)
}

/* ---------- a hand: fingers point along f, the palm faces p, and `at` lies in the palm ---------- */
const PALM = [0.036, 0.064] // how far the thing it holds is from the wrist: out of the palm, down the fingers
const hx = V(), hy = V(), hz = V()
function handTurn (sd, f, p, out) {
  hy.copy(f).multiplyScalar(-1).normalize(); hx.copy(p).addScaledVector(hy, -p.dot(hy)).normalize().multiplyScalar(-sd); hz.crossVectors(hx, hy)
  return out.setFromRotationMatrix(M4.makeBasis(hx, hy, hz))
}

/* ---------- a person who stands, squats, runs and holds things ---------- */
function person (R) {
  const J = R.j, D = R.dims, s = D.s, shX = J.lClav.position.x, armX = J.lSh.position.x, clavY = J.lClav.position.y, hipX = J.lHip.position.x, hipY = J.lHip.position.y
  const toeY = -J.lToe.position.y, toeZ = J.lToe.position.z, SOLE = 0.031 * s / 0.9
  const B = { R, sh: [V(), V()], el: [V(), V()], wr: [V(), V()], kn: [V(), V()], an: [V(), V()], palm: [V(), V()], qChest: Q(), chest: V(), eye: V(), pel: V() }
  const qH = Q(), qS = Q(), qC = B.qChest, q2 = Q(), qf = Q(), qk = Q(), a = V(), b = V(), t = V(), pole = V(), g = { at: V(), f: V(), p: V(), depth: 0 }
  const foot = { x: 0, y: 0, z: 0, yaw: 0, heel: 0 }

  // the hand's place, turn and elbow of the moment: free, or on what it holds
  const goal = [V(), V()], hpole = [V(), V()], hq = [Q(), Q()], hw = [0, 0], hdepth = [0, 0], spot = V()
  function aim (i, time, h) {
    const sd = i ? -1 : 1, fr = h.free(time), t = goal[i], pole = hpole[i], qh = hq[i]
    a.set(sd * (shX + armX), clavY, 0).applyQuaternion(qC).add(B.chest)
    t.set(sd * fr[0], fr[1], fr[2]).applyQuaternion(qC).add(a); pole.set(sd * fr[3], fr[4], fr[5]).applyQuaternion(qC)
    let w = 0
    for (const o of h.holds) {
      if (time <= o.a || time >= o.d) continue
      const k = time < o.b ? sm(o.a, o.b, time) : time > o.c ? 1 - sm(o.c, o.d, time) : 1
      g.depth = PALM[0]; o.fn(g, i, B); handTurn(sd, g.f, g.p, qb)
      b.set(-sd * g.depth, -PALM[1], 0).applyQuaternion(qb); g.at.sub(b) // from the palm to the wrist
      const nw = k + w * (1 - k), r = k / nw; t.lerp(g.at, k); if (w) qh.slerp(qb, r); else qh.copy(qb); hdepth[i] = w ? mix(hdepth[i], g.depth, r) : g.depth; w = nw
      if (o.pole) pole.lerp(b.set(sd * o.pole[0], o.pole[1], o.pole[2]).applyQuaternion(qC), k)
    }
    hw[i] = w
  }
  // the collar bone goes with the arm; returns its turn in the world
  function shoulder (i, to) {
    const p = i ? 'r' : 'l', sd = i ? -1 : 1
    a.set(sd * (shX + armX), clavY, 0).applyQuaternion(qC).add(B.chest); b.subVectors(to, a).applyQuaternion(qa.copy(qC).invert())
    J[p + 'Clav'].quaternion.setFromEuler(e1.set(0, -sd * 0.5 * clamp(b.z / 0.55, -0.35, 1), sd * clamp(0.42 * sm(0, 0.6, b.y) - 0.2 * sm(-0.4, -0.6, b.y), -0.3, 0.5)))
    qk.copy(qC).multiply(J[p + 'Clav'].quaternion)
    B.sh[i].set(sd * armX, 0, 0).applyQuaternion(qk).add(a.set(sd * shX, clavY, 0).applyQuaternion(qC).add(B.chest))
    return qk
  }

  /* pel: x, y, z; rot: yaw, lean, side bend, twist; feet: two lists of steps; look: point; nod, shake; hands: two { free, holds } */
  B.pose = (time, pel, rot, feet, lookAt, lookW, nod, hands, wide = 0) => {
    const [yaw, lean, side, tw] = rot
    R.root.position.set(pel[0], 0, pel[2]); R.root.quaternion.identity(); R.offset.position.set(0, 0, 0)
    J.hips.position.set(0, pel[1], 0); B.pel.set(pel[0], pel[1], pel[2])
    qH.setFromEuler(e1.set(lean * 0.4, yaw, side * 0.4, 'YXZ')); J.hips.quaternion.copy(qH)
    J.spine.quaternion.setFromEuler(e1.set(lean * 0.33, tw * 0.5, side * 0.3)); J.chest.quaternion.setFromEuler(e1.set(lean * 0.27, tw * 0.5, side * 0.3))
    qS.copy(qH).multiply(J.spine.quaternion); qC.copy(qS).multiply(J.chest.quaternion)
    const trunk = () => B.chest.set(0, 0.05 * s, 0).applyQuaternion(qH).add(B.pel).add(a.set(0, D.spineLen, 0).applyQuaternion(qS))
    trunk()
    // where the hands have to be; when that is out of reach, the whole body goes there
    for (let i = 0; i < 2; i++) aim(i, time, hands[i])
    for (let k = 0; k < 5; k++) {
      for (let i = 0; i < 2; i++) {
        if (!hw[i]) continue
        shoulder(i, goal[i]); b.subVectors(goal[i], B.sh[i]); const l = b.length(), over = l - (D.upper + D.fore) * (hands[i].bent || 0.985)
        if (over > 0) { B.pel.addScaledVector(b, over / l * hw[i] * 0.7); trunk() }
      }
    }
    if (B.pel.y !== pel[1] || B.pel.x !== pel[0]) { R.root.position.set(B.pel.x, 0, B.pel.z); J.hips.position.y = B.pel.y; for (let i = 0; i < 2; i++) aim(i, time, hands[i]) }
    // head
    a.set(0, D.chestLen + 0.24, 0.06).applyQuaternion(qC).add(B.chest); B.eye.copy(a)
    b.subVectors(lookAt, a).applyQuaternion(qa.copy(qC).invert())
    const ly = clamp(Math.atan2(b.x, Math.max(b.z, 0.4 * b.length())), -1.15, 1.15) * lookW + nod[1], lp = clamp(-Math.atan2(b.y, Math.hypot(b.x, b.z)), -0.8, 0.7) * lookW + nod[0]
    qb.setFromEuler(e1.set(lp, ly, 0, 'YXZ')); J.neck.quaternion.copy(Q0).slerp(qb, 0.45); J.head.quaternion.copy(J.neck.quaternion).invert().multiply(qb)
    // legs
    for (let i = 0; i < 2; i++) {
      const p = i ? 'r' : 'l', sd = i ? -1 : 1
      const H = a.set(sd * hipX, hipY, 0).applyQuaternion(qH).add(B.pel); footAt(feet[i], time, foot)
      const sy = Math.sin(foot.yaw), cy = Math.cos(foot.yaw), ank = (h) => { const S = Math.sin(h), k = Math.cos(h), bk = toeY * S - toeZ * k; return t.set(foot.x + sy * bk, SOLE + foot.y + toeY * k + toeZ * S + (h < 0 ? -S * 0.2 * s : 0), foot.z + cy * bk) }
      // knees point where the feet point, and a little outwards when he squats
      const open = foot.yaw + sd * (0.35 * sm(0.8, 0.45, pel[1]) + wide); pole.set(Math.sin(open), 0.12, Math.cos(open))
      let heel = foot.heel
      for (let k = 0; k < 4; k++) {
        bones(J[p + 'Hip'], J[p + 'Knee'], qH, H, ank(heel), pole, D.thigh, D.shin, true, B.kn[i], B.an[i], q2)
        qf.setFromEuler(e1.set(heel, foot.yaw, 0, 'YXZ')); qc.copy(q2).invert().multiply(qf)
        const flex = -2 * Math.atan2(qc.x, qc.w), far = t.distanceTo(B.an[i]) // the ankle bends so far up; then the heel leaves the ground
        if (flex > 0.62 && heel < 1.1) heel = Math.min(1.1, heel + (flex - 0.62) * 0.8); else if (far > 0.004 && heel < 1.15) heel = Math.min(1.15, heel + far * 5); else break
      }
      J[p + 'Ank'].quaternion.copy(qc); J[p + 'Toe'].quaternion.setFromAxisAngle(X, foot.y > 0.02 ? 0 : -clamp(heel, 0, 0.9))
    }
    // arms
    for (let i = 0; i < 2; i++) {
      const p = i ? 'r' : 'l', sd = i ? -1 : 1, w = hw[i], keep = hands[i].keepOff
      qb.copy(shoulder(i, goal[i]))
      const off = t.set(-sd * hdepth[i], -PALM[1], 0), want = w ? a.copy(off).applyQuaternion(hq[i]).add(goal[i]) : null; if (w) spot.copy(want)
      for (let turn = 0; turn < 3; turn++) {
        pole.copy(hpole[i])
        for (let k = 0; ; k++) {
          bones(J[p + 'Sh'], J[p + 'El'], qb, B.sh[i], goal[i], pole, D.upper, D.fore, false, B.el[i], B.wr[i], q2)
          if (!keep || k > 5) break
          // an elbow swings out of the way of his head
          let deep = 0
          for (const [P0, P1, u] of [[B.sh[i], B.el[i], 0.7], [B.sh[i], B.el[i], 1], [B.el[i], B.wr[i], 0.35], [B.el[i], B.wr[i], 0.7]]) { a.lerpVectors(P0, P1, u).sub(keep.at); const d = keep.r - a.length(); if (d > deep) { deep = d; b.copy(a).normalize() } }
          if (deep <= 0) break
          pole.normalize().addScaledVector(b, deep * 7 * w)
        }
        wrist(J[p + 'El'], J[p + 'Wr'], q2, w ? hq[i] : null, w)
        if (!w || turn === 2) break
        // the wrist only turns so far: the arm makes up for it, so that the palm is where it should be
        a.copy(off).applyQuaternion(qf.copy(q2).multiply(J[p + 'Wr'].quaternion)).add(B.wr[i]); b.subVectors(spot, a)
        if (b.lengthSq() < 1e-6) break
        goal[i].addScaledVector(b, w)
      }
      B.palm[i].set(-sd * PALM[0], -PALM[1], 0).applyQuaternion(qf.copy(q2).multiply(J[p + 'Wr'].quaternion)).add(B.wr[i])
    }
  }
  return B
}
// turns a hand to where it should face: the forearm takes most of the twist, the wrist the rest, as far as it goes
const qr = Q(), qt = Q()
function wrist (el, wr, q2, want, w) {
  if (!want) { wr.quaternion.identity(); return }
  qr.copy(q2).invert().multiply(want); if (qr.w < 0) qr.set(-qr.x, -qr.y, -qr.z, -qr.w)
  // half way to a hold the turn may pass the half circle; there it counts for nothing, so that the hand never flips over
  w *= mix(1 - sm(2.3, 3.0, 2 * Math.acos(clamp(qr.w, 0, 1))), 1, sm(0.88, 1, w))
  let tw = 2 * Math.atan2(qr.y, qr.w); if (tw > Math.PI) tw -= 2 * Math.PI; if (tw < -Math.PI) tw += 2 * Math.PI
  tw *= w
  qr.slerp(Q0, 1 - w)
  qt.setFromAxisAngle(Y, tw * 0.6); el.quaternion.multiply(qt); q2.multiply(qt)
  wr.quaternion.copy(qt.invert()).multiply(qr)
  const ang = 2 * Math.acos(clamp(Math.abs(wr.quaternion.w), 0, 1)); if (ang > 1.35) { if (wr.quaternion.w < 0) wr.quaternion.set(-wr.quaternion.x, -wr.quaternion.y, -wr.quaternion.z, -wr.quaternion.w); wr.quaternion.slerp(Q0, 1 - 1.35 / ang) }
}

/* ---------- steps: { a: lands, b: leaves, x, z, yaw, lift: height of the step that brings it here, run } ---------- */
function footAt (l, t, o) {
  let i = 0; while (i < l.length - 1 && t >= l[i + 1].a) i++
  const A = l[i], B = l[i + 1], off = A.off ?? 0.35
  o.x = A.x; o.z = A.z; o.yaw = A.yaw; o.y = 0
  if (!B || t <= A.b) { o.heel = (A.toes || 0) + (B ? off * sm(Math.max(A.a, A.b - 0.16), A.b, t) : 0) - (A.strike || 0) * (1 - sm(A.a, A.a + 0.07, t)); return }
  const p = (t - A.b) / (B.a - A.b), e = mix(p, p * p * (3 - 2 * p), B.run ? 0.55 : 0.85)
  o.x = mix(A.x, B.x, e); o.z = mix(A.z, B.z, e); o.yaw = mix(A.yaw, B.yaw, e)
  o.y = Math.pow(Math.sin(p * Math.PI), 1.25) * B.lift
  if (B.lift > 0.3) { const k = 0.16 * Math.sin(p * Math.PI); o.x += Math.sin(o.yaw) * k; o.z += Math.cos(o.yaw) * k } // over something: the knee comes up in front
  o.heel = mix((A.toes || 0) + off, (B.toes || 0) - (B.strike || 0), p * p * (3 - 2 * p)) + Math.sin(p * Math.PI) * (B.run ? 0.55 : 0.15) * (1 - p)
}
const stand = (x, z, yaw, t = -9) => [{ a: t, b: 99, x, z, yaw, lift: 0 }]
function step (l, land, x, z, yaw, o = {}) { const A = l[l.length - 1], dur = o.dur || 0.24; A.b = Math.max(A.a + 0.02, land - dur); if (o.off !== undefined) A.off = o.off; l.push({ a: land, b: 99, x, z, yaw, lift: 0.07, ...o }) }
// running: lands every `beat` seconds, left and right in turn, under where the body will be
function run (feet, t0, t1, beat, first, at, yaw) {
  let i = first
  for (let t = t0; t < t1 - 1e-6; t += beat, i = 1 - i) {
    const c = at(t + beat * 0.36), sd = i ? -1 : 1, fx = Math.sin(yaw), fz = Math.cos(yaw), lx = fz, lz = -fx
    step(feet[i], t, c + fx * 0.07 + lx * sd * 0.075, 9.15 + fz * 0.07 + lz * sd * 0.075, yaw, { dur: beat * 1.22, lift: 0.13, off: 0.85, strike: 0.22, run: true })
  }
  return i
}

/* ======================================================================
   The play
   ====================================================================== */
// moments on the clock
const T = { stop: 2.2, down: 2.78, free: 2.9, grab: 4.2, yelp: 4.32, ready: 5.8, heave: 6.42, down2: 8.42, drop: 8.47, handles: 9.12, liftA: 9.28, liftB: 9.62, go: 9.95, end: 12 }
const PACE = 1.09 // the whole play, a touch quicker than it was timed
const SX = 0.18, SZ0 = 9.15 // where the stretcher goes down

export function createMedics ({ P, medics, scene, face, ankle, camTo, on = () => {} }) {
  const S = makeStretcher(); S.visible = false; scene.add(S)
  const bram = person(medics[0]), ada = person(medics[1])
  const api = { holdsPatient: false, done: false, stretcher: S, t: -1, T, bram, ada }

  /* ---------- the way of the stretcher ---------- */
  const travel = track([[0, [6.7], [-3.6]], [1.42, [1.6], [-3.5]], [T.stop, [SX], [0]], [T.go, [SX], [0]], [T.go + 0.75, [-0.95], [-2.9]], [T.end + 1, [-7.3], [-3.3]]])
  const runs = [{ a: 0, b: T.stop }, { a: T.go, b: T.end + 1 }]
  const pace = (t) => Math.max(sm(-0.2, 0.1, t) * (1 - sm(T.stop - 0.65, T.stop, t)), sm(T.go + 0.05, T.go + 0.6, t))
  const BEAT = [0.3, 0.285], LAND = [[0.02, T.go + 0.22], [0.17, T.go + 0.32]] // the two are out of step
  // up and down of a runner: lowest just after landing
  const bob = (i, t) => { const t0 = t > 6 ? LAND[i][1] : LAND[i][0]; return -Math.cos((t - t0 - BEAT[i] * 0.33) / BEAT[i] * 2 * Math.PI) * pace(t) }
  const sway = (i, t) => { const t0 = t > 6 ? LAND[i][1] : LAND[i][0]; return Math.sin((t - t0) / BEAT[i] * Math.PI) * pace(t) }
  const CARRY = 0.795
  const endY = [track([[0, [CARRY]], [T.stop + 0.08, [CARRY]], [T.down, [REST_Y]], [T.liftB, [REST_Y]], [T.go - 0.02, [CARRY]]]), track([[0, [CARRY]], [T.stop + 0.05, [CARRY]], [T.down - 0.02, [REST_Y]], [T.liftA, [REST_Y]], [T.liftA + 0.42, [CARRY + 0.01]], [T.go, [CARRY]]])]
  const jolt = (t, at, amp, f, d) => t < at ? 0 : amp * Math.sin((t - at) * f) * Math.exp(-(t - at) * d)
  const handleY = (i, t) => endY[i](t)[0] + 0.03 * bob(i, t - 0.02) + (t < T.stop + 0.6 ? jolt(t, T.stop - 0.2, -0.018, 24, 7) * (1 - sm(T.stop + 0.1, T.stop + 0.4, t)) : 0)
  function moveStretcher (t) {
    const yB = handleY(0, t), yA = handleY(1, t)
    S.position.set(travel(t)[0], (yA + yB) / 2, SZ0 + 0.012 * (sway(0, t) + sway(1, t)))
    S.rotation.set(0.025 * (sway(0, t) - sway(1, t)), 0, Math.asin((yA - yB) / (2 * GRIP)))
    // the canvas: empty it flaps, loaded it hangs and bounces a little after the poles
    const load = sm(T.down2 - 0.12, T.down2 + 0.05, t)
    S.userData.sag(mix(0.035 + 0.012 * bob(0, t - 0.07), 0.062 + 0.02 * (bob(0, t - 0.09) + bob(1, t - 0.09)) * 0.5 + jolt(t, T.drop + 0.1, 0.03, 22, 6), load))
    S.updateMatrixWorld(true)
  }

  /* ---------- holding things ---------- */
  const l1 = V(), l2 = V(), l3 = V(), qw = Q()
  // the handles: from the outside, fingers hooked under the pole. side = +1 the camera's side
  const handle = (end) => (g, i, B) => {
    const facing = end < 0 ? 1 : 1, side = i ? -facing : facing // both face -x, so the left hand is on the camera's side
    g.at.set(end * GRIP, 0, side * SZ); S.localToWorld(g.at)
    g.f.set(0, -0.62, -side * 0.78); g.p.set(0, 0.78, -side * 0.62); g.depth = 0.036
  }
  const onBody = (name, x, y, z, fx, fy, fz, px, py, pz, depth = 0.014) => (g) => {
    const j = P.j[name]; j.matrixWorld.decompose(l1, qw, l2)
    g.at.set(x, y, z).applyQuaternion(qw).add(l1); g.f.set(fx, fy, fz).applyQuaternion(qw); g.p.set(px, py, pz).applyQuaternion(qw); g.depth = depth
  }

  /* ---------- Ada: rear end, then his shoulders ---------- */
  const A = { feet: [stand(6.7 + 1.5, 9.15 + 0.075, E), stand(6.7 + 1.5, 9.15 - 0.075, E)] }
  run(A.feet, LAND[1][0], T.stop - 0.42, BEAT[1], 0, (t) => travel(t)[0] + 1.57, E)
  step(A.feet[0], T.stop - 0.3, 1.78, 9.3, E, { dur: 0.33, lift: 0.1, strike: 0.25 }); step(A.feet[1], T.stop - 0.03, 1.72, 9.0, E, { dur: 0.3, lift: 0.1, strike: 0.2 })
  // round the end of the pole, to behind his head
  step(A.feet[0], 3.2, 1.98, 9.74, -1.5, { lift: 0.3 }); step(A.feet[1], 3.42, 1.86, 9.58, -1.6, { lift: 0.34, dur: 0.28 }); step(A.feet[0], 3.62, 1.44, 10.24, -1.8, { dur: 0.27 })
  step(A.feet[1], 3.82, 1.27, 9.7, -1.4, { dur: 0.26 }); step(A.feet[0], 4.0, 1.25, 10.31, -1.72, { dur: 0.22 })
  // in under him on the lift, sideways over the pole
  step(A.feet[1], 6.86, 1.0, 9.72, -1.5); step(A.feet[0], 7.06, 0.98, 10.27, -1.64)
  step(A.feet[1], 7.36, 1.0, 9.64, E, { dur: 0.22, lift: 0.06 }); step(A.feet[0], 7.58, 1.0, 9.98, E, { dur: 0.2, lift: 0.06 })
  step(A.feet[1], 7.84, 1.16, 9.03, E, { dur: 0.27, lift: 0.31 }); step(A.feet[0], 8.08, 1.17, 9.27, E, { dur: 0.25, lift: 0.36 })
  step(A.feet[1], 8.27, 1.3, 9.01, E, { dur: 0.16, lift: 0.05 }); step(A.feet[0], 8.42, 1.36, 9.29, E, { dur: 0.15, lift: 0.05 }); step(A.feet[1], 8.76, 1.6, 9.02, E, { dur: 0.22 }); step(A.feet[0], 8.9, 1.77, 9.3, E, { dur: 0.24 }); step(A.feet[1], 9.03, 1.77, 9.0, E, { dur: 0.2 })
  run(A.feet, LAND[1][1], T.end + 0.9, BEAT[1], 1, (t) => travel(t)[0] + 1.57, E)
  A.pel = track([[2.1, [1.8, 0.83, 9.15]], [T.stop, [1.79, 0.8, 9.15]], [T.down, [1.95, 0.39, 9.15]], [T.free, [1.95, 0.39, 9.15]], [3.2, [2.0, 0.76, 9.3]], [3.42, [1.92, 0.83, 9.6]], [3.62, [1.66, 0.8, 9.9]], [3.82, [1.46, 0.64, 10.0]], [4.06, [1.4, 0.55, 10.0]], [T.yelp, [1.4, 0.54, 10]], [T.yelp + 0.14, [1.33, 0.62, 10]], [4.56, [1.33, 0.61, 10]], [4.82, [1.27, 0.48, 10]], [6.3, [1.27, 0.48, 10]], [T.heave, [1.26, 0.45, 10]], [6.75, [1.22, 0.57, 10]], [7.12, [1.07, 0.69, 9.99]], [7.36, [1.06, 0.67, 9.82]], [7.6, [1.06, 0.69, 9.66]], [7.84, [1.12, 0.68, 9.4]], [8.1, [1.2, 0.75, 9.17]], [8.24, [1.33, 0.73, 9.15]], [T.down2, [1.47, 0.55, 9.15]], [8.52, [1.48, 0.58, 9.15]], [8.7, [1.62, 0.7, 9.15]], [9.0, [1.9, 0.5, 9.15]], [T.handles, [1.95, 0.39, 9.15]], [T.liftA, [1.95, 0.38, 9.15]], [T.liftA + 0.42, [1.8, 0.83, 9.15]], [T.go, [1.76, 0.83, 9.15]]])
  A.rot = track([[2.0, [E, 0.12, 0, 0]], [T.stop - 0.2, [E, -0.08, 0, 0]], [T.stop + 0.1, [E, 0.2, 0, 0]], [T.down, [E, 0.82, 0, 0]], [T.free, [E, 0.8, 0, 0]], [3.2, [E + 0.05, 0.3, 0, 0]], [3.5, [E - 0.3, 0.2, 0, 0]], [3.82, [E, 0.5, 0, 0]], [4.06, [E, 1.05, 0, 0]], [T.yelp, [E, 1.08, 0, 0]], [T.yelp + 0.14, [E, 0.95, 0, 0]], [4.56, [E, 1.0, 0, 0]], [4.82, [E, 1.46, 0, 0]], [T.heave, [E, 1.52, 0, 0]], [6.75, [E, 0.62, 0, 0]], [7.0, [E, 0.32, 0, 0]], [7.15, [E, 0.24, 0, 0]], [7.6, [E, 0.2, -0.06, 0]], [8.1, [E, 0.28, 0, 0]], [8.26, [E, 0.5, 0, 0]], [T.down2, [E, 1.38, 0, 0]], [8.52, [E, 1.3, 0, 0]], [8.76, [E, 0.3, 0, 0]], [T.handles, [E, 0.82, 0, 0]], [T.liftA, [E, 0.82, 0, 0]], [T.liftA + 0.42, [E, 0.1, 0, 0]], [T.go + 0.6, [E, 0.14, 0, 0]]])
  const HANG = [0.07, -0.49, 0.07, 0.4, -0.2, -0.9]
  A.free = track([[2.9, HANG], [3.1, [0.12, -0.4, 0.2, 0.6, -0.3, -0.8]], [3.5, HANG], [3.85, [0.16, -0.2, 0.42, 0.9, -0.3, -0.2]], [8.5, [0.2, -0.16, 0.44, 0.9, -0.3, -0.2]], [8.62, [0.2, -0.2, 0.42, 0.9, -0.3, -0.2]], [8.8, HANG]])
  const shoulder = (i) => { const sd = i ? -1 : 1; return onBody('chest', sd * 0.146, 0.195, -0.055, -sd * 0.12, -1, 0.05, -sd * 0.62, 0, 0.78) }
  const hisHead = { at: V(0, -9, 0), r: 0.205 }
  A.hands = [0, 1].map((i) => ({ free: A.free, keepOff: hisHead, bent: 0.93, holds: [
    { a: -9, b: -8, c: T.free, d: T.free + 0.16, fn: handle(1), pole: [0.9, -0.1, -0.5] },
    { a: 3.86, b: 4.12, c: 8.46, d: 8.62, fn: shoulder(i), pole: [1, 0.5, 0] }, // she faces his feet, he lies on his back: left hand, left shoulder
    { a: 8.92, b: T.handles, c: 98, d: 99, fn: handle(1), pole: [0.9, -0.1, -0.5] }] }))

  /* ---------- Bram: front end, then the legs ---------- */
  const B = { feet: [stand(6.7 - 1.5, 9.15 + 0.075, E), stand(6.7 - 1.5, 9.15 - 0.075, E)] }
  run(B.feet, LAND[0][0], T.stop - 0.5, BEAT[0], 1, (t) => travel(t)[0] - 1.47, E)
  step(B.feet[1], T.stop - 0.38, -1.05, 9.0, E, { dur: 0.33, lift: 0.1, strike: 0.3 }); step(B.feet[0], T.stop - 0.1, -1.38, 9.3, E, { dur: 0.3, lift: 0.1, strike: 0.3 })
  step(B.feet[1], T.stop + 0.12, -1.3, 9.0, E, { dur: 0.18, lift: 0.05 })
  // out between the poles, turning round over his left shoulder
  step(B.feet[0], 3.26, -1.0, 9.64, -0.1, { dur: 0.3, lift: 0.36 }); step(B.feet[1], 3.52, -1.32, 9.72, 0.4, { dur: 0.3, lift: 0.36 }); step(B.feet[1], 3.82, -1.02, 10.36, 1.3, { dur: 0.26 }); step(B.feet[0], 4.0, -0.78, 9.72, 1.57, { dur: 0.26 }); step(B.feet[1], 4.14, -0.74, 10.38, 1.5, { dur: 0.18 })
  // leaps back, comes in again
  step(B.feet[0], 4.63, -1.18, 9.74, 1.6, { dur: 0.27, lift: 0.16, off: 0.7 }); step(B.feet[1], 4.65, -1.16, 10.3, 1.5, { dur: 0.29, lift: 0.18, off: 0.7 })
  step(B.feet[1], 5.4, -0.86, 10.63, 1.5); step(B.feet[0], 5.6, -0.88, 10.05, 1.6, { lift: 0.24 })
  // sideways over the pole
  step(B.feet[0], 7.34, -0.95, 9.82, 1.6, { dur: 0.22, lift: 0.06 }); step(B.feet[1], 7.56, -0.95, 10.14, 1.57, { dur: 0.2, lift: 0.06 }); step(B.feet[0], 7.82, -1.0, 9.21, 1.6, { dur: 0.27, lift: 0.3 }); step(B.feet[1], 8.06, -0.98, 9.56, 1.57, { dur: 0.24, lift: 0.07 }) // the near pole stays between his feet
  // turns round between the poles
  step(B.feet[1], 8.74, -1.36, 9.26, 0.7, { dur: 0.22, lift: 0.34 }); step(B.feet[0], 8.88, -1.14, 9.12, 0, { dur: 0.22 }); step(B.feet[1], 9.0, -1.32, 9.0, -1.2, { dur: 0.2 }); step(B.feet[0], 9.12, -1.29, 9.3, E, { dur: 0.2 })
  run(B.feet, LAND[0][1], T.end + 0.9, BEAT[0], 0, (t) => travel(t)[0] - 1.47, E)
  B.pel = track([[2.0, [-1.2, 0.83, 9.15]], [T.stop, [-1.27, 0.8, 9.15]], [T.stop + 0.1, [-1.27, 0.79, 9.15]], [T.down, [-1.09, 0.39, 9.15]], [T.free, [-1.09, 0.39, 9.15]], [3.12, [-1.14, 0.72, 9.25]], [3.3, [-1.14, 0.83, 9.48]], [3.52, [-1.2, 0.84, 9.72]], [3.82, [-1.12, 0.8, 9.98]], [4.0, [-1.0, 0.66, 10.05]], [T.grab, [-0.74, 0.52, 10.07]], [T.yelp, [-0.74, 0.51, 10.07]], [4.46, [-1.12, 0.9, 10.03]], [4.68, [-1.3, 0.78, 10.02]], [4.85, [-1.28, 0.84, 10.02]], [5.24, [-1.27, 0.83, 10.06]], [5.5, [-1.1, 0.68, 10.26]], [T.ready, [-1.01, 0.42, 10.28]], [6.3, [-1.01, 0.43, 10.28]], [T.heave, [-1.01, 0.4, 10.28]], [6.8, [-0.98, 0.51, 10.28]], [7.15, [-0.96, 0.66, 10.29]], [7.34, [-0.95, 0.64, 10.14]], [7.58, [-0.95, 0.66, 9.93]], [7.82, [-0.92, 0.64, 9.65]], [8.08, [-0.94, 0.65, 9.43]], [T.down2, [-1.06, 0.52, 9.4]], [8.56, [-1.24, 0.7, 9.34]], [8.74, [-1.32, 0.8, 9.2]], [8.9, [-1.24, 0.76, 9.15]], [T.handles, [-1.16, 0.45, 9.15]], [T.handles + 0.12, [-1.14, 0.39, 9.15]], [T.liftB, [-1.14, 0.38, 9.15]], [T.go - 0.02, [-1.29, 0.83, 9.15]]])
  B.rot = track([[2.0, [E, 0.12, 0, 0]], [T.stop - 0.25, [E, -0.12, 0, 0]], [T.stop + 0.08, [E, 0.26, 0, 0]], [T.down, [E, 0.82, 0, 0]], [T.free, [E, 0.8, 0, 0]], [3.12, [E + 0.3, 0.3, 0, 0.2]], [3.3, [-0.7, 0.15, 0, 0.3]], [3.52, [0.3, 0.12, 0, 0.3]], [3.82, [1.2, 0.35, 0, 0.1]], [4.0, [1.5, 0.6, 0, 0]], [T.grab, [1.57, 1.0, 0, 0]], [T.yelp, [1.57, 1.0, 0, 0]], [4.43, [1.57, -0.12, 0, 0]], [4.7, [1.57, 0.05, 0, 0]], [4.88, [1.57, 0.05, 0, 0]], [5.0, [1.57, 0.42, 0, 0]], [5.12, [1.57, 0.16, 0, 0]], [5.24, [1.57, 0.42, 0, 0]], [5.4, [1.57, 0.3, 0, 0]], [T.ready, [1.75, 1.0, 0, 0]], [T.heave, [1.75, 1.04, 0, 0]], [6.8, [1.75, 1.06, 0, 0]], [7.15, [1.75, 0.66, 0, 0]], [7.6, [1.75, 0.62, 0.06, 0]], [8.08, [1.75, 0.68, 0, 0]], [T.down2, [1.7, 1.05, 0, 0]], [8.56, [1.5, 0.4, 0, 0]], [8.74, [0.7, 0.1, 0, 0]], [8.9, [-0.5, 0.15, 0, 0]], [T.handles, [E + 0.05, 0.7, 0, 0]], [T.handles + 0.12, [E, 0.82, 0, 0]], [T.liftB, [E, 0.82, 0, 0]], [T.go - 0.02, [E, 0.1, 0, 0]], [T.go + 0.6, [E, 0.14, 0, 0]]])
  // the balloon is as thick as it is at this moment; its skin gives a little under the hands
  const squeeze = (sd) => (g, i, b) => onBody('lKnee', sd * (0.026 + 0.092 * ankle.swollen), 0.035 - P.dims.shin, 0.01, -sd * 0.1, 0.5, 0.8, -sd, 0, 0, 0.012)(g, i, b)
  const UP = [0.2, 0.3, 0.3, 0.9, -0.5, -0.1]
  B.free = track([[2.9, HANG], [3.15, [0.16, -0.38, 0.2, 0.6, -0.3, -0.8]], [3.6, HANG], [3.9, [0.08, -0.3, 0.34, 0.8, -0.3, -0.4]], [4.33, [0.08, -0.25, 0.36, 0.9, -0.3, -0.3]], [4.46, UP], [4.8, [0.17, 0.2, 0.32, 0.9, -0.5, -0.1]], [5.36, [0.06, -0.2, 0.36, 0.8, -0.5, -0.2]], [8.46, [0.16, -0.14, 0.46, 0.9, -0.3, -0.2]], [8.58, [0.22, 0.0, 0.34, 0.9, -0.5, -0.1]], [8.78, [0.18, -0.36, 0.16, 0.7, -0.3, -0.6]], [9.0, HANG]])
  // sorry, sorry: palms together under the chin
  const sorry = (g, i, b) => { const sd = i ? -1 : 1; g.at.set(0, 0.2, 0.25).applyQuaternion(b.qChest).add(b.chest); g.f.set(0, 1, 0.25).applyQuaternion(b.qChest); g.p.set(-sd, 0, 0).applyQuaternion(b.qChest); g.depth = 0.018 }
  const stop = (g, i, b) => { const sd = i ? -1 : 1; g.at.set(sd * 0.36, 0.5, 0.34).applyQuaternion(b.qChest).add(b.chest); g.f.set(sd * 0.25, 1, -0.1).applyQuaternion(b.qChest); g.p.set(0, 0, 1).applyQuaternion(b.qChest); g.depth = 0 }
  B.hands = [0, 1].map((i) => ({ free: B.free, holds: [
    { a: -9, b: -8, c: T.free, d: T.free + 0.16, fn: handle(-1), pole: [0.9, -0.1, -0.5] },
    // the sore ankle, of all places: from both sides
    { a: 3.92, b: T.grab, c: T.yelp, d: T.yelp + 0.13, fn: i ? squeeze(1) : squeeze(-1), pole: [1, -0.2, 0] },
    { a: T.yelp + 0.05, b: 4.6, c: 4.8, d: 4.95, fn: stop, pole: [0.8, -0.7, 0] },
    { a: 4.8, b: 4.95, c: 5.28, d: 5.42, fn: sorry, pole: [0.9, -0.5, 0] },
    // the other leg with the left hand, the knee with the right one, from below
    i ? { a: 5.5, b: T.ready, c: T.down2 - 0.1, d: T.down2 + 0.04, fn: onBody('lHip', 0.0, -0.37, -0.07, -1, 0.15, 0.1, 0, 0.2, 1, 0.014), pole: [0.9, -0.4, 0] }
      : { a: 5.46, b: T.ready - 0.04, c: T.down2 - 0.1, d: T.down2 + 0.04, fn: onBody('rKnee', 0.012, -0.2, -0.054, -0.2, 1, 0.1, 0.2, 0, 1, 0.014), pole: [1.6, -0.9, 0] },
    { a: 8.98, b: T.handles + 0.1, c: 98, d: 99, fn: handle(-1), pole: [0.9, -0.1, -0.5] }] }))

  /* ---------- where they look, how they nod and shake their heads ---------- */
  const at = { him: (v) => v.copy(faceAt), sore: (v) => P.j.lAnk.getWorldPosition(v), ahead: (v) => v.set(S.position.x - 9, 1.3, 9.15), ground: (v) => v.set(S.position.x, 0.2, 9.15), bram: (v) => v.copy(bram.eye), ada: (v) => v.copy(ada.eye), cam: (v) => v.set(-0.5, 1.4, 15), end: (v) => v.set(-2.2, 0.3, 9.15) }
  const faceAt = V(0.9, 0.3, 10)
  A.look = [[0, 'him'], [2.3, 'ground'], [2.95, 'him'], [4.35, 'bram'], [5.55, 'him'], [5.85, 'bram'], [6.55, 'him'], [8.55, 'ground'], [9.5, 'him'], [9.9, 'ahead'], [10.7, 'him'], [11.1, 'ahead']]
  B.look = [[0, 'ahead'], [1.2, 'him'], [2.2, 'end'], [3.0, 'him'], [3.75, 'sore'], [4.33, 'him'], [5.45, 'sore'], [5.85, 'ada'], [6.55, 'him'], [7.3, 'ada'], [7.9, 'him'], [8.5, 'him'], [8.75, 'cam'], [8.95, 'end'], [9.75, 'ahead']]
  const g1 = V(), g2 = V()
  const gaze = (l, t) => { let i = 0; while (i < l.length - 1 && t >= l[i + 1][0]) i++; at[l[i][1]](g1); if (i) { const w = sm(l[i][0], l[i][0] + 0.22, t); if (w < 1) g1.lerp(at[l[i - 1][1]](g2), 1 - w) } return g1 }
  const count = (t) => bell(t, 5.98, 0.075) + bell(t, 6.2, 0.075) + bell(t, 6.4, 0.075) // one, two, three
  A.nod = (t) => [-0.55 * sm(3.85, 4.05, t) * (1 - sm(4.6, 4.8, t)) - 0.6 * sm(8.0, 8.15, t) * (1 - sm(8.4, 8.6, t)) - 0.4 * sm(6.45, 6.65, t) * (1 - sm(7.9, 8.1, t)) + 0.34 * count(t) + 0.25 * bell(t, T.handles + 0.1, 0.07), t > 4.6 && t < 5.5 ? 0.3 * Math.sin((t - 4.6) * 14) * sm(4.6, 4.7, t) * sm(5.5, 5.2, t) : 0]
  B.nod = (t) => [-0.5 * sm(T.yelp - 0.02, T.yelp + 0.06, t) * (1 - sm(4.5, 4.7, t)) + 0.2 * count(t - 0.06) + 0.12 * bell(t, 5.05, 0.08), 0]
  // knees apart when he is between them, together between the poles
  const inside = (t) => -0.2 * (sm(2.3, 2.5, t) * (1 - sm(3.0, 3.2, t)) + sm(8.8, 9, t) * (1 - sm(9.7, 9.95, t)))
  A.wide = (t) => inside(t) + (0.5 - 0.15 * sm(7.2, 7.5, t) - 0.2 * sm(7.85, 8.02, t) + 0.25 * sm(8.06, 8.2, t)) * sm(3.5, 3.9, t) * (1 - sm(8.65, 8.85, t)); B.wide = (t) => inside(t) + 0.15 * sm(3.5, 3.9, t) * (1 - sm(8.5, 8.8, t))
  // the strain of the lift trembles through them
  const strain = (t) => sm(T.heave, T.heave + 0.2, t) * (1 - sm(8.0, 8.3, t)) * (0.006 + 0.01 * bell(t, 6.75, 0.2))

  /* ---------- the patient ---------- */
  const J = P.j, pd = P.dims, body = Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(Z, X, Y)) // on his back, head to +x
  const snap = { q: Object.fromEntries(Object.keys(J).map((k) => [k, Q()])), pos: V(), hips: Q() }
  const p1 = V(), p2 = V(), p3 = V(), p4 = V(), qh = Q(), qp = Q(), qs = Q(), qcl = Q(), qe = Q(), pole = V()
  // pelvis: x, y, z, head end up, roll
  const G = {
    pel: track([[3.9, [0.1, 0.13, 10, 0, 0]], [T.yelp, [0.1, 0.13, 10, 0, 0]], [T.yelp + 0.13, [0.13, 0.19, 10, 0.24, 0]], [4.56, [0.13, 0.17, 10, 0.2, 0]], [4.8, [0.12, 0.125, 10, 0, 0]], [T.heave + 0.05, [0.12, 0.125, 10, 0, 0]], [6.75, [0.12, 0.22, 10, 0.2, 0]], [7.15, [0.11, 0.44, 10, 0.26, 0]], [7.36, [0.11, 0.47, 9.86, 0.26, 0.03]], [7.6, [0.12, 0.53, 9.66, 0.26, -0.03]], [7.84, [0.15, 0.53, 9.38, 0.26, 0.03]], [8.1, [0.18, 0.5, 9.16, 0.24, 0]], [T.down2, [0.2, 0.268, 9.15, 0.02, 0]], [8.6, [0.2, 0.265, 9.15, 0, 0]]]),
    // spine x y z, chest x y z, neck x y, head x y; he shows us his face whenever something hurts
    trunk: track([[3.9, [0.06, 0, 0, 0.04, 0, 0, 0.12, 0, 0.1, 0]], [T.yelp, [0.06, 0, 0, 0.04, 0, 0, 0.12, 0.05, 0.1, 0.05]], [T.yelp + 0.13, [0.42, 0.1, 0, 0.28, 0.1, 0, 0.08, 0.45, 0.02, 0.5]], [4.56, [0.36, 0.1, 0, 0.24, 0.1, 0, 0.06, 0.42, 0, 0.48]], [4.8, [0.03, 0, 0, 0.02, 0, 0, 0.08, 0.3, 0.06, 0.4]], [5.3, [0.03, 0, 0, 0.02, 0, 0, 0.1, 0.2, 0.08, 0.35]], [T.heave + 0.05, [0.03, 0, 0, 0.02, 0, 0, 0.1, 0.25, 0.08, 0.35]], [6.7, [0.16, 0, 0, 0.14, 0, 0, 0.46, 0.25, 0.42, 0.3]], [7.15, [0.17, 0, 0, 0.14, 0, 0, 0.55, 0.35, 0.48, 0.42]], [7.6, [0.17, 0, 0, 0.14, 0, 0, 0.55, 0.22, 0.48, 0.32]], [8.1, [0.17, 0, 0, 0.13, 0, 0, 0.55, 0.3, 0.48, 0.42]], [8.35, [0.1, 0, 0, 0.07, 0, 0, 0.6, 0.3, 0.5, 0.42]], [T.down2, [0.04, 0, 0, 0.02, 0, 0, 0.16, 0.3, 0.12, 0.4]], [T.liftA, [0.02, 0, 0, 0.02, 0, 0, 0.14, 0.32, 0.12, 0.42]], [T.go + 0.5, [0.03, 0, 0, 0.03, 0, 0, 0.18, 0.25, 0.16, 0.35]], [10.9, [0.05, 0, 0, 0.05, 0, 0, 0.26, 0.35, 0.26, 0.45]]]),
    // hip x (forwards), z (outwards), knee, ankle
    legL: track([[3.9, [-1.35, 0.12, 2.0, 0.1]], [T.yelp, [-1.35, 0.12, 2.0, 0.1]], [T.yelp + 0.16, [-1.72, 0.16, 2.2, -0.1]], [4.55, [-1.72, 0.16, 2.15, -0.1]], [4.85, [-0.98, 0.16, 1.42, 0.12]], [5.5, [-0.98, 0.16, 1.42, 0.12]], [T.ready, [-1.02, 0.15, 1.6, 0.4]], [T.heave + 0.02, [-1.02, 0.15, 1.62, 0.45]], [6.75, [-1.08, 0.1, 1.8, 0.6]], [7.15, [-1.14, 0.08, 2.02, 0.7]], [7.45, [-1.16, 0.08, 2.14, 0.7]], [7.85, [-1.14, 0.08, 2.12, 0.7]], [8.1, [-1.06, 0.06, 1.8, 0.6]], [T.down2, [-0.8, 0.04, 1.3, 0.5]], [T.drop + 0.14, [-0.27, 0.02, 0.36, 0.35]], [8.71, [-0.37, 0.02, 0.5, 0.4]], [8.84, [-0.3, 0.02, 0.4, 0.4]]]),
    legR: track([[3.9, [-0.06, -0.04, 0.12, 0.2]], [T.yelp, [-0.06, -0.04, 0.12, 0.2]], [T.yelp + 0.12, [-0.6, -0.08, 0.35, 0.1]], [4.7, [-0.04, -0.08, 0.06, 0.25]], [5.5, [-0.04, -0.08, 0.06, 0.25]], [T.ready, [-0.1, -0.1, 0.14, 0.25]], [T.heave + 0.02, [-0.1, -0.1, 0.14, 0.25]], [6.75, [-0.55, -0.12, 0.22, 0.3]], [7.15, [-0.62, -0.13, 0.12, 0.4]], [7.6, [-0.64, -0.13, 0.16, 0.4]], [8.1, [-0.58, -0.1, 0.14, 0.4]], [T.down2, [-0.26, -0.1, 0.14, 0.35]], [T.drop + 0.11, [0.03, -0.1, 0.1, 0.35]], [8.68, [-0.06, -0.1, 0.14, 0.4]], [8.8, [0.02, -0.1, 0.1, 0.4]]]),
    // wrist from the shoulder, in the world: x, y, outwards; elbow: x, y, outwards
    armL: track([[3.9, [-0.45, 0.2, 0.05, 0.2, -0.3, 1]], [T.yelp, [-0.45, 0.2, 0.05, 0.2, -0.3, 1]], [T.yelp + 0.12, [-0.22, 0.12, 0.5, 0.7, -0.2, 0.3]], [4.56, [-0.2, 0.08, 0.52, 0.7, -0.2, 0.3]], [4.82, [0.1, -0.05, 0.56, 0.5, 0.6, 0.2]], [T.heave, [-0.1, -0.06, 0.55, 0.2, 0.6, 0.2]], [6.9, [-0.12, -0.42, 0.3, 0.6, 0, 0.6]], [7.3, [-0.05, -0.55, 0.17, 0.7, 0, 0.5]], [8.1, [-0.05, -0.52, 0.26, 0.7, 0, 0.6]], [T.down2, [-0.18, -0.14, 0.46, 0.3, 0.6, 0.5]], [T.liftA, [-0.16, -0.12, 0.48, 0.3, 0.6, 0.5]], [T.go, [-0.08, -0.3, 0.37, 0.1, 1, 0.7]]]),
    armR: track([[3.9, [-0.45, 0.2, -0.05, 0.2, -0.3, 1]], [T.yelp, [-0.45, 0.2, -0.05, 0.2, -0.3, 1]], [T.yelp + 0.12, [0.05, 0.42, 0.4, 0.7, 0.2, 0.3]], [4.56, [0.08, 0.4, 0.4, 0.7, 0.2, 0.3]], [4.84, [-0.02, -0.05, 0.38, 0.5, 0.6, 0.2]], [T.heave, [-0.2, -0.03, 0.3, 0.5, 0.5, 0.6]], [6.85, [-0.36, 0.1, -0.05, 0.4, -0.2, 1]], [8.1, [-0.38, 0.08, -0.08, 0.4, -0.2, 1]], [T.down2, [-0.36, 0.1, -0.07, 0.4, 0, 1]], [10.35, [-0.36, 0.1, -0.07, 0.4, 0, 1]], [10.75, [-0.14, 0.55, 0.06, 0.2, -0.3, 1]]]),
  }
  function posePatient (t) {
    const w = sm(T.yelp - 0.02, T.yelp + 0.13, t), e = G.pel(t), loaded = t > 8.9
    P.root.quaternion.identity(); P.offset.position.set(0, 0, 0)
    // on the stretcher he goes where it goes, a little late: he bounces on the canvas
    p1.set(e[0], e[1], e[2]); qh.setFromAxisAngle(Z, e[3]).multiply(qs.setFromAxisAngle(X, e[4])).multiply(body)
    const bump = loaded ? 0.018 * (bob(0, t - 0.1) + bob(1, t - 0.1)) : 0
    if (loaded) { p1.x -= SX; p1.y -= REST_Y; p1.z -= SZ0; p1.y += Math.max(-0.012, bump); p1.x -= 0.025 * sm(T.liftA, T.liftA + 0.35, t) * (1 - sm(T.liftB, T.go, t)); S.localToWorld(p1); qh.premultiply(S.quaternion) }
    if (t > T.drop + 0.1 && !loaded) p1.y += Math.abs(jolt(t, T.drop + 0.1, 0.02, 22, 9))
    p1.lerp(snap.pos, 1 - w); qp.copy(snap.hips).slerp(qh, w); qh.copy(qp)
    P.root.position.set(p1.x, 0, p1.z); J.hips.position.set(0, p1.y, 0); J.hips.quaternion.copy(qh)
    const set = (name, x, y, z) => J[name].quaternion.setFromEuler(e1.set(x, y, z)), old = (name) => { if (w < 1) J[name].quaternion.copy(qe.copy(snap.q[name]).slerp(J[name].quaternion, w)) }
    const r = G.trunk(t), pant = Math.sin(t * 7) * 0.025 * (1 - sm(9.5, 10, t)), wob = loaded ? 0.05 * (bob(0, t - 0.14) + bob(1, t - 0.12)) : 0
    set('spine', r[0] + pant, r[1], r[2]); set('chest', r[3], r[4], r[5]); set('neck', r[6] - wob, r[7], 0); set('head', r[8] - wob, r[9], 0)
    for (const k of ['spine', 'chest', 'neck', 'head']) old(k)
    for (const [p, sd, l] of [['l', 1, G.legL(t)], ['r', -1, G.legR(t)]]) {
      const lag = loaded ? 0.05 * bob(sd > 0 ? 0 : 1, t - 0.13) : 0
      set(p + 'Hip', l[0] - lag * 0.6, 0, sd * Math.abs(l[1])); set(p + 'Knee', l[2] + lag, 0, 0); set(p + 'Ank', l[3] + lag, 0, 0); set(p + 'Toe', 0, 0, 0)
      for (const k of ['Hip', 'Knee', 'Ank', 'Toe']) old(p + k)
    }
    // arms: hands solved from the shoulder
    P.root.updateMatrixWorld(true)
    qcl.copy(qh).multiply(J.spine.quaternion).multiply(J.chest.quaternion)
    for (const [p, sd, a] of [['l', 1, G.armL(t)], ['r', -1, G.armR(t)]]) {
      const L = sd > 0
      J[p + 'Clav'].quaternion.identity(); J.chest.matrixWorld.decompose(p2, qs, p3)
      p2.add(p3.set(sd * (J.lClav.position.x + J.lSh.position.x), J.lClav.position.y, 0).applyQuaternion(qcl))
      p3.set(a[0], a[1], sd * a[2])
      // the hanging one swings, the other one waves
      if (L && t > 6.7) { const k = sm(6.7, 7.1, t) * (1 - sm(8.1, 8.4, t)) + sm(T.go - 0.1, T.go + 0.2, t); p3.x += k * 0.07 * Math.sin(t * 6.1); p3.z += k * 0.03 * Math.sin(t * 4.3 + 1) }
      if (!L) { const k = sm(10.6, 10.85, t); p3.x += k * 0.05 * Math.sin((t - 10.6) * 13); p3.z += k * 0.13 * Math.sin((t - 10.6) * 13) }
      p3.add(p2); p3.y = Math.max(p3.y, 0.06 + 0.07 * sm(6.5, 6.7, t))
      pole.set(a[3], a[4], sd * a[5])
      bones(J[p + 'Sh'], J[p + 'El'], qcl, p2, p3, pole, pd.upper, pd.fore, false, p4, p3, qs); J[p + 'Wr'].quaternion.setFromEuler(e1.set(0, 0, 0))
      for (const k of ['Clav', 'Sh', 'El', 'Wr']) old(p + k)
    }
    P.root.updateMatrixWorld(true)
  }

  /* ---------- the picture ---------- */
  const c1 = V(), c2 = V()
  const shots = [
    // they come on past him; he lies in front
    { t: 0, k: 4, fn: (t) => { c1.set(-3.1, 2.05, 14.3); c2.set(mix(1.8, 0.02, sm(0.2, 1.9, t)), 0.55, 9.6) } },
    { t: 2.95, k: 3, fn: (t) => { c1.set(0.05, 1.75, 15.4); c2.set(0.2 + 0.1 * sm(3.2, 3.6, t), 0.62, 9.7) } },
    // the ankle, and what he thinks of it
    { t: 3.8, k: 5, fn: () => { c1.set(-0.45, 1.2, 13.2); c2.set(0.02, 0.5, 10) } },
    { t: T.yelp + 0.04, k: 12, fn: (t) => { c1.set(0.0 - 0.12 * sm(4.35, 4.9, t), 1.12, 11.55); c2.copy(faceAt); c2.x -= 0.06; c2.y += 0.02 } },
    { t: 4.76, k: 3, fn: (t) => { c1.set(-0.15, 1.45, 14.75); c2.set(-0.12 + 0.2 * sm(5.2, 5.7, t), 0.62, 9.9) } },
    { t: 6.5, k: 2.5, fn: (t) => { c1.set(-0.3 + 0.3 * sm(6.5, 8, t), 1.55, 14.4); c2.set(0.12, 0.62, 9.7) } },
    // seeing stars
    { t: 8.6, k: 3, fn: (t) => { c1.set(0.2 - 0.1 * sm(8.6, 9.3, t), 1.35, 10.95); c2.set(0.88, 0.42, 9.15) } },
    { t: 9.26, k: 3, fn: () => { c1.set(-1.9, 1.75, 14.9); c2.set(-0.02, 0.62, 9.2) } },
    // off they go
    { t: 10.05, k: 5, fn: () => { c1.set(-4.7, 1.6, 13.2); c2.set(S.position.x - 0.45, 0.75, 9.2) } },
    { t: 10.72, k: 40, fn: () => { c1.set(S.position.x - 0.55, 1.62, 11.3); c2.set(S.position.x + 0.62, 1.0, 9.15) } },
    { t: 11.4, k: 4, fn: () => { c1.set(-2.2, 1.6, 15.3); c2.set(-3.5, 0.75, 9.2) } },
  ]
  const events = [
    [0, () => { on('enter'); face.to('whimper', 0.4, 0.8) }], [T.down, () => on('putDown')], [T.yelp, () => { on('yelp'); face.to('scream', 0.06); face.shake(1) }], [4.9, () => { face.to('whimper', 0.3); face.shake(0.4) }], [T.heave, () => { on('heave'); face.to('pain', 0.2); face.shake(0.6) }],
    [7.35, () => { face.to('whimper', 0.3); face.shake(0.3) }], [T.drop + 0.1, () => { on('drop'); face.to('shock', 0.05); face.shake(0) }], [8.76, () => face.to('dazed', 0.22)], [T.go, () => on('off')], [10.5, () => { face.to('weakSmile', 0.5); face.look(0, 0) }],
  ]
  // squeezed, it blows up again; and it jumps when he is dropped
  const balloon = (t) => 1.05 - 0.17 * sm(T.grab - 0.1, T.yelp - 0.02, t) * (1 - sm(T.yelp - 0.01, T.yelp + 0.05, t)) + 0.1 * sm(T.yelp, T.yelp + 0.05, t) + jolt(t, T.yelp + 0.03, 0.12, 32, 7) + jolt(t, T.drop + 0.1, 0.1, 30, 8)
  let next = 0, shot = -1

  function pose (t) {
    moveStretcher(t)
    if (api.holdsPatient) posePatient(t); else P.root.updateMatrixWorld(true)
    J.head.getWorldPosition(faceAt); hisHead.at.set(0, 0.2, 0.0); J.head.localToWorld(hisHead.at)
    for (const [who, R, i, d] of [[bram, B, 0, -1.47], [ada, A, 1, 1.57]]) {
      const p = R.pel(t), r = R.rot(t), go = Math.max(1 - sm(T.stop - 0.35, T.stop - 0.02, t), sm(T.go - 0.02, T.go + 0.15, t))
      const tr = strain(t) * Math.sin(t * 47 + i * 2)
      who.pose(t, [mix(p[0], S.position.x + d, go) + tr, p[1] + 0.034 * bob(i, t), p[2] + 0.02 * sway(i, t)], [r[0], r[1] + tr * 2, r[2] - 0.03 * sway(i, t), r[3] + 0.05 * sway(i, t)], R.feet, gaze(R.look, t), 1, R.nod(t), R.hands, R.wide(t))
      who.R.root.updateMatrixWorld(true)
    }
  }

  // for the measurements: distance from the palm to what it holds; is this foot planted
  const probe = { at: V(), f: V(), p: V(), depth: 0 }
  api.gripError = (who, i, t) => {
    const w = who === 'bram' ? bram : ada, l = (who === 'bram' ? B : A).hands[i].holds, k = l.findIndex((o) => t >= o.b && t <= o.c); if (k < 0) return null
    l[k].fn(probe, i, w); const d = l1.set(-(i ? -1 : 1) * probe.depth, -PALM[1], 0).applyQuaternion(w.R.j[i ? 'rWr' : 'lWr'].getWorldQuaternion(qw)).add(w.R.j[i ? 'rWr' : 'lWr'].getWorldPosition(l2)).distanceTo(probe.at); return [d, k]
  }
  api.planted = (who, i, t) => { const l = (who === 'bram' ? B : A).feet[i]; return l.some((o) => t >= o.a && t <= o.b) }

  api.start = () => {
    api.reset(); api.t = 0; next = 0; shot = -1
    S.visible = true; medics.forEach((m) => { m.root.visible = true })
  }
  api.update = (dt) => {
    if (api.t < 0) return
    const t = api.t += dt * PACE
    if (t > T.end + 0.85) { S.visible = P.root.visible = false; medics.forEach((m) => { m.root.visible = false }); api.t = -1; return } // behind the end screen they jog on until they are gone
    if (!api.holdsPatient && t >= T.yelp - 0.02) {
      // take over from whatever pose he is in: until now ending.js lets him rock and moan
      P.root.updateMatrixWorld(true); for (const k in J) snap.q[k].copy(J[k].quaternion)
      J.hips.matrixWorld.decompose(snap.pos, snap.hips, p1); api.holdsPatient = true
    }
    while (next < events.length && t >= events[next][0]) events[next++][1]()
    if (t > T.grab - 0.1) ankle.set(balloon(t), t < T.go ? 1 : 0.6)
    if (api.holdsPatient) ankle.tick(dt)
    pose(t)
    let i = shots.length - 1; while (i && t < shots[i].t) i--
    shots[i].fn(t); camTo(c1, c2, shots[i].k, i !== shot); shot = i
    if (t > T.end) api.done = true
  }
  api.reset = () => {
    if (api.holdsPatient) { P.root.rotation.set(0, 0, 0); P.offset.position.set(0, 0, 0); J.hips.position.set(0, P.hipH, 0); for (const k in J) J[k].rotation.set(0, 0, 0) }
    api.holdsPatient = api.done = false; api.t = -1; P.root.visible = true
    S.visible = false; medics.forEach((m) => { m.root.visible = false })
  }
  return api
}

export { person, track, stand, step, bones } // for gift.js
