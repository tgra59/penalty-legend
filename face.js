/*
  face.js — expressions for the legend's head.  Copy together: face.js (and list it in sw.js FILES). No other file changes:
  it builds everything at load time from assets/head.bin + assets/head-face.jpg as they are, and reuses toyhead.js' shading.

  const face = createFace(legendHead)          legendHead = the group that holds the sculpted head (it may still be loading)
  face.to(name, seconds = 0.2, amount = 1)     glide to an expression from whatever the face is doing now
  face.look(x, y)                              where the eyes point, -1..1 (x = his left, y = up)
  face.shake(amount)                           0..1, trembling of lips, jaw and cheeks
  face.blink(on)                               occasional blinks while neutral (off by default)
  face.update(dt)                              once per frame
  face.reset()                                 back to neutral at once

  How it works: in neutral the original head mesh is shown, untouched. For anything else it is swapped for a double of the
  same surface, refined round the features and cut open along the lips and the eyelids. The photo rides on that skin, which
  is moved by a handful of soft "muscles" (POSES gives their strengths); eyeballs, brows, mouth, teeth, tongue and tears are
  toy parts in the same mesh, so an expression costs no extra draw call.
*/
import * as THREE from './lib/three.module.js'
import { clamp, smooth, mix } from './toykit.js'

export const EXPRESSIONS = ['neutral', 'effort', 'shock', 'pain', 'scream', 'whimper', 'dazed', 'weakSmile', 'joy']

/* ---------- poses: strength of every muscle ---------- */
// skin muscles, in the order of their delta fields; L = his left (x > 0), R = his right
const M = ['jaw', 'up', 'low', 'wide', 'round', 'cornL', 'cornR', 'pout', 'cheekL', 'cheekR', 'nose', 'inL', 'inR', 'outL', 'outR', 'pinch', 'openL', 'openR', 'shutL', 'shutR', 'lowL', 'lowR', 'arch']
// everything else
const X = ['bulge', 'iris', 'pupil', 'eyeX', 'eyeY', 'drift', 'swirl', 'wet', 'tear', 'flush', 'frown', 'lines', 'crow', 'tongue', 'brow', 'quiver']
const KEYS = [...M, ...X], ID = Object.fromEntries(KEYS.map((k, i) => [k, i])), NM = M.length
const both = (o) => { const r = {}; for (const k in o) if (KEYS.includes(k)) r[k] = o[k]; else { r[k + 'L'] = o[k]; r[k + 'R'] = o[k] } return r }
const POSES = {
  neutral: {},
  effort: { up: 0.45, low: 0.6, wide: 0.55, corn: -0.25, cheek: 0.45, nose: 0.6, in: -0.95, out: -0.15, pinch: 0.8, shut: 0.12, low_: 0, frown: 1, flush: 0.35, brow: 1, iris: 1, pupil: 0.9 },
  shock: { jaw: 0.42, round: 1, in: 1, out: 1.05, open: 1.1, low: 0, bulge: 0.55, iris: 0.78, pupil: 0.55, lines: 0.9, brow: 1, tongue: -0.4 },
  pain: { up: 1.05, low: 1.15, wide: 1, corn: 0.15, cheek: 1, nose: 1, in: -1.05, out: 0.15, pinch: 1, shut: 1, arch: 0.85, frown: 1, crow: 1, flush: 0.8, brow: 1, iris: 1, pupil: 0.8, quiver: 0.12 },
  scream: { jaw: 1.25, up: 0.9, wide: 0.35, corn: 0.1, cheek: 0.7, nose: 0.7, in: 0.75, out: 0.55, open: 1, bulge: 1, iris: 0.62, pupil: 0.42, lines: 0.7, flush: 0.9, brow: 1, tongue: 1, quiver: 0.25 },
  whimper: { jaw: 0.1, low: 0.15, wide: -0.1, corn: -0.95, pout: 1, cheek: 0.2, in: 1.15, out: -0.45, pinch: 0.45, open: 0.42, bulge: 0.2, iris: 1.12, pupil: 1.3, eyeY: 0.1, wet: 1, tear: 1, frown: 0.45, lines: 0.5, flush: 0.45, brow: 1, quiver: 0.5 },
  dazed: { jaw: 0.42, wide: -0.2, corn: -0.3, inL: 0.5, inR: 0.1, outL: 0.15, outR: 0.5, openL: 0.24, openR: 0.36, shutL: 0.6, shutR: 0.5, lowL: -0.4, lowR: -0.4, bulge: 0.35, iris: 0.95, pupil: 0.8, drift: 0.55, swirl: 1, brow: 1, tongue: 0.45 },
  weakSmile: { jaw: 0.06, up: 0.4, low: 0.3, wide: 0.7, cornL: 1.15, cornR: 0.3, cheekL: 0.75, cheekR: 0.3, in: 0.85, out: -0.25, open: 0.36, shut: 0.36, bulge: 0.1, iris: 1, pupil: 1, wet: 0.5, frown: 0.2, lines: 0.35, crow: 0.25, flush: 0.25, brow: 1 },
  joy: { jaw: 0.7, up: 0.85, low: 0.35, wide: 0.95, corn: 1.15, cheek: 1, in: 0.95, out: 0.8, open: 0.32, shut: 0.16, bulge: 0.12, iris: 1.1, pupil: 1.35, wet: 0.6, crow: 1, lines: 0.3, flush: 0.4, brow: 1, tongue: 0.5 },
}
const VEC = {}
for (const k in POSES) { const v = VEC[k] = new Float32Array(KEYS.length); v[ID.iris] = v[ID.pupil] = 1; const { low, ...rest } = POSES[k], o = both(rest); if (low !== undefined) o.low = low; for (const q in o) if (q in ID) v[ID[q]] = o[q] }

/* ---------- where things are on the sculpt (measured on the photo, in head units; y = up, z = to the front) ---------- */
const PX = (x) => (x - 695) * 0.000624, PY = (y) => 0.325 - (y - 628) * 0.000583
const curve = (pts) => { const p = pts.map(([x, y]) => [PX(x), PY(y)]).sort((a, b) => a[0] - b[0]); return (x) => { let i = 1; while (i < p.length - 1 && x > p[i][0]) i++; const a = p[i - 1], b = p[i], t = clamp((x - a[0]) / (b[0] - a[0]), 0, 1); return a[1] + (b[1] - a[1]) * t } }
const lipY = curve([[592, 924], [616, 918], [640, 913], [664, 909], [700, 909], [736, 908], [760, 910], [784, 914], [808, 921]]), MX = PX(700), MW = 0.0665
const EYES = [
  { x0: PX(757), x1: PX(873), ix: PX(817), iy: PY(629), up: curve([[757, 637], [777, 628], [793, 622], [813, 619], [837, 624], [857, 632], [873, 640]]), lo: curve([[757, 637], [777, 639], [813, 642], [843, 641.5], [873, 640]]) },
  { x0: PX(517), x1: PX(631), ix: PX(570), iy: PY(627), up: curve([[517, 634], [533, 623], [550, 616], [570, 612], [593, 616], [610, 626], [631, 636]]), lo: curve([[517, 634], [533, 638], [563, 640], [593, 639], [613, 638], [631, 636]]) },
]
EYES.forEach((e) => { e.cx = (e.x0 + e.x1) / 2; e.hw = (e.x1 - e.x0) / 2; e.cy = 0.3245 })
const EA = 0.0475, EB = 0.043, EC = 0.030

