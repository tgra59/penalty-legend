/*
  rig.js — the articulated skeleton of the figures (body.js puts the smooth body on it) for Penalty Legend.

  Skeleton (faces +z, the character's left is +x):
    root ─ offset ─ hips ─ spine ─ chest ─ neck ─ head
                     │               └ clav ─ shoulder ─ elbow ─ wrist
                     └ hip ─ knee ─ ankle ─ toe

  Rotation conventions (radians, joint-local):
    hip / shoulder  x < 0 swings the limb forward
    knee            x > 0 bends the shin back (human range 0..2.5)
    elbow           x < 0 bends the forearm forward (human range -2.6..0)
    ankle           x > 0 points the toe down
    spine / chest   x > 0 leans forward, y twists
    shoulder (left) z > 0 raises the arm out to the side (right side uses z < 0)
*/
import * as THREE from './lib/three.module.js'
import { dressHuman } from './body.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

export const JOINTS = ['hips', 'spine', 'chest', 'neck', 'head', 'lClav', 'rClav', 'lSh', 'rSh', 'lEl', 'rEl', 'lWr', 'rWr', 'lHip', 'rHip', 'lKnee', 'rKnee', 'lAnk', 'rAnk', 'lToe', 'rToe']

// human joint limits; `broken: true` in a pose lifts them (for the injury)
const LIMITS = {
  lKnee: { x: [-0.05, 2.5] }, rKnee: { x: [-0.05, 2.5] },
  lEl: { x: [-2.6, 0.05] }, rEl: { x: [-2.6, 0.05] },
  lAnk: { x: [-0.7, 1.1] }, rAnk: { x: [-0.7, 1.1] },
  neck: { x: [-0.6, 0.7] }, head: { x: [-0.6, 0.6] },
}

/**
 * makeHuman(o)
 *  o.scale       overall size (1 = 1.85 m-ish body)
 *  o.legs, o.arms, o.neck, o.shoulders   length factors
 *  o.build       thickness factors, see body.js
 *  o.colors      { skin, kit, kit2, shorts, socks, boots, gloves? }
 *  o.number      shirt number (string) or null
 *  o.kit98       { name, number }: the 1998-style shirt with polo collar, name and number (instead of o.number), see body.js
 *  o.cross       medic cross on the shirt
 *  o.texFn       (w, h, draw) => THREE.Texture  (canvas texture helper from the game)
 */
