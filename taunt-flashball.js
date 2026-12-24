/*
  taunt-flashball.js — he plays at firing a flashball, with empty hands, like a child in a playground.

  0.2 shoulders it · 0.6 "chk-chk" · 0.95 takes aim · 1.5 POC!: thrown back, a foam ball plops out · 2.4 blows on his finger · 3.0 "wasn't me"
*/
const SHOT = 1.5, BLOW = 2.42, SHRUG = 2.95, BALL = 0.068, G = 7

// body: [time, pelvis height, pelvis roll, spine x y z, chest x y z, head roll]
const BODY = [
  [0.00, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0.20, -0.06, 0, 0.12, 0.2, 0, 0.1, 0.16, 0, 0.08], // gathers it up from his hip
  [0.42, 0.012, -0.05, -0.08, -0.3, 0.03, -0.06, -0.32, 0.03, -0.12],
  [0.56, -0.015, -0.05, 0, -0.24, 0.02, 0, -0.26, 0.02, -0.08],
  [0.95, -0.02, -0.05, 0.01, -0.24, 0.02, 0.01, -0.26, 0.02, -0.08],
  [1.15, -0.05, -0.13, 0.08, -0.26, 0.09, 0.06, -0.28, 0.07, -0.3], // hip out, cheek on the stock
  [1.40, -0.055, -0.14, 0.1, -0.26, 0.1, 0.08, -0.28, 0.08, -0.33],
  [SHOT, -0.06, -0.14, 0.15, -0.26, 0.1, 0.12, -0.28, 0.08, -0.34],
  [SHOT + 0.09, -0.05, 0.03, -0.38, -0.36, -0.04, -0.35, -0.32, -0.04, 0.2],
  [SHOT + 0.24, -0.07, 0.03, -0.32, -0.33, -0.04, -0.29, -0.3, -0.04, 0.16],
  [SHOT + 0.46, -0.03, 0, 0.1, -0.12, 0, 0.07, -0.1, 0, -0.06],
  [SHOT + 0.62, -0.01, 0, 0.0, -0.06, 0, 0.0, -0.06, 0, 0],
  [BLOW - 0.12, 0, 0.05, -0.06, 0.05, -0.03, -0.06, 0.08, -0.03, 0.12], // breathes in
  [BLOW + 0.06, -0.015, 0.05, 0.06, 0.05, -0.03, 0.07, 0.08, -0.03, 0.14],
  [SHRUG - 0.16, -0.01, 0.05, 0.02, 0.04, -0.03, 0.02, 0.06, -0.03, 0.12],
  [SHRUG, -0.055, 0, 0.09, 0, 0, 0.07, 0, 0, 0],
  [SHRUG + 0.17, 0.012, 0.03, -0.07, 0, -0.02, -0.06, 0, -0.03, 0.3],
  [SHRUG + 0.32, -0.012, 0.03, -0.02, 0, -0.02, -0.03, 0, -0.03, 0.24],
  [SHRUG + 0.95, -0.012, 0.03, -0.02, 0, -0.02, -0.03, 0, -0.03, 0.26],
]
// arms: [time, hand from the shoulder x y z, elbow x y z]
const LEFT = [
  [0.00, 0.08, -0.45, 0.12, 0.4, -0.3, -1],
  [0.20, -0.14, -0.36, 0.26, 0.8, -0.4, -0.5],
  [0.42, 0.05, 0.12, 0.5, 0.7, -1, 0],
  [0.56, 0.04, 0.05, 0.48, 0.7, -1, 0],
  [0.62, 0.04, 0.05, 0.48, 0.7, -1, 0],
  [0.74, -0.03, 0.02, 0.3, 0.9, -1, 0], // chk
  [0.86, 0.05, 0.06, 0.5, 0.7, -1, 0], // chk
  [1.15, 0.04, 0.06, 0.49, 0.7, -1, 0],
  [SHOT, 0.04, 0.06, 0.49, 0.7, -1, 0],
  [SHOT + 0.1, 0.24, 0.27, 0.3, 0.9, -0.8, 0],
  [SHOT + 0.26, 0.24, 0.21, 0.32, 0.9, -0.8, 0],
  [SHOT + 0.55, 0.12, -0.42, 0.14, 0.8, -0.3, -0.7],
  [BLOW, 0.05, -0.4, 0.04, 1, 0, -0.6],
  [SHRUG - 0.1, 0.05, -0.4, 0.05, 1, 0, -0.6],
  [SHRUG, 0.06, -0.36, 0.2, 1, -0.4, -0.4],
  [SHRUG + 0.17, 0.22, -0.05, 0.28, 0.3, -1, -0.3],
  [SHRUG + 0.32, 0.2, -0.1, 0.29, 0.3, -1, -0.3],
  [SHRUG + 0.95, 0.2, -0.09, 0.29, 0.3, -1, -0.3],
]
const RIGHT = [
  [0.00, -0.08, -0.45, 0.12, -0.4, -0.3, -1],
  [0.20, -0.02, -0.4, 0.14, -0.8, 0, -0.8],
  [0.42, 0.05, 0.16, 0.22, -1, 0.1, -0.1],
  [0.56, 0.05, 0.11, 0.22, -1, 0, -0.1],
  [1.15, 0.05, 0.15, 0.21, -1, 0.15, -0.1],
  [SHOT, 0.05, 0.15, 0.21, -1, 0.15, -0.1],
  [SHOT + 0.1, -0.2, 0.2, 0.2, -1, -0.3, -0.2],
  [SHOT + 0.26, -0.2, 0.15, 0.22, -1, -0.4, -0.2],
  [SHOT + 0.5, -0.04, -0.12, 0.34, -0.8, -0.8, 0],
  [BLOW - 0.12, 0.06, 0.03, 0.31, -0.15, -1, 0.1],
  [BLOW + 0.04, 0.06, 0.08, 0.29, -0.15, -1, 0.1],
  [BLOW + 0.32, 0.06, 0.075, 0.29, -0.15, -1, 0.1],
  [SHRUG - 0.1, 0.06, 0.04, 0.32, -0.2, -1, 0.1],
  [SHRUG, -0.04, -0.3, 0.26, -1, -0.5, -0.3],
  [SHRUG + 0.17, -0.22, -0.05, 0.28, -0.3, -1, -0.3],
  [SHRUG + 0.32, -0.2, -0.1, 0.29, -0.3, -1, -0.3],
  [SHRUG + 0.95, -0.2, -0.09, 0.29, -0.3, -1, -0.3],
]