const inMouth = (x) => { const t = (x - MX) / MW; return 1 - t * t }
const eyeAt = (x) => x > 0 ? 0 : 1
const eyeIn = (e, x, y) => x <= e.x0 || x >= e.x1 ? -1 : Math.min(e.up(x) - y, y - e.lo(x))

/* ---------- the double of the head ---------- */
function * build (src) {
  const g = src.geometry, A = g.attributes, n0 = A.position.count, I0 = g.index.array
  // one long record per vertex, so that new points on an edge are simple blends: position, normal, uv, colour, beard, finish
  const S = 17, D = [], read = (a, k, i) => a.getComponent(i, k)
  for (let i = 0; i < n0; i++) {
    let l = Math.hypot(A.normal.getX(i), A.normal.getY(i), A.normal.getZ(i)) || 1
    for (let k = 0; k < 3; k++) D.push(A.position.array[i * 3 + k])
    for (let k = 0; k < 3; k++) D.push(read(A.normal, k, i) / l)
    D.push(A.uv.array[i * 2], A.uv.array[i * 2 + 1]); for (let k = 0; k < 4; k++) D.push(read(A.aCol, k, i))
    D.push(read(A.beard, 0, i)); for (let k = 0; k < 4; k++) D.push(read(A.fin, k, i))
  }
  let n = n0, tris = Array.from(I0)
  const cut = (i, j, t) => { for (let k = 0; k < S; k++) D.push(D[i * S + k] * (1 - t) + D[j * S + k] * t); return n++ }
  // splits the edges chosen by `where(i, j)` (returns 0..1 or -1) and re-joins the triangles without cracks
  const split = (where) => {
    const seen = new Map(), out = [], at = (i, j) => { const lo = Math.min(i, j), hi = Math.max(i, j), key = lo * 65536 + hi; let v = seen.get(key); if (v === undefined) { const t = where(lo, hi); v = t > 0 ? cut(lo, hi, t) : -1; seen.set(key, v) } return v }
    for (let q = 0; q < tris.length; q += 3) {
      let a = tris[q], b = tris[q + 1], c = tris[q + 2]
      if (D[a * S + 2] < 0.04 && D[b * S + 2] < 0.04 && D[c * S + 2] < 0.04) { out.push(a, b, c); continue }
      let ab = at(a, b), bc = at(b, c), ca = at(c, a); const k = (ab >= 0) + (bc >= 0) + (ca >= 0)
      if (k === 0) out.push(a, b, c)
      else if (k === 3) out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca)
      else {
        const turn = () => { const p = a, q2 = ab; a = b; b = c; c = p; ab = bc; bc = ca; ca = q2 }
        if (k === 1) { while (ab < 0) turn(); out.push(a, ab, c, ab, b, c) } else { while (ab >= 0) turn(); out.push(c, ca, bc); const d1 = Math.hypot(D[a * S] - D[bc * S], D[a * S + 1] - D[bc * S + 1]), d2 = Math.hypot(D[b * S] - D[ca * S], D[b * S + 1] - D[ca * S + 1]); if (d1 < d2) out.push(a, b, bc, a, bc, ca); else out.push(a, b, ca, b, bc, ca) }
      }
    }
    tris = out
  }
  yield
  const x = (i) => D[i * S], y = (i) => D[i * S + 1], z = (i) => D[i * S + 2]
  // finer mesh where the skin will bend most
  const need = (px, py) => {
    const ax = Math.abs(px), ey = Math.hypot((ax - 0.077) / 0.052, (py - 0.328) / 0.034), mo = Math.hypot((px - MX) / 0.088, (py - 0.158) / 0.034)
    return ey < 1 ? 0.0062 : mo < 1 ? 0.0074 : ax < 0.14 && py > 0.05 && py < 0.42 ? 0.021 : 1
  }
  for (let r = 0; r < 3; r++, yield) split((i, j) => z(i) + z(j) > 0.16 && Math.hypot(x(i) - x(j), y(i) - y(j), z(i) - z(j)) > need((x(i) + x(j)) / 2, (y(i) + y(j)) / 2) * 1.25 ? 0.5 : -1)
  // the cuts; points that already lie on a line are kept, so no slivers appear
  const slice = (f, ok) => {
    const val = new Map(), v = (i) => { let q = val.get(i); if (q === undefined) { q = ok(x(i), y(i), z(i)) ? f(x(i), y(i)) : 9; if (Math.abs(q) < 0.0009) q = 0; val.set(i, q) } return q }
    const on = new Set()
    split((i, j) => {
      const a = v(i), b = v(j); if (a === 0) on.add(i); if (b === 0) on.add(j)
      if (a === 9 || b === 9 || a * b >= 0) return -1
      let lo = 0, hi = 1; for (let k = 0; k < 12; k++) { const m = (lo + hi) / 2; if (f(mix(x(i), x(j), m), mix(y(i), y(j), m)) * a > 0) lo = m; else hi = m }
      on.add(-1); return clamp((lo + hi) / 2, 0.02, 0.98)
    })
    return on
  }
  yield
  const front = (px, py, pz) => pz > 0.08
  let before = n; const lipOn = slice((px, py) => py - lipY(px), (px, py, pz) => front(px, py, pz) && Math.abs(px - MX) < MW + 0.012 && Math.abs(py - 0.158) < 0.04)
  const lip = new Set([...lipOn].filter((i) => i >= 0)); for (let i = before; i < n; i++) lip.add(i)
  const lids = EYES.map((e) => {
    before = n; const on = slice((px, py) => eyeIn(e, px, py), (px, py, pz) => front(px, py, pz) && Math.abs(px - e.cx) < e.hw + 0.012 && Math.abs(py - e.cy) < 0.03)
    const s = new Set([...on].filter((i) => i >= 0)); for (let i = before; i < n; i++) s.add(i); return s
  })
  yield
  // side of every lip point: the lower lip gets its own copies
  const side = new Map(), twin = new Map(), mid = (q, f) => (f(tris[q]) + f(tris[q + 1]) + f(tris[q + 2])) / 3
  for (const i of lip) if (inMouth(x(i)) > 0.004) { twin.set(i, cut(i, i, 0)); side.set(i, 1); side.set(n - 1, -1) } else side.set(i, 0)
  const kept = []
  for (let q = 0; q < tris.length; q += 3) {
    const mx = mid(q, x), my = mid(q, y), mz = mid(q, z)
    if (mz > 0.08) { const e = EYES[eyeAt(mx)], L = lids[eyeAt(mx)]; if (eyeIn(e, mx, my) > 0 && [0, 1, 2].every((k) => L.has(tris[q + k]) || eyeIn(e, x(tris[q + k]), y(tris[q + k])) > 0)) continue }
    const low = mz > 0.08 && Math.abs(my - 0.158) < 0.05 && my < lipY(mx)
    for (let k = 0; k < 3; k++) { const i = tris[q + k]; kept.push(low && twin.has(i) ? twin.get(i) : i) }
  }
  tris = kept
  yield
  // open borders, as loops
  const open = new Map(), dir = new Set(); for (let q = 0; q < tris.length; q += 3) for (let k = 0; k < 3; k++) dir.add(tris[q + k] * 65536 + tris[q + (k + 1) % 3])
  for (const d of dir) { const a = Math.floor(d / 65536), b = d % 65536; if (!dir.has(b * 65536 + a) && z(a) > 0.08) open.set(b, a) }
  const loops = []; while (open.size) { const s = open.keys().next().value, L = [s]; let i = open.get(s); open.delete(s); while (i !== undefined && i !== s && L.length < 400) { L.push(i); const j = open.get(i); open.delete(i); i = j } loops.push(L) }
  const big = (f) => loops.filter((L) => { let cx = 0, cy = 0; for (const i of L) { cx += x(i) / L.length; cy += y(i) / L.length } return f(cx, cy) }).sort((a, b) => b.length - a.length)[0]
  const mouthLoop = big((cx, cy) => cy < 0.22), eyeLoops = [big((cx, cy) => cy > 0.25 && cx > 0), big((cx, cy) => cy > 0.25 && cx < 0)]

  yield
  // height of the skin and its other values under any point of the face
  const cells = new Map(), CS = 0.02
  for (let q = 0; q < I0.length; q += 3) {
    const a = I0[q], b = I0[q + 1], c = I0[q + 2]; if (z(a) + z(b) + z(c) < 0.2) continue
    const area = (x(b) - x(a)) * (y(c) - y(a)) - (x(c) - x(a)) * (y(b) - y(a)); if (area <= 1e-9) continue
    for (let i = Math.floor(Math.min(x(a), x(b), x(c)) / CS); i <= Math.floor(Math.max(x(a), x(b), x(c)) / CS); i++) for (let j = Math.floor(Math.min(y(a), y(b), y(c)) / CS); j <= Math.floor(Math.max(y(a), y(b), y(c)) / CS); j++) { const k = i * 1000 + j; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(a, b, c, area) }
  }
  const probe = (px, py, out) => {
    const L = cells.get(Math.floor(px / CS) * 1000 + Math.floor(py / CS)); let best = -1
    if (L) for (let q = 0; q < L.length; q += 4) {
      const a = L[q], b = L[q + 1], c = L[q + 2], w = L[q + 3], u = ((x(b) - px) * (y(c) - py) - (x(c) - px) * (y(b) - py)) / w, v = ((x(c) - px) * (y(a) - py) - (x(a) - px) * (y(c) - py)) / w, t = 1 - u - v
      if (u < -1e-3 || v < -1e-3 || t < -1e-3) continue
      const h = u * z(a) + v * z(b) + t * z(c); if (h > best) { best = h; if (out) for (let k = 0; k < S; k++) out[k] = D[a * S + k] * u + D[b * S + k] * v + D[c * S + k] * t }
    }
    return best
  }
  return { D, S, n, tris, side, lids, mouthLoop, eyeLoops, probe }
}

