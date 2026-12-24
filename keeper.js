/*
  keeper.js — how the goalkeeper moves (Penalty Legend).

  Two layers, one skeleton solver:
    plan   one complete save attempt, laid out on a clock that is 0 at the strike: split-step, load, power step,
           push-off, flight (true free fall), contact, landing, slide, getting up. Everything is a smooth curve
           (position and speed are continuous); planted feet and hands on the ball or grass are solved with IK.
    live   everything else (set position, shuffles, walking back, fist pump, the shock in the ending):
           the pelvis moves and the feet take real steps to follow it.
  Going from one layer to the other keeps pose and speed; the difference fades out.

  Who saves what is decided by decideSave(), which knows nothing about the animation. The plan is then built
  to agree with it: on a save the hands are on the ball, on a goal hands and body are clear of its path.

    const km = createKeeper({ R, holder, state, base, halfW, onThud })
    km.shoot(ball, saved, guess, lead)   ball = { at(k, out), dur }, k = 0..1 along the flight; lead = seconds to the strike
                                         returns k of the save (the moment the hands meet the ball)
    km.strike(late)                      the ball has just been hit (late = how long ago)
    km.update(dt, mood, look)            every frame; look = world position he watches
    km.taunt(def), km.stopTaunt()        a provocation (taunts.js) on top of the live layer; waits until a running plan is over
*/
import * as THREE from './lib/three.module.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const Q = () => new THREE.Quaternion()
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const mix = (a, b, t) => a + (b - a) * t
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t) }
const sm = (a, b, t) => smooth((t - a) / (b - a))
const rand = (a, b) => a + Math.random() * (b - a)
const G = 9.8

/* ======================================================================
   The decision (same rules and numbers as before the new motion)
   ====================================================================== */
// He used to be a stick turning around the pelvis; that stick still decides, so the difficulty stays the same.
const STICK_DIVE = {
  spine: [0.05, 0, 0.15], chest: [0, 0, 0.1], neck: [0, 0, 0.2], lSh: [-0.1, 0, 2.95], rSh: [-0.1, 0, -2.95], lEl: [-0.15, 0, 0], rEl: [-0.15, 0, 0],
  lHip: [-0.1, 0, 0.12], lKnee: [0.15, 0, 0], rHip: [-0.5, 0, -0.12], rKnee: [0.9, 0, 0], lAnk: [0.6, 0, 0], rAnk: [0.6, 0, 0],
}
const STICK_LOW = [] // how far the diving body reaches below the pelvis, per 0.1 rad of roll
// how well a shot is placed: 0 = around the middle, 1 = in a top corner. Along the ground beside the post is easier to swipe, so he watches
// those more; halfway up is worth about a third
export const pocket = (x, y) => sm(2.0, 3.1, Math.abs(x)) * mix(0.35, y > 1.15 ? 1 : 0.45, sm(0.4, 0.8, Math.abs(y - 1.15) / 1.15))
export function decideSave (sk, sh, base, feet, hands, T, ballR, halfW) {
  let gx, gy
  const well = pocket(sh.tx, sh.ty), err = sk.err * mix(0.4, 1, well) // near him he hardly misjudges
  // bent shots fool him; soft shots give him time to read it
  const habit = sk.side && Math.abs(sh.tx) > 0.7 ? (Math.sign(sh.tx) === sk.side ? 0.22 : -0.1) : 0 // a third time to the same side; or the other side, just when he has got used to this one
  if (Math.random() < (mix(sk.middle, sk.read, well) + habit + (1 - sh.power) * 0.25) * (1 - Math.abs(sh.curve) * 0.7)) {
    gx = sh.tx + rand(-err, err) + sh.curve * 2
    gy = sh.ty + rand(-err, err) * 0.6
  } else {
    gx = sk.side && Math.random() < 0.6 ? sk.side * rand(1.4, 3.2) : [-3, -1.6, 0, 1.6, 3][Math.floor(Math.random() * 5)]
    gy = rand(0.3, 2.1)
  }
  gx = clamp(gx, -3.5, 3.5); gy = clamp(gy, 0.15, 2.3)
  let roll = -clamp(gx / halfW, -1, 1) * 1.35
  if (Math.abs(gx) < 0.7) roll *= 0.3
  // where the pelvis has to go, limited by his reach
  let dx = gx + Math.sin(roll) * 0.9 - base.x, dy = Math.max(gy - Math.cos(roll) * 0.9, 0.32) - base.y
  const d = Math.hypot(dx, dy)
  if (d > sk.reach) { dx *= sk.reach / d; dy *= sk.reach / d }
  const x0 = base.x + Math.sin(T * 2.3) * 0.5, x1 = base.x + dx, y1 = base.y + dy, upright = Math.abs(roll) <= 0.6
  const go = Math.max(sk.react, sh.dur - sk.dive - 0.06) // times his dive: not down before the ball is there
  let x = x0, y = base.y, r = 0, vy = 0, landed = false
  for (let t = 1 / 60; t < sh.dur + 1 / 60; t += 1 / 60) {
    if (t < go) continue
    const p = clamp((t - go) / sk.dive, 0, 1), e = 1 - Math.pow(1 - p, 3)
    if (p < 1) { x = mix(x0, x1, e); y = mix(base.y, y1, e) + Math.sin(p * Math.PI) * 0.25; r = roll * e } else {
      if (!(landed && upright)) { vy -= G / 60; y += vy / 60 }
      r = mix(r, upright ? 0 : Math.sign(roll) * 1.57, (upright ? 6 : 3) / 60)
    }
    const a = Math.min(Math.abs(r) * 10, STICK_LOW.length - 1.001), i = Math.floor(a), low = mix(STICK_LOW[i], STICK_LOW[i + 1], a - i)
    if (y < low) { y = low; if (p >= 1) { vy = 0; landed = true } }
  }
  // distance from the ball to the stick feet → fingertips
  const ux = -Math.sin(r), uy = Math.cos(r), k = clamp((sh.tx - x) * ux + (sh.ty - y) * uy, -feet, hands)
  const touch = Math.hypot(sh.tx - x - ux * k, sh.ty - y - uy * k) < 0.26 + ballR
  return { touch, x: gx, y: gy }
}

/* ======================================================================
   Pose data
   ====================================================================== */
// One pose = 44 numbers. Hands are relative to the shoulder in chest axes, ankles relative to the hip in pelvis axes,
// followed by the direction the elbow / knee points; `palm` 1 = palm turned to the ball, -1 = palm on the grass.
const PEL = 0, ROT = 3, TRUNK = 7, NECK = 13, ARM = [16, 23], LEG = [30, 37], N = 44
const GROUPS = [[ROT, 4], [TRUNK, 6], [NECK, 3], [ARM[0], 7], [ARM[1], 7], [LEG[0], 7], [LEG[1], 7]]
const FLIP = new Float32Array(N).fill(1)
for (const i of [0, 3, 4, 5, 8, 9, 11, 12, 14, 15, 16, 19, 23, 26, 30, 33, 37, 40]) FLIP[i] = -1
// left/right mirror image (b must not be a)
function mirror (a, b) {
  for (let i = 0; i < ARM[0]; i++) b[i] = a[i] * FLIP[i]
  for (let i = 0; i < 7; i++) {
    b[16 + i] = a[23 + i] * FLIP[23 + i]; b[23 + i] = a[16 + i] * FLIP[16 + i]
    b[30 + i] = a[37 + i] * FLIP[37 + i]; b[37 + i] = a[30 + i] * FLIP[30 + i]
  }
}
const live = (o) => { const a = new Float32Array(N); a.set(o.rot || [0, 0, 0, 0], ROT); a.set(o.trunk || [], TRUNK); a.set(o.neck || [], NECK); a.set(o.l, ARM[0]); a.set(o.r, ARM[1]); a.set([0, -0.72, 0, 0.1, 0, 1, 0, 0, -0.72, 0, -0.1, 0, 1, 0], LEG[0]); return a }
const LIVE = {
  ready: live({ rot: [0, 0, 0, 0.2], trunk: [0.26, 0, 0, 0.1, 0, 0], neck: [-0.1, 0, 0], l: [0.15, -0.13, 0.37, 0.75, -0.6, -0.25, 0.7], r: [-0.15, -0.13, 0.37, -0.75, -0.6, -0.25, 0.7] }),
  stand: live({ rot: [0, 0, 0, 0.02], trunk: [0.05, 0, 0, 0, 0, 0], neck: [0, 0, 0], l: [0.08, -0.53, 0.07, 0.35, 0, -1, 0], r: [-0.08, -0.53, 0.07, -0.35, 0, -1, 0] }),
  down: live({ rot: [0, 0, 0, 0.06], trunk: [0.2, 0, 0, 0.12, 0, 0], neck: [0.3, 0, 0], l: [0.06, -0.53, 0.09, 0.35, 0, -1, 0], r: [-0.06, -0.53, 0.09, -0.35, 0, -1, 0] }),
  roar: live({ rot: [0, 0, 0, -0.02], trunk: [-0.02, 0, 0, -0.12, 0, 0], neck: [-0.3, 0, 0], l: [0.3, -0.2, 0.32, 0.6, -0.9, -0.4, 0.5], r: [-0.3, -0.2, 0.32, -0.6, -0.9, -0.4, 0.5] }),
  clap: live({ rot: [0, 0, 0, 0.05], trunk: [0.08, 0, 0, 0.02, 0, 0], neck: [0.05, 0, 0], l: [-0.06, -0.12, 0.42, 0.7, -0.7, 0, 0], r: [0.06, -0.12, 0.42, -0.7, -0.7, 0, 0] }),
}

// his head (jaw, nose, skull) as spheres in the space of the head joint, and the thickness of an arm:
// [0 upper arm | 1 forearm | 2 hand, share of its length, radius]
const HEAD = [0, 0.103, 0.024, 0.159, 0, 0.135, 0.147, 0.051, 0, 0.186, -0.008, 0.176], BALLS = HEAD.length / 4
const ARMOR = [[0, 0.36, 0.078], [0, 0.52, 0.081], [0, 0.63, 0.081], [0, 0.85, 0.054], [1, 0.02, 0.052], [1, 0.25, 0.052], [1, 0.5, 0.05], [1, 0.75, 0.044], [1, 1, 0.043], [2, 0.35, 0.052], [2, 0.6, 0.062], [2, 1, 0.042]]
const PALM = 0.17 // wrist → end of the glove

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

/* ---------- where a foot is planted ---------- */
// spots: { a, b, x, z, yaw, heel, step }; planted from a to b. step = lift height of the swing that brings it there,
// 0 = the leg swings freely (from its pose) before this spot
function footAt (spots, t, out) {
  let i = 0
  while (i < spots.length - 1 && t >= spots[i + 1].a) i++
  const A = spots[i], B = spots[i + 1]
  out.y = A.y0 ? A.y0 * (1 - sm(0, 0.09, t - A.a)) : 0
  out.x = A.x; out.z = A.z; out.yaw = A.yaw; out.heel = A.heel; out.w = 1
  if (B && !B.step) out.heel = mix(A.heel, Math.max(A.heel, 0.95), sm(A.b - 0.14, A.b, t)) // pushing off: up on the toes
  if (t <= A.b) return
  if (B && B.step) {
    const p = (t - A.b) / (B.a - A.b), e = mix(p, smooth(p), 0.8)
    out.x = mix(A.x, B.x, e); out.z = mix(A.z, B.z, e); out.yaw = mix(A.yaw, B.yaw, e)
    out.y = Math.pow(Math.sin(p * Math.PI), 1.3) * B.step; out.heel = mix(A.heel, B.heel, p) + Math.sin(p * Math.PI) * 0.35 * (1 - p)
    return
  }
  const air = B ? B.a - A.b : 9, off = 1 - sm(0, Math.min(0.15, air * 0.45), t - A.b), on = B ? sm(Math.min(0.3, air * 0.5), 0, B.a - t) : 0
  if (on > off) { out.x = B.x; out.z = B.z; out.yaw = B.yaw; out.heel = B.heel }
  out.w = Math.max(on, off)
}

/* ======================================================================
   The keeper
   ====================================================================== */