export function makeHuman (o) {
  const s = o.scale || 1, L = o.legs || 1
  const R = { o, j: {}, meshes: [], contacts: [] }
  const joint = (name, parent, x, y, z) => { const g = new THREE.Group(); g.name = name; g.position.set(x, y, z); parent.add(g); R.j[name] = g; return g }

  // ---- dimensions (metres) ----
  const thigh = 0.47 * s * L, shin = 0.45 * s * L, ankleH = 0.08 * s
  const hipH = thigh + shin + ankleH
  const pelvisW = 0.078 * s
  const spineLen = 0.2 * s, chestLen = 0.3 * s, neckLen = 0.09 * s * (o.neck || 1)
  const upper = 0.31 * s * (o.arms || 1), fore = 0.28 * s * (o.arms || 1)
  R.dims = { thigh, shin, ankleH, hipH, upper, fore, spineLen, chestLen, neckLen, s }

  const root = R.root = new THREE.Group(); root.rotation.order = 'YXZ'
  const offset = R.offset = new THREE.Group(); root.add(offset)
  const hips = joint('hips', offset, 0, hipH, 0)
  for (const side of [1, -1]) {
    const p = side > 0 ? 'l' : 'r'
    const hip = joint(p + 'Hip', hips, side * pelvisW, -0.05 * s, 0)
    const knee = joint(p + 'Knee', hip, 0, -thigh, 0)
    const ank = joint(p + 'Ank', knee, 0, -shin, 0)
    const toe = joint(p + 'Toe', ank, 0, -0.055 * s, 0.13 * s)
    // ground contacts: heel, toe, knee, mid-shin, mid-thigh
    R.contacts.push({ obj: ank, p: V(0, -0.085 * s, -0.03 * s), r: 0.004 })
    R.contacts.push({ obj: toe, p: V(0, -0.03 * s, 0.05 * s), r: 0.004 })
    R.contacts.push({ obj: knee, p: V(0, 0, 0), r: 0.06 * s })
    R.contacts.push({ obj: knee, p: V(0, -shin * 0.5, 0), r: 0.055 * s })
    R.contacts.push({ obj: hip, p: V(0, -thigh * 0.5, 0), r: 0.08 * s })
  }
  const spine = joint('spine', hips, 0, 0.05 * s, 0)
  const chest = joint('chest', spine, 0, spineLen, 0)
  R.contacts.push({ obj: hips, p: V(0, -0.05 * s, 0), r: 0.12 * s })
  for (const z of [0, 0.03, -0.03]) R.contacts.push({ obj: chest, p: V(0, 0.15 * s, z * s), r: 0.1 * s })
  R.contacts.push({ obj: spine, p: V(0, 0.1 * s, 0), r: 0.095 * s })
  const neck = joint('neck', chest, 0, chestLen, 0)
  const head = joint('head', neck, 0, neckLen, 0)
  R.contacts.push({ obj: head, p: V(0, (o.headY ?? 0.17), 0), r: o.headR ?? 0.165 })
  for (const side of [1, -1]) {
    const p = side > 0 ? 'l' : 'r'
    const clav = joint(p + 'Clav', chest, side * 0.06 * s, 0.24 * s, 0)
    const sh = joint(p + 'Sh', clav, side * 0.115 * s * (o.shoulders || 1), 0, 0)
    const el = joint(p + 'El', sh, 0, -upper, 0)
    const wr = joint(p + 'Wr', el, 0, -fore, 0)
    R.contacts.push({ obj: wr, p: V(0, -0.06 * s, 0), r: 0.04 * s })
    R.contacts.push({ obj: el, p: V(0, 0, 0), r: 0.045 * s })
  }
  dressHuman(R, o)
  if (o.number && o.texFn && !o.kit98) {
    const num = (size) => o.texFn(256, 256, (g, w, h) => { g.fillStyle = '#f7f5ef'; g.font = `900 ${size}px "Arial Black", -apple-system, Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(o.number, w / 2, h / 2 + 10) })
    const map = num(170)
    R.print(map, Math.PI, 0.035, 0.27 * s, 0.27 * s)
    R.print(map, 0.5, 0.07, 0.11 * s, 0.11 * s)
  }
  if (o.cross && o.texFn) {
    const map = o.texFn(64, 64, (g) => { g.fillStyle = '#e00'; g.fillRect(24, 6, 16, 52); g.fillRect(6, 24, 52, 16) })
    for (const a of [0, Math.PI]) R.print(map, a, 0.12, 0.16 * s, 0.16 * s)
  }

  // bone lengths for IK
  R.chains = {
    lArm: [R.j.lSh, R.j.lEl, R.j.lWr], rArm: [R.j.rSh, R.j.rEl, R.j.rWr],
    lLeg: [R.j.lHip, R.j.lKnee, R.j.lAnk], rLeg: [R.j.rHip, R.j.rKnee, R.j.rAnk],
  }
  R.hipH = hipH
  R.pose = (p) => applyPose(R, p)
  R.ik = (chain, target, pole) => solveIK(R.chains[chain], target, pole)
  R.ground = (mode, lift = 0) => ground(R, mode, lift)
  R.lowest = () => lowest(R)
  return R
}

/* ---------- poses ---------- */
// pose = { jointName: [x, y, z], hipsY: offset, broken: bool }; anything missing is 0.
export function applyPose (R, p = {}) {
  for (const n of JOINTS) {
    const j = R.j[n], v = p[n]
    if (v) j.rotation.set(v[0] || 0, v[1] || 0, v[2] || 0)
    else j.rotation.set(0, 0, 0)
    const lim = !p.broken && LIMITS[n]
    if (lim && lim.x) j.rotation.x = clamp(j.rotation.x, lim.x[0], lim.x[1])
  }
  R.j.hips.position.y = R.hipH + (p.hipsY || 0)
  R.j.hips.position.z = p.hipsZ || 0
  // keep feet flat on the floor unless the pose says otherwise
  for (const side of ['l', 'r']) {
    if (p[side + 'Ank']) continue
    const pitch = R.j[side + 'Hip'].rotation.x + R.j[side + 'Knee'].rotation.x + R.j.hips.rotation.x
    R.j[side + 'Ank'].rotation.x = clamp(-pitch, -0.7, 1.1)
    R.j[side + 'Ank'].rotation.z = -R.j[side + 'Hip'].rotation.z - R.j.hips.rotation.z
  }
}
export function lerpPose (a, b, t) {
  const out = {}
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const va = a[k], vb = b[k]
    if (typeof va === 'number' || typeof vb === 'number') out[k] = (va || 0) + ((vb || 0) - (va || 0)) * t
    else if (typeof va === 'boolean' || typeof vb === 'boolean') out[k] = t < 0.5 ? va : vb
    else {
      const x = va || [0, 0, 0], y = vb || [0, 0, 0]
      out[k] = [0, 1, 2].map((i) => (x[i] || 0) + ((y[i] || 0) - (x[i] || 0)) * t)
    }
  }
  return out
}

/* ---------- two-bone IK ---------- */
const _a = V(), _b = V(), _c = V(), _t = V(), _n = V(), _m = V(), _e = V(), _q = new THREE.Quaternion(), _pq = new THREE.Quaternion()
function aimBone (bone, childWorld, targetWorld) {
  // rotate `bone` (in world space) so the direction to its child points at targetWorld
  bone.getWorldPosition(_a)
  const from = childWorld.clone().sub(_a).normalize()
  const to = targetWorld.clone().sub(_a).normalize()
  const d = new THREE.Quaternion().setFromUnitVectors(from, to)
  bone.getWorldQuaternion(_q)
  const worldNew = d.multiply(_q)
  bone.parent.getWorldQuaternion(_pq)
  bone.quaternion.copy(_pq.invert().multiply(worldNew))
  bone.updateMatrixWorld(true)
}
export function solveIK ([j1, j2, j3], target, pole) {
  j1.updateMatrixWorld(true)
  j1.getWorldPosition(_a); j2.getWorldPosition(_b); j3.getWorldPosition(_c)
  const l1 = _a.distanceTo(_b), l2 = _b.distanceTo(_c)
  _t.copy(target)
  let d = _t.distanceTo(_a)
  const dMax = (l1 + l2) * 0.999, dMin = Math.abs(l1 - l2) + 0.01
  if (d > dMax || d < dMin) { d = clamp(d, dMin, dMax); _t.copy(_a).add(target.clone().sub(_a).setLength(d)) }
  _n.copy(_t).sub(_a).normalize()
  _m.copy(pole).sub(_a); _m.addScaledVector(_n, -_m.dot(_n))
  if (_m.lengthSq() < 1e-6) _m.set(0, 0, 1).addScaledVector(_n, -_n.z)
  _m.normalize()
  const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)
  const sinA = Math.sqrt(1 - cosA * cosA)
  _e.copy(_a).addScaledVector(_n, l1 * cosA).addScaledVector(_m, l1 * sinA)
  aimBone(j1, _b.clone(), _e)
  j2.getWorldPosition(_b); j3.getWorldPosition(_c)
  aimBone(j2, _c.clone(), _t)
}

/* ---------- ground contact ---------- */
const _w = V()
function lowest (R) {
  R.root.updateMatrixWorld(true)
  let min = Infinity
  for (const c of R.contacts) {
    _w.copy(c.p); c.obj.localToWorld(_w)
    min = Math.min(min, _w.y - c.r)
  }
  return min
}
// 'plant': lowest point exactly on the ground (standing, running, kneeling)
// 'clamp': only push up if something is below ground (jumping, falling, lying)
const _up = V(), _rq = new THREE.Quaternion()
function ground (R, mode = 'plant', lift = 0) {
  R.offset.position.set(0, 0, 0)
  const min = lowest(R)
  const d = mode === 'plant' ? -min + lift : min < 0 ? -min : lift
  // move straight up in WORLD space, even when the root is tilted (falling, lying down)
  R.root.getWorldQuaternion(_rq)
  _up.set(0, 1, 0).applyQuaternion(_rq.invert())
  R.offset.position.addScaledVector(_up, d)
  R.root.updateMatrixWorld(true)
}