/* ---------- muscles: how far one unit of each moves a point of the skin ---------- */
function muscles (px, py, pz, side, lid, probe) {
  const ax = Math.abs(px), s = px > 0 ? 1 : -1, d = M.map(() => null), face = smooth(0.02, 0.10, pz), bump = (cx, cy, sx, sy) => Math.exp(-(((px - cx) / sx) ** 2) - (((py - cy) / sy) ** 2))
  const set = (k, a, b, c) => { if (Math.abs(a) + Math.abs(b) + Math.abs(c) > 2e-5) d[ID[k]] = [a, b, c] }
  // slides along the skin instead of cutting through it
  const slide = (k, a, b, c = 0) => { if (Math.abs(a) + Math.abs(b) < 2e-5 && Math.abs(c) < 2e-5) return; let h = 0; if (pz > 0.08) { const z0 = probe(px, py), z1 = probe(px + a, py + b); if (z0 > 0 && z1 > 0) h = clamp(z1 - z0, -0.03, 0.03) } set(k, a, b, c + h * face) }
  const t = (px - MX) / MW, E = Math.sqrt(Math.max(0, 1 - t * t)), P4 = Math.max(0, 1 - t ** 4), ly = lipY(px), dy = py - ly, below = side ? side < 0 : dy < 0
  // jaw: lower lip, chin and beard in one piece; the cheeks stretch between it and the cheekbones
  {
    const r0 = clamp(Math.abs(dy) / (below ? 0.055 : 0.085), 0, 1), r = r0 * 0.6 + smooth(0, 1, r0) * 0.4, w = (below ? mix(0.5 + 0.5 * E, 1, r) : (0.5 - 0.5 * E) * (1 - r)) * smooth(-0.075, 0.13, pz)
    set('jaw', 0, -0.1 * w, -0.026 * w)
  }
  const fu = 1 - smooth(0, 0.042, dy), fl = 1 - smooth(0, 0.05, -dy)
  if (!below) { set('up', 0, 0.0175 * P4 * fu, 0.002 * P4 * fu) } else set('low', 0, -0.0175 * P4 * fl, 0.001 * P4 * fl)
  {
    const out = Math.abs(t) < 1 ? t : Math.sign(t) * Math.max(0, 1 - smooth(0, 1, (Math.abs(t) - 1) * MW / 0.085)), v = Math.exp(-((dy / 0.052) ** 2)) * face
    slide('wide', 0.021 * out * v, 0, -0.004 * Math.abs(out) * v); slide('round', -0.031 * out * v, 0, 0.016 * Math.exp(-((t / 0.8) ** 2)) * Math.exp(-((dy / 0.03) ** 2)))
    const c = Math.exp(-(((ax - MW) / 0.036) ** 2) - ((dy - 0.004) / 0.040) ** 2) * face; if (px > 0) slide('cornL', 0.006 * c, 0.021 * c); else slide('cornR', -0.006 * c, 0.021 * c)
    const q = Math.exp(-((t / 0.72) ** 2)) * Math.exp(-(((dy + 0.012) / 0.026) ** 2)); if (below) set('pout', 0, 0.011 * q, 0.013 * q); else set('pout', 0, 0.006 * Math.exp(-((t / 0.72) ** 2)) * fu, 0.002 * q)
  }
  { const c = bump(s * 0.098, 0.236, 0.046, 0.036) * face; set(s > 0 ? 'cheekL' : 'cheekR', s * 0.003 * c, 0.013 * c, 0.013 * c); const w = bump(s * 0.03, 0.245, 0.03, 0.03) * face; set('nose', 0, 0.007 * w, 0.001 * w) }
  // brows: inner and outer end, and the pinch between them
  {
    const vy = py > 0.366 ? Math.exp(-(((py - 0.366) / 0.055) ** 2)) : Math.exp(-(((py - 0.366) / 0.021) ** 2)), i = Math.exp(-(((ax - 0.034) / 0.040) ** 2)) * vy * face, o = Math.exp(-(((ax - 0.108) / 0.042) ** 2)) * vy * face
    // near the middle both sides share the movement, so the bridge of the nose does not tear
    const l = smooth(-0.022, 0.022, px); slide('inL', 0, 0.023 * i * l); slide('inR', 0, 0.023 * i * (1 - l)); slide(px > 0 ? 'outL' : 'outR', 0, 0.021 * o)
    const p = Math.exp(-(((ax - 0.042) / 0.030) ** 2)) * vy * face; set('pinch', -s * 0.010 * p * smooth(0, 0.02, ax), 0, 0.007 * Math.exp(-((ax / 0.055) ** 2)) * vy)
  }
  // eyelids
  {
    const k = eyeAt(px), e = EYES[k], L = k ? 'R' : 'L', u = (px - e.cx) / e.hw, B = Math.max(0, 1 - Math.abs(u) ** 2.3)
    if (Math.abs(u) < 1.0 && pz > 0.08) {
      const U = e.up(px), W = e.lo(px), top = lid ? Math.abs(py - U) < Math.abs(py - W) : py > (U + W) / 2, f = top ? 1 - smooth(0, 0.034, py - U) : 1 - smooth(0, 0.036, W - py)
      const seam = e.cy - 0.0085 + 0.002 * B
      if (top) { set('open' + L, 0, (e.cy + 0.0295 * B - U) * f * smooth(0, 0.12, B), 0); set('shut' + L, 0, (seam + 0.0012 * B - U) * f * smooth(0, 0.12, B), 0) } else { set('open' + L, 0, (e.cy - 0.0255 * B - W) * f * smooth(0, 0.12, B), 0); set('shut' + L, 0, (seam - 0.0012 * B - W) * f * smooth(0, 0.12, B), 0); set('low' + L, 0, 0.007 * B * f, 0) }
      set('arch', 0, 0.013 * B * f, 0)
    }
  }
  return d
}

