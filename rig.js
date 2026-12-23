/*
  rig.js — articulated low-poly humans for Penalty Legend.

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

function lathe (profile, segs = 18) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segs)
}

/**
 * makeHuman(o)
 *  o.scale       overall size (1 = 1.85 m-ish body)
 *  o.legs        extra leg length factor (tall players)
 *  o.colors      { skin, kit, kit2, shorts, socks, boots, gloves? }
 *  o.number      shirt number (string) or null
 *  o.cross       medic cross on the shirt
 *  o.texFn       (w, h, draw) => THREE.Texture  (canvas texture helper from the game)
 */
export function makeHuman (o) {
  const s = o.scale || 1, L = o.legs || 1
  const c = o.colors
  const M = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0, ...extra })
  const skin = M(c.skin, { roughness: 0.55 }), kit = M(c.kit), shorts = M(c.shorts), socks = M(c.socks), boots = M(c.boots, { roughness: 0.35 })
  const trim = M(c.kit2 ?? 0xffffff)
  const gloves = c.gloves ? M(c.gloves, { roughness: 0.5 }) : null

  const R = { o, j: {}, meshes: [], contacts: [], mats: { skin, kit } }
  const add = (parent, m, cast = true) => { m.castShadow = cast; m.receiveShadow = true; parent.add(m); R.meshes.push(m); return m }
  const joint = (name, parent, x, y, z) => { const g = new THREE.Group(); g.name = name; g.position.set(x, y, z); parent.add(g); R.j[name] = g; return g }
  // a tapered limb hanging down (-y) from `parent`, with a ball at the top to hide the joint gap
  const limb = (parent, len, r1, r2, m, from = 0, to = 1) => {
    const h = len * (to - from)
    const geo = new THREE.CylinderGeometry(r1 + (r2 - r1) * from, r1 + (r2 - r1) * to, h, 12)
    const me = add(parent, new THREE.Mesh(geo, m)); me.position.y = -len * from - h / 2
    return me
  }
  const ball = (parent, r, m, y = 0) => { const b = add(parent, new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), m)); b.position.y = y; return b }

  // ---- dimensions (metres) ----
  const thigh = 0.47 * s * L, shin = 0.45 * s * L, ankleH = 0.08 * s
  const hipH = thigh + shin + ankleH
  const pelvisW = 0.095 * s
  const spineLen = 0.2 * s, chestLen = 0.3 * s, neckLen = 0.09 * s
  const upper = 0.31 * s * (o.arms || 1), fore = 0.28 * s * (o.arms || 1)
  R.dims = { thigh, shin, ankleH, hipH, upper, fore, spineLen, chestLen, neckLen, s }

  const root = R.root = new THREE.Group(); root.rotation.order = 'YXZ'
  const offset = R.offset = new THREE.Group(); root.add(offset)
  const hips = joint('hips', offset, 0, hipH, 0)

  // ---- pelvis / shorts ----
  const pel = add(hips, new THREE.Mesh(lathe([[0.001, -0.13], [0.12, -0.12], [0.155, -0.06], [0.16, 0.02], [0.15, 0.08], [0.001, 0.09]].map(([r, y]) => [r * s, y * s])), shorts))
  pel.scale.z = 0.72

  // ---- legs ----
  for (const side of [1, -1]) {
    const p = side > 0 ? 'l' : 'r'
    const hip = joint(p + 'Hip', hips, side * pelvisW, -0.05 * s, 0)
    limb(hip, thigh, 0.085 * s, 0.06 * s, skin)
    limb(hip, thigh, 0.1 * s, 0.085 * s, shorts, 0, 0.42) // shorts leg
    const knee = joint(p + 'Knee', hip, 0, -thigh, 0)
    ball(knee, 0.062 * s, skin)
    limb(knee, shin, 0.06 * s, 0.042 * s, skin, 0, 0.2)
    limb(knee, shin, 0.066 * s, 0.047 * s, socks, 0.2, 1.0) // sock
    const ank = joint(p + 'Ank', knee, 0, -shin, 0)
    ball(ank, 0.048 * s, socks)
    // boot: heel to ball of foot, then a toe piece
    const foot = add(ank, new THREE.Mesh(new THREE.CapsuleGeometry(0.05 * s, 0.13 * s, 4, 10), boots))
    foot.rotation.x = Math.PI / 2; foot.scale.set(0.95, 1, 0.75); foot.position.set(0, -0.045 * s, 0.045 * s)
    const toe = joint(p + 'Toe', ank, 0, -0.055 * s, 0.13 * s)
    const tp = add(toe, new THREE.Mesh(new THREE.SphereGeometry(0.05 * s, 12, 8), boots)); tp.scale.set(0.95, 0.65, 1.3); tp.position.z = 0.03 * s
    const stripe = add(ank, new THREE.Mesh(new THREE.BoxGeometry(0.102 * s, 0.018 * s, 0.1 * s), trim)); stripe.position.set(0, -0.03 * s, 0.05 * s)
    // ground contacts: heel, toe, knee, mid-shin
    R.contacts.push({ obj: ank, p: V(0, -0.085 * s, -0.03 * s), r: 0.01 })
    R.contacts.push({ obj: toe, p: V(0, -0.025 * s, 0.07 * s), r: 0.01 })
    R.contacts.push({ obj: knee, p: V(0, 0, 0), r: 0.065 * s })
    R.contacts.push({ obj: knee, p: V(0, -shin * 0.5, 0), r: 0.055 * s })
    R.contacts.push({ obj: hip, p: V(0, -thigh * 0.5, 0), r: 0.08 * s })
  }

  // ---- torso ----
  const spine = joint('spine', hips, 0, 0.05 * s, 0)
  const abd = add(spine, new THREE.Mesh(lathe([[0.001, -0.02], [0.14, -0.01], [0.135, 0.08], [0.145, 0.16], [0.155, 0.22], [0.001, 0.23]].map(([r, y]) => [r * s, y * s])), kit))
  abd.scale.z = 0.7
  const chest = joint('chest', spine, 0, spineLen, 0)
  const rib = add(chest, new THREE.Mesh(lathe([[0.001, -0.02], [0.155, -0.01], [0.175, 0.1], [0.19, 0.2], [0.18, 0.27], [0.12, 0.31], [0.001, 0.315]].map(([r, y]) => [r * s, y * s])), kit))
  rib.scale.set(1.08, 1, 0.68)
  const collar = add(chest, new THREE.Mesh(new THREE.TorusGeometry(0.06 * s, 0.014 * s, 6, 16), trim))
  collar.rotation.x = Math.PI / 2; collar.position.y = 0.3 * s
  if (o.chestBand) {
    // a horizontal band across the chest (e.g. white with red edges)
    const [mid, edge] = o.chestBand
    const band = (y, h, color, r) => {
      const m = add(chest, new THREE.Mesh(new THREE.CylinderGeometry(r * s, r * s, h * s, 24, 1, true), new THREE.MeshStandardMaterial({ color, roughness: 0.6, side: THREE.DoubleSide })), false)
      m.scale.set(1.08, 1, 0.68); m.position.y = y * s
    }
    band(0.205, 0.05, mid, 0.193); band(0.172, 0.014, edge, 0.192); band(0.238, 0.014, edge, 0.192)
  }
  if (o.number && o.texFn) {
    const num = (n, size) => o.texFn(128, 128, (g, w, h) => { g.fillStyle = '#fff'; g.font = `900 ${size}px -apple-system, Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, w / 2, h / 2 + 6) })
    const back = add(chest, new THREE.Mesh(new THREE.PlaneGeometry(0.22 * s, 0.22 * s), new THREE.MeshBasicMaterial({ map: num(o.number, 100), transparent: true, toneMapped: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })), false)
    back.position.set(0, 0.15 * s, -0.132 * s); back.rotation.y = Math.PI
    const front = add(chest, new THREE.Mesh(new THREE.PlaneGeometry(0.1 * s, 0.1 * s), new THREE.MeshBasicMaterial({ map: num(o.number, 100), transparent: true, toneMapped: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })), false)
    front.position.set(0.07 * s, 0.1 * s, 0.13 * s)
  }
  if (o.cross && o.texFn) {
    const tex = o.texFn(64, 64, (g) => { g.fillStyle = '#e00'; g.fillRect(24, 6, 16, 52); g.fillRect(6, 24, 52, 16) })
    for (const z of [1, -1]) {
      const cr = add(chest, new THREE.Mesh(new THREE.PlaneGeometry(0.15 * s, 0.15 * s), new THREE.MeshBasicMaterial({ map: tex, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 })), false)
      cr.position.set(0, 0.17 * s, z * 0.128 * s); if (z < 0) cr.rotation.y = Math.PI
    }
  }
  R.contacts.push({ obj: hips, p: V(0, -0.05 * s, 0), r: 0.13 * s })
  R.contacts.push({ obj: chest, p: V(0, 0.15 * s, 0), r: 0.14 * s })
  R.contacts.push({ obj: chest, p: V(0, 0.15 * s, 0.05 * s), r: 0.12 * s })
  R.contacts.push({ obj: chest, p: V(0, 0.15 * s, -0.05 * s), r: 0.12 * s })
  R.contacts.push({ obj: spine, p: V(0, 0.1 * s, 0), r: 0.11 * s })

  // ---- neck / head ----
  const neck = joint('neck', chest, 0, chestLen, 0)
  const nk = add(neck, new THREE.Mesh(new THREE.CylinderGeometry(0.05 * s, 0.056 * s, neckLen * 1.3, 12), skin)); nk.position.y = neckLen * 0.5
  const head = joint('head', neck, 0, neckLen, 0)
  R.contacts.push({ obj: head, p: V(0, 0.13 * s, 0), r: 0.14 * s })

  // ---- arms ----
  for (const side of [1, -1]) {
    const p = side > 0 ? 'l' : 'r'
    const clav = joint(p + 'Clav', chest, side * 0.06 * s, 0.26 * s, 0)
    const sh = joint(p + 'Sh', clav, side * 0.13 * s, 0, 0)
    ball(sh, 0.068 * s, kit)
    limb(sh, upper, 0.06 * s, 0.047 * s, skin)
    limb(sh, upper, 0.074 * s, 0.066 * s, kit, 0, 0.45) // sleeve
    if (o.cuffs) limb(sh, upper, 0.077 * s, 0.069 * s, new THREE.MeshStandardMaterial({ color: o.cuffs, roughness: 0.6 }), 0.4, 0.46) // sleeve cuff
    const el = joint(p + 'El', sh, 0, -upper, 0)
    ball(el, 0.046 * s, skin)
    limb(el, fore, 0.046 * s, 0.034 * s, skin)
    const wr = joint(p + 'Wr', el, 0, -fore, 0)
    const hm = gloves || skin, gs = gloves ? 1.35 : 1
    const palm = add(wr, new THREE.Mesh(new THREE.SphereGeometry(0.045 * s * gs, 12, 10), hm)); palm.scale.set(0.95, 1.25, 0.6); palm.position.y = -0.05 * s * gs
    const thumb = add(wr, new THREE.Mesh(new THREE.CapsuleGeometry(0.014 * s * gs, 0.035 * s * gs, 3, 6), hm))
    thumb.position.set(side * -0.0, -0.035 * s * gs, 0.03 * s * gs); thumb.rotation.x = 0.5
    R.contacts.push({ obj: wr, p: V(0, -0.06 * s * gs, 0), r: 0.04 * s * gs })
    R.contacts.push({ obj: el, p: V(0, 0, 0), r: 0.05 * s })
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