export function createKeeper ({ R, holder, state, base, halfW, onThud }) {
  const J = R.j, D = R.dims
  // body measures, taken from the rig
  const spineY = J.spine.position.y, chestY = D.spineLen, clavX = J.lClav.position.x, clavY = J.lClav.position.y, shX = J.lSh.position.x
  const hipX = J.lHip.position.x, hipY = J.lHip.position.y, UP = D.upper, FO = D.fore, TH = D.thigh, SH = D.shin, LEGLEN = TH + SH
  const toeY = -J.lToe.position.y, toeZ = J.lToe.position.z, SOLE = 0.031 * D.s / 0.9
  const TOP = spineY + chestY + clavY // pelvis → shoulder line

  // table for the decision
  if (!STICK_LOW.length) {
    R.offset.position.set(0, 0, 0); holder.position.set(0, 0, 0)
    for (let i = 0; i <= 17; i++) { holder.rotation.set(0, 0, -i / 10); R.pose(STICK_DIVE); holder.updateMatrixWorld(true); STICK_LOW.push(-R.lowest()) }
    holder.rotation.set(0, 0, 0); R.pose({}); J.hips.position.set(0, R.hipH, 0)
  }

  /* ---------- the solver: 44 numbers + foot spots + hand holds → joints ---------- */
  const out = new Float32Array(N), prev = new Float32Array(N), vel = new Float32Array(N), tmp = new Float32Array(N)
  const feet = [0, 1].map(() => ({ x: 0, y: 0, z: 0, yaw: 0, heel: 0, w: 1 }))
  const hold = [0, 1].map(() => ({ x: 0, y: 0, z: 0, w: 0, palm: 0 }))
  const reach = [0, 1].map(() => ({ x: 0, y: 0, z: 0, w: 0, stop: 0, min: 0.45 })) // a hand thrown towards a point it cannot get to
  const kick = [0, 1].map(() => ({ x: 0, y: 0, z: 0, w: 0, stop: 0, min: 0.45 })) // the same for a leg
  const headHold = { w: 0 }
  const palmTo = [0, 1].map(() => ({ v: new THREE.Vector3(), w: 0 })), wristTo = [0, 1].map(() => new THREE.Vector3()) // for the taunts: where a palm faces, extra turn of the wrist
  const W = { spine: V(), chest: V(), neck: V(), head: V(), sh: [V(), V()], el: [V(), V()], wr: [V(), V()], tip: [V(), V()], hip: [V(), V()], kn: [V(), V()], an: [V(), V()], toe: [V(), V()] } // joint positions in the world
  const qH = Q(), qS = Q(), qC = Q(), qN = Q(), qHd = Q(), qK = Q(), qL = Q(), qF = Q(), qi = Q(), q1 = Q(), q2 = Q()
  const e1 = new THREE.Euler(), a = V(), b = V(), n = V(), m = V(), z = V(), x = V(), y = V(), tgt = V(), M = new THREE.Matrix4()
  const X = V(1, 0, 0), Y = V(0, 1, 0), Q0 = Q()
  const heels = [0, 0], twist = [0, 0], ext = [0, 0], look = { y: 0, p: 0, vy: 0, vp: 0 }, aid = { y: 0, p: 0, vy: 0, vp: 0 }, ball8 = Array.from({ length: BALLS }, () => V())

  // two bones: d = target in the parent's frame, pole = where the middle joint points; sets the quaternion of the first joint, returns the bend
  function bones (d, pole, l1, l2, knee, qOut, exact) {
    let len = d.length() / (l1 + l2); if (exact) len = Math.min(len, 0.9985); else if (len > 0.93) len = 0.93 + 0.068 * (1 - Math.exp((0.93 - len) / 0.068)) // straightens softly, never snaps
    len = Math.max(len * (l1 + l2), Math.abs(l1 - l2) + 0.12)
    n.copy(d).normalize(); m.copy(pole).normalize(); m.addScaledVector(n, -m.dot(n))
    // limb in line with the pole: lean on a second direction (elbows down, knees forward) so the joint never flips over
    const w = exact ? 0 : Math.pow(1 - Math.min(1, m.length()), 2) * 0.9; if (knee) { m.z += w; m.addScaledVector(n, -w * n.z) } else { m.y -= w; m.addScaledVector(n, w * n.y) }
    m.normalize()
    const c = clamp((l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), -1, 1), s = Math.sqrt(1 - c * c)
    y.copy(n).multiplyScalar(-c).addScaledVector(m, -s) // up the first bone
    z.copy(m).multiplyScalar(c).addScaledVector(n, -s).multiplyScalar(knee ? 1 : -1)
    x.crossVectors(y, z)
    qOut.setFromRotationMatrix(M.makeBasis(x, y, z))
    return Math.PI - Math.acos(clamp((l1 * l1 + l2 * l2 - len * len) / (2 * l1 * l2), -1, 1))
  }
  // same, but turns the elbow / knee up when it would go into the grass. `from` = first joint, qp = its parent's rotation
  function limb (d, pole, l1, l2, knee, qOut, from, qp, floor) {
    let bend = bones(d, pole, l1, l2, knee, qOut)
    const height = () => from.y - z.set(0, l1, 0).applyQuaternion(qOut).applyQuaternion(qp).y
    low = height() < floor
    if (low) {
      up.copy(Y).applyQuaternion(qi.copy(qp).invert())
      p0.copy(pole).normalize(); let lo = 0, hi = 1
      for (let j = 0; j < 7; j++) { const md = (lo + hi) / 2; bones(d, p1.copy(p0).lerp(up, md), l1, l2, knee, qOut); if (height() < floor) lo = md; else hi = md }
      bend = bones(d, p1.copy(p0).lerp(up, hi), l1, l2, knee, qOut)
    }
    return bend
  }
  // an elbow or knee swings around its limb at a human pace: last = where it was one frame ago (in the same frame of reference)
  function swivel (last, dt, d, l1, l2, knee, qOut) {
    if (dt >= 0 && last.lengthSq() > 0.5) {
      last.addScaledVector(n, -last.dot(n))
      if (last.lengthSq() > 0.01) {
        last.normalize()
        const g = Math.atan2(p0.crossVectors(last, m).dot(n), last.dot(m)), lim = (low ? 32 : 13) * dt
        if (Math.abs(g) > lim) bones(d, p1.copy(last).applyAxisAngle(n, Math.sign(g) * lim), l1, l2, knee, qOut)
      }
    }
    now.copy(m)
  }
  let low = false
  const up = V(), p0 = V(), p1 = V(), rest = V(), now = V(), p2 = V(), bent = [V(), V(), V(), V()]
  const turn = (o, i, q) => q.setFromEuler(e1.set(o[i], o[i + 1], o[i + 2], 'XYZ'))

  // moves the target of a limb towards a point, as far as the limb goes but never closer to the point than `stop`
  function stretch (g, from, len, sd) {
    b.set(g.x, g.y, g.z).sub(from)
    const d = b.length(); b.multiplyScalar(clamp(d - g.stop, len * g.min, len * 0.985) / Math.max(d, 1e-3))
    if (sd) { // an arm does not go straight back, nor far across the chest
      b.applyQuaternion(qi.copy(qC).invert()); b.z = Math.max(b.z, -0.12); b.x = sd * Math.max(sd * b.x, -0.3); b.applyQuaternion(qC)
    }
    tgt.lerp(b.add(from), g.w)
  }

  /*
    Keeps the arms out of the head and out of each other. Works on elbows and wrists after the pose is known: samples along
    each arm are pushed out of the head, bones keep their length. The push starts softly at 2.5 cm distance, and what was
    pushed last frame is the starting point for this one, so an arm stays on its side of the head and nothing jumps.
  */
  // the neck gives way too: tilts the head off a raised shoulder, and off an arm that has to be where it is
  const lean = V(), leanTo = V(), near4 = [V(), V(), V(), V()], stuck = Array.from({ length: 24 }, () => V()), qT = Q(), v1 = V(), v2 = V(), v3 = V()
  let stuckN = 0
  function makeRoom (dt) {
    leanTo.set(0, 0, 0)
    for (let it = 0; it < 4; it++) {
      qT.setFromAxisAngle(v1.copy(leanTo).normalize(), leanTo.length()).multiply(qHd)
      let any = false
      for (let j = 0; j < 4 + stuckN; j++) {
        const p = j < 4 ? near4[j] : stuck[j - 4], rad = j < 4 ? 0.072 + 0.015 : 0.05
        if (j < 4 && dt < 0) break
        for (let k = 0; k < BALLS; k++) {
          v1.set(HEAD[k * 4], HEAD[k * 4 + 1] + D.neckLen, HEAD[k * 4 + 2]).applyQuaternion(qT); v2.copy(v1); v2.y += D.chestLen; v2.sub(p)
          const l = v2.length(), over = HEAD[k * 4 + 3] + rad - l
          if (over <= 0) continue
          v3.crossVectors(v1, v2.divideScalar(l)); const arm = v3.length(); if (arm < 0.03) continue
          leanTo.addScaledVector(v3.divideScalar(arm), Math.min(0.25, over / arm) * 0.7); any = true
        }
      }
      if (!any) break
    }
    leanTo.clampLength(0, 0.6)
    if (dt >= 0) lean.lerp(leanTo, 1 - Math.exp(-dt * 30)); else lean.copy(leanTo)
    const l = lean.length(); if (l > 1e-4) qHd.premultiply(qT.setFromAxisAngle(v1.copy(lean).divideScalar(l), l))
  }
  const SOFT = 0.025, dodge = [0, 1].map(() => ({ e: V(), w: V(), on: false })), qClav = [Q(), Q()], E0 = [V(), V()], W0 = [V(), V()], g1 = V(), g2 = V(), g3 = V()
  function point (i, [part, u], o) { // a sample on an arm
    if (part === 0) return o.lerpVectors(W.sh[i], W.el[i], u)
    if (part === 1) return o.lerpVectors(W.el[i], W.wr[i], u)
    return o.copy(W.wr[i]).addScaledVector(g3.subVectors(W.wr[i], W.el[i]).normalize(), PALM * u)
  }
  function shove (i, [part, u], dir, by, stiff) { // moves that sample by moving elbow and wrist
    if (part === 0) { W.el[i].addScaledVector(dir, by / Math.max(u, 0.45)); return }
    const k = part === 1 ? u : 1 + u * PALM / FO, e = 1 - k, w = k * stiff, m2 = e * e + w * k
    W.el[i].addScaledVector(dir, by * e / m2); W.wr[i].addScaledVector(dir, by * w / m2)
  }
  // whatever pushes an arm, it moves at a human speed (seen from the chest)
  const wasE = [V(), V()], wasW = [V(), V()]; let known = false
  function calm (dt) {
    let cut = false; qi.copy(qC).invert()
    for (let i = 0; i < 2 && known; i++) {
      for (const [p, o, v] of [[W.el[i], wasE[i], 8.5], [W.wr[i], wasW[i], 12]]) {
        g1.subVectors(p, W.chest).applyQuaternion(qi).sub(o); const l = g1.length()
        if (l > v * dt) { p.copy(g1.multiplyScalar(v * dt / l).add(o)).applyQuaternion(qC).add(W.chest); cut = true }
      }
    }
    return cut
  }
  // the way of a ball he does not stop: his arms stay out of it. w = 0..1
  const lane = { a: V(), b: V(), w: 0 }
  function guard (dt) {
    let busy = false
    for (let i = 0; i < 2; i++) {
      const d = dodge[i]; E0[i].copy(W.el[i]); W0[i].copy(W.wr[i])
      if (dt >= 0 && d.on) { const k = Math.exp(-dt * 7); W.el[i].add(g1.copy(d.e).multiplyScalar(k).applyQuaternion(qC)); W.wr[i].add(g1.copy(d.w).multiplyScalar(k * (1 - hold[i].w)).applyQuaternion(qC)) }
    }
    const END = 11
    for (let it = 0; it < END + 4; it++) {
      let moved = false
      if (it === END) { if (dt <= 0 || !calm(dt)) break }
      for (let i = 0; i < 2; i++) {
        const stiff = 1 - 0.8 * hold[i].w * (it < 6 ? 1 : it < 9 ? 0.5 : 0)
        if (it || dodge[i].on) {
          g1.subVectors(W.el[i], W.sh[i]); W.el[i].copy(W.sh[i]).addScaledVector(g1, UP / g1.length())
          g1.subVectors(W.wr[i], W.el[i]); const l = g1.length(), c = (FO - l) / l, s = stiff / (1 + stiff)
          W.wr[i].addScaledVector(g1, c * (it === END - 1 || it > END + 2 ? 1 : s)); if (it !== END - 1 && it < END + 3) { W.el[i].addScaledVector(g1, -c * (1 - s)) }
        }
        for (const q of ARMOR) {
          point(i, q, g1)
          // smooth union of the spheres: nearest distance, and the way out blended between neighbours
          let near = 9; for (let k = 0; k < BALLS; k++) { const d = g1.distanceTo(ball8[k]) - HEAD[k * 4 + 3]; if (d < near) near = d }
          if (near > q[2] + SOFT) continue
          g2.set(0, 0, 0)
          for (let k = 0; k < BALLS; k++) { const l = g1.distanceTo(ball8[k]), d = l - HEAD[k * 4 + 3]; if (d < near + 0.08) g2.addScaledVector(g3.subVectors(g1, ball8[k]), Math.exp((near - d) / 0.025) / Math.max(l, 0.02)) }
          const gap = near - q[2], want = SOFT * Math.exp((gap - SOFT) / SOFT)
          if (gap < -0.03) g2.addScaledVector(g3.set(i ? -0.9 : 0.9, 0.2, 0.45).applyQuaternion(qC), Math.min(1, -gap * 6)) // deep inside: out by the side or the front
          shove(i, q, g2.normalize(), (want - gap) * 0.9, stiff); moved = true
        }
        if (lane.w > 0) {
          for (let a1 = 4; a1 < 12; a1++) {
            const q = ARMOR[a1]; point(i, q, g1); g2.subVectors(lane.b, lane.a)
            const u = clamp(g3.subVectors(g1, lane.a).dot(g2) / g2.lengthSq(), 0, 1); g2.multiplyScalar(u).add(lane.a); g1.sub(g2)
            const l = g1.length(), gap = l - q[2] - 0.11 - 0.05 * lane.w; if (gap > 0) continue
            shove(i, q, g1.divideScalar(l), -gap * lane.w * 0.9, 1); moved = true
          }
        }
        // forearm and hand out of the shirt (chest and belly as an upright oval)
        for (let a1 = 5; a1 < 12; a1++) {
          const q = ARMOR[a1]; point(i, q, g1).sub(W.chest).applyQuaternion(qi.copy(qC).invert())
          if (g1.y > 0.26 || g1.y < -0.24) continue
          const k = Math.hypot(g1.x / 0.16, g1.z / 0.112), gap = (k - 1) * 0.112 - q[2]; if (gap > 0.015) continue
          const f = sm(0.26, 0.2, g1.y) * sm(-0.24, -0.18, g1.y)
          g2.set(g1.x / 0.0256, 0, g1.z / 0.01254); if (gap < -0.05) g2.z += 6; g2.normalize().applyQuaternion(qC)
          shove(i, q, g2, (0.015 * Math.exp((gap - 0.015) / 0.015) - gap) * 0.8 * f, stiff); moved = true
        }
        if (W.el[i].y < 0.05) W.el[i].y = 0.05
        if (W.wr[i].y < 0.055) W.wr[i].y = 0.055
      }
      // forearms and hands of the two arms
      if (W.wr[0].distanceToSquared(W.wr[1]) < 0.16) {
        for (let a1 = 5; a1 < 12; a1++) {
          for (let a2 = 5; a2 < 12; a2++) {
            point(0, ARMOR[a1], g1); point(1, ARMOR[a2], g2)
            const l = g1.distanceTo(g2), gap = l - Math.min(ARMOR[a1][2], a1 > 8 ? 0.036 : 1) - Math.min(ARMOR[a2][2], a2 > 8 ? 0.036 : 1) // palm to palm: only as thick as a palm
            if (gap >= 0) continue
            g1.sub(g2).addScaledVector(g3.set(1, 0, 0).applyQuaternion(qC), 0.02).normalize()
            shove(0, ARMOR[a1], g1, -gap * 0.4, 1 - 0.8 * hold[0].w); shove(1, ARMOR[a2], g1, gap * 0.4, 1 - 0.8 * hold[1].w); moved = true
          }
        }
      }
      if (moved) busy = true; else if (it && it < END) it = END - 1
      if (!busy && !dodge[0].on && !dodge[1].on && it < END) it = END - 1
    }
    if (dt < 0) return
    for (let i = 0; i < 2; i++) {
      const d = dodge[i]; qi.copy(qC).invert()
      d.e.subVectors(W.el[i], E0[i]).applyQuaternion(qi); d.w.subVectors(W.wr[i], W0[i]).applyQuaternion(qi)
      d.on = d.e.lengthSq() + d.w.lengthSq() > 1e-7
    }
    known = true
    for (let i = 0; i < 2; i++) { wasE[i].subVectors(W.el[i], W.chest).applyQuaternion(qi); wasW[i].subVectors(W.wr[i], W.chest).applyQuaternion(qi) }
    // remember for the neck: the shoulders, and whatever is still touching the head
    stuckN = 0
    for (let i = 0; i < 2; i++) {
      near4[i * 2].subVectors(W.sh[i], W.chest).applyQuaternion(qi); near4[i * 2 + 1].copy(W.sh[i]).lerp(W.el[i], 0.3).sub(W.chest).applyQuaternion(qi)
      for (const q of ARMOR) {
        point(i, q, g1); let gap = 9
        for (let k = 0; k < BALLS; k++) gap = Math.min(gap, g1.distanceTo(ball8[k]) - HEAD[k * 4 + 3] - q[2])
        if (gap < 0.004) stuck[stuckN++].copy(g1).sub(W.chest).applyQuaternion(qi)
      }
    }
  }

  function apply (o, dt, lookAt, lookW) {
    // trunk
    qH.setFromEuler(e1.set(0, o[3], o[4], 'YZX')); q1.setFromEuler(e1.set(o[6], o[5], 0, 'YXZ')); qH.multiply(q1)
    holder.position.set(o[0], o[1], o[2]); holder.quaternion.copy(qH)
    turn(o, 7, J.spine.quaternion); turn(o, 10, J.chest.quaternion)
    qS.copy(qH).multiply(J.spine.quaternion); qC.copy(qS).multiply(J.chest.quaternion)
    // where the neck runs out, the upper chest helps: turns after the ball, up to 20°
    if (dt >= 0) {
      let y = 0, p = 0
      const free = lookW * sm(0.45, 0.85, W.chest.y) // not while he lies on the grass
      if (free > 0) {
        a.set(0, 0.5, 0.05).applyQuaternion(qC).add(W.chest); a.subVectors(lookAt, a).applyQuaternion(qi.copy(qC).invert())
        let yaw = Math.atan2(a.x, a.z); if (Math.abs(yaw) > 2.7 && yaw * look.y < 0) yaw = -yaw
        const pit = -Math.atan2(a.y, Math.hypot(a.x, a.z))
        y = clamp(yaw - clamp(yaw, -0.9, 0.9), -0.35, 0.35) * free; p = clamp(pit - clamp(pit, -0.7, 0.7), -0.35, 0.2) * free
      }
      const k = 1 - Math.exp(-dt * 9); aid.vy += (y - aid.vy) * k; aid.vp += (p - aid.vp) * k; aid.y += (aid.vy - aid.y) * k * 1.6; aid.p += (aid.vp - aid.p) * k * 1.6
      J.chest.quaternion.multiply(q1.setFromEuler(e1.set(aid.p, aid.y, 0, 'YXZ'))); qC.copy(qS).multiply(J.chest.quaternion)
    }
    W.spine.set(0, spineY, 0).applyQuaternion(qH).add(holder.position)
    W.chest.set(0, chestY, 0).applyQuaternion(qS).add(W.spine)
    W.neck.set(0, D.chestLen, 0).applyQuaternion(qC).add(W.chest)
    // head: eyes on the ball, within what a neck can do (75° to the side, 50° up or down) and how fast it can turn
    let ly = o[14], lp = o[13]
    if (lookW > 0) {
      a.set(0, 0.29, 0.05).applyQuaternion(qC).add(W.neck); a.subVectors(lookAt, a).applyQuaternion(qi.copy(qC).invert())
      let yaw = Math.atan2(a.x, a.z); if (Math.abs(yaw) > 2.7 && yaw * look.y < 0 && dt >= 0) yaw = -yaw // behind him: keeps looking over the same shoulder
      ly = mix(ly, clamp(yaw, -1.31, 1.31), lookW); lp = mix(lp, clamp(-Math.atan2(a.y, Math.hypot(a.x, a.z)), -0.87, 0.87), lookW)
    }
    if (dt >= 0) {
      const k = 1 - Math.exp(-dt * 20), dy = (ly - look.y) * k, dp = (lp - look.p) * k, f = Math.min(1, 9 * dt / Math.max(1e-6, Math.hypot(dy, dp))), e = 1 - Math.exp(-dt * 26)
      look.vy += (dy * f - look.vy) * e; look.vp += (dp * f - look.vp) * e; ly = look.y += look.vy; lp = look.p += look.vp
    }
    qHd.setFromEuler(e1.set(lp, ly, o[15], 'YXZ')); makeRoom(dt); J.neck.quaternion.copy(Q0).slerp(qHd, 0.45); J.head.quaternion.copy(J.neck.quaternion).invert().multiply(qHd)
    qN.copy(qC).multiply(J.neck.quaternion); qHd.premultiply(qC)
    W.head.set(0, D.neckLen, 0).applyQuaternion(qN).add(W.neck)
    for (let k = 0; k < BALLS; k++) ball8[k].set(HEAD[k * 4], HEAD[k * 4 + 1], HEAD[k * 4 + 2]).applyQuaternion(qHd).add(W.head)
    // arms
    for (let i = 0; i < 2; i++) {
      const sd = i ? -1 : 1, c = ARM[i], h = hold[i], cl = i ? J.rClav : J.lClav, sh = i ? J.rSh : J.lSh, el = i ? J.rEl : J.lEl, wr = i ? J.rWr : J.lWr
      a.set(sd * (clavX + shX), clavY, 0).applyQuaternion(qC).add(W.chest) // shoulder at rest
      tgt.set(o[c], o[c + 1], o[c + 2]).applyQuaternion(qC).add(a)
      const g = reach[i]
      if (g.w > 0) stretch(g, a, UP + FO, sd)
      if (headHold.w > 0) { b.set(sd * 0.225, 0.2, 0.05).applyQuaternion(qHd).add(W.head); tgt.lerp(b, headHold.w) }
      if (h.w > 0) tgt.lerp(b.set(h.x, h.y, h.z), h.w)
      if (tgt.y < 0.055) tgt.y = 0.055
      // the collar bone lifts and reaches with the arm
      b.copy(tgt).sub(a).applyQuaternion(qi.copy(qC).invert()); rest.copy(a)
      const r = 1 / (UP + FO), lift = sm(0.1, 1, b.y * r)
      cl.quaternion.setFromEuler(e1.set(0, -sd * 0.28 * clamp(b.z * r, -0.4, 1), sd * 0.4 * lift, 'XYZ'))
      qK.copy(qC).multiply(cl.quaternion)
      W.sh[i].set(sd * clavX, clavY, 0).applyQuaternion(qC).add(W.chest).add(b.set(sd * shX, 0, 0).applyQuaternion(qK))
      tgt.addScaledVector(rest.sub(W.sh[i]), -(1 - h.w) * (1 - headHold.w)); if (tgt.y < 0.055) tgt.y = 0.055 // a free hand moves along with the shoulder
      a.copy(tgt).sub(W.sh[i]).applyQuaternion(qi.copy(qK).invert())
      b.set(o[c + 3], o[c + 4], o[c + 5]); if (headHold.w > 0) b.lerp(z.set(sd, -0.1, 0.25), headHold.w)
      const bend = limb(a, b, UP, FO, false, sh.quaternion, W.sh[i], qK, 0.05)
      swivel(p2.copy(bent[i]), dt, a, UP, FO, false, sh.quaternion); if (dt >= 0) bent[i].copy(now)
      qF.copy(qK).multiply(sh.quaternion)
      W.el[i].set(0, -UP, 0).applyQuaternion(qF).add(W.sh[i])
      qF.multiply(q1.setFromAxisAngle(X, -bend))
      W.wr[i].set(0, -FO, 0).applyQuaternion(qF).add(W.el[i])
      qClav[i].copy(qK)
    }
    guard(dt)
    for (let i = 0; i < 2; i++) {
      const sd = i ? -1 : 1, c = ARM[i], h = hold[i], sh = i ? J.rSh : J.lSh, el = i ? J.rEl : J.lEl, wr = i ? J.rWr : J.lWr
      qK.copy(qClav[i]); qi.copy(qK).invert()
      a.subVectors(W.wr[i], W.sh[i]).applyQuaternion(qi); b.subVectors(W.el[i], W.sh[i]).applyQuaternion(qi)
      const bend = bones(a, b, UP, FO, false, sh.quaternion, true)
      qF.copy(qK).multiply(sh.quaternion)
      W.el[i].set(0, -UP, 0).applyQuaternion(qF).add(W.sh[i])
      qF.multiply(q1.setFromAxisAngle(X, -bend))
      W.wr[i].set(0, -FO, 0).applyQuaternion(qF).add(W.el[i])
      // palm: towards the ball, or flat on the grass
      const pw = clamp(mix(mix(o[c + 6], 1, reach[i].w), h.palm, h.w), -1, 1) * (1 - headHold.w)
      let ta = 0, xa = 0
      const pt = palmTo[i], pk = mix(Math.abs(pw), 1, pt.w)
      if (pk) {
        a.set(0, pw < 0 ? -1 : 0, pw < 0 ? 0 : 1).lerp(pt.v, pt.w).applyQuaternion(qi.copy(qF).invert())
        ta = clamp(Math.atan2(sd * a.z, -sd * a.x), -1.7, 2.2) * pk
        xa = clamp(Math.atan2(-a.y, Math.hypot(a.x, a.z)), -0.5, 1.15) * pk
      }
      if (dt >= 0) { const w = 1 - Math.exp(-dt * 16); ta = twist[i] += (ta - twist[i]) * w; xa = ext[i] += (xa - ext[i]) * w }
      if (xa) { let free = 9; for (let k = 0; k < BALLS; k++) free = Math.min(free, W.wr[i].distanceTo(ball8[k]) - HEAD[k * 4 + 3]); xa *= sm(0.1, 0.25, free) } // next to the head the hand stays in line with the forearm
      q2.setFromAxisAngle(Y, ta * 0.5)
      el.quaternion.setFromAxisAngle(X, -bend).multiply(q2)
      wr.quaternion.copy(q2).multiply(q1.setFromEuler(e1.set(0, 0, sd * xa)))
      const wt = wristTo[i]; if (wt.lengthSq() > 1e-8) wr.quaternion.multiply(q1.setFromEuler(e1.set(wt.x, wt.y, wt.z)))
      W.tip[i].set(0, -PALM, 0).applyQuaternion(qF.multiply(q2).multiply(wr.quaternion)).add(W.wr[i])
    }
    // legs
    for (let i = 0; i < 2; i++) {
      const sd = i ? -1 : 1, c = LEG[i], f = feet[i], hip = i ? J.rHip : J.lHip, kn = i ? J.rKnee : J.lKnee, an = i ? J.rAnk : J.lAnk, toe = i ? J.rToe : J.lToe
      const H = W.hip[i].set(sd * hipX, hipY, 0).applyQuaternion(qH).add(holder.position)
      tgt.set(o[c], o[c + 1], o[c + 2]).applyQuaternion(qH).add(H)
      if (kick[i].w > 0) stretch(kick[i], H, LEGLEN * 0.96, 0)
      let heel = 0
      if (f.w > 0) {
        // planted on the ball of the foot; the heel comes up when the leg runs out of length
        const sy = Math.sin(f.yaw), cy = Math.cos(f.yaw)
        const ankle = (th) => { const s = Math.sin(th), k = Math.cos(th), bk = toeY * s - toeZ * k; return b.set(f.x + sy * bk, SOLE + f.y + toeY * k + toeZ * s, f.z + cy * bk) }
        heel = f.heel
        const far = LEGLEN * 0.955
        if (ankle(heel).distanceTo(H) > far) {
          let lo = heel, hi = 1.25
          for (let j = 0; j < 9; j++) { const md = (lo + hi) / 2; if (ankle(md).distanceTo(H) > far) lo = md; else hi = md }
          heel = hi; ankle(heel)
        }
        if (dt >= 0) { if (heel < heels[i] - 9 * dt) { heel = heels[i] - 9 * dt; ankle(heel) } heels[i] = heel } // and comes down again gently
        tgt.lerp(b, f.w)
        q2.setFromEuler(e1.set(heel, f.yaw, 0, 'YXZ'))
      }
      if (tgt.y < 0.062) tgt.y = 0.062
      for (let pass = 0; pass < 3; pass++) {
        a.copy(tgt).sub(H).applyQuaternion(qi.copy(qH).invert())
        b.set(o[c + 3], o[c + 4], o[c + 5])
        const bend = limb(a, b, TH, SH, true, hip.quaternion, H, qH, 0.058)
        swivel(p2.copy(bent[2 + i]), dt, a, TH, SH, true, hip.quaternion)
        kn.quaternion.setFromAxisAngle(X, bend)
        qL.copy(qH).multiply(hip.quaternion)
        W.kn[i].set(0, -TH, 0).applyQuaternion(qL).add(H)
        qL.multiply(kn.quaternion)
        W.an[i].set(0, -SH, 0).applyQuaternion(qL).add(W.kn[i])
        an.quaternion.setFromAxisAngle(X, o[c + 6])
        if (f.w > 0) {
          q1.copy(qL).invert().multiply(q2) // foot flat on the grass, as far as the ankle allows
          const ang = 2 * Math.acos(clamp(Math.abs(q1.w), 0, 1)); if (ang > 0.95) q1.slerp(Q0, 1 - 0.95 / ang)
          an.quaternion.slerp(q1, f.w)
        }
        toe.quaternion.setFromAxisAngle(X, -clamp(heel, 0, 0.9) * f.w)
        W.toe[i].set(0, -toeY, toeZ).applyQuaternion(qF.copy(qL).multiply(an.quaternion)).add(W.an[i])
        const own = sm(0.4, 1, f.w), under = 0.004 - Math.min(W.toe[i].y - 0.027, b.set(0, -toeY - 0.02, toeZ + 0.045).applyQuaternion(qF).y + W.an[i].y)
        if (own > 0) tgt.addScaledVector(b.set(f.x, SOLE + f.y, f.z).sub(W.toe[i]), own) // a planted foot stays where it is
        if (under > 0) tgt.y += under * (1 - own) // toes of a free one stay out of the grass
      }
      if (dt >= 0) bent[2 + i].copy(now)
    }
  }

  /* ======================================================================
     Plan: one save attempt
     Written for a dive to +x (his left). `lead` = the arm and leg on that side, `trail` = the others;
     dives to the other side are mirrored at the end.
     ====================================================================== */
  let plan = null, tau = 0, lag = 0
  const c0 = new Float32Array(N), cv = new Float32Array(N)

  function start (sd) { // the pose and speed he is in right now, as seen by the plan
    if (sd > 0) { c0.set(out); cv.set(vel) } else { mirror(out, c0); mirror(vel, cv) }
    const part = ([o, len]) => [-lead0, Array.from(c0.subarray(o, o + len)), Array.from(cv.subarray(o, o + len))]
    const f = [foot[0], foot[1]]; if (sd < 0) f.reverse()
    return { rot: part(GROUPS[0]), trunk: part(GROUPS[1]), neck: part(GROUPS[2]), lead: part(GROUPS[3]), trail: part(GROUPS[4]), legL: part(GROUPS[5]), legT: part(GROUPS[6]),
      feet: f.map((q) => ({ a: -lead0, x: q.x * sd, z: q.z, y0: q.y, yaw: q.yaw * sd, heel: q.heel })), x: c0[0], y: c0[1], z: c0[2], v: [cv[0], cv[1], cv[2]] }
  }
  let lead0 = 0.65

  // the last part of every plan: from lying on his side, over knee and hand, to his feet. Returns the end time.
  function getUp (k, S, t, x1, z1, quick) {
    for (const l of [k.pel, k.rot, k.trunk, k.neck, k.lead, k.trail, k.legL, k.legT]) while (l.length && last(l)[0] > t - 0.04) l.pop()
    const s = quick, x2 = x1 - 0.1, x3 = x1 - 0.2, x4 = x1 - 0.34
    const z2 = z1 + 0.3 * sm(1.3, 0.7, Math.abs(x1 - halfW)) // next to a post: comes up in front of it
    const t1 = t + 0.26 * s, t2 = t + 0.56 * s, t3 = t + 0.86 * s, t4 = t + 1.2 * s
    k.pel.push([t, [x1, k.lieY, z1]], [t1, [x2, 0.27, mix(z1, z2, 0.6) + 0.03]], [t2, [x3, 0.47, z2 + 0.05]], [t3, [x4 + 0.06, 0.66, z2 + 0.06]], [t4, [x4, 0.83, z2 + 0.06]])
    k.rot.push([t, [0.05, -1.5, 0.12, 0.05]], [t1, [-0.05, -1.0, 0.62, 0.35]], [t2, [-0.2, -0.24, 0.2, 0.92]], [t3, [-0.18, -0.02, 0, 0.6]], [t4, [-0.12, 0, 0, 0.12]])
    k.trunk.push([t, [0.05, 0, 0.1, 0.05, 0, 0.05]], [t1, [0.22, 0.1, 0.3, 0.12, 0.1, 0.12]], [t2, [0.34, 0, 0.06, 0.16, 0, 0.02]], [t3, [0.34, 0, 0, 0.16, 0, 0]], [t4, [0.12, 0, 0, 0.05, 0, 0]])
    k.neck.push([t1, [-0.15, 0, 0]], [t2, [-0.35, 0, 0]], [t4, [-0.05, 0, 0]])
    k.lead.push([t, [0.08, 0.32, 0.38, 0, -1, 0.3, -1]], [t1, [0.06, 0.02, 0.42, 0, -0.9, -0.4, -1]], [t2, [0.08, -0.14, 0.48, 0.5, -0.5, -0.5, -1]], [t3, [0.1, -0.38, 0.32, 0.6, -0.3, -0.7, 0]], [t4, [0.09, -0.5, 0.12, 0.4, -0.1, -1, 0]])
    k.trail.push([t, [0.12, -0.05, 0.42, -0.7, -0.5, 0.1, -1]], [t1, [0.1, -0.12, 0.46, -0.7, -0.5, -0.2, -1]], [t2, [-0.06, -0.24, 0.42, -0.7, -0.4, -0.4, -0.4]], [t3, [-0.1, -0.42, 0.25, -0.6, -0.3, -0.7, 0]], [t4, [-0.09, -0.5, 0.12, -0.4, -0.1, -1, 0]])
    k.legL.push([t, [0.02, -0.62, 0.12, 0, 0.1, 1, 0.5]], [t1, [0, -0.52, -0.1, 0.1, 0, 1, 0.7]], [t2, [0.02, -0.53, -0.02, 0.05, 0, 1, 0.95]], [t3, [0.03, -0.6, -0.05, 0.1, 0, 1, 0.1]])
    k.legT.push([t, [0.04, -0.55, 0.28, 0, 0.3, 1, 0.4]], [t1, [-0.02, -0.38, 0.3, -0.2, 0.3, 1, 0.1]], [t2, [-0.08, -0.36, 0.22, -0.2, 0.2, 1, 0]], [t3, [-0.03, -0.6, 0.05, -0.1, 0, 1, 0]])
    // the hands push, the far foot comes under him first, then the near one
    k.holdL.push({ a: t + 0.1 * s, b: t1 - 0.04 * s, c: t2 + 0.02, d: t3 - 0.06 * s, x: x2 + 0.5, y: 0.055, z: z2 + 0.3, palm: -1 })
    k.holdT.push({ a: t - 0.02 * s, b: t1 - 0.1 * s, c: t2 - 0.12 * s, d: t2 + 0.14 * s, x: x2 + 0.24, y: 0.055, z: z2 + 0.47, palm: -1 })
    S.feet[1].push({ a: t2 - 0.08 * s, b: 99, x: x4 - 0.16, z: z2 + 0.2, yaw: -0.25, heel: 0.05, step: 0 })
    S.feet[0].push({ a: t3 - 0.06 * s, b: 99, x: x4 + 0.17, z: z2 + 0.12, yaw: 0.15, heel: 0.05, step: 0 })
    return t4
  }

  // split-step: a small hop that lands (wide, on the balls of the feet) as the ball is about to be hit
  function split (k, S, tL, x, wide = 0.05) {
    const t0 = -lead0, tGo = tL; tL = Math.min(tL, 0.03) // never later than the strike; a slow ball he then waits for on his toes
    const tH = tL - 0.19, hop = tH > t0 + 0.14
    const [L, T] = S.f0
    L.b = hop ? tH + 0.01 : t0 + 0.02; T.b = hop ? tH : t0 + 0.02
    S.feet = [[L], [T]]
    if (hop) {
      k.pel.push([tH - 0.07, [mix(S.x, x, 0.1), S.y - 0.05, S.z]], [tL - 0.08, [mix(S.x, x, 0.6), S.y + 0.045, S.z + 0.02]])
      for (let t = tL + 0.08, i = 0; t < tGo - 0.1; t += 0.17, i++) k.pel.push([t, [mix(S.x, x, 0.6) + i * 0.02 + (i % 2 ? 0.02 : -0.02), S.y - (i % 2 ? 0.03 : 0.07), S.z + 0.02]])
      S.feet[0].push({ a: tL + 0.01, x: L.x + wide, z: L.z + 0.03, yaw: 0.18, heel: 0.16, step: 0.055 })
      S.feet[1].push({ a: tL - 0.01, x: T.x - wide, z: T.z + 0.03, yaw: -0.18, heel: 0.16, step: 0.05 })
      // small quick steps on the spot, one foot after the other, towards the ball
      for (let t = tL + 0.06, i = 0; t < tGo - 0.24; t += 0.17, i++) {
        const f = last(S.feet[i % 2]); f.b = Math.max(t, f.a + 0.02)
        S.feet[i % 2].push({ ...f, a: f.b + 0.14, b: undefined, x: f.x + 0.045, heel: 0.2, step: 0.045 })
        k.lead.push([t + 0.07, [0.2, -0.1 - (i % 2) * 0.06, 0.34, 0.8, -0.55, -0.2, 0.7]]); k.trail.push([t + 0.07, [-0.2, -0.16 + (i % 2) * 0.06, 0.34, -0.8, -0.55, -0.2, 0.7]])
        k.rot.push([t + 0.07, [0.02, i % 2 ? 0.05 : -0.05, 0, 0.24]])
      }
      k.lead.push([tL - 0.07, [0.24, -0.08, 0.32, 0.8, -0.55, -0.2, 0.7]]); k.trail.push([tL - 0.07, [-0.24, -0.08, 0.32, -0.8, -0.55, -0.2, 0.7]])
    }
    return hop
  }
  const last = (l) => l[l.length - 1]

  function finish (k, S, sd, end, tC, saved) {
    const pl = { sd, end, tC, saved, air: k.air, thud: k.thud, tr: [], feet: S.feet, hold: [k.holdL, k.holdT], reach: k.reach, kick: k.kick, twist: k.twist }
    for (const f of S.feet) for (const s of f) if (s.b === undefined) s.b = 99
    pl.tr.push([PEL, track(k.pel)], [ROT, track(k.rot)], [TRUNK, track(k.trunk)], [NECK, track(k.neck)], [ARM[0], track(k.lead)], [ARM[1], track(k.trail)], [LEG[0], track(k.legL)], [LEG[1], track(k.legT)])
    // where a foot leaves the grass or comes back to it, the free leg takes over exactly from the planted one
    pl.sd = 1
    for (let i = 0; i < 2; i++) {
      const keys = i ? k.legT : k.legL
      const fit = (t) => {
        read(pl, t, probe); feet[i].w = 1; apply(probe, -1, bp, 0)
        a.copy(W.an[i]).sub(W.hip[i]).applyQuaternion(qi.copy(qH).invert())
        const c = LEG[i], key = [t, [a.x, a.y, a.z, probe[c + 3], probe[c + 4], probe[c + 5], probe[c + 6]]]
        for (let j = keys.length - 1; j > 0; j--) if (Math.abs(keys[j][0] - t) < 0.07) keys.splice(j, 1)
        keys.push(key)
      }
      const short = (t, s) => { read(pl, t, probe); feet[i].w = 1; apply(probe, -1, bp, 0); const g = feet[i], bk = toeY * Math.sin(1.2) - toeZ * Math.cos(1.2); b.set(g.x + Math.sin(g.yaw) * bk, SOLE + toeY * Math.cos(1.2) + toeZ * Math.sin(1.2), g.z + Math.cos(g.yaw) * bk); return b.distanceTo(W.hip[i]) - LEGLEN * 0.945 }
      S.feet[i].forEach((s, j) => {
        const nx = S.feet[i][j + 1]
        if (s.b < 90 && nx && !nx.step) {
          for (let g = 0; g < 12; g++) { const e = short(s.b, s); if (e < 0) break; if (i === 0 && s.step) s.x += e * 1.3 + 0.004; else if (s.b > s.a + 0.03) s.b -= 0.015 }
          fit(s.b)
        }
        if (j && !s.step) fit(s.a)
      })
    }
    pl.tr[6][1] = track(k.legL); pl.tr[7][1] = track(k.legT); pl.sd = sd
    return pl
  }
  function begin (sd) {
    const S = start(sd), k = { pel: [[-lead0, [S.x, S.y, S.z], S.v]], rot: [S.rot], trunk: [S.trunk], neck: [S.neck], lead: [S.lead], trail: [S.trail], legL: [S.legL], legT: [S.legT], holdL: [], holdT: [], reach: [null, null], kick: [null, null], twist: null, lieY: 0.17, thud: 99 }
    S.f0 = S.feet
    return [S, k]
  }

  // not going to stop it: from the moment he reads the shot (a fifth of a second after the strike) he throws whatever he
  // still can at the ball, without changing where the body is flying. miss = the ball as it goes by { x, y, t }
  function regret (k, S, sd, x, y, miss, end, kind) {
    const bx = miss.x * sd, a0 = Math.min(kind === 'jump' ? Math.max(0.17, k.air[0] - 0.06) : 0.17, miss.t - 0.22) // from a crouch the arms come up with the jump
    const t = { a: a0, b: Math.max(a0 + 0.2, miss.t - 0.02), c: miss.t + 0.07, d: Math.max(miss.t + 0.3, Math.min(end, miss.t + 0.4)) }
    const at = { ...t, x: bx, y: Math.max(0.12, miss.y), z: 0.62, stop: 0.36 + miss.more }
    const dx = bx - x, side = dx < 0 ? 1 : 0 // the arm on the ball's side: 0 = near (+x), 1 = far
    if (kind === 'dive') {
      if (dx > 0.35) { // right way: full stretch. The upper hand goes for it; the lower one too if the ball is out there, else it stays stretched along his line
        k.reach[1] = { ...at, stop: at.stop - 0.04, min: 0.66 }; k.holdL.length = k.holdT.length = 0
        if (miss.y < y + 0.35) k.reach[0] = { ...at, a: t.a + 0.03, min: 0.72 }
        else { k.lead = k.lead.filter((e) => e[0] < miss.t - 0.12 || e[0] > miss.t + 0.12); k.lead.push([miss.t, [0.3, 0.44, 0.1, 0.6, -0.4, 0.5, 1]]) }
        return
      }
      // wrong way: twists back, the upper arm goes over to it, and the upper leg if it is low
      const w = sm(0.3, 1.2, -dx)
      k.trail = k.trail.filter((e) => e[0] < a0 + 0.03 || e[0] > t.d - 0.08); k.trail.push([miss.t, [-0.36, 0.02, 0.3, -0.6, -0.7, 0, 0.6]]) // he drops the idea of going over the top
      k.reach[1] = at; k.holdT.length = 0; k.twist = { ...t, b: t.b + 0.03, v: [0.1, -0.24 * w, 0.2 + 0.12 * w, 0.06, -0.24 * w, 0.14 + 0.12 * w] }
      if (miss.y < 1) k.kick[1] = { ...at, a: t.a + 0.04, stop: 0.3 + miss.more }
    } else {
      // rooted to the spot: leans over and sticks out the arm on that side, the other one follows if the ball is not far
      const s = side ? 1 : -1, w = sm(0.2, 0.9, Math.abs(dx))
      k.reach[side] = at; if (Math.abs(dx) < 0.45) k.reach[1 - side] = { ...at, a: t.a + 0.03, stop: at.stop + 0.05 }
      // and turns after the ball as it goes past; from a deep crouch he rears up
      const up = kind === 'jump' ? 0 : sm(0.9, 0.3, y)
      k.twist = { ...t, c: Math.max(t.b + 0.05, Math.min(miss.t + 0.45, end - 0.35)), d: Math.max(t.b + 0.45, Math.min(miss.t + 0.95, end)), v: [0.04 - 0.34 * up, -s * 0.3 * w, s * 0.2 * w, -0.2 * up, -s * 0.28 * w, s * 0.14 * w] }
      if (k.reach[0]) k.holdL.length = 0; if (k.reach[1]) k.holdT.length = 0
    }
  }

  // aim: where the ball meets the hands { x, y, z } (or where he reaches for it in vain); tC = when
  function dive (sd, aim, tC, saved, v, fate) {
    const [S, k] = begin(sd), bx = aim.x * sd, by = aim.y, one = saved && v.one, L = one ? 1.05 : 1.03 // one: full stretch with one hand
    const hi = sm(1.0, 1.9, by), lo = sm(0.85, 0.35, by), far = sm(1.2, 2.8, bx - S.x)
    // body line at the moment of contact
    let ex = clamp((bx - S.x) * 0.5, 0.3, 0.93), yC = clamp(by - Math.sqrt(L * L - ex * ex), 0.3 + 0.44 * sm(0.45, 1.25, by), mix(0.8, 1.36, hi))
    const dy = by - yC; ex = Math.sqrt(Math.max(0.12, L * L - dy * dy))
    const xC = Math.min(Math.max(bx - ex, S.x + 0.12), S.x + (saved ? 2.85 : 2.5)), rollC = -clamp(Math.atan2(bx - xC, dy), 0.3, 1.5)
    const Tf = mix(mix(0.32, 0.25, lo), 0.37, hi) + v.a * 0.02 + far * 0.02
    const hT = mix(mix(0.66, 0.54, lo), 0.76, hi), d = xC - S.x
    const vx = clamp(d / (Tf + 0.34), 0.7, 4.3), gx = d - vx * Tf, xT = xC - vx * Tf, vy = (yC - hT) / Tf + G * Tf / 2
    const two = gx > 0.72, tT = tC - Tf, tP = tT - (two ? 0.19 : 0.2), tL = Math.max(tT - (two ? 0.5 : 0.37), -lead0 + 0.06)
    const z0 = S.z, zT = 0.42, zC = 0.47, vz = (zC - zT) / Tf
    split(k, S, tL, S.x + 0.05 * gx)
    // drop and load, then drive over the near leg
    const yLow = mix(mix(0.6, 0.52, lo), 0.57, hi)
    k.pel.push([tL + 0.02, [S.x + 0.07 * gx, S.y - 0.06, mix(z0, zT, 0.3)]], [mix(tL, tP, 0.85), [S.x + (two ? 0.4 : 0.3) * gx, yLow, mix(z0, zT, 0.7)]], [tT, [xT, hT, zT], [vx, vy, vz]])
    // free fall until the side meets the grass; the last bit is taken up by arm, hip and ribs
    const lie = k.lieY
    let dt = 0.02; const yAt = (q) => hT + vy * q - G * q * q / 2
    const vG = (q) => Math.max(0.6, G * q - vy)
    while (yAt(dt) > lie + 0.04 * vG(dt) + 0.015 || G * dt < vy) dt += 0.002
    const tG = Math.max(tT + dt, 0), v1 = vG(dt), yG = yAt(dt), xG = xT + vx * dt, zG = zT + vz * dt
    k.pel.push([tG, [xG, yG, zG], [vx, -v1, vz]])
    const tB = tG + clamp(2.4 * (yG - lie) / v1, 0.06, 0.12), run = vx * 0.13
    const bounce = 0.012 * v1
    k.pel.push([tB, [xG + vx * (tB - tG) * 0.86, lie - 0.005, zG + 0.03], [vx * 0.66, 0, vz]], [tB + 0.1, [xG + vx * (tB - tG) * 0.86 + run * 0.42, lie + bounce, zG + 0.05]], [tB + 0.22, [xG + vx * (tB - tG) * 0.86 + run * 0.7, lie, zG + 0.06]], [tB + 0.42, [xG + vx * (tB - tG) * 0.86 + run * 0.8, lie, zG + 0.06]])
    const xL = xG + vx * (tB - tG) * 0.86 + run * 0.8, zL = zG + 0.06
    k.thud = tG; k.air = [tT, tG]

    const hipH = hT + hipY - 0.18, fx = Math.max(xT + 0.04 - Math.sqrt(Math.max(0.02, LEGLEN * LEGLEN * 0.96 - hipH * hipH)), S.x + 0.02), fz = zT + 0.2
    // whole body: the lean starts at the pelvis, chest and head arrive a little earlier, legs a little later
    const rT = -clamp(Math.atan2(xT - fx, hipH) * 0.85, 0.35, 1.05), rG = Math.min(rollC - 0.08, -1.36)
    k.rot.push([tL + 0.05, [0.06, 0.05, 0, 0.3]], [tP, [0.2, -0.2, 0, 0.32]], [tT, [0.3 + v.b * 0.08, rT, 0.06, 0.1]], [tC, [0.16, rollC, 0.04, -0.05]])
    if (tG > tC + 0.05) k.rot.push([tG, [0.06, rG, 0.02, -0.04]])
    k.rot.push([Math.max(tB, tC + 0.06), [0.04, -1.53, 0.06 + v.c * 0.08, 0]], [tB + 0.25, [0.04, -1.5, 0.12, 0.04]])
    k.trunk.push([tL + 0.04, [0.34, 0, 0, 0.12, 0, 0]], [tP - 0.02, [0.3, 0.12, -0.1, 0.1, 0.1, -0.06]], [tT - 0.03, [0.06, 0.2, -0.16, 0, 0.14, -0.1]], [tC - 0.02, [-0.16, 0.04, -0.02 + hi * 0.05, -0.12, 0.02, 0]])
    if (tG > tC + 0.05) k.trunk.push([tG, [-0.06, 0, 0.1, -0.05, 0, 0.08]])
    k.trunk.push([Math.max(tB, tC + 0.05) + 0.03, [0.04, 0, 0.16, 0.02, 0, 0.1]], [tB + 0.28, [0.06, 0, 0.12, 0.05, 0, 0.06]])
    k.neck.push([tP, [-0.1, 0, 0]], [tT, [0, 0, -0.05]], [tC, [0, 0, 0.12]], [tB + 0.04, [0.05, 0, 0.35]], [tB + 0.3, [0, 0, 0.18]])
    // near hand goes first, by the short way; the far hand swings up and over the top
    const lx = lo * 0.05, ep = mix(0.1, 0.5, sm(0.6, 1.5, by)) // the lower the ball, the less his elbow may point down
    k.lead.push([tL + 0.05, [0.22, -0.27, 0.24, 0.7, -0.5, -0.5, 0.4]], [tP + 0.02, [0.3, -0.18, 0.3, 0.5, -0.8, -0.2, 0.6]], [tT - 0.01, [0.24 + lx, 0.3, 0.33, 0.7, -0.4, 0.1, 1]], [tC - 0.1, [0.2, 0.48, 0.2, 0.7, 0, 0.5, 1]], [tC, [0.17, 0.52, 0.12, 0.7, 0, 0.5, 1]])
    k.trail.push([tL + 0.06, [-0.24, -0.25, 0.2, -0.7, -0.5, -0.5, 0.4]], [tP + 0.05, [-0.12, -0.26, 0.32, -0.6, -0.7, -0.2, 0.5]], [tT + 0.03, [-0.18, 0.14, 0.43, -0.9, -0.2, 0, 0.9]], [tC, one && !v.top ? [-0.32, 0.2, 0.34, -0.6, -0.6, 0.1, 0.6] : [-0.12, 0.5, 0.2, -0.8, 0, 0.4, 1]])
    k.lead.push([Math.max(tG, tC + 0.06), [0.24, 0.4, 0.28, 0.3, -0.5, 0.7, 0]], [tB + 0.2, [0.08, 0.3, 0.42, 0, -1, 0.4, -0.8]])
    k.trail.push([Math.max(tG, tC + 0.08), [-0.04, 0.12, 0.48, -0.8, -0.4, 0.2, 0]], [tB + 0.12, [0.1, 0.0, 0.48, -0.8, -0.5, 0.1, -0.8]], [tB + 0.3, [0.13, -0.06, 0.46, -0.8, -0.5, 0.1, -1]])
    // legs: the near one pushes and trails behind, the far knee drives up, then they scissor and settle
    const kn = 0.44 + v.c * 0.05 + lo * 0.17
    k.legL.push([tP, [0, -0.7, 0, 0.1, 0, 1, 0]], [tT, [-0.05, -0.8, -0.04, 0.1, 0, 1, 0.55]], [tT + 0.14, [-0.05, -0.76, -0.12, 0.1, 0, 1, 0.75]], [Math.max(tC, tT + 0.2) + 0.04, [-0.02, -0.72, -0.16, 0.1, -0.1, 1, 0.7]], [Math.max(tG, tT + 0.3) + 0.06, [0.0, -0.74, 0.02, 0, 0, 1, 0.6]], [tB + 0.16, [0.03, -0.7, 0.1, 0, 0.1, 1, 0.5]], [tB + 0.34, [0.02, -0.66, 0.12, 0, 0.1, 1, 0.5]])
    k.legT.push([tP, [0, -0.7, 0, -0.1, 0, 1, 0]], [tT + 0.02, [0.08, -kn, 0.3, -0.1, 0.3, 1, 0.3]], [tT + 0.16, [0.04, -kn - 0.05, 0.22, -0.2, 0.2, 1, 0.5]], [Math.max(tC, tT + 0.22) + 0.06, [-0.08, -0.68, 0.04, -0.2, 0, 1, 0.65]], [Math.max(tG, tT + 0.32) + 0.05, [-0.16, -0.72, 0.1, -0.2, 0, 1, 0.55]], [tB + 0.2, [0.03, -0.66, 0.2, -0.1, 0.2, 1, 0.45]], [tB + 0.36, [0.04, -0.58, 0.27, 0, 0.3, 1, 0.4]])

    // feet: near foot steps out ~45° forward and pushes; two-step dives bring the far foot in first
    const L1 = last(S.feet[0]), T1 = last(S.feet[1])
    if (two) {
      T1.b = Math.max(tL + 0.03, T1.a + 0.02); S.feet[1].push({ a: tL + 0.19, b: tT - 0.14, x: Math.max(fx - 0.5, T1.x + 0.1), z: zT + 0.06, yaw: 0.25, heel: 0.3, step: 0.07 })
      L1.b = Math.max(tL + 0.1, L1.a + 0.02)
    } else { L1.b = Math.max(tL + 0.03, L1.a + 0.015); T1.b = Math.max(tT - 0.15 + lo * 0.13, T1.a + 0.03) }
    S.feet[0].push({ a: tP, b: tT + 0.005, x: fx, z: fz, yaw: 0.5, heel: 0.1, step: 0.06 + v.c * 0.02 })

    // hands on the ball
    if (aim.hands !== 0) {
      const ll = Math.hypot(bx - xC, dy), ux = (bx - xC) / ll, uy = dy / ll, sp = one ? 0 : 0.1, wx = bx - ux * 0.075, wy = by - uy * 0.075, wz = aim.z - 0.12
      const at = (s) => ({ a: tC - 0.17, b: tC, c: tC + 0.015, d: tC + 0.2, x: wx - uy * sp * s, y: Math.max(0.075, wy + ux * sp * s), z: wz, palm: 1 })
      // the ball pushes the hands back a little
      const give = (h) => ({ ...h, a: tC, b: tC + 0.07, c: tC + 0.07, d: tC + 0.24, x: h.x + 0.05, y: Math.max(0.07, h.y - 0.01), z: h.z - 0.09 })
      if (!one || !v.top) { const h = at(-1); k.holdL.push(h); if (saved) k.holdL.push(give(h)) }
      if (!one || v.top) { const h = at(1); k.holdT.push(h); if (saved) k.holdT.push(give(h)) }
    }

    if (aim.miss) { regret(k, S, sd, xC, yC, aim.miss, tB + 0.1, 'dive') }
    // on the grass
    let tU = tB + 0.24
    if (fate === 'goal') {
      // beaten: looks back, slaps the grass, stays down for a moment
      const n = v.a > 0.3 ? 2 : 1
      for (let i = 0; i < n; i++) {
        const t = tB + 0.4 + i * 0.3
        k.trail.push([t - 0.04, [0.12, 0.28, 0.4, -0.8, -0.2, 0.2, -1]], [t + 0.16, [0.18, 0.02, 0.44, -0.8, -0.4, 0.1, -1]])
        k.holdT.push({ a: t + 0.0, b: t + 0.09, c: t + 0.14, d: t + 0.28, x: xL + 0.42, y: 0.055, z: zL + 0.42, palm: -1 })
      }
      tU = tB + 0.44 + n * 0.3
      k.trunk.push([tU - 0.2, [0.16, 0.08, 0.2, 0.12, 0.05, 0.12]]); k.neck.push([tU - 0.3, [0.35, 0, 0.36]], [tU, [0.4, 0, 0.36]])
      k.pel.push([tU - 0.3, [xL + 0.005, lie + 0.004, zL]])
    } else if (fate !== 'save') tU += 0.12
    const end = getUp(k, S, tU, xL, zL, fate === 'save' ? 0.78 : fate === 'goal' ? 0.95 : 0.9)
    return finish(k, S, sd, end, tC, saved)
  }

  // ball close to him: a short step, body behind it
  function block (sd, aim, tC, saved, v, fate) {
    const [S, k] = begin(sd), bx = aim.x * sd, by = aim.y, low = by < 0.44
    const lo = sm(1.2, 0.62, by), dn = sm(0.45, 0.15, by), dx = clamp(bx - S.x, 0, 0.85), xC = S.x + dx * 0.84, tP = tC - 0.17, tL = Math.max(tC - 0.36, -lead0 + 0.06)
    const hz = aim.z - 0.12, tE = tC + (low ? 1.0 : 0.75)
    split(k, S, tL, S.x + dx * 0.1, 0.03)
    const [L1, T1] = [last(S.feet[0]), last(S.feet[1])]
    L1.b = Math.max(tL + 0.03, L1.a + 0.015); T1.b = Math.max(tC - 0.14, T1.a + 0.03)
    const tilt = -0.1 - dx * 0.22
    if (low) {
      // long barrier: one knee goes down next to the other foot, hands scoop in front
      const yk = mix(0.5, 0.42, dn), kx = Math.max(xC + 0.22, bx + 0.3) // the front knee stays out of the ball's way
      k.pel.push([tL + 0.02, [S.x + dx * 0.1, S.y - 0.06, S.z]], [tC, [xC, yk + 0.02, S.z + 0.1], [0.1, -0.25, 0]], [tC + 0.13, [xC, yk - 0.02, S.z + 0.06]], [tC + 0.4, [xC, yk, S.z + 0.07]], [tE, [xC, 0.83, S.z + 0.1]])
      k.rot.push([tP, [0.05, tilt * 0.5, 0, 0.5]], [tC, [0.05, tilt, 0, mix(0.5, 0.68, dn)]], [tC + 0.4, [0, tilt * 0.4, 0, 0.55]], [tE, [0, 0, 0, 0.12]])
      k.trunk.push([tP, [0.4, 0, 0, 0.18, 0, 0]], [tC, [mix(0.36, 0.5, dn), 0, -0.04, 0.22, 0, 0]], [tC + 0.12, [mix(0.44, 0.54, dn), 0, 0, 0.28, 0, 0]], [tC + 0.42, [0.36, 0, 0, 0.16, 0, 0]], [tE, [0.12, 0, 0, 0.04, 0, 0]])
      k.lead.push([tP, [0.02, -0.4, 0.3, 0.7, -0.2, -0.5, 1]], [tC, [-0.05, -0.36, 0.4, 0.8, 0, -0.3, 1]], [tC + 0.2, [-0.04, -0.3, 0.36, 0.8, -0.2, -0.3, 0.6]]); k.trail.push([tP, [-0.02, -0.4, 0.3, -0.7, -0.2, -0.5, 1]], [tC, [0.05, -0.36, 0.4, -0.8, 0, -0.3, 1]], [tC + 0.2, [0.04, -0.3, 0.36, -0.8, -0.2, -0.3, 0.6]])
      k.legL.push([tP, [0, -0.6, 0, 0.6, 0, 1, 0]]); k.legT.push([tP, [0, -0.6, 0, -0.1, -0.4, 1, 0.3]])
      k.legL.push([tE, [0, -0.72, 0, 0.1, 0, 1, 0]]); k.legT.push([tE, [0, -0.72, 0, -0.1, 0, 1, 0]])
      S.feet[0].push({ a: tP, b: tE - 0.02, x: kx, z: S.z + 0.3, yaw: 0.45, heel: 0.03, step: 0.05 })
      S.feet[1].push({ a: tC, b: tC + 0.42, x: xC - 0.1, z: S.z - 0.2, yaw: -0.1, heel: 1.1, step: 0.05 }, { a: tC + 0.72, x: xC - 0.17, z: S.z + 0.18, yaw: -0.15, heel: 0.08, step: 0.05 })
    } else {
      const y = mix(0.75, 0.62, lo)
      k.pel.push([tL + 0.03, [S.x + dx * 0.12, S.y - 0.09, S.z]], [tC - 0.01, [xC, y, S.z + 0.1], [0.3, 0.3 * (1 - lo), 0.1]], [tC + 0.15, [xC + 0.03, y - 0.05, S.z + 0.0]], [tC + 0.34, [xC + 0.03, y - 0.02, S.z - 0.01]], [tE, [xC + 0.02, 0.84, S.z]])
      k.rot.push([tP, [0.08, tilt * 0.5, 0, 0.26]], [tC, [0.04, tilt, 0, 0.16 + lo * 0.16]], [tC + 0.15, [0, tilt * 0.8, 0, 0.1 + lo * 0.2]], [tE, [0, 0, 0, 0.08]])
      k.trunk.push([tP, [0.28, 0, -0.05, 0.1, 0, 0]], [tC, [0.14 + lo * 0.18, 0, -dx * 0.16, 0.06, 0, -dx * 0.1]], [tC + 0.12, [0.26 + lo * 0.16, 0, -dx * 0.1, 0.16, 0, 0]], [tE, [0.1, 0, 0, 0.03, 0, 0]])
      const hy = clamp(by - y - TOP + 0.06, -0.4, 0.4)
      k.lead.push([tP, [0.1, -0.2, 0.3, 0.7, -0.6, -0.2, 0.9]], [tC, [-0.05, hy, 0.44, 0.8, -0.6, 0, 1]], [tC + 0.16, [-0.05, hy - 0.05, 0.3, 0.8, -0.6, -0.2, 0.8]]); k.trail.push([tP, [-0.1, -0.2, 0.3, -0.7, -0.6, -0.2, 0.9]], [tC, [0.05, hy, 0.44, -0.8, -0.6, 0, 1]], [tC + 0.17, [0.05, hy - 0.06, 0.3, -0.8, -0.6, -0.2, 0.8]])
      S.feet[0].push({ a: tP, x: xC + 0.22, z: S.z + 0.24, yaw: 0.22, heel: 0.1, step: 0.05 })
      S.feet[1].push({ a: tC + 0.05, x: xC - 0.2, z: S.z + 0.12, yaw: -0.18, heel: 0.12, step: 0.05 })
    }
    k.lead.push([tE, [0.1, -0.46, 0.18, 0.5, -0.2, -0.9, 0.1]]); k.trail.push([tE, [-0.1, -0.46, 0.18, -0.5, -0.2, -0.9, 0.1]])
    k.neck.push([tC, [0, 0, 0]], [tC + 0.3, [0.1, 0, 0]], [tE, [0, 0, 0]])
    if (aim.hands !== 0) {
      for (const s of [1, -1]) {
        const h = { a: tC - 0.16, b: tC, c: tC + 0.015, d: tC + 0.26, x: bx + s * 0.105, y: Math.max(0.09, by - (low ? 0 : 0.07)), z: hz, palm: 1 }
        const l = s > 0 ? k.holdL : k.holdT
        l.push(h); if (saved) l.push({ ...h, a: tC, b: tC + 0.09, c: tC + 0.1, d: tC + 0.34, z: hz - 0.15, y: Math.max(0.08, h.y - 0.02) })
      }
    }
    if (aim.miss) regret(k, S, sd, xC, by, aim.miss, tE, 'block')
    return finish(k, S, sd, tE, tC, saved)
  }

  // high and close: straight up, one or two hands
  function jump (sd, aim, tC, saved, v, fate) {
    const [S, k] = begin(sd), bx = aim.x * sd, by = aim.y, dx = clamp(bx - S.x, 0, 1.1)
    const lean = clamp(dx * 0.45, 0.04, 0.42), yC = clamp(by - 1.04 * Math.cos(lean), 0.92, 1.38), Tf = mix(0.17, 0.3, sm(0.92, 1.35, yC)), hT = 0.87
    const tT = tC - Tf, vy = (yC - hT) / Tf + G * Tf / 2, air = 2 * vy / G, tG = tT + air, tL = Math.max(tT - 0.34, -lead0 + 0.06), xC = S.x + Math.max(0, dx - 1.0 * Math.sin(lean)), vx = (xC - S.x) * 0.7 / Tf, xT = xC - vx * Tf, xG = xT + vx * air
    split(k, S, tL, S.x, 0.03)
    const [L1, T1] = [last(S.feet[0]), last(S.feet[1])]
    L1.b = tT + 0.005; T1.b = tT - 0.02
    const z1 = S.z + 0.03, tE = tG + 0.62
    k.pel.push([tL + 0.02, [mix(S.x, xT, 0.15), S.y - 0.08, z1]], [tT - 0.15, [mix(S.x, xT, 0.5), 0.58, z1]], [tT, [xT, hT, z1 + 0.03], [vx, vy, 0.1]], [tG, [xG, hT, z1 + 0.03 + 0.1 * air], [vx, -vy, 0.1]], [tG + 0.16, [xG + vx * 0.07, 0.62, z1 + 0.05 + 0.1 * air]], [tE, [xG + vx * 0.07, 0.84, z1 + 0.05 + 0.1 * air]])
    k.thud = tG; k.air = [tT, tG]
    k.rot.push([tT - 0.15, [0.04, 0.02, 0, 0.42]], [tT, [0.05, -lean * 0.5, 0, 0.08]], [tC, [0.08, -lean, 0, -0.04]], [tG, [0.02, -lean * 0.3, 0, 0.06]], [tG + 0.18, [0, 0, 0, 0.36]], [tE, [0, 0, 0, 0.1]])
    k.trunk.push([tT - 0.15, [0.4, 0, 0, 0.16, 0, 0]], [tT, [0.08, 0, 0, 0, 0, 0]], [tC, [-0.14, 0, -0.05, -0.12, 0, -0.05]], [tG, [0.06, 0, 0, 0.02, 0, 0]], [tG + 0.2, [0.34, 0, 0, 0.1, 0, 0]], [tE, [0.1, 0, 0, 0.03, 0, 0]])
    k.neck.push([tC, [0, 0, 0]], [tE, [0, 0, 0]])
    const one = v.one
    k.lead.push([tT - 0.16, [0.18, -0.42, -0.1, 0.5, -0.1, -0.9, 0.2]], [tT, [0.12, 0.05, 0.46, 0.7, -0.6, 0, 0.8]], [tC, one ? [0.3, 0.05, 0.36, 0.7, -0.6, 0, 0.5] : [0.12, 0.52, 0.14, 0.7, 0, 0.4, 1]], [tG, [0.25, 0.1, 0.38, 0.8, -0.4, 0, 0.3]], [tG + 0.22, [0.24, -0.25, 0.3, 0.8, -0.4, -0.4, 0]], [tE, [0.1, -0.47, 0.17, 0.5, -0.2, -0.9, 0.1]])
    k.trail.push([tT - 0.16, [-0.18, -0.42, -0.1, -0.5, -0.1, -0.9, 0.2]], [tT + 0.01, [-0.08, 0.08, 0.46, -0.7, -0.6, 0, 0.8]], [tC, [-0.12, 0.52, 0.14, -0.7, 0, 0.4, 1]], [tG + 0.02, [-0.22, 0.14, 0.38, -0.8, -0.4, 0, 0.3]], [tG + 0.25, [-0.26, -0.25, 0.28, -0.8, -0.4, -0.4, 0]], [tE, [-0.1, -0.47, 0.17, -0.5, -0.2, -0.9, 0.1]])
    k.legL.push([tT, [0, -0.81, -0.03, 0.1, 0, 1, 0.6]], [tT + air * 0.5, [0, -0.72, -0.14, 0.1, 0, 1, 0.7]], [tG, [0.06, -0.77, 0, 0.1, 0, 1, 0.3]]); k.legT.push([tT, [0, -0.79, 0, -0.1, 0, 1, 0.55]], [tT + air * 0.45, [-0.02, -0.56, 0.12, -0.1, 0, 1, 0.45]], [tG, [-0.06, -0.77, 0.02, -0.1, 0, 1, 0.3]])
    S.feet[0].push({ a: tG, x: xG + 0.2, z: z1 + 0.22, yaw: 0.2, heel: 0.12, step: 0 }); S.feet[1].push({ a: tG + 0.02, x: xG - 0.18, z: z1 + 0.18, yaw: -0.2, heel: 0.12, step: 0 })
    if (aim.hands !== 0) {
      const h = (s) => ({ a: tC - 0.15, b: tC, c: tC + 0.015, d: tC + 0.2, x: bx - Math.sin(lean) * 0.075 + s, y: by - 0.075, z: aim.z - 0.12, palm: 1 })
      const give = (q) => ({ ...q, a: tC, b: tC + 0.07, c: tC + 0.07, d: tC + 0.15, y: q.y + 0.07, z: q.z - 0.04 })
      for (const [l, q] of one ? [[k.holdT, h(0)]] : [[k.holdL, h(0.09)], [k.holdT, h(-0.09)]]) { l.push(q); if (saved) l.push(give(q)) }
    }
    if (aim.miss) regret(k, S, sd, xC, 1, aim.miss, tG, 'jump')
    return finish(k, S, sd, tE, tC, saved)
  }

  function make (aim, tC, saved, v, fate) {
    const dx = aim.x - out[0], ad = Math.abs(dx), sd = dx < 0 ? -1 : 1
    if (aim.y > 1.62 && ad < 1.0) return jump(sd, aim, tC, saved, v, fate)
    if (ad < (aim.y > 0.62 ? 0.75 : 0.55)) return block(sd, aim, tC, saved, v, fate)
    return dive(sd, aim, tC, saved, v, fate)
  }

  /* ---------- reading a plan ---------- */
  const pulse = (e, t) => t <= e.a || t >= e.d ? 0 : t < e.b ? sm(e.a, e.b, t) : t > e.c ? 1 - sm(e.c, e.d, t) : 1
  function throwAt (g, e, sd, t) { g.w = e ? pulse(e, t) : 0; if (g.w) { g.x = e.x * sd; g.y = e.y; g.z = e.z; g.stop = e.stop; g.min = e.min || 0.45 } }
  const F0 = { x: 0, y: 0, z: 0, yaw: 0, heel: 0, w: 1 }
  function read (pl, t, o) {
    const dst = pl.sd > 0 ? o : tmp
    for (const [at, tr] of pl.tr) sample(tr, t, dst, at)
    if (pl.twist) { const w = pulse(pl.twist, t); for (let i = 0; i < 6; i++) dst[TRUNK + i] += w * pl.twist.v[i] }
    if (pl.sd < 0) mirror(tmp, o)
    for (let i = 0; i < 2; i++) {
      const side = pl.sd > 0 ? i : 1 - i, f = feet[side], h = hold[side]
      footAt(pl.feet[i], t, F0)
      f.x = F0.x * pl.sd; f.y = F0.y; f.z = F0.z; f.yaw = F0.yaw * pl.sd; f.heel = F0.heel; f.w = F0.w
      h.w = 0; h.palm = 0
      throwAt(reach[side], pl.reach[i], pl.sd, t); throwAt(kick[side], pl.kick[i], pl.sd, t)
      for (const e of pl.hold[i]) {
        if (t <= e.a || t >= e.d) continue
        const w = t < e.b ? sm(e.a, e.b, t) : t > e.c ? 1 - sm(e.c, e.d, t) : 1
        if (h.w === 0) { h.x = e.x * pl.sd; h.y = e.y; h.z = e.z; h.palm = e.palm; h.w = w } else {
          const nw = w + h.w * (1 - w), r = w / nw
          h.x = mix(h.x, e.x * pl.sd, r); h.y = mix(h.y, e.y, r); h.z = mix(h.z, e.z, r); h.palm = mix(h.palm, e.palm, r); h.w = nw
        }
      }
    }
  }

  // how much air there is between the ball and him (negative = touching)
  const seg3 = (p, s, e, r) => { m.copy(e).sub(s); const t = clamp(z.copy(p).sub(s).dot(m) / Math.max(1e-6, m.lengthSq()), 0, 1); return z.copy(s).addScaledVector(m, t).distanceTo(p) - r }
  function gap (p) {
    let g = Math.min(seg3(p, holder.position, W.chest, 0.17), seg3(p, W.chest, W.neck, 0.18), seg3(p, W.neck, x.copy(W.head).addScaledVector(Y, 0.1), 0.17))
    for (let i = 0; i < 2; i++) g = Math.min(g, seg3(p, W.sh[i], W.el[i], 0.06), seg3(p, W.el[i], W.wr[i], 0.05), seg3(p, W.wr[i], W.tip[i], 0.06), seg3(p, W.hip[i], W.kn[i], 0.09), seg3(p, W.kn[i], W.an[i], 0.06), seg3(p, W.an[i], W.toe[i], 0.06))
    return g - 0.11
  }
  const bp = V()
  function clear (pl, ball, bounce) {
    let g = 9
    for (let zz = 1.35; zz > -0.35; zz -= 0.14) {
      const k = 1 - zz / 11
      if (k > 1) { ball.at(1, bp); bp.z = zz } else ball.at(k, bp)
      read(pl, k * ball.dur, probe); apply(probe, -1, bp, 0); g = Math.min(g, gap(bp))
    }
    if (bounce) for (let t = 0.04; t < 0.3; t += 0.04) { ball.at(1, bp); bp.x += Math.sign(bp.x) * 2.5 * t; bp.z += 6 * t; read(pl, ball.dur + t, probe); apply(probe, -1, bp, 0); g = Math.min(g, gap(bp)) }
    return g
  }
  const probe = new Float32Array(N)

  /* ======================================================================
     Live: set position, walking, reactions
     ====================================================================== */
  const foot = [0, 1].map((i) => ({ x: base.x + (i ? -0.2 : 0.2), y: 0, z: base.z + 0.1, yaw: i ? -0.15 : 0.15, heel: 0.1, down: true, t: 0, dur: 0.2, fx: 0, fz: 0, fyaw: 0 }))
  const L = { x: base.x, z: base.z, vx: 0, vz: 0, yaw: 0, t: 0, roam: 0, next: 0.6, set: 1, act: '', actT: 0, wAct: 0, lastDown: 0, swing: 0, hand: 0, spread: 0.4 }
  const off = new Float32Array(N), offV = new Float32Array(N), want = new Float32Array(N)

  function toLive () { // hand over from the plan (or start): keep pose and speed, let the difference fade
    L.x = out[0]; L.z = out[2]; L.vx = vel[0]; L.vz = vel[2]; L.yaw = out[3]
    for (let i = 0; i < 2; i++) { const f = foot[i], s = feet[i]; f.x = s.x; f.y = 0; f.z = s.z; f.yaw = s.yaw; f.heel = s.heel; f.down = true }
    liveTarget(0, true)
    for (let i = 0; i < N; i++) { off[i] = out[i] - want[i]; offV[i] = vel[i] }
    off[0] = off[2] = offV[0] = offV[2] = 0
  }

  function liveTarget (dt, still) {
    const shock = L.mood === 'shock'
    // where to go
    let gx, gz = base.z, vmax
    if (shock) { gx = 0.6; gz = 3.4; vmax = 1.05 } else {
      L.next -= dt
      if (L.next < 0) { L.roam = rand(-0.24, 0.24); L.next = rand(0.9, 2) }
      gx = base.x + L.roam; vmax = 2.3
    }
    if (TA.now) { gx = L.x; gz = L.z; L.act = '' } // stays where he is
    if (L.act === 'pump' && L.actT < 0.75) vmax = 0.25
    if (L.act === 'sulk' && L.actT < 0.3) vmax = 0.3
    const dx = gx - L.x, dz = gz - L.z, d = Math.hypot(dx, dz)
    const away = shock ? sm(0.1, 0.5, d) : sm(0.55, 1.1, d) // 1 = walking somewhere, 0 = in position
    const sp = Math.min(vmax * (away > 0 ? 1 : 0.45), Math.sqrt(2 * 2.6 * Math.max(0, d - 0.03)), d * 5), ax = d > 0.001 ? dx / d * sp : 0, az = d > 0.001 ? dz / d * sp : 0
    const da = Math.hypot(ax - L.vx, az - L.vz), lim = Math.min(1, 5.5 * dt / Math.max(da, 1e-5))
    L.vx += (ax - L.vx) * lim; L.vz += (az - L.vz) * lim; L.x += L.vx * dt; L.z += L.vz * dt
    const speed = Math.hypot(L.vx, L.vz)
    // turns towards where he walks; back in goal he always faces the ball
    const yawTo = away * (L.act === 'pump' && L.actT < 0.85 ? 0.25 : 1) * (shock ? Math.atan2(dx, dz) : clamp(dx, -1, 1) * 1.15)
    L.yaw += clamp((yawTo - L.yaw) * 5, -4, 4) * dt
    L.set += ((away > 0.3 || L.act || shock || TA.now ? 0 : 1) - L.set) * (1 - Math.exp(-dt * 5))
    // reactions
    L.actT += dt
    const len = { pump: 1.5, sulk: 1.5, phew: 1.4 }[L.act] || 0
    if (L.act && L.actT > len) L.act = ''
    L.wAct += ((L.act ? 1 : 0) - L.wAct) * (1 - Math.exp(-dt * (L.act ? 9 : 5)))

    /* pose */
    const o = want, t = L.t, set = smooth(L.set), wa = smooth(L.wAct), A = LIVE[L.look] || LIVE.stand
    for (let i = ROT; i < N; i++) o[i] = mix(mix(LIVE.stand[i], LIVE.ready[i], set), A[i], wa)
    // feet: step when the body has moved on
    const c = Math.cos(L.yaw), s = Math.sin(L.yaw), half = mix(mix(0.14, 0.11, sm(0.5, 1.5, speed)), 0.235, set), Ts = mix(0.4, 0.27, sm(0.6, 2.2, speed)) * mix(1, 0.66, set), stride = speed * Ts * 0.45, trailing = speed * Ts * 0.72 // how far a foot lands ahead of the body, and lifts behind it
    const ux = speed > 0.02 ? L.vx / speed : 0, uz = speed > 0.02 ? L.vz / speed : 0
    let best = -1, worst = 0
    for (let i = 0; i < 2; i++) {
      const f = foot[i], sd = i ? -1 : 1, hx = L.x + c * sd * half + s * 0.1, hz = L.z - s * sd * half + c * 0.1 // where this foot belongs
      const fy = L.yaw + sd * mix(0.12, 0.2, set)
      if (f.down) {
        const ex = hx - f.x, ez = hz - f.z, behind = ex * ux + ez * uz, side = Math.abs(ex * uz - ez * ux), e = speed > 0.12 ? Math.max(behind - trailing, side - 0.08) + 0.05 : Math.hypot(ex, ez) - (set > 0.6 ? 0.05 : 0.09)
        f.heel += (0.02 + 0.1 * set + (speed > 0.3 ? 0.7 * sm(-0.2, 1, behind / Math.max(trailing, 0.05)) : 0) - f.heel) * Math.min(1, dt * 14)
        const err = Math.max(e, Math.abs(fy - f.yaw) - 0.45)
        if (err > worst && err > 0.03) { worst = err; best = i }
      } else {
        f.t += dt; const p = Math.min(1, f.t / f.dur), e = smooth(p)
        const left = Math.max(0, f.dur - f.t), tx = hx + L.vx * left + ux * stride, tz = hz + L.vz * left + uz * stride
        const g = Math.min(1, dt / Math.max(left + dt * 0.5, dt) * 1.6); f.tx += (tx - f.tx) * Math.min(1, g + dt * 10); f.tz += (tz - f.tz) * Math.min(1, g + dt * 10)
        if (p > 0.75) { f.tx = f.kx ?? (f.kx = f.tx); f.tz = f.kz ?? (f.kz = f.tz) }
        f.x = mix(f.fx, f.tx, e); f.z = mix(f.fz, f.tz, e); f.yaw = mix(f.fyaw, fy, e)
        f.y = Math.pow(Math.sin(p * Math.PI), 1.2) * mix(0.035, 0.075, sm(0.2, 1.6, speed)); f.heel = mix(f.fh, 0.02 + 0.1 * set, e) + Math.sin(p * Math.PI) * 0.4 * (1 - p) * Math.min(1, speed)
        if (p >= 1) { f.down = true; f.y = 0 }
      }
    }
    if (best >= 0 && !still && foot[1 - best].down) {
      const f = foot[best]; f.down = false; f.t = 0; f.dur = Ts * 0.86; f.fx = f.tx = f.x; f.fz = f.tz = f.z; f.fyaw = f.yaw; f.fh = f.heel; f.kx = f.kz = undefined
    }
    // which leg is in front (-1..1): arms, hips and shoulders swing against it
    const front = clamp(((foot[0].x - foot[1].x) * ux + (foot[0].z - foot[1].z) * uz) / Math.max(0.25, stride + trailing), -1, 1) * sm(0.35, 1, speed) * (1 - set)
    L.swing += (front - L.swing) * (1 - Math.exp(-dt * 14))
    const mid = foot[0].down === foot[1].down ? 0 : foot[0].down ? 1 : -1 // the leg he stands on
    L.lastDown += (mid - L.lastDown) * (1 - Math.exp(-dt * 9))
    const w = L.swing, sf = 0.24 * sm(0.3, 2, speed) + 0.08, hold1 = 1 - wa * 0.6
    o[3] += L.yaw + w * -0.09; o[8] += w * 0.1; o[11] += w * 0.12; o[14] -= w * 0.12
    o[4] += L.lastDown * 0.025 * sm(0.3, 1, speed) - 0.02 * L.vx * set; o[6] += 0.05 * sm(0.8, 2.2, speed)
    o[18] -= w * sf * hold1; o[17] += Math.abs(w) * sf * 0.3 * hold1; o[25] += w * sf * hold1; o[24] += Math.abs(w) * sf * 0.3 * hold1
    // breathing and the small weight shifts of a man who is waiting
    const br = Math.sin(t * 2.1), ws = Math.sin(t * 1.7 + Math.sin(t * 0.6) * 1.4), bob = Math.sin(t * 6.2 + Math.sin(t * 0.9))
    o[7] += br * 0.012; o[10] += br * 0.014
    o[0] = L.x + ws * 0.035 * set; o[2] = L.z
    o[4] -= ws * 0.03 * set; o[9] += ws * 0.03 * set
    o[17] += (bob * 0.014 + br * 0.01) * set; o[24] += (Math.sin(t * 6.2 + 0.7) * 0.014 + br * 0.01) * set; o[16] += ws * 0.02 * set; o[23] += ws * 0.02 * set
    L.spread += (Math.hypot(foot[0].x - foot[1].x, foot[0].z - foot[1].z) - L.spread) * (still ? 1 : 1 - Math.exp(-dt * 9))
    o[1] = mix(mix(0.9, 0.84, sm(0.4, 2, speed)), 0.76, set) + bob * 0.008 * set - Math.max(0, L.spread - 0.3) * 0.09 - (1 - Math.abs(L.lastDown)) * 0.012 * sm(0.4, 1.5, speed)
    if (wa > 0.001) react(o, wa)
    if (TA.now && !still) tauntPose(o, dt)
    headHold.w += ((shock ? 1 : 0) - headHold.w) * (1 - Math.exp(-dt * 3.2)); if (headHold.w < 0.002) headHold.w = 0
    if (shock) { o[13] += Math.sin(t * 2.3) * 0.04 + 0.05; o[14] += Math.sin(t * 1.3) * 0.12 * (1 - away); o[7] += 0.04 }
  }

  // a provocation: eases in, runs its time, eases out. The gesture writes a whole pose, which is blended over the live one.
  const TA = { now: null, t: 0, w: 0, off: false }, tp = new Float32Array(N), grabTo = [0, 1].map(() => ({ v: V(), w: 0 })), side = (s) => s === 'l' ? 0 : 1
  const tauntCtl = {
    arm (s, h, e) { const c = ARM[side(s)]; for (let k = 0; k < 3; k++) { tp[c + k] = h[k]; tp[c + 3 + k] = e[k] } tp[c + 6] = 0 },
    palm (s, d, w = 1) { const q = palmTo[side(s)]; q.v.fromArray(d); q.w = w },
    wrist (s, r) { wristTo[side(s)].fromArray(r) },
    grab (s, at, w = 1) { const q = grabTo[side(s)]; q.v.copy(at); q.w = w },
  }
  function tauntReset () { for (let i = 0; i < 2; i++) { palmTo[i].w = grabTo[i].w = 0; wristTo[i].set(0, 0, 0) } }
  function tauntPose (o, dt) {
    TA.t += dt; if (TA.t > TA.now.dur) TA.off = true
    TA.w = clamp(TA.w + (TA.off ? -dt : dt) / 0.3, 0, 1)
    tauntReset()
    if (TA.off && TA.w <= 0) { TA.now = null; return }
    tp.set(o); TA.now.pose(tp, TA.t, tauntCtl)
    const w = smooth(TA.w)
    for (let i = 0; i < N; i++) o[i] = mix(o[i], tp[i], w)
    for (let i = 0; i < 2; i++) { palmTo[i].w *= w; grabTo[i].w *= w; wristTo[i].multiplyScalar(w) }
  }

  function react (o, w) {
    const t = L.actT
    if (L.look === 'roar') {
      // two hard claps, then arms wide and a roar at the crowd, shaking with it
      const c = 1 - sm(0.62, 0.86, t), hit = Math.exp(-Math.pow((t - 0.22) / 0.055, 2)) + Math.exp(-Math.pow((t - 0.52) / 0.055, 2)), big = sm(0.66, 0.92, t), sh = big * Math.sin(t * 21) * Math.exp(-(t - 0.7) * 1.6)
      for (const [i, sd] of [[16, 1], [23, -1]]) {
        o[i] += w * sd * (c * (-0.34 - hit * 0.14) + big * 0.06); o[i + 1] += w * (c * 0.12 + sh * 0.03); o[i + 2] += w * (c * 0.1 + big * 0.02); o[i + 6] *= 1 - w * c
      }
      o[1] -= w * (hit * 0.035 + big * 0.05); o[7] += w * (hit * 0.12 - big * 0.12); o[10] -= w * big * 0.14; o[13] += w * (hit * 0.1 - big * 0.18); o[8] += w * sh * 0.05
    } else if (L.look === 'clap') {
      const c = Math.max(0, Math.sin(clamp(t - 0.25, 0, 0.9) * Math.PI * 2 / 0.3)) // three claps
      o[16] += w * c * 0.12; o[23] -= w * c * 0.12; o[13] += w * 0.1 * Math.sin(t * 7) * Math.exp(-t)
    } else o[14] += w * 0.16 * Math.sin(t * 3.4) // shakes his head
  }

  /* ======================================================================
     Interface
     ====================================================================== */
  const gaze = V(0, 1, 11), tmpP = V()
  let off0 = 0, first = true, thudDone = true

  function shoot (ball, saved, guess, lead, fate) {
    if (plan) for (let i = 0; i < 2; i++) { const f = foot[i], s = feet[i]; f.x = s.x; f.y = s.y; f.z = s.z; f.yaw = s.yaw; f.heel = s.heel; f.down = true }
    lead0 = lead; tau = -lead; lag = 0; thudDone = false
    L.act = ''; headHold.w = 0; TA.now = null; TA.w = 0; tauntReset()
    const v = { a: rand(-1, 1), b: rand(-1, 1), c: rand(-1, 1), one: false, top: false }
    if (saved) {
      const at = (zz) => { const k = 1 - zz / 11; ball.at(k, tmpP); return k }
      at(0.75)
      const ad = Math.abs(tmpP.x - out[0]), up = tmpP.y > 1.62 && ad < 1, near = !up && ad < (tmpP.y > 0.62 ? 0.75 : 0.55)
      const k = at(up ? 0.72 : near ? (tmpP.y < 0.44 ? 0.9 : 0.94) : 0.74)
      v.one = up ? tmpP.y > 2.1 || v.a > 0.4 : tmpP.y > 1.45 ? ad > 2 || v.a > 0.3 : ad > 2.7 && v.a > -0.2
      v.top = tmpP.y > 1.3 && v.b > -0.5
      plan = make({ x: tmpP.x, y: tmpP.y, z: tmpP.z }, k * ball.dur, true, v, 'save')
      return k
    }
    // not saved: he goes for his guess, and is late, short or on the wrong side. Take the first version that
    // leaves the ball a free way past him.
    ball.at(0.935, tmpP)
    const gx = guess.x, gy = clamp(guess.y, 0.2, 2.2), bx = tmpP.x, by = tmpP.y, away = Math.sign(gx - bx) || 1
    let bestGap = -9, best = null; lane.w = 0
    for (let i = 0; i < 26; i++) {
      const late = [0, 0.05, 0.1][i % 3], s = Math.floor(i / 3), low = by > 0.9 ? -1 : 1
      const x = i < 24 ? gx + (s % 2 ? away * 0.17 * s : 0) : -Math.sign(bx || 1) * 1.7, y = clamp(gy + (s % 2 ? 0 : low * 0.16 * s), 0.2, 2.2)
      const pl = make({ x: clamp(x, -3.4, 3.4), y, z: 0.74, miss: { x: bx, y: by, t: 0.945 * ball.dur, more: (i % 3) * 0.03 } }, 0.935 * ball.dur + late, false, v, fate), g = clear(pl, ball, fate === 'post')
      if (g > bestGap) { bestGap = g; best = pl }
      if (g > 0.09) break
    }
    plan = best; plan.gap = bestGap; plan.pass = 0.955 * ball.dur
    ball.at(0.87, lane.a); ball.at(1, lane.b); lane.b.z = -0.3
    return 2
  }

  function update (dt, mood, lookAt) {
    dt = Math.max(0, dt)
    prev.set(out)
    if (mood === 'shock' && L.mood !== 'shock' && plan) { plan = null; toLive() }
    L.mood = mood; L.t += dt
    if (plan) {
      const fix = clamp(lag, -dt * 0.4, dt * 0.4); lag -= fix; tau += dt + fix
      if (!thudDone && tau >= plan.thud) { thudDone = true; if (onThud) onThud() }
      read(plan, tau, out); lane.w = plan.pass ? sm(plan.pass - 0.16, plan.pass - 0.08, tau) * (1 - sm(plan.pass + 0.05, plan.pass + 0.14, tau)) : 0
      if (tau >= plan.end) {
        const fate = plan.fate; plan = null
        if (dt > 0) for (let i = 0; i < N; i++) vel[i] = (out[i] - prev[i]) / dt
        L.act = fate === 'save' ? 'pump' : fate === 'goal' ? 'sulk' : 'phew'; L.actT = 0; L.wAct = 0; off0 = fate === 'goal' ? 1 : 0; L.set = 0; L.hand = Math.random() < 0.7 ? 1 : 0
        L.look = { pump: 'roar', sulk: 'down', phew: 'clap' }[L.act]
        toLive()
      }
    } else {
      liveTarget(dt); lane.w = 0
      // fade out what was left from the previous motion (critically damped, so speed is continuous too)
      const w = 7, e = Math.exp(-w * dt)
      for (let i = 0; i < N; i++) { const j = offV[i] + w * off[i]; off[i] = (off[i] + j * dt) * e; offV[i] = (offV[i] - w * j * dt) * e; out[i] = want[i] + off[i] }
      for (let i = 0; i < 2; i++) { const f = foot[i], s = feet[i]; s.x = f.x; s.y = f.y; s.z = f.z; s.yaw = f.yaw; s.heel = f.heel; s.w = 1; hold[i].w = reach[i].w = kick[i].w = 0; const h = grabTo[i]; if (h.w > 0) { hold[i].x = h.v.x; hold[i].y = h.v.y; hold[i].z = h.v.z; hold[i].w = h.w; hold[i].palm = 0 } }
    }
    if (first) { first = false; prev.set(out); L.x = base.x }
    if (dt > 0) for (let i = 0; i < N; i++) vel[i] = (out[i] - prev[i]) / dt
    gaze.copy(lookAt)
    const sulk = plan ? (plan.fate === 'goal' ? 1 - 0.8 * sm(plan.thud === 99 ? plan.tC + 0.6 : Math.max(plan.tC + 0.6, plan.thud + 0.45), plan.end - 0.45, tau) : 1) : L.look === 'down' ? 1 - 0.8 * smooth(Math.max(L.wAct, off0)) : 1
    off0 = Math.max(0, off0 - dt * 1.5)
    apply(out, dt, gaze, (mood === 'shock' ? 0.7 : 1) * sulk)
    state.pos.set(out[0], out[1], out[2]); state.roll = out[4]
  }

  return {
    shoot (ball, saved, guess, lead, fate) {
      const was = feet.map((f) => ({ ...f }))
      const k = shoot(ball, saved, guess, lead, fate); plan.fate = fate
      // planning tries poses on the skeleton: put it back as it was
      feet.forEach((f, i) => Object.assign(f, was[i])); for (let i = 0; i < 2; i++) hold[i].w = reach[i].w = kick[i].w = 0
      apply(out, -1, gaze, 1)
      return k
    },
    strike () { lag = -tau },
    taunt (def) { TA.now = def; TA.t = TA.w = 0; TA.off = false },
    stopTaunt (now) { if (now) { TA.now = null; TA.w = 0; tauntReset() } else TA.off = true },
    tauntState: TA,
    update,
    debug: { W, feet, hold, out, gap, get plan () { return plan }, get tau () { return tau }, L, foot },
  }
}