/* ---------- the acting mesh ---------- */
// a generator: it pauses now and then, so that the work can be spread over many frames
function * makeActor (src) {
  const { D, S, n, tris, side, lids, mouthLoop, eyeLoops, probe } = yield * build(src)
  yield
  const onLid = new Map(); lids.forEach((s, k) => s.forEach((i) => onLid.set(i, k)))
  const pos = [], nor = [], uv = [], aCol = [], beard = [], fin = [], kind = [], idx = tris.slice()
  for (let i = 0; i < n; i++) { const o = i * S; pos.push(D[o], D[o + 1], D[o + 2]); nor.push(D[o + 3], D[o + 4], D[o + 5]); uv.push(D[o + 6], D[o + 7]); aCol.push(D[o + 8], D[o + 9], D[o + 10], D[o + 11]); beard.push(D[o + 12]); fin.push(D[o + 13], D[o + 14], D[o + 15], D[o + 16]); kind.push(0, 0, 0, 0) }
  const col = (h) => { const c = new THREE.Color(h); return [Math.sqrt(c.r), Math.sqrt(c.g), Math.sqrt(c.b)] }
  const add = (p, c, rough = 0.4, soft = 0.3, ao = 1, k = [0, 0, 0, 0], t = [0, 0]) => { pos.push(...p); nor.push(0, 0, 1); uv.push(...t); aCol.push(...c, 0); beard.push(0); fin.push(ao, rough, soft, 0); kind.push(...k); return pos.length / 3 - 1 }
  const sheet = (at, nu, nv, wrap, flip) => { for (let i = 0; i < nv - 1; i++) for (let j = 0; j < (wrap ? nu : nu - 1); j++) { const a = at + i * nu + j, b = at + i * nu + (j + 1) % nu, c = a + nu, d = b + nu; if (flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c) } }
  const rec = new Float32Array(S)

  // eyeballs: a bulging dome, coloured in the shader; it starts out showing the photo
  const eyes = EYES.map((e, k) => {
    const sl = (probe(e.cx + 0.03, e.cy) - probe(e.cx - 0.03, e.cy)) / 0.06, o = { e, at: pos.length / 3, q: [], shut: k ? 'shutR' : 'shutL', slope: sl * 0.85, z0: probe(e.cx, e.cy) + 0.004 }, NU = 20, NV = 8
    for (let i = 0; i < NV; i++) for (let j = 0; j < NU; j++) {
      const r = Math.sin(i / (NV - 1) * 1.5) * 0.995, a = j / NU * 2 * Math.PI, u = r * Math.cos(a) * EA, v = r * Math.sin(a) * EB; probe(e.cx + u, e.cy + v, rec)
      o.q.push([u, v, rec[2] - 0.0015]); add([e.cx + u, e.cy + v, rec[2]], col(0xf0e9df), 0.09, 0.15, 1, [k + 1, u, v, 0], [rec[6], rec[7]])
    }
    sheet(o.at, NU, NV, true, true); return o
  })
  const dome = (o, px, py, b) => { const u = (px - o.e.cx) / EA, v = (py - o.e.cy) / EB, r = Math.min(1, u * u + v * v); return o.z0 + b * 0.011 + o.slope * (px - o.e.cx) + EC * (1 + b * 0.25) * (Math.sqrt(1 - r * 0.96) - 1) }
  // lid rims: from the edge of the skin back to the eyeball, dark like lashes on top
  const rims = eyeLoops.map((L, k) => {
    const o = { L, k, at: pos.length / 3 }; for (let r = 0; r < 3; r++) for (const i of L) { const top = pos[i * 3 + 1] > (EYES[k].up(pos[i * 3]) + EYES[k].lo(pos[i * 3])) / 2; add([0, 0, 0], col(top ? 0x4a2a1b : r ? 0x8a4a3c : 0xc07a68), 0.4, 0.5) }
    sheet(o.at, L.length, 3, true, false); return o
  })
  // the mouth: a dark bag sewn to the lips
  const bag = { L: mouthLoop, at: pos.length / 3, rows: 7 }
  { const c = [0xb4625a, 0xa04c46, 0x8c3030, 0x782224, 0x5e1619, 0x480e12, 0x3a0a0e], a = [0.8, 0.6, 0.45, 0.38, 0.32, 0.28, 0.26]; for (let r = 0; r < bag.rows; r++) for (let j = 0; j < mouthLoop.length; j++) add([0, 0, 0], col(c[r]), r < 2 ? 0.45 : 0.95, 0.5, a[r]); sheet(bag.at, mouthLoop.length, bag.rows, true, false) }
  yield
  // teeth: two rows, one soft block per tooth
  const zLip = (px) => probe(px, lipY(clamp(px, MX - 0.06, MX + 0.06)))
  const zl = [0, 0.02, 0.04, 0.06].map((d) => (zLip(MX - d) + zLip(MX + d)) / 2), arc = (d) => { const f = Math.min(d / 0.02, 2.999), i = Math.floor(f); return mix(zl[i], zl[i + 1], f - i) - Math.max(0, d - 0.06) * 0.9 }
  const teeth = [1, -1].map((up) => {
    const o = { up, at: pos.length / 3, q: [] }, NT = 8, SEG = 4, NU = NT * SEG + 1, NV = 6, hw = up > 0 ? 0.071 : 0.064
    for (let i = 0; i < NV; i++) for (let j = 0; j < NU; j++) {
      const f = j / SEG, m = f - Math.floor(f), gap = Math.min(m, 1 - m) * 2, r = Math.sqrt(Math.min(1, gap * 2.4)), px = (j / (NU - 1) * 2 - 1) * hw, v = i / (NV - 1), h = (up > 0 ? 0.031 : 0.0225) * (1 - 0.12 * Math.abs(px / hw)) * (0.9 + 0.1 * r)
      const edge = Math.sin(Math.min(1, (1 - v) * 3.2) * Math.PI / 2), zz = arc(Math.abs(px)) - 0.0165 - 0.0032 * (1 - r) - 0.007 * (1 - edge) + (up > 0 ? 0 : -0.005)
      o.q.push([MX + px, (up > 0 ? 0.1845 : 0.1325) - up * h * v, zz]); add([0, 0, 0], col(v < 0.12 ? 0xd98078 : 0xf7efe0), 0.16, 0.45, mix(0.45, 1, r) * (0.75 + 0.25 * v))
    }
    sheet(o.at, NU, NV, false, up > 0); return o
  })
  const ball = (o, NU, NV, c, rough, flip) => { o.at = pos.length / 3; o.nu = NU; o.nv = NV; o.q = []; for (let i = 0; i < NV; i++) for (let j = 0; j < NU; j++) { const a = i / (NV - 1) * Math.PI, b = j / NU * 2 * Math.PI; o.q.push([Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)]); add([0, 0, 0], col(c), rough, 0.7, o.ao || 1) } sheet(o.at, NU, NV, true, flip); return o }
  const tongue = ball({ ao: 0.9 }, 14, 9, 0xd8646a, 0.28, false), uvula = ball({ ao: 0.75 }, 8, 6, 0xc4545a, 0.3, false)
  const tears = EYES.map(() => ball({}, 10, 8, 0xcfe6f2, 0.05, false))
  yield
  // brows: chunky locks that swell out of the painted ones
  const brows = [0, 1].map((k) => {
    const s = k ? -1 : 1, o = { at: pos.length / 3, q: [], nu: 8, nv: 13 }
    for (let i = 0; i < o.nv; i++) { const t = i / (o.nv - 1), bx = s * mix(0.030, 0.126, t), by = 0.3595 + 0.0115 * Math.sin(Math.min(1, t * 1.25) * Math.PI / 2) - 0.017 * Math.max(0, t - 0.6) ** 1.3 * 2, z0 = probe(bx, by); o.q.push({ t, p: [bx, by, z0], w: 0.0118 * Math.sqrt(Math.max(0.02, 1 - Math.abs(2 * t - 0.86) ** 3 * 0.62)) * (1 - 0.35 * t), m: muscles(bx, by, z0, 0, false, probe) }); const wd = o.q[i].w; for (let j = 0; j < o.nu; j++) { probe(bx, by + Math.cos((j + 0.5) / o.nu * 2 * Math.PI) * wd, rec); add([0, 0, 0], col((i + j) % 3 ? 0x935d33 : 0x74441f), 0.6, 0.3, 0.95, [-1, 0, 0, 0], [rec[6], rec[7]]) } }
    sheet(o.at, o.nu, o.nv, true, false); return o
  })
  const tearSeat = EYES.map((e, k) => { const px = e.cx + (k ? -1 : 1) * 0.016, py = e.lo(px) - 0.006, pz = probe(px, py); return { p: [px, py, pz], m: muscles(px, py, pz, 0, false, probe) } })

  yield
  /* geometry */
  const N = pos.length / 3, g = new THREE.BufferGeometry(), P = new Float32Array(pos), P0 = P.slice(), Nn = new Float32Array(nor), N0 = Nn.slice(), F = Float32Array
  const at = (name, a, k, dyn) => { const b = new THREE.BufferAttribute(a, k); if (dyn) b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, b); return b }
  const aP = at('position', P, 3, true), aN = at('normal', Nn, 3, true); at('uv', new F(uv), 2); at('aCol', new F(aCol), 4); at('fin', new F(fin), 4); at('kind', new F(kind), 4); at('aRest', P0, 3)
  { const b = new F(N * 4); for (let i = 0; i < N; i++) b.fill(beard[i], i * 4, i * 4 + 4); at('beard', b, 4) }
  const index = new Uint16Array(idx); g.setIndex(new THREE.BufferAttribute(index, 1))
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.3, 0), 0.6)

  /* muscles of every skin point, packed per muscle */
  const packs = M.map(() => ({ i: [], d: [] })), moves = new Uint8Array(N), lidOf = new Float32Array(n), lidEye = new Uint8Array(n), onBall = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    const px = P[i * 3], py = P[i * 3 + 1], pz = P[i * 3 + 2]; if (pz < -0.08) continue
    if (i % 64 === 0) yield
    muscles(px, py, pz, side.get(i) || 0, onLid.has(i), probe).forEach((v, k) => { if (v) { packs[k].i.push(i); packs[k].d.push(...v); moves[i] = 1 } })
    if (pz > 0.08) { const k = eyeAt(px), e = EYES[k], u = (px - e.cx) / EA, over = py > e.up(clamp(px, e.x0, e.x1)) ? py - e.up(clamp(px, e.x0, e.x1)) : py < e.lo(clamp(px, e.x0, e.x1)) ? e.lo(clamp(px, e.x0, e.x1)) - py : 0; if (Math.abs(u) < 1.25) { lidOf[i] = (1 - smooth(0.002, 0.024, over)) * (1 - smooth(0.8, 1.25, Math.abs(u))); lidEye[i] = k; onBall[i] = Math.hypot(u, (py - e.cy) / EB) < 1.35 ? 1 : 0; if (lidOf[i] > 0 || onBall[i]) moves[i] = 1; kind[i * 4 + 3] = Math.abs(px - e.cx) < e.hw ? 1 - clamp(over / 0.0085, 0, 1) : 0 } }
  }
  yield
  const ballSkin = []; for (let i = 0; i < n; i++) if (lidOf[i] > 0 || onBall[i]) ballSkin.push(i)
  g.attributes.kind.array.set(kind)
  for (const p of packs) { p.i = new Uint16Array(p.i); p.d = new F(p.d) }
  for (let i = n; i < N; i++) moves[i] = 1
  const live = []; for (let q = 0; q < index.length; q += 3) if (moves[index[q]] || moves[index[q + 1]] || moves[index[q + 2]]) live.push(index[q], index[q + 1], index[q + 2])
  const T = new Uint16Array(live), acc = new F(N * 3), base = new F(N * 3), touched = new Uint8Array(N); for (const i of T) touched[i] = 1
  const normals = (out) => {
    out.fill(0)
    for (let q = 0; q < T.length; q += 3) {
      const a = T[q] * 3, b = T[q + 1] * 3, c = T[q + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
      out[a] += nx; out[a + 1] += ny; out[a + 2] += nz; out[b] += nx; out[b + 1] += ny; out[b + 2] += nz; out[c] += nx; out[c + 1] += ny; out[c + 2] += nz
    }
    for (let i = 0; i < N * 3; i += 3) { const l = Math.sqrt(out[i] * out[i] + out[i + 1] * out[i + 1] + out[i + 2] * out[i + 2]); if (l > 1e-14) { out[i] /= l; out[i + 1] /= l; out[i + 2] /= l } }
  }
  normals(base)

  yield
  /* material: the head's own, plus eyes, creases and a flush, all drawn in rest coordinates */
  const U = { uK: { value: 0 }, uGaze: { value: [new THREE.Vector2(), new THREE.Vector2()] }, uIris: { value: new THREE.Vector4(0.0156, 0.007, 0, 0) }, uLid: { value: new THREE.Vector4() }, uSkin: { value: new THREE.Vector4() } }
  const base0 = src.material, mat = new THREE.MeshStandardMaterial({ map: base0.map, roughness: base0.roughness, metalness: base0.metalness, side: base0.side })
  mat.onBeforeCompile = (sh, r) => {
    base0.onBeforeCompile.call(base0, sh, r); Object.assign(sh.uniforms, U)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aRest; attribute vec4 kind; varying vec4 vKind;').replace('vObj = position;', 'vObj = aRest; vKind = kind;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vKind; uniform float uK; uniform vec2 uGaze[2]; uniform vec4 uIris, uLid, uSkin;').replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\n' + SKIN_GLSL)
      .replace('diffuseColor.rgb *= own;', 'float actRough = vFin.y; if (vKind.x > .5) toyEye(own, actRough); else if (vKind.x < -.5) own = mix(texture2D(map, vMapUv).rgb * 1.45, own, smoothstep(.15, .95, uK)); else if (vCol.a > .5 && vObj.z > .05) toySkin(own); diffuseColor.rgb *= own;')
      .replace('float roughnessFactor = vFin.y;', 'float roughnessFactor = actRough;')
  }
  mat.customProgramCacheKey = () => base0.customProgramCacheKey() + '-face'
  const mesh = new THREE.Mesh(g, mat); mesh.name = 'head-acting'; mesh.castShadow = src.castShadow; mesh.receiveShadow = src.receiveShadow; mesh.frustumCulled = false

  /* one frame: w = strengths, k = how much toy (0 photo … 1), t = clock */
  const p3 = [0, 0, 0], track = (seat, w, b, k) => { p3[0] = seat.p[0]; p3[1] = seat.p[1]; p3[2] = seat.p[2]; for (let m = 0; m < NM; m++) { const d = seat.m[m], a = w[m]; if (d && a) { p3[0] += d[0] * a; p3[1] += d[1] * a; p3[2] += d[2] * a } } return p3 }
  const put = (i, a, b, c) => { P[i * 3] = a; P[i * 3 + 1] = b; P[i * 3 + 2] = c }
  function pose (w, k, t, gaze) {
    const bulge = w[ID.bulge], jaw = w[ID.jaw]
    for (let i = 0; i < n * 3; i++) P[i] = P0[i]
    for (let m = 0; m < NM; m++) { const a = w[m]; if (Math.abs(a) < 1e-4) continue; const { i: I, d } = packs[m]; for (let q = 0; q < I.length; q++) { const o = I[q] * 3; P[o] += d[q * 3] * a; P[o + 1] += d[q * 3 + 1] * a; P[o + 2] += d[q * 3 + 2] * a } }
    // lids lie on the eyeball, however far it bulges
    if (k > 0) for (const i of ballSkin) { const o = i * 3, e = eyes[lidEye[i]], h = dome(e, P[o], P[o + 1], bulge) + 0.0034, d = h - P[o + 2]; P[o + 2] += Math.max(d * lidOf[i], onBall[i] ? d - 0.0016 : -9) * k }
    eyes.forEach((o) => { for (let q = 0; q < o.q.length; q++) { const [u, v, z0] = o.q[q], px = o.e.cx + u, py = o.e.cy + v; put(o.at + q, px, py, mix(z0 - 0.007 * smooth(0, 0.35, w[ID[o.shut]]), dome(o, px, py, bulge), k)) } })
    for (const { L, k: e, at } of rims) for (let j = 0; j < L.length; j++) { const o = L[j] * 3, a = P[o], b = P[o + 1], c = P[o + 2], cy = EYES[e].cy - 0.004, z = Math.min(c - 0.002, dome(eyes[e], a, b, bulge) - 0.002); put(at + j, a, b, c); put(at + L.length + j, a, b + Math.sign(cy - b) * 0.0008 * k, mix(c - 0.001, c - 0.0008, k)); put(at + 2 * L.length + j, a, b, z - 0.006) }
    // mouth
    { let cx = 0, cy = 0, lo = 9, hi = -9; const L = bag.L, m = L.length; for (const i of L) { cx += P[i * 3] / m; cy += P[i * 3 + 1]; lo = Math.min(lo, P[i * 3 + 1]); hi = Math.max(hi, P[i * 3 + 1]) } cy = (lo + hi) / 2
      const gape = hi - lo, wideOpen = smooth(0.006, 0.05, gape), drop = smooth(0.35, 1.1, jaw) // drop: teeth and tongue rise into view only when the jaw really falls
      for (let j = 0; j < m; j++) {
        const o = L[j] * 3, a = P[o], b = P[o + 1], c = P[o + 2], dx = a - cx, dy = b - cy, l = Math.hypot(dx, dy) || 1, q = smooth(0, 0.02, gape), zc = Math.min(c, 0.205)
        const row = (r, grow, scale, depth) => put(bag.at + r * m + j, cx + dx * scale + dx / l * grow, cy + dy * scale + dy / l * grow, mix(c, zc, Math.min(1, r / 3)) - depth)
        row(0, 0, 1, 0); row(1, -0.0016 * q, 1, 0.0035); row(2, 0.001 * q, 1, 0.010); row(3, 0.010 * q, 1, 0.024); row(4, 0.008 * q, 1, 0.042); row(5, 0, 0.8, 0.054); row(6, 0, 0, 0.058)
      }
      const jy = -0.1 * jaw - 0.0 * w[ID.low], jz = -0.026 * jaw + 0.003 * w[ID.round]
      for (const o of teeth) for (let q = 0; q < o.q.length; q++) { const [a, b, c] = o.q[q], s = 1 - 0.28 * Math.max(0, w[ID.round]) - 0.26 * Math.max(0, -(w[ID.cornL] + w[ID.cornR]) / 2), px = MX + (a - MX) * s; if (o.up > 0) put(o.at + q, px, b + 0.004 * wideOpen, c); else put(o.at + q, px, b + jy + 0.015 * drop - 0.012 * Math.max(0, w[ID.pout]), c + jz) }
      const tg = Math.max(0, w[ID.tongue]), ty = 0.130 + jy + 0.040 * tg * drop, wob = Math.sin(t * 31) * 0.004 * w[ID.quiver]
      for (let q = 0; q < tongue.q.length; q++) { const [a, b, c] = tongue.q[q], f = (c + 1) / 2, s = 0.35 + 0.65 * drop; put(tongue.at + q, MX + a * (0.046 - 0.008 * f) * s + wob * f, ty + b * 0.019 * s + (c * 0.008) * tg * drop - (1 - Math.min(1, Math.abs(a) * 3)) * Math.max(0, b) * 0.0035 * s, 0.166 + jz + c * 0.034) }
      for (let q = 0; q < uvula.q.length; q++) { const [a, b, c] = uvula.q[q], s = smooth(0.05, 0.11, gape); put(uvula.at + q, MX + (a * 0.0085 * (1 - 0.35 * b) + Math.sin(t * 38) * 0.006 * w[ID.quiver] * (1 - b)) * s, hi - 0.022 * s + b * 0.017 * s, 0.158 + c * 0.0085 * s) }
    }
    // brows and tears ride on the skin
    const bk = smooth(0, 0.45, w[ID.brow])
    for (const o of brows) for (let i = 0; i < o.nv; i++) {
      const q = o.q[i]; track(q, w); const [a, b, c] = p3, e = o.q[Math.max(0, i - 1)], f = o.q[Math.min(o.nv - 1, i + 1)]; track(e, w); const ex = p3[0], ey = p3[1]; track(f, w); const tx = p3[0] - ex, ty = p3[1] - ey, l = Math.hypot(tx, ty) || 1
      for (let j = 0; j < o.nu; j++) { const v = (j + 0.5) / o.nu * 2 * Math.PI, rib = 1 + 0.13 * Math.sin(i * 2.1 + j * 1.6), u = Math.cos(v) * q.w * Math.sqrt(bk) * rib, h = Math.sin(v) * 0.0074 * bk * rib; put(o.at + i * o.nu + j, a - ty / l * u, b + tx / l * u, c + 0.0010 * Math.min(1, bk * 8) + h) }
    }
    tears.forEach((o, e) => { track(tearSeat[e], w); const [a, b] = p3, s = clamp(w[ID.tear], 0, 1.2) * k, r = 0.0118 * s, h = dome(eyes[e], a, b, bulge); const z = Math.max(p3[2], h); for (let q = 0; q < o.q.length; q++) { const [x, y, c] = o.q[q], drop = y > 0 ? 1 - 0.55 * y : 1; put(o.at + q, a + x * r * drop, b - 0.004 * s + y * r * (y > 0 ? 1.7 : 1.05), z - 0.004 * (1 - s) - 0.001 + c * r * 0.75 * drop) } })

    normals(acc)
    for (let i = 0; i < N; i++) if (touched[i]) {
      const o = i * 3; let a = acc[o], b = acc[o + 1], c = acc[o + 2]
      if (i < n) { a += N0[o] - base[o]; b += N0[o + 1] - base[o + 1]; c += N0[o + 2] - base[o + 2]; const l = Math.sqrt(a * a + b * b + c * c) || 1; a /= l; b /= l; c /= l }
      Nn[o] = a; Nn[o + 1] = b; Nn[o + 2] = c
    }
    aP.needsUpdate = aN.needsUpdate = true
    U.uK.value = k; U.uIris.value.set(0.0156 * w[ID.iris], 0.0068 * w[ID.pupil], w[ID.wet], 0); U.uGaze.value[0].copy(gaze[0]); U.uGaze.value[1].copy(gaze[1])
    const lidY = (e, L, J) => { const c = EYES[e]; let y = c.up(c.cx); y += (c.cy + 0.0295 - y) * w[ID['open' + L]] + (c.cy - 0.0065 - c.up(c.cx)) * w[ID['shut' + L]] + 0.013 * w[ID.arch]; return y - c.cy }
    U.uLid.value.set(lidY(0, 'L'), lidY(1, 'R'), smooth(0.6, 0.98, w[ID.shutL]), smooth(0.6, 0.98, w[ID.shutR]))
    U.uSkin.value.set(w[ID.frown], w[ID.lines], w[ID.crow], w[ID.flush]).multiplyScalar(k)
  }
  return { mesh, pose, stats: { skin: tris.length / 3, all: index.length / 3, verts: N, was: src.geometry.index.count / 3, loops: [mouthLoop.length, eyeLoops[0].length, eyeLoops[1].length] } }
}

