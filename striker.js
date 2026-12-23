/*
  striker.js — how the penalty taker moves (Penalty Legend).

  Everything he does is a plan: smooth curves (position and speed are continuous) for pelvis, trunk, arms and legs, plus
  the spots where his feet are planted and the things his hands hold on to, both solved with IK. A new plan always starts
  from the pose and speed he has at that moment, so any plan can cut into any other.

    const sm = createStriker({ R, ball })             R = rig from rig.js, ball = position of the ball on the spot
    sm.reset(x, z)                                    stands him there (only behind a camera cut)
    sm.kick({ power, curve, hf, aim })                run-up and shot; the strike comes RUN_T seconds of game time later
    sm.toStrike                                       seconds until the strike (negative afterwards)
    sm.celebrate({ big, early }) / sm.despair(fate)   picks a reaction and returns its name; fate = 'save' | 'post' | 'wide'
    sm.shot(pos, look)                                where the camera should be for that reaction, true if there is one
    sm.update(dt, mood, watch, cam)                   every frame; watch = the ball, cam = the camera (he glances at both)
    sm.fade(k)                                        blends from the last pose shown to the one now on the rig (for the ending)
*/
import * as THREE from './lib/three.module.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const Q = () => new THREE.Quaternion()
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const mix = (a, b, t) => a + (b - a) * t
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t) }
const sm = (a, b, t) => smooth((t - a) / (b - a))
const rand = (a, b) => a + Math.random() * (b - a)
const last = (l) => l[l.length - 1]
const PI = Math.PI, G = 9.8

export const RUN_T = 1.1 // seconds from the release of the swipe to the strike

/* ======================================================================
   Pose data
   ====================================================================== */
// One pose = 45 numbers. Everything about a limb is written for "his own side": out, up, forward.
//   xz, y   pelvis in the world          rot  yaw, pitch, roll of the pelvis
//   trunk   spine xyz, chest xyz         neck pitch, yaw, roll (on top of where he looks)
//   l, r    wrist relative to the shoulder (chest axes), where the elbow points, hand: twist (+ palm forward), flex, tilt to the thumb
//   ll, rl  thigh pitch (− = forward), out, turned out, knee, ankle (+ = toes down)
//   aux     how much the arms swing with the steps, how much the head follows his eyes
const AT = { xz: [0, 2], y: [2, 1], rot: [3, 3], trunk: [6, 6], neck: [12, 3], l: [15, 9], r: [24, 9], ll: [33, 5], rl: [38, 5], aux: [43, 2] }
const PARTS = Object.keys(AT), N = 45
const ARM = [15, 24], LEG = [33, 38]
const HANG = [0.09, -0.58, 0.07, 0.4, 0, -1, 0.3, 0.12, 0]
const RUN = [0.05, -0.25, 0.25, 0.35, -0.3, -1, 0.15, 0.25, 0]
const LOOSE = [0.2, -0.5, 0.12, 0.7, 0, -1, 0.4, 0.15, 0]
const STAND = [0, 0, 0, 0.05, 0]

/* ---------- smooth curves ---------- */
// keys: [time, values, slopes?]; cubic, never overshoots, slope 0 at both ends unless given
function track (keys) {
  const k = keys.filter((e, i) => i === 0 || e[0] > keys[0][0] + 0.02).sort((a, b) => a[0] - b[0])
  const n = k.length, dim = k[0][1].length, t = k.map((e) => e[0]), v = k.map((e) => e[1]), s = k.map((e) => e[2] || new Array(dim).fill(0))
  for (let i = 1; i < n; i++) if (t[i] < t[i - 1] + 0.015) t[i] = t[i - 1] + 0.015
  for (let i = 1; i < n - 1; i++) {
    if (k[i][2]) continue
    const h0 = t[i] - t[i - 1], h1 = t[i + 1] - t[i]
    for (let c = 0; c < dim; c++) {
      const d0 = (v[i][c] - v[i - 1][c]) / h0, d1 = (v[i + 1][c] - v[i][c]) / h1
      s[i][c] = d0 * d1 <= 0 ? 0 : 3 * (h0 + h1) / ((2 * h1 + h0) / d0 + (h1 + 2 * h0) / d1)
    }
  }
  return { t, v, s, i: 0, dim }
}
function sample (tr, time, out, o) {
  const { t, v, s, dim } = tr, n = t.length
  if (time <= t[0] || n === 1) { for (let c = 0; c < dim; c++) out[o + c] = v[0][c]; return }
  if (time >= t[n - 1]) { for (let c = 0; c < dim; c++) out[o + c] = v[n - 1][c]; return }
  let i = tr.i; if (t[i] > time) i = 0
  while (t[i + 1] <= time) i++
  tr.i = i
  const h = t[i + 1] - t[i], u = (time - t[i]) / h, u2 = u * u, u3 = u2 * u
  const a = 2 * u3 - 3 * u2 + 1, b = (u3 - 2 * u2 + u) * h, c1 = 3 * u2 - 2 * u3, d = (u3 - u2) * h
  for (let c = 0; c < dim; c++) out[o + c] = a * v[i][c] + b * s[i][c] + c1 * v[i + 1][c] + d * s[i + 1][c]
}

/* ---------- where a foot is ---------- */
// spots: { a, b, x, z, yaw, heel, lift, kick, free }: planted from a to b; lift / kick = height and heel-up of the swing that
// brings it there, free = until then the leg moves from its pose. The first spot is where the foot was when the plan began.
function footAt (spots, t, out) {
  let i = 0
  while (i < spots.length - 1 && t >= spots[i + 1].a) i++
  const A = spots[i], B = spots[i + 1]
  out.x = A.x; out.z = A.z; out.yaw = A.yaw; out.heel = A.heel; out.y = A.y || 0; out.w = A.w ?? 1
  if (A.y && !B) out.y = A.y * (1 - sm(0, 0.12, t - A.a))
  if (B && B.b0 !== 0) out.heel = mix(A.heel, Math.max(A.heel, B.push ?? 0.6), sm(A.b - 0.13, A.b, t)) // pushing off: up on the toes
  if (A.turn !== undefined) out.yaw = mix(A.yaw, A.turn, sm(A.b - Math.min(A.b - A.a, 0.4), A.b, t)) // pivots on the ball of the foot
  if (t <= A.b) return
  const y0 = A.turn ?? A.yaw
  if (B && !B.free) {
    const d = B.a - A.b, p = (t - A.b) / d, p2 = p * p, p3 = p2 * p, e = 3 * p2 - 2 * p3, h = (p3 - 2 * p2 + p) * d
    out.x = mix(A.x, B.x, e) + h * (A.vx || 0); out.z = mix(A.z, B.z, e) + h * (A.vz || 0); out.yaw = mix(y0, B.yaw, e)
    if (B.bx || B.bz) { const g = Math.pow(Math.sin(p * PI), 2); out.x += B.bx * g; out.z += B.bz * g }
    const q = Math.pow(p, 0.8), hump = Math.pow(Math.sin(q * PI), 1.25)
    out.y = (A.y || 0) * (1 - e) + h * Math.max(A.vy || 0, 0) + hump * B.lift
    out.heel = mix(B.b0 === 0 ? A.heel : Math.max(A.heel, B.push ?? 0.6), B.heel, smooth(p * 1.15)) + hump * (1 - p) * (B.kick ?? 0.5)
    out.w = 1
    return
  }
  const air = B ? B.a - A.b : 9, off = (A.w ?? 1) * (1 - sm(0, Math.min(0.16, air * 0.45), t - A.b)), on = B ? sm(Math.min(B.blend ?? 0.22, air * 0.55), 0, B.a - t) : 0
  if (on > off) { out.x = B.x; out.z = B.z; out.yaw = B.yaw; out.heel = B.heel; out.y = 0 } else if (B || !A.w) out.heel = A.b > A.a ? Math.max(A.heel, B && B.push !== undefined ? B.push : 0.6) : A.heel
  out.w = Math.max(on, off)
}

/* ======================================================================
   The striker
   ====================================================================== */
