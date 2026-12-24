/*
  glove.js — a keeper's glove with fingers that can be posed. The hands of the figures (body.js) are one fixed shape; for a
  gesture taunts.js hides one and puts one of these in its place. Same measures and colours as the keeper's own gloves.

    makeGlove(side, { curl, thumb, long, s })
      side   'l' | 'r'
      curl   [index, middle, ring, little], 0 = straight … 1 = in the fist
      thumb  'out' (relaxed) | 'tuck' (over a fist) | 'pinch' (against the tip of the index) | 'up'
      long   length of the middle finger, 1 = as it is
    The mesh is in the space of the wrist joint: fingers towards -y, thumb towards +z, palm towards -x for 'l', +x for 'r'.
*/
import * as THREE from './lib/three.module.js'
import { V, Builder, toyMaterial, col, clamp, smin, rodDist } from './toykit.js'

const THUMB = {
  out: [[0.001, 0.032, 0.010], [0.010, 0.045, 0.0385], [0.0135, 0.060, 0.0495], [0.0165, 0.076, 0.0535]],
  tuck: [[0.004, 0.030, 0.014], [0.021, 0.044, 0.034], [0.041, 0.058, 0.025], [0.045, 0.066, 0.004]],
  pinch: [[0.004, 0.032, 0.012], [0.022, 0.046, 0.037], [0.036, 0.064, 0.038], [0.041, 0.083, 0.032]],
  up: [[0.001, 0.034, 0.010], [0.004, 0.040, 0.036], [0.004, 0.038, 0.058], [0.002, 0.034, 0.080]],
}
let material
export function makeGlove (side, { curl = [0.1, 0.1, 0.1, 0.1], thumb = 'out', long = 1, s = 0.9, color = 0xffc21a, trim = 0xf4f1ea } = {}) {
  const B = new Builder(), sd = side === 'l' ? 1 : -1, g = 1.42 * s, hand = col(color), h = (x, y, z) => V(-sd * x * g, -y * g, z * g)
  const from = B.count
  B.loft([[0.002, 0.003, 0.004], [0.004, 0.0185, 0.022], [0.013, 0.0185, 0.0245], [0.024, 0.0185, 0.029], [0.038, 0.019, 0.0345], [0.056, 0.0185, 0.0375], [0.070, 0.0165, 0.0375], [0.080, 0.013, 0.034], [0.087, 0.003, 0.02]].map(([y, rx, rz]) => ({ p: h(0, y, 0), rx: rx * g, rz: rz * g, c: hand, m: 'rubber' })), { seg: 18 })
  const parts = [0.050, 0.058, 0.054, 0.043].map((l0, i) => {
    const l = l0 * (i === 1 ? long : 1), c = clamp(curl[i], 0, 1.1), z = 0.0283 - i * 0.0189, fan = 1 + 0.2 * (1 - c), r = (i === 3 ? 0.0084 : 0.0092) * 1.1
    let a = 0.03 + c * 1.45, x = 0, y = 0.068
    const p = [h(0, 0.054, z * 0.86), h(x, y, z)]
    for (const [len, turn] of [[0.44, 1.65], [0.36, 1.1], [0.28, 0]]) { x += Math.sin(a) * l * len; y += Math.cos(a) * l * len; p.push(h(x, y, z * fan)); a += 0.1 + c * turn }
    return { p, r: [r * 0.85, r, r, r * 0.95, r * 0.88] }
  })
  parts.push({ p: THUMB[thumb].map((q) => h(...q)), r: [0.0125, 0.0138, 0.0112, 0.0094].map((r) => r * 1.1) })
  const rods = []
  for (const F of parts) { const r = F.r.map((x) => x * g); B.rod(F.p, r, hand, 'rubber', null, { seg: 11 }); for (let i = 0; i < F.p.length - 1; i++) rods.push(rodDist(F.p[i], F.p[i + 1], r[i], r[i + 1])) }
  const palm = (x, y, z) => { const t = clamp((-0.043 * g - y) / (0.043 * g), -1, 1), hw = (0.0205 + 0.0065 * t) * g, qx = Math.max(Math.abs(x) - 0.003 * g, 0), qy = Math.max(Math.abs(y + 0.043 * g) - 0.024 * g, 0), qz = Math.max(Math.abs(z) - hw, 0); return Math.sqrt(qx * qx + qy * qy + qz * qz) - (0.0142 - 0.0032 * t) * g }
  B.melt([from, B.count], (x, y, z) => { let e = 1; for (const F of rods) e = Math.min(e, F(x, y, z)); return smin(palm(x, y, z), e, 0.009 * g) }, 0.0045 * g, 0.012 * g)
  // the cuff with its strap
  const y1 = 0.034 * s, ring = (k, y, ao, c, m) => ({ p: V(0, y1 - y * g, 0), rx: k * g * 0.96, rz: k * g * 1.03, c, m, ao })
  B.loft([[0.0255, -0.001, 0.6], [0.029, -0.002, 1], [0.031, 0.002, 1], [0.0305, 0.008, 0.95], [0.0292, 0.0095, 0.6]].map((q) => ring(...q, hand, 'rubber')).concat([[0.031, 0.0105, 0.9], [0.0322, 0.014, 1], [0.0322, 0.021, 1], [0.031, 0.0245, 0.9]].map((q) => ring(...q, col(trim), 'vinyl')), [[0.0285, 0.0255, 0.6], [0.0285, 0.031, 0.9], [0.0275, 0.038, 0.8], [0.02, 0.043, 0.6]].map((q) => ring(...q, hand, 'rubber'))), { seg: 18 })
  const mesh = new THREE.Mesh(B.geometry(), material || (material = toyMaterial())); mesh.castShadow = mesh.receiveShadow = true; mesh.visible = false
  return mesh
}