const SKIN_GLSL = `
  // the toy eye: x = which one, yz = place on the eyeball
  void toyEye(inout vec3 own, inout float rough){
    int i = vKind.x > 1.5 ? 1 : 0; vec2 p = vKind.yz, q = p - uGaze[i]; float r = length(q), a = fwidth(r) * .75 + 1e-5, R = uIris.x, open = i == 0 ? uLid.x : uLid.y, shut = i == 0 ? uLid.z : uLid.w;
    vec3 c = mix(vec3(.86, .83, .78), vec3(.74, .50, .44), smoothstep(.024, .046, length(p * vec2(.95, 1.25))) * .75);
    c = mix(c, vec3(.80, .52, .48), uIris.z * .35 * smoothstep(.010, .040, length(p)));
    vec3 ir = mix(vec3(.30, .36, .24), vec3(.12, .165, .125), smoothstep(R * .45, R * .95, r)); ir *= .86 + .28 * smoothstep(.0, R, R * .5 - q.y);
    ir = mix(ir, vec3(.035, .045, .035), smoothstep(R - .0022, R - .0006, r));
    c = mix(c, ir, 1. - smoothstep(R - a, R + a, r)); c = mix(c, vec3(.006), 1. - smoothstep(uIris.y - a, uIris.y + a, r));
    vec2 h = q - vec2(R * .36, R * .42); float s = 1. - smoothstep(R * .22 - a, R * .22 + a, length(h)); s = max(s, uIris.z * (1. - smoothstep(R * .13 - a, R * .13 + a, length(q + vec2(R * .4, R * .38)))));
    c = mix(c, vec3(1.25), s); c *= mix(.45, 1., smoothstep(-.001, .013, open - p.y + p.x * p.x * 11.)); // shade under the lid
    c = mix(c, vec3(.045, .018, .012), shut);
    own = mix(texture2D(map, vMapUv).rgb * 1.45, c, smoothstep(.0, .45, uK)); rough = mix(.5, .09 + .8 * shut, uK);
  }
  float crease(float d, float w){ return exp(-d * d / (w * w)); }
  // soft folds, painted where the skin bunches up
  void toySkin(inout vec3 own){
    vec3 p = vObj; own = mix(own, vec3(.075, .028, .016), smoothstep(.22, .5, vKind.w) * (p.x > 0. ? uLid.z : uLid.w) * (.2 + .8 * uK)); float ax = abs(p.x), k = 0.;
    k += uSkin.x * crease(ax - .0125 - (p.y - .372) * .12, .0021) * smoothstep(.343, .356, p.y) * (1. - smoothstep(.385, .402, p.y)) * .75;
    float f = p.y - .012 * cos(p.x * 24.); k += uSkin.y * (crease(f - .398, .0021) + crease(f - .420, .0021) + .7 * crease(f - .442, .0021)) * (1. - smoothstep(.055, .10, ax)) * .6;
    vec2 e = vec2(ax - .112, p.y - .319); float an = atan(e.y, e.x), l = length(e); k += uSkin.z * (crease(an * l, .0027) + crease((an - .6) * l, .0027) + crease((an + .6) * l, .0027)) * smoothstep(.004, .010, l) * (1. - smoothstep(.018, .032, l)) * step(0., e.x) * 1.1;
    own *= 1. - clamp(k, 0., 1.) * vec3(.50, .66, .72);
    float ch = exp(-pow(length((vec2(ax, p.y) - vec2(.092, .240)) / vec2(.050, .036)), 2.)) + .7 * exp(-pow(length((vec2(p.x, p.y) - vec2(0., .255)) / vec2(.030, .030)), 2.)) + .30;
    own = mix(own, own * vec3(1.10, .66, .60), clamp(ch, 0., 1.) * uSkin.w * .8);
  }
`