export function createStriker ({ R, ball }) {
  const J = R.j, D = R.dims
  const spineY = J.spine.position.y, chestY = D.spineLen, clavX = J.lClav.position.x, clavY = J.lClav.position.y, shX = J.lSh.position.x
  const hipX = J.lHip.position.x, hipY = J.lHip.position.y, UP = D.upper, FO = D.fore, TH = D.thigh, SH = D.shin, LEGLEN = TH + SH
  const toeY = -J.lToe.position.y, toeZ = J.lToe.position.z, SOLE = 0.031 * D.s / 0.9
  const RISE = 0.05, STANDY = R.hipH - 0.025 // standing heights in the plans are written 5 cm low (the hips hang below the pelvis joint); finish() adds it
  const HEAD = V(0, 0.2, 0.01), HEAD_R = 0.18 // skull and hair, in the frame of the head joint

  /* ---------- the solver: pose numbers + foot spots + hand holds → joints ---------- */
  const out = new Float32Array(N), prev = new Float32Array(N), vel = new Float32Array(N), show = new Float32Array(N)
  const feet = [0, 1].map(() => ({ x: 0, y: 0, z: 0, yaw: 0, heel: 0, w: 1 }))
  const hold = [0, 1].map(() => ({ p: V(), w: 0 }))
  const W = { pel: V(), spine: V(), chest: V(), neck: V(), head: V(), sh: [V(), V()], el: [V(), V()], wr: [V(), V()], tip: [V(), V()], hip: [V(), V()], kn: [V(), V()], an: [V(), V()], toe: [V(), V()] }
  const qH = Q(), qS = Q(), qC = Q(), qN = Q(), qHd = Q(), qK = Q(), qL = Q(), qF = Q(), qi = Q(), q1 = Q(), q2 = Q(), Q0 = Q(), qAnk = [Q(), Q()], qTh = [Q(), Q()], qShin = Q()
  const e1 = new THREE.Euler(), a = V(), b = V(), n = V(), m = V(), z = V(), x = V(), y = V(), tgt = V(), pole = V(), p0 = V(), p1 = V(), p2 = V(), now = V(), rest = V(), M = new THREE.Matrix4()
  const X = V(1, 0, 0), Y = V(0, 1, 0)
  const heels = [0, 0], toes = [0, 0], bent = [V(), V(), V(), V()], look = { y: 0, p: 0, vy: 0, vp: 0 }, touch = { x: 0, y: 0, z: 0 }

  // two bones: d = target in the parent's frame, pole = where the middle joint points; sets the quaternion of the first joint, returns the bend
  function bones (d, pole, l1, l2, knee, qOut) {
    let len = d.length() / (l1 + l2); if (len > 0.95) len = 0.95 + 0.048 * (1 - Math.exp((0.95 - len) / 0.048)) // straightens softly, never snaps
    len = Math.max(len * (l1 + l2), Math.abs(l1 - l2) + 0.1)
    n.copy(d).normalize(); m.copy(pole).normalize(); m.addScaledVector(n, -m.dot(n))
    const w = Math.pow(1 - Math.min(1, m.length()), 2) * 0.9; if (knee) { m.z += w; m.addScaledVector(n, -w * n.z) } else { m.y -= w; m.addScaledVector(n, w * n.y) }
    m.normalize()
    const c = clamp((l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), -1, 1), s = Math.sqrt(1 - c * c)
    y.copy(n).multiplyScalar(-c).addScaledVector(m, -s)
    z.copy(m).multiplyScalar(c).addScaledVector(n, -s).multiplyScalar(knee ? 1 : -1)
    x.crossVectors(y, z)
    qOut.setFromRotationMatrix(M.makeBasis(x, y, z))
    return PI - Math.acos(clamp((l1 * l1 + l2 * l2 - len * len) / (2 * l1 * l2), -1, 1))
  }
  // an elbow or knee swings around its limb at a human pace: last = where it was one frame ago
  function swivel (lastM, dt, d, l1, l2, knee, qOut, max) {
    if (dt >= 0 && lastM.lengthSq() > 0.5) {
      p0.copy(lastM).addScaledVector(n, -lastM.dot(n))
      if (p0.lengthSq() > 0.01) {
        p0.normalize()
        const g = Math.atan2(p1.crossVectors(p0, m).dot(n), p0.dot(m)), lim = max * dt
        if (Math.abs(g) > lim) { p1.copy(p0).applyAxisAngle(n, Math.sign(g) * lim); bones(d, p1, l1, l2, knee, qOut) }
      }
    }
    if (dt >= 0) lastM.copy(m)
  }
  // keeps the free hand and its forearm out of the head: moves the point away from it, softly from 4 cm before contact
  function clearHead (p, r) {
    now.copy(HEAD).applyQuaternion(qHd).add(W.head); p0.copy(p).sub(now)
    const l = p0.length(), e = r + 0.04 - l
    if (e > 0 && l > 0.001) p.addScaledVector(p0, (e < 0.08 ? e * e / 0.16 : e - 0.04) / l)
    return e > 0
  }

  // the same for a hand that hangs beside a thigh (measured at the palm, just below the wrist)
  function clearThighs (p) {
    for (let i = 0; i < 2; i++) {
      p1.copy(W.kn[i]).sub(W.hip[i]); now.copy(p); now.y -= 0.06; p0.copy(now).sub(W.hip[i])
      p0.addScaledVector(p1, -clamp(p0.dot(p1) / p1.lengthSq(), 0, 1))
      const l = p0.length(), e = 0.175 - l
      if (e > 0 && l > 0.001) p.addScaledVector(p0, (e < 0.06 ? e * e / 0.12 : e - 0.03) / l)
    }
  }

  // dt < 0: just try the pose (planning), nothing is remembered
  function apply (o, dt, lookAt) {
    // trunk
    q1.setFromAxisAngle(Y, o[3]); q2.setFromEuler(e1.set(o[4], 0, o[5], 'YXZ')); qH.copy(q1).multiply(q2)
    R.root.position.set(o[0], 0, o[1]); R.root.rotation.set(0, o[3], 0); R.offset.position.set(0, 0, 0)
    J.hips.position.set(0, o[2], 0); J.hips.quaternion.copy(q2)
    const pel = W.pel.set(o[0], o[2], o[1])
    J.spine.quaternion.setFromEuler(e1.set(o[6], o[7], o[8], 'YXZ')); J.chest.quaternion.setFromEuler(e1.set(o[9], o[10], o[11], 'YXZ'))
    qS.copy(qH).multiply(J.spine.quaternion); qC.copy(qS).multiply(J.chest.quaternion)
    W.spine.set(0, spineY, 0).applyQuaternion(qH).add(pel)
    W.chest.set(0, chestY, 0).applyQuaternion(qS).add(W.spine)
    W.neck.set(0, D.chestLen, 0).applyQuaternion(qC).add(W.chest)
    // head: follows what he looks at within what a neck can do, like a spring
    if (dt > 0) {
      a.copy(lookAt).sub(W.neck); a.y -= 0.25; a.applyQuaternion(qi.copy(qC).invert())
      const g = clamp(o[44], 0, 1), yw = Math.atan2(a.x, a.z), ly = clamp(Math.abs(yw) > 2.6 ? Math.sign(look.y || yw) * 1.15 : yw, -1.15, 1.15) * g, lp = clamp(-Math.atan2(a.y, Math.hypot(a.x, a.z)), -0.7, 0.62) * g
      const w = 11, e = Math.exp(-w * dt)
      for (const [k, v, to] of [['y', 'vy', ly], ['p', 'vp', lp]]) { const f = look[k] - to, j = look[v] + w * f; look[k] = to + (f + j * dt) * e; look[v] = (look[v] - w * j * dt) * e }
    }
    J.neck.quaternion.setFromEuler(e1.set(clamp(o[12] + look.p, -0.95, 0.95) * 0.5, clamp(o[13] + look.y, -1.3, 1.3) * 0.5, o[14] * 0.5, 'YXZ')); J.head.quaternion.copy(J.neck.quaternion)
    qN.copy(qC).multiply(J.neck.quaternion); qHd.copy(qN).multiply(J.head.quaternion)
    W.head.set(0, D.neckLen, 0).applyQuaternion(qN).add(W.neck)
    // legs
    for (let i = 0; i < 2; i++) {
      const sd = i ? -1 : 1, c = LEG[i], f = feet[i], hip = i ? J.rHip : J.lHip, kn = i ? J.rKnee : J.lKnee, an = i ? J.rAnk : J.lAnk, toe = i ? J.rToe : J.lToe
      const H = W.hip[i].set(sd * hipX, hipY, 0).applyQuaternion(qH).add(pel)
      // the leg as posed
      q1.setFromEuler(e1.set(o[c], sd * o[c + 2], sd * o[c + 1], 'XZY'))
      const kb = Math.max(0.02, o[c + 3])
      tgt.set(0, -SH * Math.cos(kb) - TH, -SH * Math.sin(kb)).applyQuaternion(q1); pole.set(0, 0, 1).applyQuaternion(q1)
      if (i && touch.w) { tgt.applyQuaternion(qH); tgt.x += touch.x * touch.w; tgt.y += touch.y * touch.w; tgt.z += touch.z * touch.w; tgt.applyQuaternion(qi.copy(qH).invert()) }
      tgt.applyQuaternion(qH).add(H)
      let heel = 0
      if (f.w > 0) {
        // stands on the ball of the foot; the heel comes up when the leg runs out of length
        const sy = Math.sin(f.yaw), cy = Math.cos(f.yaw)
        const ankle = (th) => { const s = Math.sin(th), k = Math.cos(th), bk = toeY * s - toeZ * k, up = th < 0 ? -s * (toeZ + 0.05) : 0; return b.set(f.x + sy * bk, SOLE + up + f.y + toeY * k + toeZ * s, f.z + cy * bk) }
        heel = f.heel
        const far = LEGLEN * 0.985
        if (ankle(heel).distanceTo(H) > far && f.y < 0.02 && (H.x - f.x) * sy + (H.z - f.z) * cy > -0.12) {
          let lo = heel, hi = 1.25
          for (let j = 0; j < 8; j++) { const md = (lo + hi) / 2; if (ankle(md).distanceTo(H) > far) lo = md; else hi = md }
          heel = hi; ankle(heel)
        }
        if (dt >= 0) { if (heel < heels[i] - 11 * dt && f.w > 0.99) { heel = heels[i] - 11 * dt; ankle(heel) } heels[i] = heel } // and comes down again gently
        tgt.lerp(b, f.w)
        q2.setFromEuler(e1.set(heel, f.yaw, 0, 'YXZ'))
        const kw = o[3] + sd * (clamp((f.yaw - o[3]) * sd, 0.1, 0.9) + o[c + 2]) // the knee points where the foot does, but never inwards
        p1.set(Math.sin(kw), 0.15, Math.cos(kw)).applyQuaternion(qi.copy(qH).invert())
        pole.lerp(p1, f.w)
      }
      for (let pass = 0; pass < 3; pass++) {
        a.copy(tgt).sub(H).applyQuaternion(qi.copy(qH).invert())
        const bend = bones(a, pole, TH, SH, true, hip.quaternion)
        swivel(bent[2 + i], pass ? -1 : dt, a, TH, SH, true, hip.quaternion, 20)
        kn.quaternion.setFromAxisAngle(X, bend)
        qTh[i].copy(qH).multiply(hip.quaternion); qL.copy(qTh[i])
        W.kn[i].set(0, -TH, 0).applyQuaternion(qL).add(H)
        qL.multiply(kn.quaternion)
        W.an[i].set(0, -SH, 0).applyQuaternion(qL).add(W.kn[i]); if (!i) qShin.copy(qL)
        an.quaternion.setFromAxisAngle(X, o[c + 4])
        if (f.w > 0) {
          q1.copy(qL).invert().multiply(q2) // foot flat on the grass, as far as the ankle allows
          const ang = 2 * Math.acos(clamp(Math.abs(q1.w), 0, 1)); if (ang > 1.05) q1.slerp(Q0, 1 - 1.05 / ang)
          an.quaternion.slerp(q1, f.w)
        }
        if (dt >= 0) { const g = an.quaternion.angleTo(qAnk[i]), lim = 26 * dt; if (g > lim) an.quaternion.copy(q1.copy(qAnk[i]).slerp(an.quaternion, lim / g)) }
        const curl = clamp(heel, 0, 0.9) * f.w * (1 - sm(0.01, 0.09, f.y)); toes[i] = dt < 0 ? curl : toes[i] + clamp(curl - toes[i], -16 * dt, 16 * dt)
        toe.quaternion.setFromAxisAngle(X, -toes[i])
        W.toe[i].set(0, -toeY, toeZ).applyQuaternion(qF.copy(qL).multiply(an.quaternion)).add(W.an[i])
        const own = sm(0.4, 1, f.w) * (f.y < 0.02 && heel >= 0 ? 1 : 0), under = 0.002 - Math.min(W.toe[i].y - 0.027, b.set(0, -toeY - 0.02, toeZ + 0.045).applyQuaternion(qF).y + W.an[i].y, b.set(0, -0.073, -0.026).applyQuaternion(qF).y + W.an[i].y)
        if (own > 0) tgt.addScaledVector(b.set(f.x, SOLE + f.y, f.z).sub(W.toe[i]), own) // a planted foot stays where it is
        if (under > 0) tgt.y += under * (1 - own) // toes of a free one stay out of the grass
        else if (own === 0) break
      }
      if (dt >= 0) qAnk[i].copy(an.quaternion)
    }
    // arms
    for (let i = 0; i < 2; i++) {
      const sd = i ? -1 : 1, c = ARM[i], h = hold[i], cl = i ? J.rClav : J.lClav, sh = i ? J.rSh : J.lSh, el = i ? J.rEl : J.lEl, wr = i ? J.rWr : J.lWr
      a.set(sd * (clavX + shX), clavY, 0).applyQuaternion(qC).add(W.chest) // shoulder at rest
      tgt.set(sd * o[c], o[c + 1], o[c + 2]).applyQuaternion(qC).add(a)
      const free = 1 - h.w
      if (h.w > 0) {
        b.copy(h.p); if (h.f !== 'world') b.x *= sd
        if (h.f === 'head') b.applyQuaternion(qHd).add(W.head); else if (h.f === 'hips') b.applyQuaternion(qH).add(pel); else if (h.f === 'chest') b.applyQuaternion(qC).add(W.chest); else if (h.f === 'thigh') b.applyQuaternion(qTh[i]).add(W.hip[i]); else if (h.f === 'shin') b.applyQuaternion(qShin).add(W.kn[0]) // both hands on the left shin
        tgt.lerp(b, h.w)
      }
      if (free > 0.02) { p2.copy(tgt); clearHead(p2, HEAD_R + 0.075); clearThighs(p2); tgt.lerp(p2, free) }
      if (tgt.y < 0.05) tgt.y = 0.05
      // the collar bone lifts and reaches with the arm
      b.copy(tgt).sub(a).applyQuaternion(qi.copy(qC).invert()); rest.copy(a)
      const r = 1 / (UP + FO), lift = sm(0.05, 1, b.y * r)
      cl.quaternion.setFromEuler(e1.set(0, -sd * 0.3 * clamp(b.z * r, -0.4, 1), sd * 0.42 * lift, 'XYZ'))
      qK.copy(qC).multiply(cl.quaternion)
      W.sh[i].set(sd * clavX, clavY, 0).applyQuaternion(qC).add(W.chest).add(b.set(sd * shX, 0, 0).applyQuaternion(qK))
      tgt.addScaledVector(rest.sub(W.sh[i]), -free); if (tgt.y < 0.05) tgt.y = 0.05 // a free hand moves along with the shoulder
      a.copy(tgt).sub(W.sh[i]).applyQuaternion(qi.copy(qK).invert())
      pole.set(sd * o[c + 3], o[c + 4], o[c + 5])
      const bend = bones(a, pole, UP, FO, false, sh.quaternion)
      swivel(bent[i], dt, a, UP, FO, false, sh.quaternion, 16)
      qF.copy(qK).multiply(sh.quaternion)
      W.el[i].set(0, -UP, 0).applyQuaternion(qF).add(W.sh[i])
      qF.multiply(q1.setFromAxisAngle(X, -bend))
      W.wr[i].set(0, -FO, 0).applyQuaternion(qF).add(W.el[i])
      q2.setFromAxisAngle(Y, sd * o[c + 6] * 0.5)
      el.quaternion.setFromAxisAngle(X, -bend).multiply(q2)
      wr.quaternion.copy(q2).multiply(q1.setFromEuler(e1.set(-o[c + 8], 0, -sd * o[c + 7], 'XYZ')))
      W.tip[i].set(0, -0.14, 0).applyQuaternion(qF.multiply(q2).multiply(wr.quaternion)).add(W.wr[i])
    }
  }

  /* ======================================================================
     Plans
     ====================================================================== */
  let plan = null, tau = 0, clock = 0, step = 0
  const gaze = V(0, 1, 11), eye = V()

  // a new plan starts from the pose and speed he has now
  function begin (t0 = 0) {
    const k = { t0, end: 9, keys: {}, spots: [[], []], holds: [[], []], eyes: [], cam: [], name: '' }
    const yaw = Math.floor((out[3] + PI / 2) / (2 * PI)) * 2 * PI, // facing the goal is always near +π, so he always turns the short way
      roll = Math.round(out[5] / (2 * PI)) * 2 * PI
    out[3] -= yaw; out[5] -= roll
    for (const p of PARTS) { const [o, l] = AT[p]; k.keys[p] = [[t0, Array.from(out.subarray(o, o + l)), Array.from(vel.subarray(o, o + l)).map((v) => clamp(v, -14, 14))]] }
    for (let i = 0; i < 2; i++) {
      const f = feet[i], up = f.w < 0.999 || f.y > 0.004
      if (f.w < 0.999) { // the leg was swinging freely: take over the boot as it is
        qF.copy(qH).multiply((i ? J.rHip : J.lHip).quaternion).multiply((i ? J.rKnee : J.lKnee).quaternion).multiply(qAnk[i]); e1.setFromQuaternion(qF, 'YXZ')
        f.x = W.toe[i].x; f.z = W.toe[i].z; f.y = Math.max(0, W.toe[i].y - SOLE); f.yaw = e1.y; f.heel = clamp(e1.x, -0.6, 1.4)
      } else f.yaw -= yaw
      f.yaw -= Math.round((f.yaw - out[3]) / (2 * PI)) * 2 * PI
      k.spots[i].push({ a: t0, b: up ? t0 : 99, x: f.x, z: f.z, y: up ? f.y : 0, yaw: f.yaw, heel: f.heel, up, wf: f.w, vx: up ? clamp(fv[i].x, -5, 5) : 0, vy: up ? fv[i].y : 0, vz: up ? clamp(fv[i].z, -5, 5) : 0 })
      if (hold[i].w > 0) k.holds[i].push({ ...hold[i], p: hold[i].p.clone(), a: t0 - 1, b: t0 - 0.9, c: t0, d: t0 + 0.28, top: hold[i].w })
    }
    return k
  }
  const fv = [V(), V()], fp = [V(), V()]

  // adds pose keys at time t; missing parts are simply not keyed there
  function pose (k, t, o) {
    for (const p in o) {
      if (p === 'both') { k.keys.l.push([t, o.both]); k.keys.r.push([t, o.both]) } else if (p === 'legs') { k.keys.ll.push([t, o.legs]); k.keys.rl.push([t, o.legs]) } else if (p === 'y') k.keys.y.push([t, [o.y]]); else k.keys[p].push([t, o[p]])
    }
    return k
  }
  const go = (k, t, x, z, v) => { k.keys.xz.push(v ? [t, [x, z], v] : [t, [x, z]]) }
  // free fall of the pelvis between two heights
  function air (k, t0, t1, y0, y1) { const T = t1 - t0, v = (y1 - y0) / T + G * T / 2; k.keys.y.push([t0, [y0], [v]], [t1, [y1], [v - G * T]]) }
  // foot i leaves its spot at `from` and stands at x, z from `to` on
  function put (k, i, from, to, x, z, yaw, o = {}) {
    const l = k.spots[i], A = last(l)
    if (A.b > from) A.b = Math.max(from, A.a)
    l.push({ a: to, b: 99, x, z, yaw, heel: 0, lift: 0.07, b0: A.up && l.length === 1 ? 0 : 1, ...o })
  }
  const free = (k, i, from, to, x, z, yaw, o) => put(k, i, from, to, x, z, yaw, { free: true, ...o })
  const grip = (k, i, a, b, c, d, f, x, y, z) => k.holds[i].push({ a, b, c, d, f, p: V(x, y, z), top: 1 })
  const at1 = [0, 0, 0]
  // real steps under a moving pelvis (the path must be keyed already): every foot lands where the body will pass over it
  function gait (k, { from, to, T, ov = 0.12, lift = 0.07, kick = 0.4, half = 0.075, first, stand = 0.12, heel = 0, open = 0.12, bob, push, shift = 0, at, turn }) {
    const px = track(k.keys.xz), rt = track(k.keys.rot)
    if (turn) {
      // he turns to his right, so the right foot opens the turn. If the left one is in the air it comes down first
      first = 1
      if (k.spots[0][0].up && !k.spots[1][0].up) {
        const t = from + 0.13; sample(px, t + 0.05, at1, 0); const X0 = at1[0], Z0 = at1[1]; sample(rt, t, at1, 0); const w = at1[0]
        put(k, 0, from, t, X0 + Math.cos(w) * 0.12 + Math.sin(w) * 0.09, Z0 - Math.sin(w) * 0.12 + Math.cos(w) * 0.09, w + 0.05, { lift: 0.03, kick: 0.2 }); from = t - 0.02
      }
    }
    const cnt = Math.max(2, Math.round((to - from) / T)); T = (to - from) / cnt
    if (first === undefined) {
      // the foot that is in the air goes first, otherwise the one that is left behind
      const A = k.spots[0][0], B = k.spots[1][0]; sample(px, from + 0.3, at1, 0)
      const dl = Math.hypot(A.x - at1[0], A.z - at1[1]), dr = Math.hypot(B.x - at1[0], B.z - at1[1])
      first = A.up !== B.up ? (A.up ? 0 : 1) : dl > dr ? 0 : 1
    }
    for (let s = 1; s <= cnt; s++) {
      const i = (first + s - 1) % 2, sd = i ? -1 : 1, td = from + s * T, off = td + T + ov * T, end = s >= cnt - 1
      const mid = end ? at ?? to + 0.4 : (td + off) / 2 + shift
      sample(px, mid, at1, 0); const X0 = at1[0], Z0 = at1[1]; sample(rt, end ? at ?? to + 0.4 : td + 0.05, at1, 0)
      const yaw = at1[0], w = end ? stand : s < 3 ? Math.max(half, 0.095) : half, fw = end ? 0.09 : 0.075
      let fx = X0 + Math.cos(yaw) * sd * w + Math.sin(yaw) * fw, fz = Z0 - Math.sin(yaw) * sd * w + Math.cos(yaw) * fw
      const S = last(k.spots[1 - i]), side = ((fx - S.x) * Math.cos(yaw) - (fz - S.z) * Math.sin(yaw)) * sd, gap = clamp(Math.min(0.17, 2 * w) - side, 0, 0.2)
      if (!S.up) { fx += Math.cos(yaw) * sd * gap; fz -= Math.sin(yaw) * sd * gap } // never onto the other foot
      put(k, i, s === 1 ? from : td - T + ov * T, td, fx, fz, yaw + sd * (end ? open + 0.08 : open * 0.5), { lift: end ? Math.min(lift, 0.09) : lift, kick: end ? 0.3 : kick, heel: end ? 0 : heel, push })
      const l = k.spots[i], A = l[l.length - 2]; sample(rt, A.b, at1, 0) // the foot he leaves has turned with him as far as it needs to
      const far = at1[0] + sd * 0.1 - A.yaw; if (Math.abs(far) > 0.3 && !A.up) A.turn = A.yaw + far - Math.sign(far) * 0.3
      if (bob && !end) { k.keys.y.push([(td + off) / 2, [bob[0]]]); k.keys.y.push([(off + td + T) / 2, [bob[1]]]) }
    }
  }
  function finish (k, end) {
    k.end = end; k.tr = {}
    k.keys.y.forEach((e, i) => { if (i) e[1][0] += RISE * sm(0.78, 0.95, e[1][0]) })
    for (const p of PARTS) k.tr[p] = track(k.keys[p])
    // a foot that swings past the other one goes round it, on its own side
    for (let i = 0; i < 2; i++) {
      const sd = i ? -1 : 1, l = k.spots[i]
      for (let j = 1; j < l.length; j++) {
        const A = l[j - 1], B = l[j], len = Math.hypot(B.x - A.x, B.z - A.z); if (B.free || len < 0.05 || B.lift === 0) continue
        const mid = (A.b + B.a) / 2, S = k.spots[1 - i].findLast((e) => e.a <= mid) || k.spots[1 - i][0]; if (mid > S.b + 0.04) continue
        sample(k.tr.rot, mid, at1, 0)
        let ux = -(B.z - A.z) / len, uz = (B.x - A.x) / len; if ((ux * Math.cos(at1[0]) - uz * Math.sin(at1[0])) * sd < 0) { ux = -ux; uz = -uz }
        const u = clamp(((S.x - A.x) * (B.x - A.x) + (S.z - A.z) * (B.z - A.z)) / len / len, 0, 1), dx = A.x + (B.x - A.x) * u - S.x, dz = A.z + (B.z - A.z) * u - S.z
        if (u < 0.08 || u > 0.92) continue
        const need = clamp((0.21 - (dx * ux + dz * uz)) / Math.max(0.35, Math.pow(Math.sin(u * PI), 2)), 0, 0.3); B.bx = ux * need; B.bz = uz * need
      }
    }
    if (k.cam.length) k.ct = track(k.cam)
    return k
  }
  // reads the plan at time t into o, feet, hold
  function read (k, t, o) {
    for (const p of PARTS) sample(k.tr[p], t, o, AT[p][0])
    for (let i = 0; i < 2; i++) {
      footAt(k.spots[i], t, feet[i])
      const h = hold[i]; h.w = 0
      for (const e of k.holds[i]) {
        if (t <= e.a || t >= e.d) continue
        const w = e.top * (t < e.b ? sm(e.a, e.b, t) : t > e.c ? 1 - sm(e.c, e.d, t) : 1)
        if (h.w === 0 || w > h.w) { h.p.copy(e.p); h.f = e.f; h.w = Math.max(w, h.w) }
      }
    }
    if (k.after) k.after(t, o, feet, hold)
    touch.w = 0
    if (k.err) { touch.x = k.err.x; touch.y = k.err.y; touch.z = k.err.z; touch.w = sm(-0.13, 0, t) * (1 - sm(0, 0.16, t)) }
  }
  function run (k) { plan = k; tau = k.t0 }

  /* ======================================================================
     The kick (t = 0 is the strike)
     ====================================================================== */
  const boot = V(), want = V()
  function kick (sh) {
    const p = sh.power, wrap = sm(0.03, 0.22, -sh.curve), outer = sm(0.03, 0.22, sh.curve), hi = clamp(sh.hf, 0, 1.2)
    const open = clamp(Math.max(wrap * 0.8, 1 - p * 1.7), 0, 1) * (1 - outer) // 1 = side foot, 0 = laces
    const aim = Math.atan2(sh.aim.x, sh.aim.z), aimT = PI + (((aim - PI) % (2 * PI)) + 3 * PI) % (2 * PI) - PI // the way the ball will leave, near π
    const k = begin(-RUN_T), bx = ball.x, bz = ball.z, face = mix(PI, aimT, 0.7)
    k.name = 'kick'; k.power = p
    const x0 = out[0], z0 = out[1], hard = p, back = 0.1 * hard

    /* pelvis: a curved run that bends towards the goal */
    const px = bx - 0.24, pz = bz + 0.03 // the standing foot, a boot's length beside the ball
    go(k, -0.86, x0 + 0.03, z0 + 0.015 + back * 0.4)
    go(k, -0.62, mix(x0, px, 0.27), z0 - 0.16 + back)
    go(k, -0.4, mix(x0, px, 0.6), mix(z0, bz, 0.38) + back * 0.9)
    go(k, -0.2, mix(x0, px, 0.87), bz + 0.74 + 0.08 * hard)
    const hipAt = [0, [bx - 0.2 - 0.02 * hard, bz + 0.27 + 0.03 * hi]]; k.keys.xz.push(hipAt)
    go(k, 0.14, bx - 0.2, bz - 0.01 - 0.05 * hard); go(k, 0.42, bx - 0.24, bz - 0.36 - 0.2 * hard); go(k, 0.68, bx - 0.28, bz - 0.56 - 0.3 * hard); go(k, 1.05, bx - 0.3, bz - 0.66 - 0.32 * hard)
    k.keys.y.push([-0.95, [1.0]], [-0.77, [0.985]], [-0.64, [1.005]], [-0.5, [0.975]], [-0.36, [0.99]], [-0.24, [0.985]], [-0.1, [0.9 - 0.015 * hard]])
    const yAt = [0, [0.93 - 0.01 * hard]]; k.keys.y.push(yAt)
    k.keys.y.push([0.16, [0.985 + 0.02 * hard]], [0.28, [0.985 + 0.035 * hard]], [0.45, [0.925 - 0.03 * hard]], [0.68, [0.965]], [1.05, [0.985]])

    /* pelvis turn and trunk */
    const lean = hi * (0.6 + 0.4 * hard) // leaning back under a high ball
    pose(k, -0.86, { rot: [2.0, 0.08, 0.03] }); pose(k, -0.6, { rot: [2.45, 0.13, -0.03] }); pose(k, -0.38, { rot: [face - 0.42, 0.13, -0.09] })
    pose(k, -0.15, { rot: [face - 0.52 - 0.18 * hard - 0.1 * wrap, -0.02 - 0.06 * lean, -0.15 - 0.08 * hard - 0.05 * wrap] })
    pose(k, 0, { rot: [face - 0.13 - 0.15 * open + 0.15 * outer, -0.1 - 0.12 * lean, -0.2 - 0.09 * hard - 0.06 * wrap] })
    pose(k, 0.15, { rot: [face + 0.26 + 0.14 * hard - 0.35 * outer, -0.14 - 0.1 * lean, -0.13 - 0.05 * hard] }); pose(k, 0.42, { rot: [face + 0.2, 0.06, -0.02] }); pose(k, 0.75, { rot: [face + 0.05, 0.06, 0.01] }); pose(k, 1.1, { rot: [face, 0.03, 0] })
    pose(k, -0.86, { trunk: [0.08, 0.2, 0, 0.06, 0.12, 0] }); pose(k, -0.6, { trunk: [0.1, 0, 0.03, 0.06, 0, 0.02] }); pose(k, -0.38, { trunk: [0.08, 0.05, 0.03, 0.04, 0.05, 0.03] })
    pose(k, -0.15, { trunk: [0.02 - 0.12 * hard, 0.24 + 0.1 * hard, 0.06, -0.02 - 0.1 * hard, 0.2 + 0.12 * hard, 0.05] })
    pose(k, 0, { trunk: [0.27 - 0.24 * lean, 0.02, 0.1, 0.2 - 0.16 * lean, 0, 0.08] })
    pose(k, 0.16, { trunk: [0.24 + 0.08 * hard - 0.12 * lean, -0.24 - 0.1 * hard, 0.06, 0.2 - 0.08 * lean, -0.24 - 0.1 * hard, 0.03] }); pose(k, 0.42, { trunk: [0.16, -0.1, 0, 0.12, -0.12, 0] }); pose(k, 0.8, { trunk: [0.05, 0, 0, 0.05, 0, 0] })
    pose(k, -0.6, { neck: [0.02, 0, 0] }); pose(k, 0, { neck: [0.06, 0, 0.05] }); pose(k, 0.5, { neck: [0, 0, 0] })

    /* arms: run, then the left one out for balance and through; the right one goes back */
    pose(k, -0.78, { l: RUN, r: RUN }); pose(k, -0.36, { l: [0.2, -0.26, 0.2, 0.7, -0.2, -1, 0.1, 0.2, 0], r: RUN })
    const w = 0.1 + 0.18 * hard
    pose(k, -0.14, { l: [0.42 + 0.07 * hard, -0.12 + w, -0.2 - 0.06 * hard, 0.5, -0.4, -0.6, -0.1, 0.05, 0], r: [0.14, -0.33, 0.3, 0.8, -0.3, -0.8, 0, 0.3, 0] })
    pose(k, 0, { l: [0.47 + 0.05 * hard, -0.1 + w * 0.7, 0.08, 0.4, -0.7, -0.6, 0, 0.1, 0], r: [0.26, -0.46, 0.0, 0.7, 0, -1, 0.2, 0.15, 0] })
    pose(k, 0.15, { l: [0.2 - 0.12 * hard, -0.2, 0.38, 0.9, -0.5, -0.2, 0, 0.25, 0], r: [0.34 + 0.06 * hard, -0.38 + 0.1 * hard, -0.24 - 0.06 * hard, 0.6, 0.2, -0.8, 0.3, 0.1, 0] })
    pose(k, 0.44, { l: [0.24, -0.4, 0.2, 0.8, 0, -1, 0.2, 0.2, 0], r: [0.3, -0.42, 0, 0.8, 0, -1, 0.3, 0.2, 0] })
    pose(k, 0.85, { l: LOOSE, r: LOOSE })
    pose(k, -0.8, { aux: [1, 0.9] }); pose(k, -0.38, { aux: [0.85, 1] }); pose(k, -0.16, { aux: [0, 1] }); pose(k, 0.35, { aux: [0, 1] }); pose(k, 0.6, { aux: [0.4, 1] }); pose(k, 1, { aux: [0.2, 1] })

    /* feet: a quick stutter with the right, then left, right, and the long stride onto the left */
    const step1 = { lift: 0.05, kick: 0.25, push: 0.35 }
    put(k, 1, -RUN_T + 0.03, -0.85, x0 - 0.1, z0 + 0.06 + back * 0.5, 2.0, step1)
    put(k, 0, -0.86, -0.61, mix(x0, px, 0.28) - 0.14, z0 - 0.31 + back * 0.6, 2.4, { lift: 0.08, kick: 0.5 })
    put(k, 1, -0.63, -0.41, mix(x0, px, 0.66) + 0.11, bz + 1.05 + 0.09 * hard, 2.62, { lift: 0.1, kick: 0.7, heel: 0.1 })
    put(k, 0, -0.42, -0.1, px, pz, face + 0.08, { lift: 0.1 + 0.05 * hard, kick: 0.6, heel: -0.16 })
    const pl = last(k.spots[0]), pL = { ...pl, a: -0.05, heel: 0, lift: 0, kick: 0, b0: 0 }; pl.b = -0.1; k.spots[0].push(pL) // heel first, then flat
    const land = 0.4 - 0.03 * (1 - hard)
    free(k, 1, -0.235, land, bx - 0.12, bz - 0.5 - 0.2 * hard, face + 0.02, { push: 0.85, blend: 0.16 })
    put(k, 0, mix(0.4, 0.17, sm(0.25, 0.6, hard)), 0.68, bx - 0.4, bz - 0.68 - 0.3 * hard, face + 0.12, { lift: 0.06, kick: 0.45, push: 0.8 })
    put(k, 1, 0.72, 0.98, bx - 0.17, bz - 0.74 - 0.32 * hard, face - 0.14, { lift: 0.045, kick: 0.25 })

    /* the kicking leg: thigh leads, knee snaps late, ankle locked */
    const tw = open * 1.0 - outer * 0.45, ank = mix(0.75, 0.12, open)
    const rl = (t, hip, abd, twist, knee, an, slope) => k.keys.rl.push(slope ? [t, [hip, abd, twist, knee, an], slope] : [t, [hip, abd, twist, knee, an]])
    rl(-0.235, 0.42, 0.04, tw * 0.1, 0.55, 0.5)
    rl(-0.125, 0.62 + 0.32 * hard, 0.1, tw * 0.25, 1.1 + 0.75 * hard, ank)
    rl(-0.05, 0.0 + 0.12 * hard, 0.12, tw * 0.7, 0.9 + 0.6 * hard, ank)
    rl(0, -0.27 - 0.03 * hard, 0.12, tw, 0.42 + 0.12 * hard, ank, [-4 - 3 * hard, 0, 0, -8 - 8 * hard, 0])
    rl(0.055, -0.55 - 0.12 * hard, 0.05, tw * 0.9, 0.1, ank)
    rl(0.16, -1.0 - 0.42 * hard + 0.12 * open, -0.1 - 0.12 * hard + 0.25 * outer, tw * 0.5, 0.16, ank * 0.8)
    rl(0.27, -0.75 - 0.15 * hard, -0.05, 0.1, 0.55, 0.3); rl(land, -0.35, 0.03, 0, 0.35, -0.1); rl(0.9, 0, 0, 0, 0.05, 0)

    /* meet the ball: the boot has to be exactly behind it at t = 0 */
    finish(k, 1.15)
    const up = mix(0.02, -0.035, clamp(hi, 0, 1)) - 0.012
    want.set(-Math.sin(aimT), 0, -Math.cos(aimT)); x.set(0, 1, 0).cross(want); want.addScaledVector(x, 0).normalize()
    for (let j = 0; j < 4; j++) {
      read(k, 0, show); apply(show, -1, ball)
      // the part of the boot that meets the ball, and the point on the ball it should be at
      qF.copy(qTh[1]).multiply(J.rKnee.quaternion).multiply(J.rAnk.quaternion)
      boot.set(mix(0, 0.05, open) - 0.034 * outer, mix(0.0, -0.032, open), mix(0.075, 0.045, open)).applyQuaternion(qF).add(W.an[1])
      want.set(-Math.sin(aimT), 0, -Math.cos(aimT)).multiplyScalar(0.115); want.y = up; want.setLength(0.115).add(ball)
      want.x += 0.02 * wrap - 0.02 * outer
      want.sub(boot)
      if (j < 3) { hipAt[1][0] += clamp(want.x, -0.15, 0.15); hipAt[1][1] += clamp(want.z, -0.2, 0.2); yAt[1][0] = clamp(yAt[1][0] + want.y, 0.89, 1.0); k.tr.xz = track(k.keys.xz); k.tr.y = track(k.keys.y) } else k.err = want.clone()
    }
    k.eyes = [[-9, 'ball'], [0.16, 'watch']]
    run(k)
    read(k, tau, out); layers(0); apply(show, -1, ball) // trying the strike moved the skeleton: put it back
  }

  /* ======================================================================
     Waiting
     ====================================================================== */
  const home = { x: 0, z: 0, yaw: 0.95 }, idle = { next: 0, side: 1, bag: [], lastAct: '' }
  const eyesAt = (k, ...l) => { k.eyes = l }

  function idleAct (mood) {
    const k = begin(0), s = idle.side = -idle.side, X0 = home.x, Z0 = home.z, yw = home.yaw, c = Math.cos(yw), si = Math.sin(yw)
    const spot = (o, f) => [X0 + c * o + si * f, Z0 - si * o + c * f]
    // feet back under him if they are not where he wants to stand
    const near = [0, 1].map((i) => { const [fx, fz] = spot(i ? -0.13 : 0.13, 0.09 + (i ? -0.03 : 0.03)), S = k.spots[i][0]; return { fx, fz, d: S.up ? 9 : Math.hypot(S.x - fx, S.z - fz) + Math.abs(S.yaw - (yw + (i ? -0.24 : 0.24))) * 0.12 } })
    let t = 0
    const two = [0, 1].filter((i) => near[i].d > 0.09).sort((p, q) => near[q].d - near[p].d)
    for (const i of two) { put(k, i, t, t + 0.34, near[i].fx, near[i].fz, yw + (i ? -0.24 : 0.24), { lift: 0.05, kick: 0.25, push: 0.4 }); t += 0.38 }
    const walk = t
    // weight on one leg: the hip on that side goes out and up
    const lean = (t, s, more = {}) => { const [px, pz] = spot(s * 0.05, 0); go(k, t, px, pz); pose(k, t, { y: STANDY - 0.012, rot: [yw + s * 0.05, 0.02, -s * 0.045], trunk: [0.03, -s * 0.04, s * 0.05, 0.03, -s * 0.03, s * 0.03], neck: [0, 0, -s * 0.02], legs: STAND, both: HANG, aux: [0.1, 0.8], ...more }) }
    let name = 'shift', end = 0
    const pool = mood === 'tension' ? ['breath'] : mood === 'modal' || mood === 'menu' ? ['shift', 'bounce', 'roll'] : ['goal', 'shift', 'shake', 'goal', 'shift', 'bounce', 'shirt', 'shift', 'wipe', 'roll']
    if (mood === 'tension' && idle.lastAct === 'breath') name = 'goal'
    else { if (!idle.bag.length || mood !== idle.mood) { idle.bag = pool.slice(); idle.mood = mood; const cut = Math.floor(rand(0, pool.length)); if (mood !== 'modal') idle.bag = idle.bag.slice(cut).concat(idle.bag.slice(0, cut)) } name = idle.bag.shift() }
    idle.lastAct = name
    if (name === 'shift') { lean(t + 0.7, s); lean(t + 1.3, s); end = t + rand(1.5, 2.4); eyesAt(k, [0, s > 0 ? 'ball' : 'cam'], [t + 1.2, 'ball']) } else if (name === 'goal') {
      // over his shoulder to the goal, then to the ball
      const tr = [0.02, 0.42, 0, 0.02, 0.38, 0], rt = [yw + 0.42, 0.02, 0.03]
      lean(t + 0.55, 1, { rot: rt, trunk: tr, l: [0.24, -0.53, -0.04, 0.6, 0, -1, 0.3, 0.12, 0] }); lean(t + 1.45, 1, { rot: rt, trunk: tr, l: [0.24, -0.53, -0.04, 0.6, 0, -1, 0.3, 0.12, 0] }); lean(t + 2.2, 1); end = t + 2.5
      eyesAt(k, [0, 'goal'], [t + 1.25, 'ball'])
    } else if (name === 'shake') {
      // loosens the right leg
      lean(t + 0.35, 1, { y: STANDY - 0.02 }); lean(t + 1.45, 1, { y: STANDY - 0.02 }); lean(t + 1.9, 1)
      const [fx, fz] = spot(-0.13, 0.06); free(k, 1, t + 0.32, t + 1.55, fx, fz, yw - 0.24, { push: 0.5 })
      k.keys.rl.push([t + 0.3, [-0.1, 0.05, 0.05, 0.25, 0.2]])
      for (let j = 0; j < 6; j++) k.keys.rl.push([t + 0.52 + j * 0.13, [-0.36 + (j % 2) * 0.05, 0.09 + (j % 2) * 0.05, 0.1 - (j % 2) * 0.3, 0.42 + (j % 2) * 0.3, 0.25 + (j % 2) * 0.35]])
      k.keys.rl.push([t + 1.5, [-0.12, 0.06, 0.05, 0.25, 0.1]])
      pose(k, t + 0.5, { l: [0.16, -0.55, 0.1, 0.6, 0, -1, 0.3, 0.12, 0] }); end = t + 2.2; eyesAt(k, [0, 'ball'])
    } else if (name === 'bounce') {
      lean(t + 0.2, 0)
      for (let j = 0; j < 4; j++) { const u = t + 0.34 + j * 0.27; k.keys.y.push([u, [STANDY - 0.045]], [u + 0.135, [STANDY + 0.045]]); pose(k, u, { both: [0.11, -0.5, 0.16, 0.6, 0, -1, 0.3, 0.2, 0] }); pose(k, u + 0.135, { both: [0.13, -0.53, 0.12, 0.6, 0, -1, 0.3, 0.2, 0] }) }
      pose(k, t + 1.42, { y: STANDY - 0.03 }); lean(t + 2, s); end = t + 2.3; eyesAt(k, [0, 'ball'], [t + 0.9, 'cam'])
    } else if (name === 'shirt') {
      // plucks the shirt off his chest, twice
      lean(t + 0.4, 1); lean(t + 1.7, 1); lean(t + 2.2, 1)
      const A = [-0.02, -0.17, 0.205, 1, -0.5, -0.1, 1.2, 0.35, 0.1], B = [0.0, -0.17, 0.28, 1, -0.5, -0.1, 1.2, 0.55, 0.1]
      k.keys.r.push([t + 0.1, HANG], [t + 0.62, A], [t + 0.78, B], [t + 0.94, A], [t + 1.1, B], [t + 1.28, A], [t + 1.85, HANG]); end = t + 2.3
      eyesAt(k, [0, 'ball']); k.keys.neck.push([t + 0.7, [0.12, 0, 0]], [t + 1.2, [0.12, 0, 0]], [t + 1.7, [0, 0, 0]])
    } else if (name === 'wipe') {
      // dries his palms on his shorts
      lean(t + 0.4, s); lean(t + 1.6, s); lean(t + 2, s)
      const A = [0.075, -0.52, 0.1, 0.9, 0.1, -0.8, 0.1, 0.1, 0], B = [0.075, -0.6, 0.05, 0.6, 0.1, -1, 0.1, 0.05, 0]
      for (const p of ['l', 'r']) k.keys[p].push([t + 0.45, A], [t + 0.66, B], [t + 0.9, A], [t + 1.12, B], [t + 1.36, A], [t + 1.8, HANG])
      end = t + 2.1; eyesAt(k, [0, 'ball'], [t + 1.2, 'goal'])
    } else if (name === 'roll') {
      lean(t + 0.5, s); lean(t + 1.9, s)
      k.keys.neck = [k.keys.neck[0], [t + 0.45, [0.1, 0, 0.3]], [t + 0.85, [0.28, 0, 0]], [t + 1.25, [0.1, 0, -0.3]], [t + 1.8, [0, 0, 0]]]
      const up = [0.09, -0.545, 0.05, 0.5, 0, -1, 0.3, 0.12, 0]; pose(k, t + 0.7, { both: up }); pose(k, t + 1.3, { both: HANG }); end = t + 2.2; eyesAt(k, [0, 'ball'], [t + 1.6, 'cam'])
    } else { // breath: a deep one before the big kick
      lean(t + 0.3, 0); lean(t + 1.2, 0, { y: STANDY + 0.004, trunk: [-0.05, 0, 0, -0.1, 0, 0], neck: [-0.06, 0, 0], both: [0.12, -0.55, 0.03, 0.6, 0, -1, 0.4, 0.1, 0] })
      lean(t + 2.1, 0, { y: STANDY - 0.02, trunk: [0.08, 0, 0, 0.07, 0, 0], neck: [0.04, 0, 0] }); end = t + 2.4; eyesAt(k, [0, 'cam'], [t + 1.7, 'ball'])
    }
    k.name = name; finish(k, end); run(k)
  }

  /* ======================================================================
     Reactions. t = 0: the shot has just been decided. Goals last 3.8 s, misses 2.6 s, then the next kick begins.
     ====================================================================== */
  const cam = (k, t, px, py, pz, lx, ly, lz) => k.cam.push([t, [px, py, pz, lx, ly, lz]])
  // most celebrations begin the same way: he sees it go in, turns round and sets off
  function turnRound (k, t, yaw, o = {}) { pose(k, t, { rot: [yaw, o.pitch ?? 0.1, o.roll ?? 0], trunk: [0.08, 0, 0, 0.05, 0, 0], neck: [0, 0, 0], legs: STAND }) }

  const FIST = 0.75 // hands have no fists: fingers curled in at the wrist instead
  const JOY = {
    /* small ones */
    badge (k, x0, z0) { // thumps the badge twice, then lays both hands on his heart and nods to the stand
      const X1 = x0 + 0.12, Z1 = z0 + 0.75
      go(k, 0.12, x0, z0); go(k, 0.8, x0 + 0.1, z0 + 0.45); go(k, 1.25, X1, Z1)
      pose(k, 0.1, { rot: [out[3], 0.02, 0] }); turnRound(k, 0.75, 0.75); pose(k, 1.25, { rot: [0.2, 0.03, 0] })
      pose(k, 0.3, { both: RUN, aux: [0.8, 1], y: 0.985 }); gait(k, { turn: true, from: 0.1, to: 1.25, T: 0.28, lift: 0.09, kick: 0.5, stand: 0.17, open: 0.18 })
      const BACK = [0.14, -0.13, 0.33, 1, -0.35, -0.1, 1.2, 0.2, 0], ON = [-0.03, -0.12, 0.2, 1, -0.4, -0.2, 1.4, 0.15, 0.1], LO = [0.13, -0.5, 0.1, 0.7, 0, -1, 0.3, 0.12, 0]
      pose(k, 1.2, { r: [0.14, -0.3, 0.26, 0.9, -0.2, -0.7, -0.2, 0.2, 0], l: LO, aux: [0.1, 1], y: 1.0 }); pose(k, 1.42, { r: BACK, y: 1.01, trunk: [-0.04, -0.12, 0, -0.05, -0.1, 0] })
      pose(k, 1.55, { r: ON, y: 0.98, trunk: [0.05, 0.03, 0, 0.05, 0.02, 0], neck: [0.05, 0, 0] }); pose(k, 1.8, { r: BACK, y: 1.01, trunk: [-0.05, -0.12, 0, -0.06, -0.1, 0], neck: [-0.03, 0, 0], l: LO }); pose(k, 1.93, { r: ON, y: 0.975, trunk: [0.07, 0.03, 0, 0.06, 0.02, 0], neck: [0.06, 0, 0] })
      // the second hand is laid over the first; both elbows stay low (no arm is ever thrown out from the chest)
      const ON2 = [-0.02, -0.19, 0.245, 1, -0.5, -0.2, 1.4, 0.15, 0.1]
      pose(k, 2.2, { r: ON, l: [0.14, -0.3, 0.3, 0.9, -0.3, -0.6, 0.6, 0.15, 0], y: 1.0, neck: [0, 0, 0] }); pose(k, 2.5, { l: ON2, y: STANDY, trunk: [0, 0, 0, 0, 0, 0], neck: [0, 0, 0], rot: [0.12, 0, 0] })
      pose(k, 2.85, { trunk: [0.08, 0, 0, 0.06, 0, 0], neck: [0.2, 0, 0], y: STANDY - 0.01 }); pose(k, 3.25, { r: ON, l: ON2, trunk: [-0.02, 0, 0, -0.03, 0, 0], neck: [-0.03, 0, 0.09], y: STANDY }); pose(k, 3.8, { r: ON, l: ON2, trunk: [-0.02, 0, 0, -0.03, 0, 0], neck: [-0.03, 0, 0.1], y: STANDY })
      eyesAt(k, [0, 'watch'], [0.35, 'cam'])
      cam(k, 0.4, X1 + 0.8, 1.25, Z1 + 3.4, X1, 1.1, Z1); cam(k, 1.9, X1 + 0.5, 1.3, Z1 + 2.7, X1, 1.2, Z1); cam(k, 2.8, X1 + 0.3, 1.4, Z1 + 2.1, X1, 1.35, Z1); cam(k, 3.8, X1 + 0.2, 1.45, Z1 + 1.9, X1, 1.4, Z1)
      return 3.8
    },
    kiss (k, x0, z0) { // strolls over and blows the stand a kiss, one hand, then the other, completely serious
      const X1 = x0 + 0.1, Z1 = z0 + 0.7
      go(k, 0.15, x0, z0); go(k, 0.8, x0 + 0.08, z0 + 0.42); go(k, 1.25, X1, Z1)
      pose(k, 0.15, { rot: [out[3], 0.02, 0] }); turnRound(k, 0.8, 0.6, { pitch: 0.05 }); pose(k, 1.25, { rot: [0.05, 0.02, 0] })
      pose(k, 0.4, { both: [0.12, -0.5, 0.14, 0.6, 0, -1, 0.3, 0.15, 0], aux: [0.7, 1], y: 1.0 }); gait(k, { turn: true, from: 0.12, to: 1.25, T: 0.29, ov: 0.15, lift: 0.07, stand: 0.12 })
      const LIP = [-0.1, 0.08, 0.24, 0.8, -0.9, 0, 1.3, 0.35, 0], OUT = [0.3, -0.03, 0.44, 0.5, -1, -0.2, 1.5, -0.4, 0], END = [0.44, -0.04, 0.3, 0.5, -1, -0.3, 1.5, -0.35, 0], MID = [0.08, -0.3, 0.3, 0.8, -0.6, -0.4, -0.2, 0.2, 0]
      pose(k, 1.15, { r: MID, l: HANG, aux: [0.1, 1], y: STANDY }); pose(k, 1.5, { r: LIP }); pose(k, 1.68, { r: LIP, trunk: [0.03, 0.08, 0, 0.03, 0.08, 0], neck: [0.06, 0, 0] })
      pose(k, 1.98, { r: OUT, trunk: [0.08, -0.12, 0, 0.05, -0.12, 0], neck: [-0.06, 0, 0], y: STANDY - 0.02, l: MID }); pose(k, 2.25, { r: END, l: LIP, trunk: [0.03, 0, 0, 0.02, 0, 0] }); pose(k, 2.42, { l: LIP, trunk: [0.03, -0.08, 0, 0.03, -0.08, 0], neck: [0.06, 0, 0] })
      pose(k, 2.72, { l: OUT, trunk: [0.08, 0.12, 0, 0.05, 0.12, 0], neck: [-0.06, 0, 0] }); pose(k, 3.05, { l: END, r: END, trunk: [-0.03, 0, 0, -0.05, 0, 0], neck: [-0.04, 0, 0.06], y: STANDY }); pose(k, 3.8, { l: END, r: END, trunk: [-0.04, 0, 0, -0.06, 0, 0], neck: [-0.05, 0, 0.07], y: STANDY })
      grip(k, 1, 1.22, 1.5, 1.7, 1.88, 'head', 0.04, -0.05, 0.25); grip(k, 0, 1.97, 2.25, 2.44, 2.62, 'head', 0.04, -0.05, 0.25)
      eyesAt(k, [0, 'watch'], [0.45, 'cam'])
      cam(k, 0.4, X1 - 0.5, 1.2, Z1 + 3.4, X1, 1.1, Z1); cam(k, 1.5, X1 - 0.2, 1.4, Z1 + 2.6, X1, 1.25, Z1); cam(k, 2.7, X1, 1.35, Z1 + 2.8, X1, 1.25, Z1); cam(k, 3.8, X1, 1.4, Z1 + 2.7, X1, 1.3, Z1)
      return 3.8
    },
    sky (k, x0, z0) { // jogs, slows, kisses... no: just looks up and points at the sky with both long arms
      const X1 = x0 + 0.15, Z1 = z0 + 0.9
      go(k, 0.1, x0, z0); go(k, 0.7, x0 + 0.12, z0 + 0.48); go(k, 1.25, X1, Z1)
      pose(k, 0.1, { rot: [out[3], 0.02, 0] }); turnRound(k, 0.7, 0.8); pose(k, 1.25, { rot: [0.25, 0.02, 0] })
      pose(k, 0.3, { both: RUN, aux: [0.8, 1], y: 0.98 }); gait(k, { turn: true, from: 0.08, to: 1.25, T: 0.27, lift: 0.1, kick: 0.6, stand: 0.14 })
      pose(k, 1.25, { both: [0.12, -0.42, 0.2, 0.8, -0.1, -0.8, 0, 0.1, 0], aux: [0, 1], y: 0.955, trunk: [0.12, 0, 0, 0.08, 0, 0] })
      const P1 = [0.34, 0.44, 0.1, 1, -0.1, 0.1, -0.4, 0, 0.1], P2 = [0.36, 0.47, 0.08, 1, -0.1, 0.1, -0.4, 0, 0.1]
      pose(k, 1.6, { both: [0.38, 0.12, 0.34, 1, -0.4, -0.1, -0.2, 0.05, 0.05], y: 1.0 })
      pose(k, 1.95, { both: P2, y: STANDY + 0.012, trunk: [-0.12, 0, 0, -0.1, 0, 0], neck: [-0.5, 0, 0] }); pose(k, 2.7, { both: P1, trunk: [-0.12, 0, 0, -0.1, 0, 0], neck: [-0.5, 0, 0] })
      // then the eyes come down to the camera, the arms stay
      pose(k, 3.1, { both: P1, trunk: [-0.04, 0, 0, -0.05, 0, 0], neck: [0, 0, 0], y: STANDY }); pose(k, 3.8, { both: P2 })
      pose(k, 1.6, { aux: [0, 0.6] }); pose(k, 2.6, { aux: [0, 0.3] }); pose(k, 3.05, { aux: [0, 1] })
      eyesAt(k, [0, 'watch'], [0.35, 'cam'])
      cam(k, 0.4, X1 + 0.8, 0.9, Z1 + 3.5, X1, 1.15, Z1); cam(k, 2.2, X1 + 0.45, 0.8, Z1 + 3.1, X1, 1.32, Z1); cam(k, 3.8, X1 + 0.25, 1.05, Z1 + 2.7, X1, 1.4, Z1)
      return 3.8
    },
    hush (k, x0, z0) { // hand to the ear: nothing. Finger to the lips: thank you.
      const X1 = x0 + 0.05, Z1 = z0 + 0.75
      go(k, 0.15, x0, z0); go(k, 0.85, x0 + 0.05, z0 + 0.45); go(k, 1.25, X1, Z1)
      pose(k, 0.12, { rot: [out[3], 0.02, 0] }); turnRound(k, 0.8, 0.7, { pitch: 0.05 }); pose(k, 1.25, { rot: [-0.25, 0.06, 0.04] })
      pose(k, 0.4, { both: [0.12, -0.5, 0.14, 0.6, 0, -1, 0.3, 0.15, 0], aux: [0.7, 1], y: 0.995 }); gait(k, { turn: true, from: 0.1, to: 1.25, T: 0.29, ov: 0.14, lift: 0.07, stand: 0.15 })
      // ear: leans that side towards the stand
      pose(k, 1.15, { aux: [0.1, 1], l: HANG, r: [0.2, -0.4, 0.2, 0.8, -0.1, -0.7, 0.3, 0.2, 0] })
      const E = [0.17, 0.1, 0.12, 1, -0.4, -0.1, -0.5, 0.35, 0.2]
      pose(k, 1.55, { r: E, l: [0.16, -0.52, -0.02, 0.8, 0, -0.8, 0.3, 0.12, 0], trunk: [0.1, 0.12, 0.08, 0.08, 0.1, 0.08], neck: [0, 0.5, 0.14], y: 0.97 }); pose(k, 2.2, { r: E, trunk: [0.12, 0.14, 0.09, 0.09, 0.12, 0.09], neck: [0, 0.5, 0.18], y: 0.965, rot: [-0.25, 0.06, 0.05] }); pose(k, 2.42, { r: [0.12, -0.1, 0.33, 0.7, -0.8, 0, -0.1, 0.2, 0.1] })
      grip(k, 1, 1.25, 1.55, 2.15, 2.4, 'head', 0.215, 0.1, 0.06)
      const S1 = [-0.12, 0.08, 0.22, 0.3, -1, 0.1, 0.1, 0.05, 0.12]
      pose(k, 2.72, { r: S1, l: HANG, trunk: [0.02, 0, 0, 0.02, 0, 0], neck: [0, 0, 0], rot: [0.05, 0.02, 0], y: STANDY }); pose(k, 3.8, { r: S1, neck: [0.02, 0, 0.05] })
      grip(k, 1, 2.42, 2.72, 9, 10, 'head', 0.03, -0.045, 0.235)
      pose(k, 1.5, { aux: [0, 0.4] }); pose(k, 2.2, { aux: [0, 0.4] }); pose(k, 2.6, { aux: [0, 1] })
      eyesAt(k, [0, 'watch'], [0.4, 'cam'])
      cam(k, 0.4, X1 + 0.7, 1.3, Z1 + 3.5, X1, 1.05, Z1); cam(k, 1.8, X1 + 0.3, 1.4, Z1 + 2.7, X1, 1.2, Z1); cam(k, 2.6, X1 + 0.1, 1.52, Z1 + 1.8, X1, 1.46, Z1); cam(k, 3.8, X1 + 0.05, 1.54, Z1 + 1.6, X1, 1.5, Z1)
      return 3.8
    },
    /* medium */
    plane (k, x0, z0) { // aeroplane: banks one way, then the other, comes in to land
      const X = (s) => x0 + s, Z1 = z0 + 1.9
      go(k, 0.08, x0, z0); go(k, 0.55, X(0.45), z0 + 0.25); go(k, 1.0, X(0.75), z0 + 0.95); go(k, 1.45, X(0.35), z0 + 1.5); go(k, 1.95, X(-0.15), z0 + 1.82); go(k, 2.35, X(-0.2), Z1)
      pose(k, 0.05, { rot: [out[3], 0.05, 0] })
      const W1 = [0.57, 0.09, -0.02, 0.1, 0.2, -1, -1.2, 0, 0]
      pose(k, 0.4, { rot: [1.7, 0.18, 0.16], trunk: [0.12, 0, 0, 0.06, 0, 0.04], both: [0.45, -0.18, 0.05, 0.3, 0, -1, -0.8, 0, 0], legs: STAND }); pose(k, 0.62, { both: W1 })
      pose(k, 0.85, { rot: [0.65, 0.22, 0.34], trunk: [0.1, 0, 0.12, 0.02, 0, 0.12], neck: [-0.05, 0, -0.3] }); pose(k, 1.4, { rot: [-0.55, 0.22, -0.34], trunk: [0.1, 0, -0.12, 0.02, 0, -0.12], neck: [-0.05, 0, 0.3] }); pose(k, 1.95, { rot: [-0.2, 0.08, -0.12], trunk: [0.06, 0, -0.05, 0, 0, -0.05], neck: [0, 0, 0.1] })
      gait(k, { turn: true, from: 0.06, to: 2.35, T: 0.23, ov: -0.12, lift: 0.17, kick: 0.9, half: 0.08, stand: 0.15, heel: 0.12, bob: [0.955, 1.005] })
      pose(k, 0.4, { aux: [0.12, 1] }); pose(k, 2.35, { aux: [0, 1], y: 0.93, rot: [0.05, 0.1, 0.05], both: W1, trunk: [0.05, 0, 0.03, 0, 0, 0.03], neck: [0, 0, 0] })
      // parked: arms still out, a last wobble of the wings
      pose(k, 2.7, { y: STANDY, rot: [0.1, 0, 0.09], trunk: [-0.03, 0, 0.09, -0.05, 0, 0.09], neck: [0, 0, -0.1] }); pose(k, 3.05, { rot: [0.1, 0, -0.08], trunk: [-0.03, 0, -0.08, -0.05, 0, -0.08], neck: [0, 0, 0.1] }); pose(k, 3.4, { rot: [0.1, 0, 0.02], trunk: [-0.04, 0, 0.02, -0.06, 0, 0.02], neck: [0, 0, 0], both: W1 }); pose(k, 3.8, { both: W1, y: STANDY })
      eyesAt(k, [0, 'watch'], [0.3, 'ahead'], [1.5, 'cam'])
      const xe = X(-0.2); cam(k, 0.4, X(0.3), 1.35, z0 + 5.4, X(0.4), 1.2, z0 + 0.4); cam(k, 1.2, X(0.25), 1.3, z0 + 5.4, X(0.45), 1.2, z0 + 1); cam(k, 2.4, xe + 0.2, 1.35, Z1 + 3.3, xe, 1.25, Z1); cam(k, 3.8, xe + 0.1, 1.45, Z1 + 2.75, xe, 1.32, Z1)
      return 3.8
    },
    statue (k, x0, z0) { // walks out, stops, opens his arms and lets them look at him
      const X1 = x0 + 0.1, Z1 = z0 + 1.0
      go(k, 0.2, x0, z0); go(k, 0.9, x0 + 0.12, z0 + 0.5); go(k, 1.45, X1, Z1)
      pose(k, 0.15, { rot: [out[3], 0, 0] }); turnRound(k, 0.85, 0.8, { pitch: 0.02 }); pose(k, 1.45, { rot: [0.15, -0.02, 0] })
      pose(k, 0.5, { both: HANG, aux: [0.75, 1], y: 1.0 }); gait(k, { turn: true, from: 0.15, to: 1.45, T: 0.32, ov: 0.15, lift: 0.075, stand: 0.17, open: 0.2 })
      const lo = [0.3, -0.45, 0.08, 0.6, 0, -1, 0.9, 0, 0], A = [0.56, 0.02, 0.1, 0.1, -1, -0.5, 1.7, -0.15, 0], B = [0.55, 0.12, 0.08, 0.1, -1, -0.5, 1.7, -0.2, 0]
      pose(k, 1.4, { both: lo, aux: [0.1, 1], y: STANDY }); pose(k, 2.15, { both: A, trunk: [-0.07, 0, 0, -0.1, 0, 0], neck: [-0.16, 0, 0], rot: [0.15, -0.04, 0] })
      // drinks it in: one side, the other, then you
      pose(k, 2.25, { neck: [-0.16, 0.3, 0] }); pose(k, 2.75, { neck: [-0.16, -0.35, 0], rot: [0.05, -0.04, 0] }); pose(k, 3.15, { neck: [-0.12, 0, 0], both: B, trunk: [-0.08, 0, 0, -0.12, 0, 0] }); pose(k, 3.8, { both: B, neck: [-0.12, 0, 0] })
      eyesAt(k, [0, 'watch'], [0.6, 'cam'])
      cam(k, 0.4, X1 - 0.7, 0.75, Z1 + 3.9, X1, 1.1, Z1); cam(k, 2.0, X1 - 0.3, 0.8, Z1 + 3.4, X1, 1.15, Z1); cam(k, 3.8, X1 - 0.1, 1.05, Z1 + 2.9, X1, 1.22, Z1)
      return 3.8
    },
    robot (k, x0, z0) { // two metres of machinery: snaps from pose to pose, nothing else moves
      const X1 = x0 + 0.1, Z1 = z0 + 0.8
      go(k, 0.12, x0, z0); go(k, 0.7, x0 + 0.1, z0 + 0.45); go(k, 1.1, X1, Z1)
      pose(k, 0.1, { rot: [out[3], 0.02, 0] }); turnRound(k, 0.7, 0.7); pose(k, 1.1, { rot: [0.1, 0, 0] })
      pose(k, 0.35, { both: RUN, aux: [0.7, 1], y: 0.98 }); gait(k, { turn: true, from: 0.1, to: 1.1, T: 0.25, lift: 0.08, stand: 0.13, open: 0.05 })
      const DN = [0.16, -0.31, 0.29, 1, 0.1, -0.5, -0.2, 0, 0], UPP = [0.32, 0.27, 0.05, 1, -0.2, 0, 0.7, 0, 0], HG = [0.33, -0.31, 0.0, 1, 0.4, 0, 0.0, 0, 0], FW = [0.05, -0.3, 0.29, 0.2, -0.4, -1, 0.0, 0, 0]
      const FL = [0, 0, 0, 0, 0, 0], beat = [[1.1, FW, FW, 0.1, 0, FL], [1.42, UPP, HG, 0.1, 0.35, [0, 0, 0.1, 0, 0, 0.06]], [1.74, HG, UPP, 0.1, -0.35, [0, 0, -0.1, 0, 0, -0.06]], [2.06, DN, DN, 0.35, 0.5, [0.35, 0.1, 0, 0.1, 0.05, 0]], [2.36, HG, HG, -0.2, -0.5, FL], [2.68, UPP, HG, 0.1, 0.4, [0, 0, 0.1, 0, 0, 0.06]], [2.98, UPP, HG, 0.05, 0, [0, 0, 0.1, 0, 0, 0.06]]]
      beat.forEach(([t, l, r, yaw, hd, tr], j) => {
        const e = (beat[j + 1] ? beat[j + 1][0] : 4) - 0.17 // holds still, then moves on in 0.17 s and stops dead, with a rattle
        for (const u of [t, e]) pose(k, u, { l, r, rot: [yaw, 0, 0], trunk: tr, neck: [0, hd, 0], y: STANDY - (j % 2 ? 0.05 : 0.01), aux: [0, 0.25] })
        pose(k, t + 0.05, { neck: [0, hd * 0.93, 0] })
      })
      pose(k, 2.95, { aux: [0, 0.25] }); pose(k, 3.1, { aux: [0, 1] })
      // the forearm that hangs keeps ticking like a pendulum
      const TK = (s) => [0.33 - 0.06 * Math.abs(s), -0.31, s * 0.16, 1, 0.4, 0, 0, 0, 0]; k.keys.r = k.keys.r.filter((e) => e[0] < 3); for (let j = 0; j < 5; j++) k.keys.r.push([3.16 + j * 0.2, TK(j % 2 ? 1 : -1)])
      eyesAt(k, [0, 'watch'], [0.35, 'cam'])
      cam(k, 0.4, X1 + 0.6, 1.2, Z1 + 3.7, X1, 1.05, Z1); cam(k, 2.4, X1 + 0.25, 1.25, Z1 + 3.1, X1, 1.15, Z1); cam(k, 3.8, X1 + 0.15, 1.4, Z1 + 2.5, X1, 1.32, Z1)
      return 3.8
    },
    dance (k, x0, z0) { // Christmas party: knees up, elbows out, all limbs, no expression
      const X1 = x0 + 0.1, Z1 = z0 + 0.8
      go(k, 0.12, x0, z0); go(k, 0.65, x0 + 0.1, z0 + 0.45); go(k, 1.0, X1, Z1)
      pose(k, 0.1, { rot: [out[3], 0.02, 0] }); turnRound(k, 0.65, 0.7); pose(k, 1.0, { rot: [0, 0, 0] })
      pose(k, 0.35, { both: RUN, aux: [0.7, 1], y: 0.98 }); gait(k, { turn: true, from: 0.1, to: 1.0, T: 0.225, lift: 0.09, stand: 0.15, open: 0.2 })
      const B = 0.36, UPA = [0.3, 0.3, 0.1, 1, -0.3, 0, 0.6, 0.5, 0], DNA = [0.36, -0.28, 0.08, 1, 0.5, 0, -0.4, 0.4, 0]
      pose(k, 1.0, { both: [0.3, -0.2, 0.2, 1, 0, -0.3, 0, 0.3, 0], y: 0.93, aux: [0, 0.8] })
      for (let j = 0; j < 5; j++) { // hop on one leg, the other knee comes up and out, arms opposite
        const u = 1.12 + j * B, s = j % 2 ? -1 : 1, i = s > 0 ? 1 : 0 // weight on the left when s > 0
        const stX = X1 + s * 0.05; go(k, u + B * 0.5, stX, Z1)
        k.keys.y.push([u, [0.915]], [u + B * 0.5, [1.0]])
        pose(k, u + B * 0.5, { rot: [s * 0.12, -0.02, -s * 0.1], trunk: [0.02, -s * 0.05, s * 0.12, 0.02, 0, s * 0.12], neck: [0, 0, -s * 0.16], l: s > 0 ? UPA : DNA, r: s > 0 ? DNA : UPA })
        const c = i ? 'rl' : 'll', side = i ? -1 : 1
        k.keys[c].push([u + 0.02, [-0.3, 0.2, 0.3, 0.6, 0.2]], [u + B * 0.5, [-1.25, 0.45, 0.4, 1.7, 0.5]], [u + B * 0.95, [-0.35, 0.2, 0.3, 0.6, 0]])
        free(k, i, u + 0.01, u + B - 0.02, X1 + side * 0.15, Z1 + 0.05, side * 0.3, { push: 0.7, blend: 0.12 })
      }
      // ta-daa: one heel out, both hands up, fingers wide
      const u = 1.12 + 5 * B
      go(k, u + 0.25, X1 + 0.07, Z1); go(k, 3.8, X1 + 0.07, Z1)
      put(k, 1, u + 0.03, u + 0.24, X1 - 0.6, Z1 + 0.2, -0.45, { lift: 0.08, heel: -0.5, kick: 0 })
      const F = { l: [0.33, 0.33, 0.1, 1, -0.4, 0, 1.0, -0.2, 0], r: [0.38, 0.28, 0.12, 1, -0.4, 0, 1.0, -0.2, 0], rot: [-0.08, 0, 0.1], trunk: [0, 0, 0.12, -0.04, 0, 0.12], neck: [0, 0, -0.12] }
      pose(k, u + 0.08, { y: 0.89 }); pose(k, u + 0.3, { ...F, y: 0.95 }); pose(k, 3.8, { ...F, y: 0.95 }); k.wave = u + 0.35
      eyesAt(k, [0, 'watch'], [0.35, 'cam'])
      cam(k, 0.4, X1 + 0.5, 1.1, Z1 + 3.8, X1, 1.05, Z1); cam(k, 2.8, X1, 1.15, Z1 + 3.5, X1, 1.1, Z1); cam(k, 3.8, X1, 1.25, Z1 + 3.0, X1 + 0.02, 1.2, Z1)
      return 3.8
    },
    /* big ones */
    slide (k, x0, z0) { // sprint, then down on both knees, arms wide, leaning back
      const X1 = x0 + 0.65, Z1 = z0 + 3.0, d = 0.95
      go(k, 0.06, x0, z0); go(k, 0.42, x0 + 0.3, z0 + 0.35); go(k, d, x0 + 0.55, z0 + 1.65, [0.35, 3.6]); go(k, 1.75, X1, Z1 - 0.12); go(k, 2.2, X1, Z1)
      pose(k, 0.05, { rot: [out[3], 0.05, 0] }); pose(k, 0.4, { rot: [1.1, 0.18, 0.1], trunk: [0.1, 0, 0, 0.05, 0, 0], both: RUN, aux: [1, 1], legs: STAND }); pose(k, 0.72, { rot: [0.2, 0.2, 0], neck: [0, 0, 0], aux: [0.8, 1] })
      gait(k, { turn: true, from: 0.04, to: 1.18, T: 0.19, ov: -0.15, lift: 0.17, kick: 1, half: 0.08, heel: 0.15, bob: [0.94, 0.985] })
      for (const l of k.spots) { while (last(l).a > d - 0.06) l.pop(); last(l).b = Math.min(last(l).b, d - (l === k.spots[0] ? 0.02 : 0.06)) } // both feet leave the grass for the slide
      k.keys.y = k.keys.y.filter((e) => e[0] < d - 0.04)
      const KN = 0.612 // pelvis height with the thighs upright
      pose(k, d, { y: 0.86, rot: [0.15, 0.02, 0], aux: [0, 1], both: [0.3, -0.25, 0.15, 0.8, 0, -0.6, 0.6, 0.1, 0] })
      const leg = (pit, s = 0.12) => [-pit, s, 0, 1.6, 0.95]
      pose(k, d + 0.02, { legs: [-0.35, 0.08, 0, 1.0, 0.6] }); pose(k, d + 0.2, { legs: leg(-0.2, 0.16), y: 0.6 }); pose(k, d + 0.21, { rot: [0.15, -0.2, 0] })
      const WD = [0.52, 0.2, 0, 0.2, -0.8, -0.5, 1.6, -0.1, 0]
      pose(k, d + 0.42, { both: WD, rot: [0.15, -0.3, 0], legs: leg(-0.3, 0.17), y: 0.595, trunk: [-0.2, 0, 0, -0.14, 0, 0], neck: [-0.05, 0, 0] })
      pose(k, 1.9, { both: WD, rot: [0.15, -0.26, 0], legs: leg(-0.26, 0.17), y: 0.6, trunk: [-0.2, 0, 0, -0.14, 0, 0] })
      // stopped: rocks forward and throws both arms up
      pose(k, 2.25, { rot: [0.12, 0.05, 0], legs: leg(0.05, 0.17), y: KN, trunk: [0.1, 0, 0, 0.08, 0, 0], both: [0.24, -0.24, 0.24, 0.8, -0.3, -0.8, 0.5, FIST, 0], neck: [0.1, 0, 0] })
      const UPV = [0.36, 0.42, 0.06, 1, -0.2, 0, 0.8, 0.35, 0]
      pose(k, 2.6, { rot: [0.12, -0.12, 0], legs: leg(-0.12, 0.17), y: 0.608, trunk: [-0.12, 0, 0, -0.1, 0, 0], both: UPV, neck: [-0.12, 0, 0] }); pose(k, 2.85, { both: [0.36, 0.36, 0.1, 1, -0.2, 0, 0.8, 0.4, 0] }); pose(k, 3.05, { both: UPV }); pose(k, 3.8, { both: UPV, rot: [0.12, -0.1, 0], legs: leg(-0.1, 0.17), y: 0.609 })
      eyesAt(k, [0, 'watch'], [0.3, 'ahead'], [1.1, 'cam'])
      cam(k, 0.4, X1 + 0.3, 0.9, Z1 + 2.7, x0 + 0.4, 1.1, z0 + 0.8); cam(k, 1.2, X1 + 0.3, 0.75, Z1 + 2.8, X1, 0.95, Z1 - 0.6); cam(k, 2.3, X1 + 0.2, 0.7, Z1 + 2.6, X1, 0.98, Z1); cam(k, 3.8, X1 + 0.1, 0.9, Z1 + 2.2, X1, 1.08, Z1)
      return 3.8
    },
    leap (k, x0, z0) { // sprint, up with a full turn, and down on both feet like a gate slamming
      const X1 = x0 + 0.5, Z1 = z0 + 2.35, u = 1.12, d = 1.78, y0 = 0.99, y1 = 0.93
      go(k, 0.06, x0, z0); go(k, 0.42, x0 + 0.28, z0 + 0.3); go(k, 0.95, x0 + 0.45, z0 + 1.35); go(k, u, x0 + 0.47, z0 + 1.65, [0.04, 1.1]); go(k, d, X1, Z1 - 0.04, [0.04, 0.9]); go(k, d + 0.22, X1, Z1)
      pose(k, 0.05, { rot: [out[3], 0.05, 0] }); pose(k, 0.4, { rot: [1.1, 0.16, 0.08], trunk: [0.1, 0, 0, 0.05, 0, 0], both: RUN, aux: [1, 1], legs: STAND }); pose(k, 0.72, { rot: [0.35, 0.16, 0], aux: [0.8, 1] })
      gait(k, { turn: true, from: 0.04, to: 1.0, T: 0.192, ov: -0.1, lift: 0.16, kick: 0.9, half: 0.08, heel: 0.12, stand: 0.12, bob: [0.95, 0.99], at: 0.97 })
      k.keys.y = k.keys.y.filter((e) => e[0] < 0.82); pose(k, 0.87, { y: 0.9 }); pose(k, 0.99, { y: 0.8 }); air(k, u, d, y0, y1) // gathers, then free fall
      // turns to his left once round: 2π
      k.keys.rot.push([0.99, [0.1, 0.22, 0], [-0.6, 0, 0]], [u, [0.55, 0.05, 0], [8, -1, 0]], [d - 0.12, [5.9, -0.02, 0], [6.5, 0, 0]], [d + 0.05, [2 * PI + 0.02, 0.1, 0]], [2.3, [2 * PI, 0, 0]])
      pose(k, 0.97, { both: [0.24, -0.42, -0.16, 0.6, 0.1, -0.9, 0.2, 0.2, 0], aux: [0, 0.2], trunk: [0.2, -0.2, 0, 0.12, -0.15, 0] })
      pose(k, u + 0.06, { both: [0.24, 0.1, 0.34, 0.9, -0.5, 0, 0.2, 0.3, 0], trunk: [-0.02, 0.18, 0, -0.03, 0.12, 0] }); pose(k, 1.45, { both: [0.24, 0.2, 0.26, 1, -0.4, 0, 0.3, 0.3, 0], trunk: [0, 0.05, 0, 0, 0.05, 0], neck: [0, 0.4, 0] })
      pose(k, d - 0.1, { both: [0.42, 0.18, 0.12, 0.9, -0.2, -0.4, 0.5, 0.2, 0], neck: [0, 0.2, 0], trunk: [0.02, 0, 0, 0.02, 0, 0] })
      pose(k, u + 0.1, { legs: [-0.15, 0.06, 0, 0.5, 0.7] }); pose(k, 1.45, { ll: [-0.35, 0.1, 0.1, 0.85, 0.7], rl: [0.1, 0.12, 0.1, 0.75, 0.7] }); pose(k, d - 0.06, { legs: [-0.08, 0.3, 0.15, 0.15, 0.25] })
      for (const i of [0, 1]) { const sd = i ? -1 : 1; free(k, i, u - 0.005 + i * 0.01, d, X1 + sd * 0.36, Z1 + 0.04, 2 * PI + sd * 0.36, { push: 0.95, blend: 0.14, heel: 0.12 }); last(k.spots[i]).yaw = 2 * PI + sd * 0.36; const f = last(k.spots[i]); k.spots[i].push({ ...f, a: d + 0.09, heel: 0, free: false, lift: 0, kick: 0, b0: 0 }); f.b = d + 0.02 }
      // the slam: arms rip down and out, chest open, knees give and lock
      const DOWN = [0.41, -0.43, -0.12, 0.7, 0.3, -0.8, 0.9, -0.35, 0]
      pose(k, d + 0.12, { both: DOWN, y: 0.79, trunk: [0.2, 0, 0, 0.14, 0, 0], neck: [0.1, 0, 0] }); pose(k, d + 0.42, { both: DOWN, y: 0.965, trunk: [-0.08, 0, 0, -0.14, 0, 0], neck: [-0.14, 0, 0] }); pose(k, 2.7, { y: 0.955, both: [0.42, -0.41, -0.14, 0.7, 0.3, -0.8, 0.9, -0.35, 0], trunk: [-0.08, 0, 0, -0.16, 0, 0], neck: [-0.16, 0, 0] }); pose(k, 3.8, { y: 0.955, both: DOWN, trunk: [-0.07, 0, 0, -0.14, 0, 0], neck: [-0.13, 0, 0] })
      pose(k, 1.9, { aux: [0, 1] })
      eyesAt(k, [0, 'watch'], [0.3, 'ahead'], [1.7, 'cam'])
      cam(k, 0.4, X1 + 0.35, 0.9, Z1 + 3.6, x0 + 0.35, 1.05, z0 + 0.8); cam(k, 1.1, X1 + 0.35, 0.75, Z1 + 3.7, X1, 1.15, Z1 - 0.6); cam(k, 2.1, X1 + 0.2, 0.75, Z1 + 3.4, X1, 1.1, Z1); cam(k, 3.8, X1 + 0.05, 1.0, Z1 + 2.7, X1, 1.18, Z1)
      return 3.8
    },
    cartwheel (k, x0, z0) { // two metres of cartwheel, and a bow to finish
      // sideways to his left; everything is placed around xm, the middle of the handstand
      const Z1 = z0 + 1.3, xm = x0 + 0.8, xa = xm - 1.12, X1 = xm + 1.02, a0 = 0.95, T = 1.0, at = (p) => a0 + T * p
      const UPV = [0.36, 0.5, 0.04, 1, -0.1, 0, 0.4, 0, 0], OPEN = [0, 0.66, 0.25, 0.05, 0.5]
      go(k, 0.08, x0, z0); go(k, 0.45, mix(x0, xa, 0.55), z0 + 0.45); go(k, a0 - 0.08, xa, Z1); go(k, at(0.18), xm - 0.92, Z1); go(k, at(0.36), xm - 0.56, Z1); go(k, at(0.5), xm, Z1); go(k, at(0.64), xm + 0.56, Z1); go(k, at(0.82), xm + 0.9, Z1); go(k, at(1.1), X1, Z1)
      pose(k, 0.06, { rot: [out[3], 0.05, 0] }); pose(k, 0.45, { rot: [1.2, 0.12, 0], trunk: [0.06, 0, 0, 0.04, 0, 0], both: RUN, aux: [0.7, 1], legs: STAND, neck: [0, 0, 0] })
      pose(k, a0 - 0.12, { rot: [0, 0, 0.07], both: UPV, aux: [0, 1], y: 0.92, trunk: [-0.02, 0, 0.05, -0.03, 0, 0.05], neck: [0, 0, 0] })
      gait(k, { turn: true, from: 0.06, to: a0 - 0.1, T: 0.2, lift: 0.1, half: 0.1, stand: 0.13, open: 0.2, bob: [0.955, 0.97], at: a0 - 0.14 })
      // roll: slow, fast through the handstand, slow (negative = over his left side)
      k.keys.rot.push([at(0.14), [0, 0, -0.35]], [at(0.36), [0, 0, -1.95], [0, 0, -7.8]], [at(0.5), [0, 0, -PI], [0, 0, -8]], [at(0.64), [0, 0, -4.33], [0, 0, -7.8]], [at(0.86), [0, 0, -5.85]], [at(1.04), [0, 0, -2 * PI]])
      k.keys.y.push([at(0.18), [0.9]], [at(0.36), [0.86]], [at(0.5), [1.06]], [at(0.64), [0.88]], [at(0.84), [0.9]], [at(1.02), [0.93]])
      pose(k, at(0.2), { trunk: [0, 0, -0.12, 0, 0, -0.12] }); pose(k, at(0.36), { trunk: [0, 0, -0.28, 0, 0, -0.26] }); pose(k, at(0.5), { trunk: [0, 0, 0, 0, 0, 0] }); pose(k, at(0.64), { trunk: [0, 0, 0.26, 0, 0, 0.24] }); pose(k, at(0.9), { trunk: [0, 0, 0.05, 0, 0, 0.05] })
      const FLAT = UPV.slice(); FLAT[7] = -1.35 // palms flat on the grass
      for (const p of [0.3, 0.5, 0.72]) pose(k, at(p), { neck: [-0.3, 0, 0], aux: [0, 0] })
      k.keys.l.push([at(0.24), UPV], [at(0.37), FLAT], [at(0.55), FLAT], [at(0.7), UPV]); k.keys.r.push([at(0.32), UPV], [at(0.46), FLAT], [at(0.64), FLAT], [at(0.78), UPV])
      pose(k, at(0.4), { legs: OPEN }); pose(k, at(0.62), { legs: OPEN })
      grip(k, 0, at(0.24), at(0.37), at(0.55), at(0.68), 'world', xm - 0.34, 0.075, Z1 + 0.05); grip(k, 1, at(0.33), at(0.46), at(0.64), at(0.76), 'world', xm + 0.34, 0.075, Z1 + 0.05)
      // a long step onto the left, the right leg swings up first, and lands first
      put(k, 0, a0 - 0.1, at(0.13), xm - 0.68, Z1 + 0.04, 0.5, { lift: 0.09, kick: 0.2 })
      k.keys.rl.push([at(0.14), [0, 0.35, 0.2, 0.1, 0.4]]); k.keys.ll.push([at(0.3), [0, 0.1, 0.2, 0.25, 0.5]])
      free(k, 1, at(0.1), at(0.84), X1 - 0.24, Z1 + 0.06, -0.3, { push: 0.8, blend: 0.16 }); free(k, 0, at(0.33), at(1.02), X1 + 0.2, Z1 + 0.06, 0.3, { push: 0.9, blend: 0.16 })
      // stuck it: arms up, chest out, then a small bow
      const E = a0 + T, R0 = -2 * PI
      pose(k, E + 0.06, { both: UPV, legs: STAND, aux: [0, 0.8], neck: [0, 0, 0] }); pose(k, E + 0.4, { both: UPV, y: 0.995, trunk: [-0.08, 0, 0, -0.1, 0, 0], rot: [0, 0, R0] }); pose(k, E + 0.75, { both: UPV, y: 0.995, trunk: [-0.08, 0, 0, -0.1, 0, 0], rot: [0, 0, R0] })
      const BL = [0.4, -0.22, -0.16, 0.3, 0, -1, 1.2, 0, 0], BR = [-0.04, -0.2, 0.225, 1, -0.4, -0.3, 1.4, 0.15, 0.1], bow = { l: BL, r: BR, trunk: [0.32, 0, 0, 0.26, 0, 0], rot: [0, 0.42, R0], y: 0.985, neck: [-0.4, 0, 0] }
      pose(k, E + 1.2, { ...bow, aux: [0, 1] }); pose(k, 3.8, bow)
      eyesAt(k, [0, 'watch'], [0.35, 'cam'])
      cam(k, 0.4, xm - 0.3, 1.15, Z1 + 4.2, xm - 0.75, 1.15, Z1 - 0.3); cam(k, 1.45, xm, 1.0, Z1 + 4.1, xm, 1.15, Z1); cam(k, 2.2, X1 - 0.15, 1.1, Z1 + 3.4, X1, 1.22, Z1); cam(k, 3.8, X1 - 0.05, 1.2, Z1 + 2.3, X1, 1.22, Z1)
      return 3.8
    },
  }

  /* ---------- misses ---------- */
  // he starts facing the goal; the camera is in front of him as he turns away
  function trudge (k, x0, z0, yaw, dx, dz, t1, o = {}) {
    go(k, 0.18, x0, z0); go(k, t1 * 0.62, x0 + dx * 0.5, z0 + dz * 0.5); go(k, t1, x0 + dx, z0 + dz)
    pose(k, 0.15, { rot: [out[3], 0.04, 0] }); pose(k, t1 * 0.68, { rot: [mix(PI, yaw, 0.7), 0.05, 0], legs: STAND }); pose(k, t1, { rot: [yaw, 0.04, 0] })
    pose(k, 0.4, { aux: [0.5, 1] }); gait(k, { turn: true, from: 0.14, to: t1, T: o.T || 0.31, ov: 0.15, lift: 0.055, kick: 0.3, stand: 0.13 }); pose(k, t1, { aux: [0.05, 1] })
  }
  const WOE = {
    head (k, x0, z0) { // both hands on top of the head, can't believe it
      trudge(k, x0, z0, 0.35, 0.05, 0.35, 1.15)
      const HD = [0.2, 0.3, 0.05, 1, 0.1, 0.25, 1.45, 0.75, 0]
      pose(k, 0.2, { both: [0.3, -0.3, 0.2, 0.8, 0, -0.6, 0, 0.1, 0], y: 0.96 }); pose(k, 0.75, { both: HD, trunk: [-0.05, 0, 0, -0.06, 0, 0], y: STANDY - 0.02 })
      for (const i of [0, 1]) grip(k, i, 0.38, 0.78, 9, 10, 'head', 0.19, 0.345, -0.02)
      pose(k, 1.35, { both: HD, trunk: [0.02, 0, 0, 0.02, 0, 0], neck: [0, 0, 0] }); pose(k, 1.9, { both: HD, trunk: [0.17, 0, 0, 0.14, 0, 0], neck: [0.12, 0, 0], y: 0.97 }); pose(k, 2.6, { trunk: [0.19, 0, 0, 0.15, 0, 0], neck: [0.12, 0.05, 0.06], y: 0.968 })
      eyesAt(k, [0, 'watch'], [1.1, 'cam'], [1.7, 'down'], [2.15, 'cam'])
      const X1 = x0 + 0.05, Z1 = z0 + 0.35; cam(k, 0.6, X1 + 0.6, 1.5, Z1 + 3.1, X1, 1.2, Z1); cam(k, 1.7, X1 + 0.4, 1.5, Z1 + 2.4, X1, 1.32, Z1); cam(k, 2.6, X1 + 0.35, 1.48, Z1 + 2.05, X1, 1.4, Z1)
    },
    haunches (k, x0, z0) { // folds up like a deck chair
      trudge(k, x0, z0, 0.5, 0.05, 0.25, 0.95, { T: 0.3 })
      pose(k, 0.4, { both: [0.14, -0.5, 0.12, 0.6, 0, -1, 0.3, 0.1, 0], y: 0.98 }); const X1 = x0 + 0.05, Z1 = z0 + 0.25
      pose(k, 0.95, { y: 0.97, trunk: [0.12, 0, 0, 0.1, 0, 0], neck: [0.2, 0, 0], legs: STAND })
      const c = Math.cos(0.5), s = Math.sin(0.5), off = (o, f) => [X1 + c * o + s * f, Z1 - s * o + c * f], [px, pz] = off(0, -0.24)
      for (const j of [0, 1]) { const l = last(k.spots[j]), [fx, fz] = off(j ? -0.17 : 0.17, 0.06); l.x = fx; l.z = fz; l.b = 1.25; k.spots[j].push({ ...l, a: 1.6, b: 99, heel: 0.42, lift: 0, kick: 0, push: 0, b0: 0 }) }
      go(k, 1.05, X1, Z1); go(k, 1.62, px, pz); go(k, 2.6, px, pz)
      const SQ = [0, 0.1, 0.24, 1.5, 0]
      pose(k, 1.65, { y: 0.43, rot: [0.5, 0.16, 0], trunk: [0.32, 0, 0, 0.26, 0, 0], neck: [0.25, 0, 0], legs: SQ, both: [0.03, -0.12, 0.44, 0.8, -0.7, 0, -1.4, 1.15, 0] }); pose(k, 2.6, { y: 0.42, rot: [0.5, 0.17, 0], trunk: [0.36, 0, 0, 0.3, 0, 0], neck: [0.3, 0.06, 0.04] })
      // the forearms rest on the knees, hands dangling
      for (const i of [0, 1]) grip(k, i, 1.2, 1.6, 9, 10, 'thigh', -0.04, -0.57, 0.14)
      pose(k, 1.25, { both: [0.12, -0.36, 0.3, 0.8, -0.4, -0.6, 0, 0.3, 0] }); pose(k, 2.6, { both: [0.03, -0.12, 0.44, 0.8, -0.7, 0, -1.4, 1.25, 0] })
      eyesAt(k, [0, 'watch'], [0.8, 'down'], [2.0, 'cam']); pose(k, 1.7, { aux: [0, 0.6] }); pose(k, 2.3, { aux: [0, 0.9] })
      cam(k, 0.6, X1 + 0.9, 1.35, Z1 + 3.2, X1, 1.05, Z1); cam(k, 1.7, X1 + 0.9, 0.95, Z1 + 2.6, X1, 0.75, Z1); cam(k, 2.6, X1 + 0.8, 0.85, Z1 + 2.2, X1, 0.78, Z1)
    },
    hips (k, x0, z0) { // hands on hips, shakes his head at himself
      trudge(k, x0, z0, 0.3, 0.05, 0.4, 1.2)
      const X1 = x0 + 0.05, Z1 = z0 + 0.4, HP = [0.17, -0.42, 0.0, 1, 0, -0.35, -0.5, -0.5, 0.2]
      pose(k, 0.35, { both: [0.16, -0.5, 0.12, 0.7, 0, -1, 0.3, 0.1, 0], y: 0.98 }); pose(k, 1.0, { both: HP, y: STANDY }); pose(k, 2.6, { both: HP })
      for (const i of [0, 1]) grip(k, i, 0.62, 1.02, 9, 10, 'hips', 0.215, 0.075, 0.0)
      pose(k, 1.2, { trunk: [0.02, 0, 0, 0.02, 0, 0], neck: [0, 0, 0], y: STANDY - 0.01 }); pose(k, 1.45, { trunk: [0.1, 0, 0.03, 0.1, 0, 0.03], neck: [0.22, 0.3, 0] }); pose(k, 1.7, { neck: [0.24, -0.32, 0] }); pose(k, 1.95, { neck: [0.22, 0.26, 0] }); pose(k, 2.2, { neck: [0.16, -0.18, 0], trunk: [0.06, 0, 0.03, 0.06, 0, 0.03] }); pose(k, 2.45, { neck: [0.05, 0, 0.05] })
      go(k, 1.7, X1 + 0.05, Z1); pose(k, 1.7, { rot: [0.35, 0.02, -0.06] }); pose(k, 2.6, { rot: [0.35, 0.02, -0.06] })
      pose(k, 1.4, { aux: [0, 0.7] }); pose(k, 2.4, { aux: [0, 1] }); eyesAt(k, [0, 'watch'], [0.9, 'cam'])
      cam(k, 0.6, X1 + 0.5, 1.4, Z1 + 3.2, X1, 1.1, Z1); cam(k, 1.7, X1 + 0.4, 1.45, Z1 + 2.5, X1, 1.25, Z1); cam(k, 2.6, X1 + 0.35, 1.48, Z1 + 2.1, X1, 1.36, Z1)
    },
    turf (k, x0, z0) { // it was the pitch, obviously: glares at it and kicks a bit out of it
      trudge(k, x0, z0, 0.75, 0.0, 0.3, 1.0, { T: 0.28 })
      const X1 = x0, Z1 = z0 + 0.3, yw = 0.75, c = Math.cos(yw), s = Math.sin(yw), off = (o, f) => [X1 + c * o + s * f, Z1 - s * o + c * f], [px, pz] = off(0.09, 0), [rx, rz] = off(-0.15, 0.16)
      pose(k, 0.35, { both: LOOSE, y: 0.98 }); go(k, 1.25, px, pz); go(k, 2.1, px, pz); pose(k, 1.0, { trunk: [0.1, 0, 0, 0.08, 0, 0], neck: [0.2, 0, 0], both: LOOSE, y: 0.985 })
      const rl = (t, h, kn, an = 0.3) => k.keys.rl.push([t, [h, 0.05, 0.05, kn, an]])
      rl(1.05, 0.05, 0.15, 0); rl(1.32, 0.62, 1.05); rl(1.47, 0.02, 0.45); rl(1.56, -0.42, 0.12); rl(1.72, -0.62, 0.35); rl(1.95, -0.15, 0.25, 0)
      free(k, 1, 1.06, 2.0, rx, rz, yw - 0.2, { push: 0.6, blend: 0.2 })
      pose(k, 1.32, { y: 0.985, rot: [yw - 0.2, 0.06, -0.09], trunk: [0.14, 0.2, 0.06, 0.1, 0.15, 0.04], l: [0.36, -0.36, 0.1, 0.6, 0, -0.9, 0.2, 0.1, 0], r: [0.22, -0.46, 0.2, 0.7, 0, -1, 0.3, 0.2, 0] }); pose(k, 1.58, { y: 0.99, rot: [yw + 0.16, -0.02, -0.08], trunk: [0.12, -0.16, 0.05, 0.08, -0.14, 0.04], l: [0.22, -0.42, 0.26, 0.7, 0, -1, 0.2, 0.15, 0], r: [0.32, -0.4, -0.2, 0.7, 0.1, -0.8, 0.3, 0.1, 0] })
      const FL = [0.2, -0.36, 0.26, 0.9, -0.3, -0.6, 1.3, -0.2, 0]
      pose(k, 2.05, { both: LOOSE, rot: [yw - 0.25, 0.03, 0], trunk: [0.08, 0, 0, 0.06, 0, 0], neck: [0.12, 0, 0], y: 0.985 }); pose(k, 2.35, { both: FL, trunk: [0, 0, 0, -0.03, 0, 0], neck: [0, 0, 0.12] }); pose(k, 2.6, { both: FL })
      eyesAt(k, [0, 'watch'], [0.7, 'down'], [2.0, 'cam'])
      cam(k, 0.6, X1 + 1.3, 1.25, Z1 + 3.4, X1, 0.95, Z1); cam(k, 1.8, X1 + 1.2, 1.2, Z1 + 3.0, X1 + 0.05, 0.95, Z1); cam(k, 2.6, X1 + 0.8, 1.4, Z1 + 2.3, X1, 1.25, Z1)
    },
    heavens (k, x0, z0) { // asks someone up there
      trudge(k, x0, z0, 0.3, 0.05, 0.45, 1.1, { T: 0.3 })
      const X1 = x0 + 0.05, Z1 = z0 + 0.45, UPP = [0.4, -0.1, 0.32, 0.5, -1, -0.3, 1.8, -0.2, 0]
      pose(k, 0.3, { both: [0.18, -0.48, 0.16, 0.7, 0, -1, 0.3, 0.1, 0], y: 0.97 }); pose(k, 1.05, { both: [0.18, -0.46, 0.2, 0.7, 0, -1, 0.6, 0.1, 0], y: STANDY - 0.02, trunk: [0.08, 0, 0, 0.06, 0, 0] })
      pose(k, 1.5, { both: UPP, trunk: [-0.12, 0, 0, -0.12, 0, 0], neck: [-0.55, 0, 0], y: STANDY }); pose(k, 1.95, { both: [0.42, -0.06, 0.33, 0.5, -1, -0.3, 1.8, -0.25, 0], neck: [-0.55, 0.06, 0.05], trunk: [-0.12, 0, 0, -0.12, 0, 0] })
      pose(k, 2.35, { both: [0.13, -0.56, 0.1, 0.5, 0, -1, 0.5, 0.1, 0], trunk: [0.1, 0, 0, 0.12, 0, 0], neck: [0.16, 0, 0], y: 0.975 }); pose(k, 2.6, { neck: [0.18, 0, 0.05] })
      pose(k, 1.4, { aux: [0, 0.2] }); pose(k, 2.0, { aux: [0, 0.2] }); pose(k, 2.4, { aux: [0, 1] }); eyesAt(k, [0, 'watch'], [0.9, 'cam'])
      cam(k, 0.6, X1 + 0.5, 1.2, Z1 + 3.4, X1, 1.15, Z1); cam(k, 1.8, X1 + 0.35, 1.2, Z1 + 2.9, X1, 1.3, Z1); cam(k, 2.6, X1 + 0.3, 1.35, Z1 + 2.4, X1, 1.34, Z1)
    },
  }

  /* ---------- which one ---------- */
  const TIERS = { early: ['badge', 'kiss', 'sky', 'hush'], mid: ['plane', 'robot', 'dance', 'statue', 'hush', 'sky'], big: ['slide', 'leap', 'cartwheel'] }
  const FATES = { save: ['hips', 'haunches', 'head'], post: ['head', 'heavens', 'haunches'], wide: ['turf', 'heavens', 'hips'] }
  const past = []
  function pick (list) {
    // never one of the last few; the longest unused ones are the likeliest
    const fresh = list.filter((n) => !past.slice(-Math.min(list.length - 1, 3)).includes(n)), n = fresh[Math.floor(Math.random() * fresh.length)]
    past.push(n); if (past.length > 12) past.shift()
    return n
  }
  function react (name, set) {
    const k = begin(0); k.name = name
    const end = (set[name](k, out[0], out[1])) || 2.6
    finish(k, end + 0.4); k.act = true; run(k)
    return name
  }

  /* ======================================================================
     Every frame
     ====================================================================== */
  const eyeTo = V(), front = V()
  function update (dt, mood, watch, camPos) {
    dt = Math.max(0, dt); clock += dt
    if (!plan) idleAct(mood)
    prev.set(out)
    tau += dt
    if (tau > plan.end && (plan.name !== 'kick' || mood !== 'flight')) {
      read(plan, tau, out)
      if (plan.act || plan.name === 'kick') { home.x = out[0]; home.z = out[1]; home.yaw = Math.atan2(Math.sin(out[3]), Math.cos(out[3])) * 0.5 }
      for (let i = 0; i < N; i++) vel[i] = 0
      idleAct(mood)
    }
    read(plan, tau, out)
    if (dt > 0) for (let i = 0; i < N; i++) vel[i] = (out[i] - prev[i]) / dt
    if (dt > 0) for (let i = 0; i < 2; i++) { const f = feet[i]; a.set(f.x, f.y, f.z); if (f.w < 1) a.copy(W.toe[i]).setY(W.toe[i].y - SOLE); fv[i].copy(a).sub(fp[i]).divideScalar(dt); fp[i].copy(a) }
    // where he looks
    let what = 'ball'; for (const e of plan.eyes) if (tau >= e[0]) what = e[1]
    if (what === 'cam') eyeTo.copy(camPos); else if (what === 'goal') eyeTo.set(0.4, 1.3, 0); else if (what === 'at') eyeTo.copy(plan.at); else if (what === 'watch') eyeTo.copy(watch); else if (what === 'ahead') eyeTo.set(out[0] + Math.sin(out[3]) * 5, 1.5, out[1] + Math.cos(out[3]) * 5); else if (what === 'down') eyeTo.set(out[0] + Math.sin(out[3]) * 0.8, 0, out[1] + Math.cos(out[3]) * 0.8); else eyeTo.copy(ball)
    gaze.copy(eyeTo)
    layers(dt)
    apply(show, dt, gaze)
  }
  // things that lie on top of every plan: arm swing that follows the feet, breathing
  function layers (dt) {
    show.set(out)
    const s = Math.sin(out[3]), c = Math.cos(out[3]), A = out[43]
    const f = clamp(((feet[0].x - feet[1].x) * s + (feet[0].z - feet[1].z) * c) / 0.55, -1.2, 1.2) * (feet[0].w * feet[1].w)
    step += (f - step) * (1 - Math.exp(-dt * 16))
    const w = step * A
    if (Math.abs(w) > 1e-4) {
      for (let i = 0; i < 2; i++) { // the arm swings against the leg on its side, a bit further back than forward
        const g = (i ? -w : w) * 0.95, cg = Math.cos(g), sg = Math.sin(g), q = ARM[i], y0 = show[q + 1], z0 = show[q + 2], y1 = show[q + 4], z1 = show[q + 5]
        show[q + 1] = y0 * cg - z0 * sg; show[q + 2] = y0 * sg + z0 * cg; show[q + 4] = y1 * cg - z1 * sg; show[q + 5] = y1 * sg + z1 * cg
      }
      show[3] -= w * 0.1; show[7] += w * 0.13; show[10] += w * 0.17; show[13] -= w * 0.16
    }
    const br = Math.sin(clock * 2.0), dr = Math.sin(clock * 1.13 + 1)
    show[6] += br * 0.008; show[9] -= br * 0.012; show[12] += br * 0.006; show[ARM[0] + 1] += br * 0.004; show[ARM[1] + 1] += br * 0.004
    show[ARM[0] + 2] += dr * 0.008; show[ARM[1] + 2] -= dr * 0.008; show[14] += dr * 0.012
    if (plan.wave && tau > plan.wave) { const g = Math.sin((tau - plan.wave) * 22) * 0.5 * sm(0, 0.15, tau - plan.wave); show[ARM[0] + 6] += g; show[ARM[1] + 6] += g } // jazz hands
  }

  /* ---------- the ending uses its own poses: blend into them ---------- */
  const JN = Object.values(J), snapQ = JN.map(() => Q()), snap = { x: 0, z: 0, yaw: 0, y: 0 }
  function keep () { JN.forEach((j, i) => snapQ[i].copy(j.quaternion)); snap.x = R.root.position.x; snap.z = R.root.position.z; snap.yaw = R.root.rotation.y; snap.y = J.hips.position.y; plan = null }
  function fade (k) {
    k = smooth(k)
    JN.forEach((j, i) => { j.quaternion.copy(q1.copy(snapQ[i]).slerp(j.quaternion, k)) })
    R.root.position.x = mix(snap.x, R.root.position.x, k); R.root.position.z = mix(snap.z, R.root.position.z, k); R.root.rotation.y = mix(snap.yaw, R.root.rotation.y, k)
    R.ground('plant')
  }

  function reset (px, pz) {
    home.x = px; home.z = pz; home.yaw = 0.95
    out.fill(0); vel.fill(0); out[0] = px; out[1] = pz; out[2] = STANDY + RISE; out[3] = home.yaw; out.set(HANG, ARM[0]); out.set(HANG, ARM[1]); out.set(STAND, LEG[0]); out.set(STAND, LEG[1]); out[44] = 0.8
    const c = Math.cos(home.yaw), s = Math.sin(home.yaw)
    for (let i = 0; i < 2; i++) { const o = i ? -0.13 : 0.13, f = 0.09 + (i ? -0.03 : 0.03); Object.assign(feet[i], { x: px + c * o + s * f, y: 0, z: pz - s * o + c * f, yaw: home.yaw + (i ? -0.24 : 0.24), heel: 0, w: 1 }); hold[i].w = 0; heels[i] = 0; fp[i].set(feet[i].x, 0, feet[i].z); fv[i].set(0, 0, 0) }
    bent.forEach((v) => v.set(0, 0, 0)); look.y = look.p = look.vy = look.vp = step = 0; touch.w = 0
    R.root.rotation.set(0, 0, 0); show.set(out); apply(show, -1, gaze); qAnk[0].copy(J.lAnk.quaternion); qAnk[1].copy(J.rAnk.quaternion)
    plan = null
  }

  return {
    reset, update, kick, fade, keep,
    tools: { begin, pose, go, air, grip, finish, run, track, sample, STANDY }, // for ending.js, which plans the slip with the same machinery
    get toStrike () { return plan && plan.name === 'kick' ? -tau : 9 },
    celebrate: ({ big, early }) => react(pick(TIERS[big ? 'big' : early ? 'early' : 'mid']), JOY),
    despair: (fate) => react(pick(FATES[fate]), WOE),
    shot (pos, look) {
      if (!plan || !plan.act || !plan.ct) return false
      sample(plan.ct, tau, cv, 0); pos.set(cv[0], cv[1], cv[2]); look.set(cv[3], cv[4], cv[5]); return true
    },
    debug: { W, feet, hold, out, show, look, JOY, WOE, TIERS, FATES, react, get plan () { return plan }, get tau () { return tau } },
  }
}
const cv = new Float32Array(6)
