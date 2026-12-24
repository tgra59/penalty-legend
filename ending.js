/*
  ending.js — the winning kick of the Final: he steps on top of the ball, tries to stay on it, rolls his ankle in extreme
  slow motion, hangs in the air, lands flat on his back and suffers. Slapstick: a rubber ankle and a balloon, nothing nasty.

  Two clocks:  trip.t  real seconds since the swipe (cameras, banners, medics)
               s       seconds of action (the motion); s = pace(trip.t) is one smooth curve, and that curve is the slow motion.
  The motion is one plan of striker.js, begun in the middle of his normal run-up. In the plan t = 0 is the foot on the ball.

    ending.start(shot)          the same shot data as strikerMotion.kick()
    ending.tick(rdt)            advances trip.t, returns the seconds of action in this frame
    ending.update(dt)           poses him, moves the ball, sets the camera (until TRIP.medics), fires sounds and faces
    ending.updateRest(dt)       the same, for whoever only needs the loop at the end; restPose() jumps straight into it
    ending.ankle.set(swollen, throb)   the balloon: size 0..1.2, how hard it throbs 0..1
    ending.reset()              leaves nothing behind
*/
import * as THREE from './lib/three.module.js'
import { RUN_T } from './striker.js'
import { TXT } from './textes.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const mix = (a, b, t) => a + (b - a) * t
const sm = (a, b, t) => { t = clamp((t - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
const PI = Math.PI, BALL_R = 0.11, TOP = 0.215, UPRIGHT = 1.5 * PI // facing −x, side-on to the player

// real seconds; from TRIP.medics on it is up to medics.js
export const TRIP = { ball: 1.2, twist: 3, twang: 4.1, land: 6.15, keeper: 12.1, medics: 14.6 }
export const endText = TXT.fin.texte

// plan times (action seconds after the foot meets the ball)
const JOIN = -0.4 + 0.1 // where the slip takes over from the normal run-up
const OFF = 1.05, DOWN = 1.17, SNAP = 1.31, UP = 1.62, LAND = 2.37 // ball goes · foot on the grass · ankle at its worst · both feet leave · back lands
const S0 = RUN_T - 0.1 // action time of t = 0

// the slow motion: [real time, action time, rate]
const PACE = [
  [0, 0, 1], [0.7, 0.695, 0.95], [1.2, S0, 0.26], [1.55, S0 + 0.1, 0.4], [1.85, S0 + 0.27, 0.78], [2.65, S0 + 0.96, 0.8],
  [2.95, S0 + 1.13, 0.5], [3.2, S0 + 1.19, 0.13], [TRIP.twang, S0 + SNAP, 0.14], [4.5, S0 + 1.42, 0.42], [4.75, S0 + 1.56, 0.68], [5.05, S0 + 1.78, 0.62], [5.35, S0 + 1.89, 0.2], [5.65, S0 + 1.965, 0.36], [5.9, S0 + 2.13, 0.92], [TRIP.land, S0 + LAND, 1], [TRIP.land + 0.5, S0 + LAND + 0.525, 1.1], [99, S0 + LAND + 0.525 + (98.5 - TRIP.land) * 1.1, 1.1], // the pain runs a touch fast
]

// the ankle, in real seconds: [roll (over the outside edge), spin of the boot round the shin, squash, strain]
// folds over, sticks, folds further; pops up and winds itself round like a rubber band; strains, back to front; TWANG; jelly
const TWIST = [
  [TRIP.twist, [0, 0, 0, 0]], [3.15, [1.8, 0, 0.12, 0]], [3.2, [1.62, 0, 0.02, 0.4]], [3.28, [1.72, 0, 0.04, 0.6]], [3.38, [2.4, 0, 0.14, 0]], [3.48, [0.5, 0.5, -0.12, 0]], [3.55, [0, 2.4, 0, 0]],
  [3.7, [0, 6, 0.03, 0.1]], [3.84, [0, 8.5, 0.08, 0.5]], [3.98, [0, 9.25, 0.14, 1]], [TRIP.twang, [0, 9.5, 0.18, 1]], [4.28, [0, -1.15, -0.2, 0]], [4.36, [0, 0.75, 0.12, 0]], [4.44, [0, -0.45, -0.07, 0]], [4.52, [0, 0.22, 0.03, 0]], [4.6, [0, 0, 0, 0]],
]

export function createEnding ({ P, striker, face, trip, ballS, ball, scene, camera, camTo, keeper, sfx, tone, noise, heartbeat, crowdTo, banner, hideBanner, talk, cinematic, flash, shake, onStart }) {
  const K = striker.tools, J = P.j, W = striker.debug.W, { track, sample } = K
  const pace = track(PACE.map(([T, s, r]) => [T, [s], [r]]))
  const one = [0], six = [0, 0, 0, 0, 0, 0], q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), Z = V(0, 0, 1), Y = V(0, 1, 0), Q0 = new THREE.Quaternion(), v1 = V(), v2 = V()
  const at = (tr, t) => { sample(tr, t, one, 0); return one[0] }
  let on = false, slipping = false, s = 0, tr = {}, fired = 0, shot = -1, clock = 0, lastBall = V()

  /* ---------- the balloon: a piece of sock that can be blown up, on the shin, turning halfway with the foot ---------- */
  const SHIN = P.dims.shin
  const balloon = (() => {
    const N = 22, M = 20, pos = [], fat = [], idx = [], y0 = -0.05, y1 = 0.135
    for (let i = 0; i <= N; i++) {
      const u = i / N, y = mix(y0, y1, u), edge = Math.sin(Math.min(1, u * 1.02) * PI), r = (0.036 + 0.002 * u) * Math.min(1, 0.05 + u * 7), big = Math.pow(Math.max(0, edge), 0.62) * 0.088
      for (let j = 0; j <= M; j++) {
        const a = j / M * PI * 2, c = Math.sin(a), d = Math.cos(a)
        pos.push(c * r, y, d * r); const o = 1 + 0.16 * Math.max(0, c) // worst on the outside
        fat.push(c * big * o, (u - 0.45) * big * (u > 0.45 ? 0.55 * (1 - sm(0.5, 0.85, u)) - 0.25 * sm(0.6, 0.95, u) : 0.55), d * big * 0.94)
      }
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j, b = a + M + 1; idx.push(a, a + 1, b, b, a + 1, b + 1) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals()
    const full = new THREE.BufferGeometry(); full.setAttribute('position', new THREE.Float32BufferAttribute(pos.map((p, i) => p + fat[i]), 3)); full.setIndex(idx); full.computeVertexNormals()
    // close the seam of the normals
    for (const G of [g, full]) { const n = G.attributes.normal; for (let i = 0; i <= N; i++) { const a = i * (M + 1), b = a + M; v1.set(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, v1.x, v1.y, v1.z); n.setXYZ(b, v1.x, v1.y, v1.z) } }
    g.morphAttributes.position = [new THREE.Float32BufferAttribute(fat, 3)]; g.morphTargetsRelative = true
    const nb = g.attributes.normal, nf = full.attributes.normal, dn = []; for (let i = 0; i < nb.count * 3; i++) dn.push(nf.array[i] - nb.array[i]); g.morphAttributes.normal = [new THREE.Float32BufferAttribute(dn, 3)]
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xd0161f, roughness: 0.42, emissive: 0xff2a1a, emissiveIntensity: 0 }))
    m.castShadow = m.receiveShadow = true; m.visible = false; m.position.set(0, -SHIN, 0); J.lKnee.add(m)
    return m
  })()
  /* ---------- the corkscrew: the lower half of the sock as a piece of twisted rubber, drawn over the real one ---------- */
  const twist = track(TWIST), tw = [0, 0, 0, 0]
  const screw = (() => {
    const N = 36, M = 28, n = (N + 1) * M, idx = [], ang = Array.from({ length: M }, (_, j) => j / M * PI * 2), SN = ang.map(Math.sin), CS = ang.map(Math.cos), y0 = 0.012, y1 = 0.25
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * M + j, b = i * M + (j + 1) % M; idx.push(a, b, a + M, a + M, b, b + M) }
    const g = new THREE.BufferGeometry(), P3 = new Float32Array(n * 3), N3 = new Float32Array(n * 3), C = new Float32Array(n * 3)
    g.setAttribute('position', new THREE.BufferAttribute(P3, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N3, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setIndex(idx)
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xd0161f, roughness: 0.75, vertexColors: true })); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.visible = false; m.position.set(0, -SHIN, 0); J.lKnee.add(m)
    const radius = (y) => 0.0418 + 0.0175 * sm(0.06, 0.245, y) - 0.006 * sm(0.236, 0.25, y) // the sock underneath
    return { mesh: m, set (spin, foot) { // foot = turn of the ankle without the spin
      const k = Math.min(1, Math.abs(spin) / 2.2); m.visible = k > 0.03; if (!m.visible) return
      for (let i = 0; i <= N; i++) {
        const u = i / N, y = mix(y0, y1, u), w = k * sm(0, 0.12, u) * sm(1, 0.8, u), r = radius(y) + 0.001 + 0.003 * w, phi = spin * Math.pow(1 - u, 1.25), dphi = -1.25 * spin * Math.pow(1 - u, 0.25) / (y1 - y0), dz = -0.007 * sm(0.08, 0.2, y), low = y < 0.09
        if (low) q1.copy(Q0).slerp(foot, sm(0.09, 0, y))
        for (let j = 0; j < M; j++) {
          const h = 3 * (ang[j] - phi), c = 0.5 + 0.5 * Math.cos(h), d = -1.5 * Math.sin(h) * 0.017 * w, R = r + w * 0.017 * c, S = SN[j], K = CS[j], o = (i * M + j) * 3, g = d / R, l = mix(1, 0.22 + 0.85 * c, w)
          v1.set(S * R, y, K * R * 1.06 + dz); v2.set(S - g * K, d * dphi, K + g * S) // the normal: out, minus the slope round and along the ridge
          if (low) { v1.applyQuaternion(q1); v2.applyQuaternion(q1) }
          const L = 1 / Math.sqrt(v2.x * v2.x + v2.y * v2.y + v2.z * v2.z)
          P3[o] = v1.x; P3[o + 1] = v1.y; P3[o + 2] = v1.z; N3[o] = v2.x * L; N3[o + 1] = v2.y * L; N3[o + 2] = v2.z * L; C[o] = C[o + 1] = C[o + 2] = l
        }
      }
      g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = g.attributes.color.needsUpdate = true
    } }
  })()
  const ankle = { swollen: 0, throb: 0, set (swollen, throb = this.throb) { this.swollen = swollen; this.throb = throb }, tick (dt) { clock += dt; puff() } } // tick: for whoever poses him in our place
  function puff () {
    const beat = Math.pow(0.5 + 0.5 * Math.sin(clock * 8.5), 3) * ankle.throb, size = ankle.swollen * (1 + 0.13 * beat)
    balloon.visible = size > 0.02; if (!balloon.visible) return
    balloon.morphTargetInfluences[0] = size; balloon.material.emissiveIntensity = 0.1 * ankle.throb + 0.42 * beat
    balloon.quaternion.copy(Q0).slerp(J.lAnk.quaternion, 0.5)
  }

  /* ---------- a puff of snow and three little stars ---------- */
  const N = 46, seeds = Array.from({ length: N }, (_, i) => { const a = i * 2.4, r = Math.sqrt((i + 0.5) / N); return { x: Math.cos(a), z: Math.sin(a), v: 0.7 + 1.5 * ((i * 0.618) % 1), up: 1.0 + 1.6 * ((i * 0.377) % 1), r } })
  const snowGeo = new THREE.BufferGeometry(); snowGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3))
  const dot = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'), rg = g.createRadialGradient(16, 16, 0, 16, 16, 16); rg.addColorStop(0, '#fff'); rg.addColorStop(0.5, 'rgba(255,255,255,.8)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = rg; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c) })()
  const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ size: 0.09, map: dot, transparent: true, depthWrite: false, color: 0xffffff })); snow.frustumCulled = false; snow.visible = false; scene.add(snow)
  function flurry (t) {
    snow.visible = t > 0 && t < 1.1; if (!snow.visible) return
    const p = snowGeo.attributes.position.array
    seeds.forEach((e, i) => { const k = (1 - Math.exp(-3 * t)) / 3; p[i * 3] = 0.45 + e.x * (0.55 * e.r + e.v * k) * 1.25; p[i * 3 + 1] = Math.max(0.02, 0.03 + e.up * t - 3.6 * t * t); p[i * 3 + 2] = 10 + e.z * (0.22 * e.r + e.v * k) })
    snowGeo.attributes.position.needsUpdate = true; snow.material.opacity = 1 - sm(0.35, 1.1, t)
  }
  const stars = (() => {
    const sh = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * PI * 2 + PI / 2, r = i % 2 ? 0.021 : 0.046; sh[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r) } sh.closePath()
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.012, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 }), m = new THREE.MeshStandardMaterial({ color: 0xffc21a, roughness: 0.3, emissive: 0xffa000, emissiveIntensity: 0.35 })
    const g = new THREE.Group(); for (let i = 0; i < 4; i++) g.add(new THREE.Mesh(geo, m)); g.visible = false; scene.add(g); return g
  })()
  function dizzy (t) { // t = seconds since he landed
    const k = sm(0.35, 0.6, t) * (1 - sm(1.25, 1.5, t)); stars.visible = k > 0.01; if (!stars.visible) return
    v1.set(0, 0.34, 0.02); J.head.localToWorld(v1)
    stars.children.forEach((m, i) => { const a = clock * 4.2 + i * PI / 2; m.position.set(v1.x + Math.sin(a) * 0.07 + 0.03, v1.y + 0.02 + Math.cos(a) * 0.27, v1.z + Math.sin(a) * 0.27); m.position.y = Math.max(0.07, m.position.y); m.rotation.set(0, a * 1.3, a * 0.5); m.scale.setScalar(k) })
  }

  /* ======================================================================
     The motion
     ====================================================================== */
  // arm / leg shorthands: see striker.js (out, up, forward; elbow; hand)
  const FLOP = [0.52, 0.0, -0.05, 0.1, -1, 0.1, 1.2, 0.1, 0]
  const yOf = (v) => v >= 1 ? v - 0.05 : v <= 0.78 ? v : v - 0.05 * sm(0.78, 0.95, v - 0.03 * sm(0.78, 1, v)) // the planner adds 5 cm to standing heights

  function slip () {
    const k = K.begin(slipTime()), pose = (t, o) => { if (o.y !== undefined) o.y = yOf(o.y); K.pose(k, t, o) }, go = (t, x, z, v) => K.go(k, t, x, z, v)
    const t0 = k.t0, face0 = PI, X0 = 0, Z0 = 11
    k.name = 'slip'; k.at = V(0, 0.1, 10.6)
    const yaw = (t) => mix(face0 - 0.1, UPRIGHT, sm(0.22, 1.0, t))

    /* the ball */
    const B = [[t0, [X0, Z0]], [0.02, [X0, Z0]], [0.24, [0.0, Z0 - 0.03]], [0.45, [0.05, Z0 - 0.1]], [0.65, [-0.05, Z0 - 0.21]], [0.85, [0.05, Z0 - 0.32]], [OFF, [-0.02, Z0 - 0.4]], [OFF + 0.13, [-0.36, Z0 - 0.52]], [1.4, [-0.56, Z0 - 0.58]], [1.5, [-0.58, Z0 - 0.58]], [1.6, [-1.15, Z0 - 0.6], [-9.5, -0.3]], [2.4, [-6.6, Z0 - 1.1]], [3.6, [-9, Z0 - 1.4]]]
    tr.ball = track(B); tr.ballY = track([[t0, [0]], [1.52, [0]], [1.75, [0.34]], [1.98, [0]], [2.12, [0.12]], [2.26, [0]]])
    const bx = (t) => { sample(tr.ball, t, six, 0); return six[0] }, bz = (t) => { sample(tr.ball, t, six, 0); return six[1] }
    tr.spin = track([[t0, [0]], [0.03, [0]], [0.3, [-3]], [0.45, [-13]], [0.95, [-17]], [OFF + 0.1, [-22]], [1.4, [-4]], [2, [0]]]) // turning on the spot under his boots
    tr.dent = track([[t0, [0]], [-0.02, [0]], [0.05, [0.2]], [0.13, [0.1]], [0.24, [0.13]], [0.34, [0.05]], [0.5, [0.1]], [0.7, [0.06]], [0.9, [0.1]], [OFF, [0.13]], [OFF + 0.08, [-0.08]], [OFF + 0.2, [0]], [1.5, [0.16]], [1.6, [-0.1]], [1.75, [0]]])

    /* feet: [x, y, z, yaw, heel, how much the foot rules the leg] */
    const F = [0, 1].map((i) => { const f = k.spots[i][0]; return [[t0, [f.x, f.y, f.z, f.yaw, f.heel, 1], [f.vx, f.vy, f.vz, 0, 0, 0]]] })
    const f = (i, t, x, y, z, yw, heel, w = 1) => F[i].push([t, [x, y, z, yw, heel, w]])
    const onBall = (i, t, fw, o = {}) => { const a = yaw(t), sd = i ? -1 : 1, side = o.side ?? 0.035; f(i, t, bx(t) + Math.sin(a) * fw + Math.cos(a) * sd * side, o.y ?? TOP, bz(t) + Math.cos(a) * fw - Math.sin(a) * sd * side, a + sd * 0.12, o.heel ?? 0) }
    // the standing foot arrives on top of the ball instead of beside it, and stays
    f(0, -0.13, -0.05, 0.46, Z0 + 0.42, face0 - 0.05, -0.1); onBall(0, 0, 0.05); onBall(0, 0.25, 0.04)
    // the other one: planted, then the leg cocks for the shot that never comes
    const r0 = k.spots[1][0]; f(1, -0.17, r0.x, 0, r0.z, r0.yaw, 0.3); f(1, -0.1, r0.x + 0.03, 0.05, r0.z - 0.05, r0.yaw, 0.9); f(1, 0.02, 0, 0.35, Z0 + 0.4, face0, 0.9, 0); f(1, 0.2, 0.05, 0.4, Z0 + 0.1, face0, 0.4, 0)
    // log-rolling: six quick steps on the spinning ball
    const T = 0.115; let i = 1
    for (let j = 0; j < 6; j++, i = 1 - i) {
      const c = 0.36 + j * T, up = c - 0.075; if (j) { const a = yaw(up), sd = i ? -1 : 1; f(i, up, bx(up) + Math.cos(a) * sd * 0.12 - Math.sin(a) * 0.02, 0.44 + 0.05 * (j % 3), bz(up) - Math.sin(a) * sd * 0.12 - Math.cos(a) * 0.02, a + sd * 0.35, 0.35) }
      onBall(i, c, 0.09); onBall(i, c + 0.085, -0.02, { heel: 0.15 })
    }
    // the last left step (0.93) lands on the edge and slides off: outside of the boot first
    const A = [0.03, Z0 - 0.33] // where the ankle meets its fate
    f(0, OFF - 0.02, bx(OFF) + 0.0, 0.17, bz(OFF) + 0.08, UPRIGHT - 0.1, 0.05); f(0, DOWN, A[0], 0, A[1], UPRIGHT - 0.22, 0); f(0, UP - 0.07, A[0], 0, A[1], UPRIGHT - 0.3, 0); f(0, UP + 0.03, A[0] - 0.06, 0.1, A[1] - 0.02, UPRIGHT - 0.3, 0.4, 0.85); f(0, UP + 0.2, A[0] - 0.6, 1.0, A[1] - 0.08, UPRIGHT, 0, 0)
    // the right foot flails, comes down on the ball again, and that is that
    f(1, OFF + 0.05, -0.02, 0.5, Z0 - 0.62, UPRIGHT + 0.1, 0.1, 0.4); f(1, DOWN, -0.25, 0.8, Z0 - 0.66, UPRIGHT, 0, 0.6); f(1, SNAP + 0.02, -0.34, 0.85, Z0 - 0.66, UPRIGHT, -0.2, 0.6); f(1, 1.48, bx(1.48) - 0.05, TOP + 0.005, bz(1.48), UPRIGHT + 0.05, -0.05); f(1, 1.535, bx(1.535) - 0.05, TOP, bz(1.535), UPRIGHT + 0.05, -0.1); f(1, 1.62, -1.0, 0.5, Z0 - 0.6, UPRIGHT, -0.4, 0.55); f(1, 1.74, -1.0, 1, Z0 - 0.7, UPRIGHT, 0, 0)
    tr.feet = F.map((l) => track(l))

    /* the ankle: rolls under, overshoots, wobbles like jelly; later it dangles */
    tr.roll = track([[t0, [0]], [OFF - 0.08, [0]], [OFF, [0.35]], [DOWN - 0.02, [0]], [UP - 0.05, [0]], [UP + 0.1, [1.1]], [UP + 0.24, [1.75]], [UP + 0.4, [1.0]], [UP + 0.55, [1.5]], [LAND, [1.1]], [LAND + 0.07, [0.2]], [LAND + 0.17, [1.35]], [LAND + 0.27, [0.6]], [LAND + 0.37, [1.0]], [LAND + 0.5, [0.8]], [LAND + 1.2, [0.7]], [LAND + 1.9, [0.55]], [LAND + 5, [0.5]]])

    /* pelvis: rides in over the ball, sways, sinks over the ankle, flies */
    go(-0.13, -0.17, Z0 + 0.46); go(0, -0.09, Z0 + 0.24); go(0.16, -0.03, Z0 + 0.05); go(0.3, 0.0, Z0 - 0.01)
    go(0.46, 0.11, Z0 - 0.08); go(0.62, -0.09, Z0 - 0.17); go(0.79, 0.1, Z0 - 0.27); go(0.94, -0.05, Z0 - 0.37); go(DOWN, 0.2, Z0 - 0.42); go(SNAP, 0.33, Z0 - 0.42); go(1.46, 0.33, Z0 - 0.42)
    const vz = (10 - (Z0 - 0.43)) / (LAND - UP); go(UP, 0.27, Z0 - 0.43, [-0.3, vz * 0.9]); go(LAND, 0.1, 10, [0, vz * 0.5]); go(LAND + 0.25, 0.1, 9.98)
    pose(-0.13, { y: 1.05 }); pose(0, { y: 1.13 }); pose(0.12, { y: 1.235 }); pose(0.24, { y: 1.25 })
    for (let j = 0; j < 6; j++) { const c = 0.36 + j * T; pose(c + 0.03, { y: 1.13 - (j % 2) * 0.03 }); pose(c + 0.085, { y: 1.19 }) }
    pose(DOWN, { y: 0.98 }); pose(SNAP, { y: 0.9 }); pose(1.42, { y: 0.83 }); pose(1.52, { y: 0.81 })
    const yU = 0.86, yL = 0.15, D = LAND - UP, v0 = (yL - yU) / D + 4.9 * D
    k.keys.y.push([UP, [yOf(yU)], [v0]], [LAND, [yL], [v0 - 9.8 * D]], [LAND + 0.03, [0.112], [0]], [LAND + 0.13, [0.185]], [LAND + 0.23, [0.118]], [LAND + 0.3, [0.135]], [LAND + 0.37, [0.12]])

    const rot = (t, pitch, roll, tr1, neck, y = yaw(t), slope) => { k.keys.rot.push(slope ? [t, [y, pitch, roll], slope] : [t, [y, pitch, roll]]); if (tr1) k.keys.trunk.push([t, tr1]); if (neck) k.keys.neck.push([t, neck]) }
    rot(-0.13, 0.02, -0.1, [0.05, 0.1, 0.04, 0.02, 0.1, 0.02], [0, 0, 0]); rot(0.02, -0.02, -0.08, [0.0, 0.1, 0.02, -0.02, 0.1, 0.02], [0, 0, 0]); rot(0.2, 0.02, 0.02, [0.12, 0, 0, 0.1, 0, 0], [0.06, 0, 0])
    // hips one way, shoulders the other
    ;[[0.32, 1], [0.47, -1], [0.62, 1], [0.78, -1], [0.93, 1]].forEach(([t, d]) => rot(t, d > 0 ? 0.2 : -0.18, d * 0.2, [d > 0 ? -0.2 : 0.34, d * 0.2, -d * 0.24, d > 0 ? -0.12 : 0.2, d * 0.14, -d * 0.16], [d > 0 ? 0.15 : -0.2, 0, d * 0.12]))
    rot(DOWN, 0.02, -0.16, [0.16, 0.1, 0.1, 0.1, 0.1, 0.1], [0.1, 0, 0.1]); rot(SNAP, 0.04, -0.34, [0.2, 0.25, 0.3, 0.1, 0.2, 0.2], [0.1, 0, 0.18]); rot(1.45, -0.18, -0.2, [0.3, 0.1, 0.2, 0.2, 0.05, 0.1], [0.05, 0, 0.1])
    rot(UP, -0.75, -0.06, [0.25, 0, 0, 0.18, 0, 0], [0.2, 0, 0], UPRIGHT, [0, -4, 0]); rot(UP + 0.3, -1.6, 0, [-0.05, 0.2, 0, -0.06, 0.2, 0], [0.1, 1.1, 0]); rot(UP + 0.5, -1.74, 0, [-0.1, 0.2, 0, -0.1, 0.2, 0], [0.12, 1.1, 0]); rot(LAND, -1.6, 0, [0.02, 0, 0, 0, 0, 0], [0.35, 0, 0])
    rot(LAND + 0.05, -1.53, 0, [0, 0, 0, 0, 0, 0], [-0.12, 0, 0]); rot(LAND + 0.13, -1.5, 0.03, [0.1, 0, 0, 0.08, 0, 0], [0.42, 0, 0]); rot(LAND + 0.24, -1.57, 0, [0, 0, 0, 0, 0, 0], [0.06, 0, 0]); rot(LAND + 0.33, -1.56, 0, [0.02, 0, 0, 0.02, 0, 0], [0.14, 0, 0]); rot(LAND + 0.45, -1.57, 0, [0, 0, 0, 0, 0, 0], [0.1, 0, 0])

    /* arms */
    pose(-0.13, { l: [0.44, 0.0, -0.18, 0.5, -0.4, -0.6, 0, 0.05, 0], r: [0.16, -0.33, 0.28, 0.8, -0.3, -0.8, 0, 0.3, 0] }); pose(0.05, { l: [0.52, 0.12, -0.02, 0.4, -0.6, -0.6, 0.3, 0, 0], r: [0.42, -0.1, 0.14, 0.7, -0.4, -0.6, 0.2, 0, 0] })
    pose(0.22, { l: [0.54, 0.16, 0.04, 0.3, -0.8, -0.4, 0.4, -0.3, 0], r: [0.54, 0.1, 0.08, 0.3, -0.8, -0.4, 0.4, -0.3, 0] })
    for (let j = 0; j <= 18; j++) for (const p of ['l', 'r']) { const t = 0.34 + j * 0.043, a = j * 1.0 + (p === 'l' ? 0 : 2.4); k.keys[p].push([t, [0.36 + 0.06 * Math.cos(a * 0.5), 0.05 + 0.42 * Math.sin(a), 0.03 - 0.42 * Math.cos(a), 0.8, -0.3 * Math.cos(a), -0.6, 0.4, 0, 0]]) }
    pose(1.2, { l: [0.5, 0.3, 0.05, 0.7, -0.5, -0.4, 0.5, -0.2, 0], r: [0.52, 0.02, 0.14, 0.6, -0.5, -0.4, 0.5, -0.2, 0] }); pose(SNAP, { l: [0.44, 0.4, 0.12, 0.9, -0.3, -0.2, 0.5, -0.4, 0], r: [0.5, 0.3, 0.1, 0.8, -0.4, -0.2, 0.5, -0.4, 0] }); pose(1.47, { l: [0.5, 0.1, 0.3, 0.6, -0.5, -0.4, 0.4, 0, 0], r: [0.5, -0.1, 0.3, 0.6, -0.5, -0.4, 0.4, 0, 0] })
    pose(UP + 0.04, { l: [0.44, 0.2, 0.36, 0.8, -0.4, -0.2, 0.4, 0.2, 0], r: [0.44, 0.1, 0.4, 0.8, -0.4, -0.2, 0.4, 0.2, 0] }); pose(UP + 0.3, { l: [0.3, -0.38, 0.28, 0.8, -0.2, -0.4, 0.3, 0.3, 0], r: [0.5, 0.18, 0.22, 0.7, -0.5, -0.3, 0.6, 0.35, 0] }); pose(UP + 0.5, { l: [0.34, -0.36, 0.3, 0.8, -0.2, -0.4, 0.4, 0.3, 0], r: [0.5, 0.22, 0.24, 0.7, -0.4, -0.3, 0.8, 0.3, 0] })
    pose(LAND, { both: [0.46, 0.14, 0.34, 0.8, -0.2, -0.3, 0.8, -0.3, 0] }); pose(LAND + 0.09, { both: FLOP }); pose(LAND + 0.17, { both: [0.5, 0.02, 0.07, 0.1, -1, 0.05, 1.2, 0.4, 0] }); pose(LAND + 0.27, { both: FLOP })

    /* legs, where the feet do not rule them */
    const leg = (p, t, a, out, turn, knee, an) => k.keys[p].push([t, [a, out, turn, knee, an]])
    leg('ll', t0 + 0.05, 0, 0, 0, 0.05, 0); leg('ll', 1.5, 0, 0.05, 0, 0.2, 0)
    leg('rl', -0.12, 0.45, 0.04, 0, 0.6, 0.5); leg('rl', 0.03, 0.72, 0.12, 0.05, 1.55, 0.6); leg('rl', 0.2, 0.45, 0.2, 0.1, 1.2, 0.3); leg('rl', OFF, -0.7, 0.3, 0.2, 1.3, 0.2); leg('rl', 1.3, -0.95, 0.35, 0.1, 0.5, -0.3)
    leg('rl', UP, -1.25, 0.15, 0, 0.25, 0.1); leg('rl', UP + 0.2, -1.2, 0.2, 0.05, 0.12, 0.35); leg('rl', UP + 0.45, -0.75, 0.24, 0.1, 0.3, 0.45); leg('rl', LAND, -0.95, 0.16, 0.1, 0.35, 0.3); leg('rl', LAND + 0.2, -0.04, 0.14, 0.2, 0.12, 0.5); leg('rl', LAND + 0.29, -0.14, 0.14, 0.2, 0.24, 0.3); leg('rl', LAND + 0.38, 0.0, 0.14, 0.25, 0.1, 0.45)
    leg('ll', UP + 0.1, -0.6, 0.12, 0.1, 0.9, 0.3); leg('ll', UP + 0.28, -1.0, 0.2, 0.1, 0.5, 0.3); leg('ll', UP + 0.5, -0.95, 0.26, 0.1, 0.2, 0.35); leg('ll', LAND, -1.25, 0.2, 0.1, 0.3, 0.2); leg('ll', LAND + 0.29, -0.08, 0.2, 0.2, 0.16, 0.4); leg('ll', LAND + 0.38, -0.2, 0.2, 0.2, 0.32, 0.2); leg('ll', LAND + 0.48, -0.02, 0.2, 0.2, 0.12, 0.35)
    k.keys.aux.push([-0.1, [0, 1]], [0.3, [0, 1]], [0.36, [0, 0.5]], [1.0, [0, 0.6]], [1.2, [0, 1]], [1.5, [0, 0.4]], [UP + 0.1, [0, 0.35]], [UP + 0.26, [0, 1]], [UP + 0.48, [0, 1]], [LAND - 0.05, [0, 0.1]], [LAND + 0.5, [0, 0]])

    pain(k, pose, rot, leg)
    k.eyes = [[-9, 'ball'], [0.02, 'at'], [0.36, 'ahead'], [OFF, 'at'], [UP + 0.02, 'cam'], [LAND, 'ahead'], [LAND + 1.05, 'at'], [LAND + 1.62, 'cam']]
    k.after = after; K.finish(k, 1e9); K.run(k); slipping = true
  }

  /* ---------- pain, in beats; p = seconds after he hits the grass ---------- */
  const REST = 5.35
  function pain (k, pose, rot0, leg0) {
    const L = LAND, rot = (p, pitch, roll, t, n) => rot0(L + p, pitch, roll, t, n, UPRIGHT), leg = (q, p, ...a) => leg0(q, L + p, ...a), arm = (p, o) => pose(L + p, o)
    const flat = [0, 0, 0, 0, 0, 0], LIE = -PI / 2
    // 1 a second of nothing
    rot(1.0, LIE, 0, flat, [0.1, 0, 0]); arm(1.0, { both: FLOP, y: 0.12 }); leg('rl', 1.0, 0, 0.14, 0.25, 0.1, 0.45); leg('ll', 0.95, -0.02, 0.2, 0.2, 0.12, 0.35)
    // 2 lifts his head and brings the foot up where he can see it
    rot(1.45, LIE + 0.06, 0, [0.3, 0, 0, 0.26, 0, 0], [0.5, 0, 0]); arm(1.45, { both: [0.36, -0.46, -0.06, 0.8, 0.1, -0.4, 0, 0, 0], y: 0.125 }); leg('ll', 1.45, -1.25, 0.06, 0.05, 0.85, 0.05); leg('ll', 1.8, -1.3, 0.05, 0.05, 0.9, 0.05); rot(1.75, LIE + 0.07, 0, [0.32, 0, 0, 0.28, 0, 0], [0.52, 0, 0])
    // 3 the scream: both hands to the shin, head thrown back
    const G = [0.0, -0.2, 0.5, 0.8, -0.5, -0.2, 1.4, 0.7, 0], leftUp = [-1.84, 0.12, 0.1, 2.1, 0.05]
    arm(1.8, { both: [0.3, -0.36, 0.2, 0.8, -0.2, -0.4, 0, 0, 0] }); arm(2.2, { l: [...G.slice(0, 7), 0.35, 0], r: G }); leg('ll', 2.15, ...leftUp); rot(2.0, LIE, 0, [0.1, 0, 0, 0.0, 0, 0], [-0.3, 0, 0]); rot(2.3, LIE + 0.05, 0.05, [0.34, 0, 0, 0.28, 0, 0], [-0.5, 0, 0]); rot(2.6, LIE + 0.05, -0.04, [0.36, 0, 0, 0.3, 0, 0], [-0.45, 0, 0])
    for (const i of [0, 1]) K.grip(k, i, L + 1.85, L + 2.2, i ? L + 3.62 : 1e9, i ? L + 3.76 : 1e9 + 1, 'shin', i ? -0.08 : 0.092, i ? -0.13 : -0.205, 0.0)
    // 4 rolls from side to side, the free leg paddling
    ;[[2.95, 0.42], [3.3, -0.75], [3.62, 0.3]].forEach(([p, r]) => { rot(p, LIE + 0.08, r, [0.34, 0, -r * 0.2, 0.28, 0, -r * 0.2], [0.1, 0, r * 0.4]); pose(L + p, { y: 0.135 + Math.abs(r) * 0.04 }); leg('ll', p, ...leftUp) })
    leg('rl', 1.9, 0, 0.14, 0.25, 0.1, 0.45); leg('rl', 2.4, -0.5, 0.12, 0.2, 0.9, 0.2); leg('rl', 2.7, -0.15, 0.12, 0.2, 0.4, 0.4); leg('rl', 2.95, -0.75, 0.12, 0.2, 1.1, 0.2); leg('rl', 3.15, -0.2, 0.12, 0.2, 0.4, 0.3); leg('rl', 3.35, -0.8, 0.12, 0.2, 1.1, 0.2); leg('rl', 3.62, -0.3, 0.12, 0.2, 0.6, 0.3)
    // 5 hammers the grass
    rot(3.8, LIE, 0.02, [0.22, 0, 0, 0.18, 0, 0], [-0.2, 0.1, 0]); pose(L + 3.8, { y: 0.125 })
    const HI = [0.36, 0.14, 0.4, 0.9, -0.2, 0, -0.4, 0, 0], LO = [0.5, 0.06, -0.165, 0.2, -0.5, 0.8, -1.4, 0, 0]
    ;[3.78, 4.0, 4.2].forEach((p, j) => { arm(p, { r: HI }); arm(p + 0.09, { r: LO }); arm(p + 0.115, { r: [0.5, 0.06, -0.155, 0.2, -0.5, 0.8, -1.4, 0, 0] }); rot(p + 0.09, LIE, 0.03, [0.2, 0, 0, 0.18, 0, 0], [-0.24, j % 2 ? 0.45 : 0.05, 0]) })
    arm(4.4, { r: [0.44, 0.0, 0.3, 0.9, -0.3, 0.1, 0, 0.1, 0] })
    leg('rl', 3.85, -0.05, 0.14, 0.25, 0.16, 0.4)
    // 6 perhaps blowing helps
    const CURL = [0.46, 0, 0, 0.42, 0, 0]
    K.grip(k, 1, L + 4.34, L + 4.56, 1e9, 1e9 + 1, 'shin', -0.08, -0.13, 0.0); arm(4.55, { r: G })
    rot(4.55, LIE + 0.16, 0, CURL, [0.42, 0, 0]); leg('ll', 4.2, ...leftUp); leg('ll', 4.55, -1.92, 0.12, 0.1, 2.0, 0.05); rot(4.62, LIE + 0.14, 0, [0.42, 0, 0, 0.38, 0, 0], [0.36, 0, 0]); rot(4.74, LIE + 0.18, 0, [0.48, 0, 0, 0.44, 0, 0], [0.46, 0, 0]); rot(4.84, LIE + 0.14, 0, [0.42, 0, 0, 0.38, 0, 0], [0.36, 0, 0])
    // 7 he is getting up now. No, he is not
    rot(5.02, LIE + 0.5, 0, [0.46, 0, 0, 0.36, 0, 0], [0.2, 0, 0]); leg('ll', 5.02, -1.88, 0.12, 0.1, 2.0, 0.05); leg('rl', 4.7, -0.05, 0.14, 0.25, 0.16, 0.4); leg('rl', 5.02, 0.35, 0.14, 0.2, 0.2, 0.2); pose(L + 4.9, { y: 0.13 }); pose(L + 5.02, { y: 0.14 }); rot(5.12, LIE + 0.44, 0.04, [0.44, 0, 0, 0.34, 0, 0], [0.1, 0.2, 0])
    rot(REST, LIE + 0.03, 0, [0.24, 0, 0, 0.2, 0, 0], [-0.25, 0, 0]); rot(REST + 0.12, LIE + 0.09, 0, [0.36, 0, 0, 0.3, 0, 0], [0.08, 0, 0]); pose(L + REST, { y: 0.122 }); leg('rl', REST, -0.12, 0.14, 0.25, 0.3, 0.4); leg('ll', REST, ...leftUp)
    // 8 the loop: see after()
    rot(REST + 0.5, LIE + 0.06, 0, [0.35, 0, 0, 0.29, 0, 0], [-0.1, 0, 0]); leg('rl', REST + 0.5, -0.06, 0.14, 0.25, 0.18, 0.42); leg('ll', REST + 0.5, -1.82, 0.12, 0.1, 2.1, 0.05); pose(L + REST + 0.5, { y: 0.125 })
    k.keys.aux.push([L + 1.0, [0, 0]], [L + 1.4, [0, 0.35]], [L + 1.66, [0, 0.9]], [L + 1.85, [0, 0.9]], [L + 2.05, [0, 0.25]], [L + 2.8, [0, 0.3]], [L + 3.7, [0, 0.1]], [L + 4.5, [0, 0]], [L + 4.95, [0, 0.4]], [L + REST + 0.4, [0, 0.3]])
  }

  // laid over the plan every frame: feet, and the moaning loop
  function after (t, o, feet) {
    for (let i = 0; i < 2; i++) {
      const f = feet[i]; sample(tr.feet[i], t, six, 0)
      f.x = six[0]; f.y = six[1]; f.z = six[2]; f.yaw = six[3]; f.heel = six[4]; f.w = clamp(six[5], 0, 1)
      if (!i) { const r = clamp(at(tr.roll, t) + tw[0], 0, PI); f.y += (Math.max(0.05, 0.045 * Math.sin(r) + 0.077 * Math.cos(r)) - 0.077) * sm(0.2, 0, f.y) } // on the side of the boot the ankle is lower
    }
    if (tw[3] > 0) { o[0] += 0.006 * tw[3] * Math.sin(trip.t * 71); o[2] += 0.005 * tw[3] * Math.sin(trip.t * 88) }
    const p = t - LAND, w = sm(REST + 0.3, REST + 1.1, p)
    if (w > 0) { // rocks and moans; every few seconds a twinge
      const u = p - REST, r = Math.sin(u * 1.9), tw = Math.pow(Math.max(0, Math.sin(u * 0.83 + 0.6)), 14)
      o[5] += w * (0.13 * r); o[8] -= w * 0.05 * r; o[4] += w * 0.03 * Math.sin(u * 3.8 + 1); o[2] += w * 0.006 * Math.abs(r)
      o[12] += w * (0.1 * Math.sin(u * 1.9 + 1.2) - 0.34 * tw); o[13] += w * 0.24 * Math.sin(u * 0.95 + 0.5); o[14] += w * 0.1 * Math.sin(u * 1.4)
      o[33] += w * (0.05 * Math.sin(u * 3.8) - 0.06 * tw); o[36] += w * 0.06 * tw; o[38] -= w * (0.1 + 0.1 * Math.sin(u * 1.2) + 0.35 * tw); o[41] += w * (0.2 + 0.2 * Math.sin(u * 1.2) + 0.7 * tw)
    }
  }
  const slipTime = () => s - S0

  /* ======================================================================
     Cues: [action time, what happens]
     ====================================================================== */
  const say = (a, b, vol, d, delay = 0) => tone('sawtooth', a, b, vol, 0.05, d, delay, 900)
  const real = (T) => at(pace, T)
  const CUES = [
    [0.02, () => { face.to('effort', 0.25) }],
    [S0 + 0.01, () => { tone('sine', 210, 90, 0.5, 0.004, 0.16); tone('triangle', 320, 180, 0.12, 0.01, 0.25); heartbeat(false); face.to('shock', 0.05); face.look(0, -1); shake(0.12) }],
    [S0 + 0.06, () => { talk.play([['luapoz', TXT.chute.ballon]]) }],
    [S0 + 0.3, () => { face.look(0, 0); for (let i = 0; i < 9; i++) tone('triangle', 260 + (i % 2) * 90 + i * 14, 200 + i * 14, 0.13, 0.005, 0.07, i * 0.115) }],
    [S0 + OFF - 0.02, () => { tone('sine', 900, 240, 0.14, 0.05, 0.8); face.to('shock', 0.1, 1); face.look(0, -1) }],
    [real(TRIP.twist), () => { face.to('pain', 0.05); tone('triangle', 170, 90, 0.4, 0.005, 0.14); tone('sawtooth', 210, 120, 0.1, 0.02, 0.2, 0.22, 700); for (let i = 0; i < 13; i++) { const d = 0.48 + 0.55 * Math.pow(i / 12, 1.7); tone('square', 190 + i * 34, 230 + i * 38, 0.07, 0.004, 0.05, d, 1400); noise(0.09, 900 + i * 130, 0.004, 0.04, 'bandpass', d) } }], // squeak, squeak, then the ratchet of the rubber band
    [S0 + SNAP, () => { tone('sawtooth', 130, 620, 0.2, 0.01, 0.35, 0, 1500); tone('triangle', 90, 300, 0.4, 0.004, 0.3); flash(); shake(0.7); talk.stop(); banner(TXT.chute.cheville, { cls: 'crack' }); cinematic(true, true); face.shake(1); face.to('scream', 0.05); keeper.mood = 'shock' }],
    [S0 + SNAP + 0.03, () => { for (let i = 0; i < 5; i++) tone('sine', 300 - i * 25, 190 - i * 18, 0.2 / (1 + i * 0.4), 0.01, 0.14, i * 0.15); setTimeout(() => sfx.gasp(), 350) }],
    [S0 + 1.5, () => { tone('sine', 260, 1300, 0.16, 0.05, 0.75); face.to('shock', 0.2); face.shake(0) }],
    [S0 + UP + 0.17, () => { hideBanner(); cinematic(true); face.to('neutral', 0.12); face.look(0, 0) }], // deadpan, straight at you
    [S0 + UP + 0.43, () => { tone('sine', 1200, 170, 0.16, 0.03, 0.4); face.to('shock', 0.05); face.look(0, 0) }],
    [S0 + LAND, () => { tone('sine', 110, 36, 1, 0.003, 0.35); noise(0.7, 260, 0.004, 0.22, 'lowpass'); noise(0.25, 2400, 0.01, 0.35); shake(1.1); face.to('dazed', 0.06); face.look(0, 0) }],
    [S0 + LAND + 0.21, () => { noise(0.3, 320, 0.004, 0.1, 'lowpass'); shake(0.3) }],
    [S0 + LAND + 0.4, () => { for (let i = 0; i < 5; i++) tone('sine', 1500 + (i * 370) % 900, 1500 + (i * 370) % 900, 0.035, 0.01, 0.16, i * 0.13) }],
    [S0 + LAND + 1.08, () => { face.look(0, -1); face.to('neutral', 0.3) }],
    [S0 + LAND + 1.2, () => { swell(0.4) }], [S0 + LAND + 1.4, () => { swell(0.75); face.to('shock', 0.2) }], [S0 + LAND + 1.6, () => { swell(1.05) }],
    [S0 + LAND + 1.88, () => { face.look(0, 0); face.to('scream', 0.12); face.shake(1); say(360, 640, 0.17, 0.28); say(640, 420, 0.17, 0.75, 0.24); say(645, 415, 0.1, 0.75, 0.26); banner(TXT.chute.cri, { cls: 'small white low' }); shake(0.35) }],
    [S0 + LAND + 2.75, () => { face.to('pain', 0.25); face.shake(0.5); say(420, 260, 0.1, 0.35, 0.1); say(440, 250, 0.1, 0.35, 0.5); hideBanner() }],
    [S0 + LAND + 3.7, () => { face.to('scream', 0.12, 0.8); face.look(-0.5, 0) }],
    ...[3.87, 4.09, 4.29].map((p) => [S0 + LAND + p, () => { tone('sine', 120, 50, 0.6, 0.003, 0.12); noise(0.25, 500, 0.004, 0.08); shake(0.16) }]),
    [S0 + LAND + 4.45, () => { face.to('effort', 0.15); face.look(0, -0.7); face.shake(0) }], ...[4.62, 4.82].map((p) => [S0 + LAND + p - 0.03, () => { noise(0.22, 1500, 0.05, 0.13) }]),
    [S0 + LAND + 4.9, () => { say(200, 250, 0.08, 0.25); face.to('effort', 0.1, 1); face.look(0, 0) }],
    [S0 + LAND + REST - 0.03, () => { tone('sine', 100, 40, 0.7, 0.003, 0.2); noise(0.3, 300, 0.004, 0.12, 'lowpass'); shake(0.25); face.to('whimper', 0.25); face.shake(0.4); sfx.trombone() }],
    [real(TRIP.keeper), () => { talk.play([['macwon', TXT.chute.pasMoi, { wait: 0.6, low: true }]]) }],
  ]
  const swell = (to) => { tr.big = { from: ankle.swollen, to, at: s }; tone('sine', 180 + to * 160, 420 + to * 260, 0.2, 0.02, 0.16); ankle.throb = 1 }
  function blowUp () { // each puff overshoots like a balloon
    if (!tr.big) return
    const u = s - tr.big.at, e = 1 - Math.exp(-u * 16) * Math.cos(u * 34); ankle.swollen = mix(tr.big.from, tr.big.to, e); if (u > 0.6) { ankle.swollen = tr.big.to; tr.big = null }
  }

  /* ======================================================================
     Cameras, in real time: every line is one shot, [time, position, what it looks at]
     ====================================================================== */
  const L = TRIP.land, R = (p) => L + 0.5 + (p - 0.525) / 1.1 // seconds after the landing -> real time
  const SHOTS = [
    [[0, 0, 2.35, 16.2, 0, 1.1, 2], [0.45, 0.5, 1.9, 15.2, -0.3, 1.0, 8], [0.85, 1.7, 1.15, 13.9, -0.35, 1.0, 11.5], [1.3, 2.0, 0.95, 13.2, -0.1, 1.0, 11.2]],
    // from the front: the foot, the ball, the face that knows
    [[1.32, -1.25, 0.75, 8.75, -0.02, 1.12, 11.0], [1.8, -1.3, 0.72, 8.9, 0, 1.12, 10.95], [2.4, -2.3, 0.8, 9.6, 0, 1.08, 10.75], [2.92, -2.55, 0.75, 10.3, 0.02, 1.0, 10.65]],
    // the ankle
    [[2.9, 0.68, 0.33, 11.07, 0.02, 0.15, 10.66], [3.5, 0.62, 0.3, 11.03, 0.02, 0.12, 10.66], [4.1, 0.56, 0.27, 11.0, 0.03, 0.11, 10.67], [4.3, 0.62, 0.3, 11.03, 0.02, 0.12, 10.66], [4.6, 0.64, 0.31, 11.04, 0.02, 0.12, 10.66]],
    // side-on: up he goes
    [[4.55, 0.05, 0.75, 14.1, 0.0, 0.85, 10.4], [5.0, 0.13, 0.75, 13.75, 0.1, 1.0, 10.3], [5.55, 0.24, 0.95, 13.3, 0.17, 1.08, 10.2], [5.95, 0.3, 0.8, 13.3, 0.2, 0.75, 10.1], [L, 0.3, 0.75, 13.35, 0.25, 0.45, 10], [R(0.5), 0.31, 0.68, 13.1, 0.28, 0.38, 10]],
    // stars
    [[R(0.45), 0.5, 1.35, 10.42, 0.76, 0.14, 9.98], [R(1.02), 0.54, 1.22, 10.38, 0.78, 0.14, 9.98]],
    // over the foot to the face
    [[R(1.02), -1.7, 0.45, 11.35, 0.02, 0.45, 10.0], [R(1.86), -1.5, 0.5, 11.25, 0.0, 0.52, 10.0]],
    // the scream
    [[R(1.86), 0.44, 1.2, 10.25, 0.72, 0.28, 9.94], [R(2.72), 0.46, 1.1, 10.2, 0.7, 0.3, 9.93]],
    // writhing, three-quarter from the front so that the clenched teeth show
    [[R(2.72), -0.62, 1.2, 11.85, 0.14, 0.36, 10], [R(3.72), -0.5, 1.2, 11.85, 0.18, 0.34, 10]],
    // the other side, where the hand comes down
    [[R(3.72), -0.6, 1.2, 8.0, 0.33, 0.26, 9.8], [R(4.38), -0.5, 1.1, 8.1, 0.35, 0.26, 9.8]],
    [[R(4.38), -0.5, 0.75, 11.75, 0.2, 0.44, 10], [R(5.2), -0.42, 0.78, 11.95, 0.2, 0.44, 10], [R(5.6), -0.42, 0.8, 11.95, 0.2, 0.4, 10]],
    // the whimper
    [[R(5.6), 0.16, 1.0, 10.42, 0.62, 0.32, 9.98], [99, 0.16, 1.0, 10.42, 0.62, 0.32, 9.98]],
    // the only witness, who has come forward to (0.6, 3.4): see shock in keeper.js
    [[TRIP.keeper, 0.78, 1.5, 5.5, 0.6, 1.5, 3.4], [99, 0.78, 1.5, 5.5, 0.6, 1.5, 3.4]],
  ].map((l) => ({ at: l[0][0], tr: track(l.map((e) => [e[0], e.slice(1)])) }))
  const cam = [0, 0, 0, 0, 0, 0]
  function film () {
    const T = trip.t; if (T >= TRIP.medics) return
    let i = 0; while (i < SHOTS.length - 1 && T >= SHOTS[i + 1].at) i++
    sample(SHOTS[i].tr, T, cam, 0)
    if (i === 0) { const k = sm(0, 0.35, T); camTo(v1.set(cam[0], cam[1], cam[2]), v2.set(cam[3], cam[4], cam[5]), mix(4, 14, k), false) } else camTo(v1.set(cam[0], cam[1], cam[2]), v2.set(cam[3], cam[4], cam[5]), 60, i !== shot)
    shot = i
  }

  /* ======================================================================
     Interface
     ====================================================================== */
  function reset () {
    on = slipping = false; s = fired = clock = 0; shot = -1; tr = {}
    ankle.set(0, 0); balloon.visible = screw.mesh.visible = false; tw.fill(0); balloon.material.emissiveIntensity = 0; J.lAnk.scale.set(1, 1, 1)
    snow.visible = stars.visible = false; ball.scale.set(1, 1, 1); face.reset()
  }
  function start (sh) {
    reset(); on = true; trip.t = 0; onStart()
    striker.kick(sh); lastBall.copy(ballS.pos); ballS.mode = 'trip'
    heartbeat(true, 480); sfx.whoosh(); cinematic(true); hideBanner()
  }
  function tick (rdt) {
    const was = s; trip.t += rdt; if (on) { s = at(pace, trip.t); return Math.max(0, s - was) }
    return rdt
  }
  function update (dt) {
    if (!on) return
    sample(twist, trip.t, tw, 0)
    clock += dt
    const t = slipTime()
    if (!slipping && t >= JOIN) { striker.update(Math.max(0, dt - (t - JOIN)), 'trip', ballS.pos, camera.position); const now = s; s = S0 + JOIN; slip(); s = now; striker.update(t - JOIN, 'trip', ballS.pos, camera.position) } else striker.update(dt, 'trip', ballS.pos, camera.position)
    while (fired < CUES.length && s >= CUES[fired][0]) CUES[fired++][1]()
    if (slipping) {
      // the boot on the end of a rubber ankle
      const st = tw[3], r = at(tr.roll, t) + tw[0] + 0.05 * st * Math.sin(trip.t * 95), sq = tw[2]
      J.lAnk.quaternion.multiply(q1.setFromAxisAngle(Z, -r)); q2.copy(J.lAnk.quaternion)
      const spin = tw[1] + 0.09 * st * Math.sin(trip.t * 80); if (spin) J.lAnk.quaternion.multiply(q1.setFromAxisAngle(Y, spin))
      J.lAnk.scale.set(1 + sq * 0.5, 1 - sq, 1 + sq * 0.4); screw.set(spin, q2)
      rollBall(t, dt); flurry(t - LAND); dizzy(t - LAND)
    }
    blowUp(); puff(); film()
  }
  function rollBall (t, dt) {
    sample(tr.ball, t, six, 0); const x = six[0], z = six[1], d = at(tr.dent, t)
    ballS.pos.set(x, BALL_R * (1 - Math.max(0, d) * 0.9) + at(tr.ballY, t), z)
    v1.set(z - lastBall.z, 0, -(x - lastBall.x)); const a = v1.length() / BALL_R; if (a > 1e-6) ball.quaternion.premultiply(q2.setFromAxisAngle(v1.normalize(), a))
    const sp = at(tr.spin, t) * dt; if (sp) ball.quaternion.premultiply(q2.setFromAxisAngle(v1.set(Math.cos(mix(PI, UPRIGHT, sm(0.22, 1, t))), 0, -Math.sin(mix(PI, UPRIGHT, sm(0.22, 1, t)))), sp))
    ball.scale.set(1 + d * 0.3, 1 - d, 1 + d * 0.3); lastBall.set(x, 0, z)
  }
  // straight to the end of the story: on his back, holding his shin, moaning
  function restPose () {
    reset(); on = true; s = S0 + JOIN; striker.reset(-0.4, 11.5); striker.kick({ power: 0.6, curve: 0, hf: 0.5, aim: V(1, 1, -5) }); slip()
    trip.t = TRIP.medics; s = at(pace, trip.t); fired = CUES.length; ankle.set(1.05, 1); face.to('whimper', 0.2); face.shake(0.4); keeper.mood = 'shock'; ballS.mode = 'trip'
    striker.update(slipTime() - JOIN, 'trip', ballS.pos, camera.position); update(0)
  }
  return { start, tick, update, updateRest: update, restPose, reset, ankle, debug: { pace: (T) => at(pace, T), get t () { return slipTime() }, get s () { return s }, SHOTS, LAND, REST, balloon, tr: () => tr } }
}