/* ---------- the actor's direction ---------- */
export function createFace (head) {
  let actor = null, src = null, from = VEC.neutral.slice(), goal = VEC.neutral.slice(), t = 1, dur = 1, clock = 0, jitter = 0, gx = 0, gy = 0, sx = 0, sy = 0, blinks = false, next = 2, warm = 0, failed = false
  const cur = VEC.neutral.slice(), w = cur.slice(), gaze = [new THREE.Vector2(), new THREE.Vector2()]
  const find = () => { if (src || failed) return src; head.traverse((o) => { if (!src && o.isMesh && o.name === 'head') src = o }); return src }
  // builds the actor bit by bit, `ms` per call
  let job = null, spent = 0, worst = 0
  const prepare = (ms) => {
    if (actor || failed || !find()) return
    try {
      job = job || makeActor(src); const a = performance.now(); let d = 0, r
      do { r = job.next(); d = performance.now() - a } while (!r.done && d < ms)
      spent += d; worst = Math.max(worst, d)
      if (r.done) { actor = r.value; job = null; actor.mesh.visible = false; src.parent.add(actor.mesh); face.stats = { ...actor.stats, ms: spent, worst } }
    } catch (err) { failed = true; console.error('face', err) }
  }
  const show = (on) => { if (actor && actor.mesh.visible !== on) { actor.mesh.visible = on; src.visible = !on } }
  const noise = (f, p) => Math.sin(clock * f + p) * 0.6 + Math.sin(clock * f * 1.73 + p * 2.1) * 0.4
  const face = {
    name: 'neutral', stats: null,
    to (name, seconds = 0.2, amount = 1) {
      const v = VEC[name]; if (!v) return
      from.set(cur); for (let i = 0; i < v.length; i++) goal[i] = VEC.neutral[i] + (v[i] - VEC.neutral[i]) * amount
      face.name = name; t = 0; dur = Math.max(0, seconds); if (!dur) { cur.set(goal); t = 1 }
    },
    look (x, y) { gx = clamp(x, -1, 1); gy = clamp(y, -1, 1) },
    shake (a) { jitter = clamp(a, 0, 1) },
    blink (on = true) { blinks = !!on; next = 1.5 },
    reset () { cur.set(VEC.neutral); goal.set(cur); from.set(cur); t = 1; gx = gy = sx = sy = jitter = 0; face.name = 'neutral'; show(false) },
    update (dt) {
      if (!actor) { prepare(face.name === 'neutral' ? 3 : 1e9); if (!actor) return }
      // draw it once, with nothing in it, so that the shader is ready long before the first grimace
      if (warm < 2) { if (warm === 0) { actor.mesh.geometry.setDrawRange(0, 0); actor.mesh.visible = true } else { actor.mesh.geometry.setDrawRange(0, Infinity); actor.mesh.visible = false } warm++; if (warm === 1) return }
      clock += dt
      if (t < 1) { t = Math.min(1, t + (dur ? dt / dur : 1)); const e = t * t * (3 - 2 * t); for (let i = 0; i < cur.length; i++) cur[i] = from[i] + (goal[i] - from[i]) * e }
      let act = 0; for (let i = 0; i < cur.length; i++) act = Math.max(act, Math.abs(cur[i] - VEC.neutral[i]))
      let lid = 0; if (blinks && act < 0.01) { next -= dt; if (next < 0) { const b = -next / 0.17; lid = b < 1 ? Math.sin(b * Math.PI) ** 0.7 : 0; if (b >= 1) next = 1.8 + Math.random() * 3.6 } }
      if (act < 1e-4 && lid <= 0) { show(false); return }
      w.set(cur); const j = jitter + 0.0, q = j + cur[ID.quiver] * 0.35
      if (q > 0) {
        w[ID.jaw] += 0.075 * q * noise(43, 0); w[ID.pout] += 0.45 * q * noise(52, 1); w[ID.cornL] += 0.34 * q * noise(47, 2); w[ID.cornR] += 0.34 * q * noise(49, 4); w[ID.cheekL] += 0.22 * q * noise(41, 3); w[ID.cheekR] += 0.22 * q * noise(44, 5); w[ID.low] += 0.14 * q * noise(57, 6); w[ID.up] += 0.08 * q * noise(55, 7)
        w[ID.jaw] = Math.max(0, w[ID.jaw])
      }
      if (lid) w[ID.shutL] = w[ID.shutR] = Math.max(lid, 0)
      const f = 1 - Math.exp(-14 * dt); sx += (gx - sx) * f; sy += (gy - sy) * f
      const sw = cur[ID.swirl], dr = cur[ID.drift]
      for (let e = 0; e < 2; e++) {
        const s = e ? -1 : 1, a = clock * 3.1 * s + (e ? 2.2 : 0), k = smooth(0, 0.6, act)
        gaze[e].set(EYES[e].ix - EYES[e].cx + ((sx + cur[ID.eyeX]) * 0.014 + s * dr * 0.010 + Math.cos(a) * 0.0062 * sw) * k, EYES[e].iy - EYES[e].cy + ((sy + cur[ID.eyeY]) * 0.011 + Math.sin(a) * 0.0058 * sw - 0.001 * sw) * k)
      }
      actor.pose(w, smooth(0, 0.35, act), clock, gaze); show(true)
    },
  }
  return face
}