export function create ({ THREE, V, tk, R, group, glove, tone, noise, shake }) {
  const { clamp, mix, smooth, col } = tk, open = [0, 0.05, 0.05, 0]
  const hook = glove('r', { curl: [0.45, 1, 1, 1], thumb: 'tuck' }), pull = glove('r', { curl: [0.9, 1, 1, 1], thumb: 'tuck' }), finger = glove('r', { curl: [0, 1, 1, 1], thumb: 'up' }), openR = glove('r', { curl: open })
  const hold = glove('l', { curl: [0.5, 0.5, 0.52, 0.55] }), openL = glove('l', { curl: open })

  const mat = tk.toyMaterial(), shape = (r, c) => { const B = new tk.Builder(); B.blob(V(), r, r, r, col(c), 'felt', { seg: 24, rows: 16 }); return B.geometry() }
  const add = (g) => { const m = new THREE.Mesh(g, mat); m.castShadow = true; m.visible = false; group.add(m); return m }
  const ball = add(shape(BALL, 0xff3f8e)), white = shape(1, 0xf6f4ee)
  // smoke: [born, life, size, speed x y z]; the first ones from the muzzle, the last three off his finger
  const SMOKE = [[0, 0.45, 0.06, 0.1, 0.1, 0.1]]
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + 0.4; SMOKE.push([0, 0.42 + i % 3 * 0.07, 0.044 + i % 2 * 0.014, Math.cos(a) * 0.95 + 0.1, Math.sin(a) * 0.95 + 0.1, -Math.cos(a) * 0.3]) }
  for (let i = 0; i < 3; i++) SMOKE.push([BLOW + i * 0.07, 0.5, 0.034 + i * 0.006, 0.7 - i * 0.2, 0.25 + i * 0.25, 0.5])
  const puffs = SMOKE.map(() => add(white))

  const o = new Array(9), pos = V(), vel = V(), muzzle = V(), tip = V()
  const at = (keys, t) => {
    let i = 0; while (i < keys.length - 2 && keys[i + 1][0] <= t) i++
    const a = keys[i], b = keys[i + 1], k = smooth(a[0], b[0], t)
    for (let j = 1; j < a.length; j++) o[j - 1] = mix(a[j], b[j], k)
    return o
  }
  const arm = (c, side, keys, t) => { at(keys, t); c.arm(side, [o[0], o[1], o[2]], [o[3], o[4], o[5]]) }
  const clicks = [0.7, 0.84]
  let last = 0, shot = false, blown = false, click = 0, flat = 0
  function start () { last = 0; shot = blown = false; click = 0; flat = 0; ball.visible = false; for (const m of puffs) m.visible = false }

  return {
    dur: 3.85, shot: { from: [-1.0, 1.2, 2.7], at: [0.04, 0.9, 0] },
    face: [[0.1, 'smug', 0.2], [0.98, 'aim', 0.15], [SHOT, 'shock', 0.05], [SHOT + 0.5, 'smug', 0.2], [BLOW - 0.15, 'blow', 0.12], [SHRUG, 'fakeSad', 0.15]],
    start, stop: start,
    pose (p, t, c) {
      at(BODY, t)
      p[1] += o[0]; p[4] += o[1]; for (let i = 0; i < 6; i++) p[7 + i] += o[2 + i]
      p[15] += o[8]
      const s = t - SHOT
      if (s > 0 && s < 0.8) { const q = Math.sin(s * 34) * Math.exp(-s * 7); p[7] += q * 0.06; p[15] += q * 0.1 } // still ringing
      arm(c, 'l', LEFT, t); arm(c, 'r', RIGHT, t)
      const shrug = smooth(SHRUG - 0.04, SHRUG + 0.1, t)
      if (shrug) { c.palm('l', [0.25, 1, 0.35], shrug); c.palm('r', [-0.25, 1, 0.35], shrug) } else if (t < SHOT + 0.35) { const k = smooth(0.15, 0.35, t); c.palm('l', [-0.5, 0.9, 0], k); c.palm('r', [1, 0, 0], k) } else if (t > SHOT + 0.5) c.palm('r', [0.9, 0, -0.4])
    },
    frame (t, w, c) {
      const dt = clamp(t - last, 0, 0.05); last = t
      c.hand('r', t < 0.3 ? null : t < SHOT - 0.03 ? hook : t < SHOT + 0.36 ? pull : t < SHRUG + 0.03 ? finger : w > 0.4 ? openR : null)
      c.hand('l', t < 0.3 ? null : t < SHOT + 0.03 ? hold : t < SHOT + 0.36 ? openL : t < SHRUG + 0.03 ? null : w > 0.4 ? openL : null)
      while (click < 2 && t >= clicks[click]) { noise(0.16, click ? 1500 : 1000, 0.002, 0.045); tone('triangle', click ? 420 : 300, click ? 300 : 220, 0.1, 0.002, 0.04); click++ }
      if (!shot && t >= SHOT && w > 0.9) {
        shot = true; shake(0.2)
        R.j.lWr.getWorldPosition(muzzle); muzzle.y += 0.04; muzzle.z += 0.15
        pos.copy(muzzle); vel.set(-0.1, 1.15, -0.04)
        tone('sine', 260, 880, 0.45, 0.003, 0.07); tone('triangle', 190, 90, 0.3, 0.002, 0.09); noise(0.12, 900, 0.002, 0.05, 'lowpass')
      }
      if (!blown && t >= BLOW && w > 0.9) { blown = true; finger.updateWorldMatrix(true, false); finger.localToWorld(tip.set(0, -0.155, 0.036)); noise(0.16, 1500, 0.06, 0.28); tone('sine', 900, 620, 0.03, 0.05, 0.22) }
      if (shot) {
        vel.y -= G * dt; pos.addScaledVector(vel, dt); flat *= Math.exp(-dt * 16)
        if (pos.y < BALL && vel.y < 0) {
          const v = -vel.y; pos.y = BALL
          if (v > 0.5) { vel.y = v * 0.6; vel.x *= 0.8; vel.z *= 0.8; flat = Math.min(0.4, v * 0.12); tone('sine', 300, 170, Math.min(0.2, v * 0.05), 0.003, 0.07) } else { vel.y = 0; vel.x *= 1 - dt * 2; vel.z *= 1 - dt * 2 }
        }
        const pop = clamp((t - SHOT) / 0.06, 0.2, 1) * Math.min(1, w * 1.5); ball.visible = pop > 0.01
        ball.position.copy(pos); ball.position.y -= flat * BALL; ball.scale.set(pop * (1 + flat * 0.5), pop * (1 - flat), pop * (1 + flat * 0.5))
      }
      puffs.forEach((m, i) => {
        const [born, life, size, vx, vy, vz] = SMOKE[i], small = born > 0, a = (t - (small ? born : SHOT)) / life
        m.visible = a > 0 && a < 1 && (small ? blown : shot); if (!m.visible) return
        const e = (1 - Math.exp(-a * 5)) / 5 * life * 1.6, k = size * Math.min(1, 0.35 + a * 6) * (1 - a * a * a)
        m.position.copy(small ? tip : muzzle); m.position.x += vx * e; m.position.y += vy * e + a * a * 0.05; m.position.z += vz * e; m.scale.setScalar(Math.max(k, 0.001))
      })
    },
  }
}
