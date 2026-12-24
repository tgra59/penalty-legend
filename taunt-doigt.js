/*
  taunt-doigt.js — "je vous ai entendus": hand cupped to his ear, yes, yes … then his answer, cranked up out of the fist
  with a little handle, click by click, like a jack-in-the-box. The other hand gives a second one, for free.

    0.0 – 1.0   listens, leaning in; nods twice (0.62, 0.86)
    1.0 – 1.35  the listening hand closes in front of his shoulder, the other one takes the handle
    1.4 – 2.3   three turns, the finger climbs one step per half turn
    2.3 – 2.5   last yank: it springs out, too long; the handle flies off
    2.65        the second one, straight from the hip
    2.9 – 3.6   both, pumped twice
*/
export function create ({ THREE, V, tk, R, group, glove, tone, noise, shake }) {
  const { clamp, mix, smooth } = tk
  const CRANK = 1.42, TURN = 0.29, POP = CRANK + 3 * TURN + 0.04, TWO = POP + 0.36, SWITCH = 1.12

  // a hand whose middle finger grows out of the fist like an aerial: 0 = in the fist, 1 = all the way up, above 1 it stretches
  function finger (side) {
    const shape = (c, long) => glove(side, { curl: [1, c, 1, 1], thumb: 'tuck', long })
    const mesh = shape(1, 1), A = mesh.geometry.attributes, keys = [[1, 1], [0, 0.45], [0, 0.8], [0, 1.15], [0, 1.5], [0, 2]].map(([c, l]) => {
      const m = shape(c, l), g = m.geometry.attributes; m.removeFromParent(); m.geometry.dispose()
      return [g.position.array, g.normal.array, g.fin.array]
    })
    let was = -1
    mesh.frustumCulled = false
    return { mesh, set (u) {
      u = clamp(u, 0, 1.25); if (Math.abs(u - was) < 1e-4) return
      was = u; const f = Math.min(u * 4, 4.999), i = Math.floor(f), k = f - i
      ;[A.position, A.normal, A.fin].forEach((at, n) => { const a = keys[i][n], b = keys[i + 1][n]; for (let j = 0; j < a.length; j++) at.array[j] = a[j] + (b[j] - a[j]) * k; at.needsUpdate = true })
    } }
  }
  const up = { r: finger('r'), l: finger('l') }
  const cup = glove('r', { curl: [0.22, 0.2, 0.22, 0.28], thumb: 'out' }), grip = glove('l', { curl: [0.86, 0.86, 0.86, 0.86], thumb: 'tuck' })

  // the handle: a red knob on a steel arm, stuck in his forearm. x = along the arm, z = towards the viewer
  const crank = new THREE.Group(), bar = new THREE.Group(), steel = new THREE.MeshStandardMaterial({ color: 0xc9ced6, roughness: 0.3, metalness: 0.6 }), red = new THREE.MeshStandardMaterial({ color: 0xd8232a, roughness: 0.35 })
  const part = (parent, geo, mat, x, z, lie) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, 0, z); if (lie) m.rotation[lie] = Math.PI / 2; m.castShadow = true; parent.add(m); return m }
  part(crank, new THREE.CylinderGeometry(0.017, 0.017, 0.08, 14), steel, 0, 0, 'x'); part(crank, new THREE.SphereGeometry(0.026, 16, 12), red, 0, 0.036)
  const rod = part(bar, new THREE.CylinderGeometry(0.015, 0.015, 1, 12), steel, 0.5, 0, 'z'); bar.position.z = 0.03; crank.add(bar)
  const knob = part(crank, new THREE.CapsuleGeometry(0.024, 0.08, 6, 14), red, 0, 0.05, 'x'); group.add(crank)
  const hub = V(), held = V(), fly = V(), spin = { a: 0, len: 0.1 }

  // keys: [time, values, how it gets there]
  const io = (x) => x * x * (3 - 2 * x), out = (x) => 1 - (1 - x) ** 3, back = (x) => 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2
  const v = new Array(8)
  function at (keys, t) {
    let i = 0; while (i < keys.length - 1 && keys[i + 1][0] <= t) i++
    const a = keys[i], b = keys[Math.min(i + 1, keys.length - 1)], k = a === b ? 0 : (b[2] || io)(clamp((t - a[0]) / (b[0] - a[0]), 0, 1))
    for (let c = 0; c < a[1].length; c++) v[c] = mix(a[1][c], b[1][c], k)
    return v
  }
  const bump = (t, a, w) => Math.exp(-(((t - a) / w) ** 2)) // a soft knock at time a
  const ring = (t, a, f, d) => t < a ? 0 : Math.sin((t - a) * f) * Math.exp(-(t - a) * d) // trembling after a blow

  // his right hand and elbow
  const RIGHT = [
    [0, [-0.13, 0.185, -0.03, -1, -0.35, -0.1]],
    [1.0, [-0.13, 0.185, -0.03, -1, -0.35, -0.1]],
    [1.12, [-0.17, 0.10, 0.20, -1, -0.5, 0]],
    [1.32, [-0.10, 0.06, 0.27, -0.5, -1, 0], back],
    [POP - 0.12, [-0.10, 0.05, 0.27, -0.5, -1, 0]],
    [POP, [-0.10, -0.02, 0.27, -0.5, -1, 0]],
    [POP + 0.14, [-0.14, 0.10, 0.32, -0.5, -1, 0], back],
  ]
  const HUB = [-0.37, -0.135, 0.34], RAD = 0.085 // middle of the circle his left wrist makes
  const LEFT = [
    [0, [0.10, -0.40, 0.04, 1, -0.1, -0.35]],
    [1.0, [0.10, -0.40, 0.04, 1, -0.1, -0.35]],
    [1.36, [HUB[0], HUB[1] + RAD, HUB[2], 0.8, -0.8, 0.1]],
    [POP, [HUB[0], HUB[1] + RAD, HUB[2], 0.8, -0.8, 0.1]],
    [POP + 0.2, [0.10, -0.26, 0.26, 1, -0.6, 0]],
    [TWO - 0.1, [0.10, -0.30, 0.22, 1, -0.6, 0]],
    [TWO + 0.08, [0.14, 0.10, 0.32, 0.5, -1, 0], back],
  ]
  // trunk: spine pitch, yaw, roll, chest pitch, yaw, head roll, pelvis height
  const BODY = [
    [0, [0, 0, 0, 0, 0, 0, 0]],
    [0.4, [0.16, 0.16, -0.07, 0.10, 0.10, 0.24, -0.03], back],
    [1.0, [0.16, 0.16, -0.07, 0.10, 0.10, 0.24, -0.03]],
    [1.34, [0.06, -0.08, 0, 0.03, -0.12, -0.04, -0.015]],
    [POP - 0.08, [0.10, -0.08, 0, 0.06, -0.12, -0.1, -0.04]],
    [POP + 0.12, [-0.05, 0, 0, -0.08, 0, 0.06, 0.012], back],
    [TWO - 0.08, [0.03, -0.05, 0, 0, -0.04, 0.05, -0.02]],
    [TWO + 0.12, [-0.06, 0, 0, -0.10, 0, 0, 0.012], back],
  ]
  // how far the crank has gone, in turns: quick at first in every half turn, so that it ratchets
  const turns = (t) => { const h = clamp((t - CRANK) / TURN, 0, 3) * 2, i = Math.floor(h), f = h - i; return (i + mix(f, io(f), 0.6)) / 2 }
  // the finger: a step per half turn, then out like a spring
  function rise (t) {
    if (t < POP) { const h = turns(t) * 2, i = Math.floor(h); const n = Math.min(6, i + smooth(0.45, 0.95, h - i)); return n < 1 ? n * 0.27 : 0.27 + (n - 1) * 0.068 }
    return 1 + ring(t, POP, 34, 9) * 0.3 - 0.22 * Math.max(0, 1 - (t - POP) / 0.04)
  }

  let step = 0, hits = []
  const clack = (i) => { noise(0.22, 2400 + i * 160, 0.001, 0.03); tone('square', 210 + i * 45, 170 + i * 45, 0.05, 0.002, 0.05, 0, 1800) }
  const once = (t, i, a, f) => { if (t >= a && !hits[i]) { hits[i] = true; f() } }

  return {
    dur: 3.7, shot: { from: [0, 1.42, 2.3], at: [0, 1.28, 0] },
    face: [[0, 'smug', 0.2, 0.7], [1.1, 'sneer', 0.2, 1], [POP - 0.03, 'laugh', 0.1, 1]],
    start () { step = 0; hits = [] },
    pose (p, t, c) {
      const nod = bump(t, 0.62, 0.07) + bump(t, 0.86, 0.07), pump = bump(t, TWO + 0.42, 0.075) + bump(t, TWO + 0.68, 0.075)
      at(BODY, t)
      p[7] += v[0] + nod * 0.07; p[8] += v[1]; p[9] += v[2]; p[10] += v[3] + nod * 0.06; p[11] += v[4]; p[15] += v[5]; p[1] += v[6] - nod * 0.012 - pump * 0.012
      const work = t > CRANK && t < POP ? turns(t) * Math.PI * 2 : 0
      p[9] += Math.sin(work) * 0.03; p[15] += Math.sin(work) * 0.05

      at(RIGHT, t)
      const jolt = t < POP ? Math.max(0, Math.sin(work * 2)) * 0.008 : ring(t, POP + 0.1, 30, 7) * 0.012 + pump * 0.075
      c.arm('r', [v[0], v[1] + jolt + bump(t, 0.35, 0.1) * 0.02, v[2]], [v[3], v[4], v[5]])
      const f = smooth(1.02, 1.2, t); c.palm('r', [mix(0.5, 0, f), 0, mix(0.85, -1, f)])

      at(LEFT, t)
      const on = smooth(1.3, 1.38, t) * (1 - smooth(POP, POP + 0.06, t)), l2 = t > TWO ? ring(t, TWO + 0.06, 30, 8) * 0.012 + pump * 0.075 : 0
      c.arm('l', [v[0] + on * Math.sin(work) * RAD, v[1] + on * (Math.cos(work) - 1) * RAD + l2, v[2]], [v[3], v[4], v[5]])
      c.palm('l', [0, 0, -1], smooth(1.05, 1.3, t))
    },
    frame (t, w, c) {
      up.r.set(rise(t)); up.l.set(t < TWO ? 0 : 1 + ring(t, TWO, 34, 9) * 0.3)
      // the hands swell a little for the great moment
      up.r.mesh.scale.setScalar(1.08 + 0.2 * smooth(POP - 0.02, POP + 0.05, t) + ring(t, POP, 34, 9) * 0.12); up.l.mesh.scale.setScalar(1.28 + ring(t, TWO, 34, 9) * 0.12)
      c.hand('r', w < 0.5 ? null : t < SWITCH ? cup : up.r.mesh)
      c.hand('l', w < 0.5 || t < SWITCH ? null : t < TWO - 0.02 ? grip : up.l.mesh)
      const wr = R.j.lWr
      if (t < POP) {
        R.j.rWr.getWorldPosition(hub).lerp(R.j.rEl.getWorldPosition(fly), 0.5); hub.z += 0.07
        held.set(0, -0.085, 0).applyQuaternion(wr.quaternion).add(wr.position); R.j.lEl.localToWorld(held); held.sub(hub); spin.a = Math.atan2(held.y, held.x); spin.len = Math.hypot(held.x, held.y)
        crank.position.copy(hub); crank.rotation.set(0, 0, spin.a)
      } else { const s = t - POP; crank.position.set(hub.x - s * 0.9, hub.y + s * 2.4 - s * s * 5.5, hub.z + s * 0.5); crank.rotation.set(s * 9, 0, spin.a - s * 16) }
      rod.scale.y = spin.len; rod.position.x = spin.len / 2; knob.position.x = spin.len
      crank.visible = w > 0.5 && t > 1.24 && t < POP + 0.9; crank.scale.setScalar(Math.max(0.01, smooth(1.24, 1.36, t)))
      const n = Math.floor(turns(t) * 2 + 0.3); if (t < POP && n > step) { step = n; clack(n) }
      once(t, 0, POP, () => { tone('triangle', 240, 980, 0.3, 0.004, 0.16); tone('sine', 620, 210, 0.16, 0.01, 0.4, 0.12); noise(0.3, 1500, 0.002, 0.06); shake(0.12) })
      once(t, 1, TWO, () => { tone('triangle', 320, 1300, 0.28, 0.004, 0.13); noise(0.25, 1800, 0.002, 0.05); shake(0.08) })
    },
  }
}
