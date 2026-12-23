/*
  gift-props.js — the props of the last scene: bench, ice pack, wrapped present and the friend's own controller.
  Copy together: gift-props.js, assets/controller-skin.webp, assets/controller.bin (and list all three in sw.js FILES).

  const G = createGiftProps({ canvasTex, renderer })     nothing is loaded before this call (or preload())
  G.ready                 Promise: the controller's picture and shape have arrived; the rest is there at once
  G.controller.group      front faces +z, up is +y, 0.16 m wide, origin in the middle
  G.present               { group, size: [w, h, d], tear (k), open (k), update (dt), reset () }; origin = centre of its base
  G.bench                 { group, seatY, length, shelter, stool }; origin on the ground, he sits facing +z.
                          shelter and stool are children of the group: hide, move or remove them freely. stool.topY = its height
  G.ice.group             origin = the point that lies on the ankle; it drapes over a ball of about 0.1 m radius below it
  The controller is the photo itself, projected on a sculpted body (picture and shape are made from the reference by a script);
  nothing in it is redrawn. Everything else is built here from code.
*/
import * as THREE from './lib/three.module.js'
import { V, clamp, smooth, mix, col, toyMaterial } from './toykit.js'

const BIN = 'assets/controller.bin', SKIN = 'assets/controller-skin.webp', TAU = Math.PI * 2
let loading = null
export function preload () {
  return loading = loading || Promise.all([
    fetch(BIN).then((r) => { if (!r.ok) throw new Error('controller.bin ' + r.status); return r.arrayBuffer() }),
    new THREE.TextureLoader().loadAsync(SKIN),
  ]).catch((e) => { loading = null; throw e })
}

/* ---------- material: toykit's vinyl plus an optional picture (pic = u, v, how much) and a glow of its own (fin.w) ---------- */
function printed (map, { both = false, strip = false } = {}) {
  const m = toyMaterial(), base = m.onBeforeCompile; if (both) m.side = THREE.DoubleSide
  m.onBeforeCompile = (sh, r) => {
    base.call(m, sh, r); sh.uniforms.picMap = { value: map }
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 pic; varying vec3 vPic;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPic = pic;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D picMap; varying vec3 vPic; float picGlow = 0.;')
      .replace('toyAo = saturate(vFin.x);', `picGlow = vFin.w;
        if (vPic.z > .001) { vec3 t = texture2D(picMap, vPic.xy).rgb; ${both ? 'if (!gl_FrontFacing) t = vec3(.86, .85, .82);' : ''} diffuseColor.rgb = mix(diffuseColor.rgb, t, vPic.z);
          ${strip ? 'float led = smoothstep(.25, .6, t.b - 5. * t.g - .8 * t.r); picGlow += led * 2.2;' : ''} }
        toyAo = saturate(vFin.x);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * picGlow;')
  }
  m.customProgramCacheKey = () => 'toy-pic' + (both ? '-both' : '') + (strip ? '-strip' : '')
  return m
}

/* ---------- a small mesh builder ---------- */
class Mesh3 {
  constructor () { this.p = []; this.n = []; this.c = []; this.f = []; this.t = []; this.i = [] }
  get count () { return this.p.length / 3 }
  add (p, n, c, [rough = 0.5, soft = 0.3] = [], ao = 1, t = null, glow = 0) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.c.push(c.r, c.g, c.b); this.f.push(ao, rough, soft, glow); t ? this.t.push(t[0], t[1], t[2] ?? 1) : this.t.push(0, 0, 0); return this.count - 1 }
  // a sheet of nu x nv points; fn(i, j) → { p, n?, c, m, ao, t, glow }
  sheet (nu, nv, fn, { loop = false, flip = false, flat = false } = {}) {
    const at = this.count, free = []
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = fn(i, j); if (!q.n) free.push(this.count); this.add(q.p, q.n || V(), q.c, q.m, q.ao, q.t, q.glow) }
    const s = this.i.length
    for (let j = 0; j < nv - 1; j++) for (let i = 0; i < (loop ? nu : nu - 1); i++) { const a = at + j * nu + i, b = at + j * nu + (i + 1) % nu, c = a + nu, d = b + nu; flip ? this.i.push(a, c, b, b, c, d) : this.i.push(a, b, c, b, d, c) }
    if (free.length) this.smooth(at, s)
    return at
  }
  smooth (from, tri) {
    const { p, n, i } = this, a = V(), b = V(), c = V()
    for (let q = tri; q < i.length; q += 3) { a.fromArray(p, i[q] * 3); b.fromArray(p, i[q + 1] * 3).sub(a); c.fromArray(p, i[q + 2] * 3).sub(a); b.cross(c); for (let k = 0; k < 3; k++) { const o = i[q + k] * 3; n[o] += b.x; n[o + 1] += b.y; n[o + 2] += b.z } }
    for (let q = from * 3; q < n.length; q += 3) { const l = Math.hypot(n[q], n[q + 1], n[q + 2]) || 1; n[q] /= l; n[q + 1] /= l; n[q + 2] /= l }
  }
  // box with soft edges; M places it; pic(face, u, v) → [u, v, w] for a print; faces: 0 +x 1 -x 2 +y 3 -y 4 +z 5 -z
  box (w, h, d, r, c, m, M = null, { pic, ao, skip = [], glow = 0 } = {}) {
    if (r === 0) return this.block(w, h, d, c, m, M)
    const H = [w / 2, h / 2, d / 2], I = H.map((x) => x - r), NM = M && new THREE.Matrix3().getNormalMatrix(M)
    for (let f = 0; f < 6; f++) {
      if (skip.includes(f)) continue
      const a = f >> 1, s = f % 2 ? -1 : 1, b = (a + 1) % 3, e = (a + 2) % 3, at = this.count
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
        const q = [0, 0, 0]; q[a] = s * H[a]; q[b] = [-H[b], -I[b], I[b], H[b]][i]; q[e] = [-H[e], -I[e], I[e], H[e]][j]
        const o = q.map((x, k) => clamp(x, -I[k], I[k])), n = V(q[0] - o[0], q[1] - o[1], q[2] - o[2]).normalize(), p = V(o[0], o[1], o[2]).addScaledVector(n, r), t = pic && pic(f, p.x / w + 0.5, p.y / h + 0.5, p.z / d + 0.5)
        const A = ao ? ao(p) : 1; if (M) { p.applyMatrix4(M); n.applyMatrix3(NM).normalize() } this.add(p, n, c, m, A, t, glow)
      }
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const p = at + j * 4 + i, q = p + 1, u = p + 4, v = p + 5; s > 0 ? this.i.push(p, q, u, q, v, u) : this.i.push(p, u, q, q, u, v) }
    }
  }
  block (w, h, d, c, m, M) { const g = new THREE.BoxGeometry(w, h, d), P = g.attributes.position, N = g.attributes.normal, o = this.count; if (M) g.applyMatrix4(M); for (let i = 0; i < P.count; i++) this.add(V().fromBufferAttribute(P, i), V().fromBufferAttribute(N, i), c, m); for (const i of g.index.array) this.i.push(o + i) }
  tube (pts, r, c, m, seg = 8, cap = true) {
    const R = typeof r === 'number' ? () => r : r, n = pts.length, d = V(), u = V(), v = V(), rows = pts.map((p, k) => { d.subVectors(pts[Math.min(n - 1, k + 1)], pts[Math.max(0, k - 1)]).normalize(); u.set(Math.abs(d.x) > 0.8 ? 0 : 1, Math.abs(d.x) > 0.8 ? 1 : 0, 0); u.addScaledVector(d, -u.dot(d)).normalize(); v.crossVectors(d, u); return [p, u.clone(), v.clone(), R(k / (n - 1))] })
    if (cap) { rows.unshift([rows[0][0], rows[0][1], rows[0][2], 1e-4]); rows.push([rows[n][0], rows[n][1], rows[n][2], 1e-4]) }
    return this.sheet(seg, rows.length, (i, j) => { const [p, a, b, q] = rows[j], t = i / seg * TAU; return { p: p.clone().addScaledVector(a, Math.cos(t) * q).addScaledVector(b, Math.sin(t) * q), c, m } }, { loop: true })
  }
  // turned shape: rows of [radius, height, colour, finish]
  lathe (rows, M, seg = 12) { return this.sheet(seg, rows.length, (i, j) => { const a = -i / seg * TAU, [r, y, c, m] = rows[j]; return { p: V(Math.cos(a) * r, y, Math.sin(a) * r).applyMatrix4(M), c, m } }, { loop: true }) }
  // fresh snow lying on a ledge
  snow (w, d, h, M, seed = 1, nu = 14, nv = 6) {
    const white = col(0xf4f8ff)
    this.sheet(nu, nv, (i, j) => { const u = i / (nu - 1) * 2 - 1, v = j / (nv - 1) * 2 - 1, e = Math.sqrt(Math.max(0, 1 - u ** 6)) * Math.sqrt(Math.max(0, 1 - v ** 4)), b = 0.75 + 0.25 * Math.sin(u * 5.3 + seed) * Math.cos(v * 2 + seed * 2.1 + u * 3)
      return { p: V(u * w / 2 * (1 + 0.012 * Math.sin(v * 5 + seed)), h * e * b - 0.003, -v * d / 2 * (1 + 0.10 * Math.sin(u * 8 + seed))).applyMatrix4(M), c: white, m: [0.95, 0.9] } })
  }
  geometry (dyn = false) {
    const g = new THREE.BufferGeometry(), F = (name, a, k, live) => { const b = new THREE.BufferAttribute(new Float32Array(a), k); if (live) b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, b) }
    F('position', this.p, 3, dyn); F('normal', this.n, 3, dyn); F('color', this.c, 3); F('fin', this.f, 4); F('pic', this.t, 3, dyn); g.setIndex(new THREE.BufferAttribute(new Uint16Array(this.i), 1)); return g
  }
}
const at = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(s, s, s))
const solid = (g, m, name) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; o.name = name; return o }
const dice = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }

/* ---------- the controller ---------- */
// finishes of the parts in controller.bin: [how much picture, colour, roughness, translucency]
const PARTS = [
  [1, 0xffffff, 0.40, 0.25], [1, 0xffffff, 0.28, 0.25], [0, 0xe9edf2, 0.46, 0.3], [0, 0x17181b, 0.92, 0.1], [0, 0x131417, 0.42, 0.1],
  [0, 0x0b0d12, 0.8, 0], [1, 0x17181b, 0.92, 0.1], [1, 0xffffff, 0.35, 0.1], [1, 0xffffff, 0.46, 0.25], [0, 0x2a2e36, 0.6, 0.1],
]
function buildController (buf, map, renderer) {
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = Math.min(8, renderer ? renderer.capabilities.getMaxAnisotropy() : 4)
  const hl = new DataView(buf).getUint32(0, true), { n, t, s } = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))); let o = 4 + hl
  const P = new Int16Array(buf, o, n * 3); o += n * 6; const U = new Uint16Array(buf, o, n * 2); o += n * 4; const I = new Uint16Array(buf, o, t * 3); o += t * 6; const K = new Uint8Array(buf, o, n)
  const pos = new Float32Array(n * 3), c = new Float32Array(n * 3), f = new Float32Array(n * 4), pic = new Float32Array(n * 3), tint = PARTS.map((p) => col(p[1]))
  for (let i = 0; i < n * 3; i++) pos[i] = P[i] * s
  for (let i = 0; i < n; i++) { const q = PARTS[K[i]], k = tint[K[i]]; c[i * 3] = k.r; c[i * 3 + 1] = k.g; c[i * 3 + 2] = k.b; f.set([1, q[2], q[3], q[0] ? 0.24 : 0], i * 4); pic[i * 3] = U[i * 2] / 65535; pic[i * 3 + 1] = U[i * 2 + 1] / 65535; pic[i * 3 + 2] = q[0] }
  const g = new THREE.BufferGeometry(), A = (k, a, m) => g.setAttribute(k, new THREE.BufferAttribute(a, m)); A('position', pos, 3); A('color', c, 3); A('fin', f, 4); A('pic', pic, 3); g.setIndex(new THREE.BufferAttribute(new Uint16Array(I), 1)); g.computeVertexNormals()
  return solid(g, printed(map, { strip: true }), 'controller')
}

/* ---------- prints: wrapping paper, box, tag — all in one picture ---------- */
const AW = 1024, AH = 1280, PAPER = 800 // the paper fills the top PAPER rows
function drawPrints (g) {
  const R = dice(11), star = (x, y, r, c, a = 0) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < 10; i++) { const q = i % 2 ? r * 0.44 : r, t = a - Math.PI / 2 + i * Math.PI / 5; g.lineTo(x + Math.cos(t) * q, y + Math.sin(t) * q) } g.closePath(); g.fill() }
  const blob = (c, ...p) => { g.fillStyle = c; g.beginPath(); g.ellipse(...p, 0, TAU); g.fill() }, shape = (c, d) => { g.fillStyle = c; g.fill(new Path2D(d)) }
  const ball = (x, y, r, a) => {
    g.save(); g.translate(x, y); g.rotate(a); blob('#ffffff', 0, 0, r, r, 0); g.beginPath(); g.arc(0, 0, r, 0, TAU); g.clip(); g.fillStyle = '#16233f'
    const pent = (px, py, q, t) => { g.beginPath(); for (let i = 0; i < 5; i++) g.lineTo(px + Math.cos(t + i * TAU / 5) * q, py + Math.sin(t + i * TAU / 5) * q); g.closePath(); g.fill() }
    pent(0, 0, r * 0.36, -Math.PI / 2); g.strokeStyle = '#16233f'; g.lineWidth = r * 0.07
    for (let i = 0; i < 5; i++) { const t = -Math.PI / 2 + i * TAU / 5; g.beginPath(); g.moveTo(Math.cos(t) * r * 0.36, Math.sin(t) * r * 0.36); g.lineTo(Math.cos(t) * r * 0.74, Math.sin(t) * r * 0.74); g.stroke(); pent(Math.cos(t) * r * 0.98, Math.sin(t) * r * 0.98, r * 0.34, t) }
    g.restore()
  }
  // a little golden rooster in a Santa hat, facing right
  const cock = (x, y, s, dir, a) => {
    g.save(); g.translate(x, y); g.rotate(a); g.scale(s * dir, s)
    shape('#e23a2e', 'M-26 6 C-58 2 -62 -34 -44 -48 C-46 -30 -34 -22 -22 -14Z'); shape('#ffffff', 'M-26 8 C-50 14 -66 -8 -60 -26 C-52 -10 -38 -6 -22 -6Z'); shape('#f2b01e', 'M-24 12 C-44 24 -62 14 -64 0 C-50 8 -38 4 -22 0Z')
    g.strokeStyle = '#f08a1c'; g.lineWidth = 4; g.lineCap = 'round'; for (const q of [-5, 8]) { g.beginPath(); g.moveTo(q, 26); g.lineTo(q + 1, 42); g.lineTo(q + 9, 43); g.moveTo(q + 1, 42); g.lineTo(q - 5, 44); g.stroke() }
    shape('#ffc83a', 'M-30 -4 C-28 26 0 36 18 24 C32 14 28 -6 27 -22 C28 -38 4 -40 3 -22 C0 -10 -14 -2 -30 -4Z'); shape('#e09a12', 'M-18 4 C-14 20 4 22 11 8 C2 8 -8 8 -18 4Z')
    shape('#f08a1c', 'M27 -27 L40 -22 L27 -17Z'); shape('#e23a2e', 'M24 -17 C32 -16 32 -4 26 -3 C21 -5 21 -14 24 -17Z'); blob('#1b1410', 18, -26, 2.6, 3, 0)
    shape('#e2231f', 'M0 -34 C2 -58 20 -62 34 -52 C28 -52 28 -46 29 -36Z'); g.strokeStyle = '#ffffff'; g.lineWidth = 7; g.beginPath(); g.moveTo(1, -34); g.lineTo(28, -36); g.stroke(); blob('#ffffff', 36, -50, 5.5, 5.5, 0)
    g.restore()
  }
  g.fillStyle = '#1546a8'; g.fillRect(0, 0, AW, PAPER)
  g.strokeStyle = 'rgba(255,255,255,.10)'; g.lineWidth = 22; for (let i = -10; i < 24; i++) { g.beginPath(); g.moveTo(i * 80, 0); g.lineTo(i * 80 + 560, PAPER); g.stroke() }
  const S = 128; for (let j = -1; j < PAPER / S + 1; j++) for (let i = -1; i < AW / S + 1; i++) {
    const x = (i + (j % 2 ? 0.5 : 0) + 0.25) * S, y = (j + 0.5) * S, k = ((i + j * 2) % 3 + 3) % 3, a = (R() - 0.5) * 0.35
    if (k === 0) cock(x, y, 0.92, (i + j) % 2 ? 1 : -1, a * 0.6); else if (k === 1) ball(x, y, 30, a * 4); else { star(x, y, 32, '#e2231f', a); star(x, y, 17, '#ffffff', a) }
    star(x + S * 0.5, y + S * 0.42, 10, '#ffd34a', a * 3); blob('#ffffff', x + S * 0.46, y - S * 0.36, 4.5, 4.5, 0); blob('#ffffff', x - S * 0.02, y + S * 0.5, 3.5, 3.5, 0)
  }
  // kraft box: front (x 0…1024, y 800…1104)
  const kraft = (y, h) => { g.fillStyle = '#c4955c'; g.fillRect(0, y, AW, h); for (let i = 0; i < 700; i++) { g.fillStyle = R() < 0.5 ? 'rgba(110,70,30,.10)' : 'rgba(255,235,200,.10)'; g.fillRect(R() * AW, y + R() * h, 3 + R() * 22, 1.5) } }
  kraft(PAPER, 480); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#b3241d'
  g.save(); g.translate(500, 916); g.rotate(-0.03); g.font = '900 118px "Arial Black", Impact, Arial'; g.fillText('FRAGILE', 0, 0, 640); g.lineWidth = 9; g.strokeStyle = '#b3241d'; g.strokeRect(-345, -74, 690, 146); g.restore()
  g.fillStyle = '#4a2f17'; g.font = 'italic 700 54px Georgia, serif'; g.fillText('comme ses chevilles', 500, 1040, 760)
  // tag (x 0…480, y 1104…1280) and pictograms
  g.fillStyle = '#fbf3df'; g.fillRect(0, 1104, 500, 176); g.strokeStyle = '#d8a93a'; g.lineWidth = 6; g.strokeRect(14, 1118, 472, 148); g.fillStyle = '#b3241d'; g.font = 'italic 700 58px "Snell Roundhand", "Brush Script MT", Georgia, serif'; g.fillText('« Pour Luapoz »', 262, 1194, 400); star(44, 1194, 15, '#d8a93a')
  g.strokeStyle = g.fillStyle = '#4a2f17'; g.lineWidth = 9; for (const x of [600, 690]) { g.beginPath(); g.moveTo(x, 1250); g.lineTo(x, 1160); g.stroke(); g.beginPath(); g.moveTo(x - 28, 1172); g.lineTo(x, 1130); g.lineTo(x + 28, 1172); g.closePath(); g.fill() }
  g.beginPath(); g.moveTo(570, 1262); g.lineTo(720, 1262); g.stroke()
}

/* ---------- the present ---------- */
const W = 0.36, H = 0.2, DP = 0.26, WHITE = col(0xf6f3ea), RED = col(0xc81420), GOLD = col(0xe9b440), KRAFT = col(0xc4955c), SATIN = [0.3, 0.35]
function buildPresent (canvasTex) {
  const R = dice(29), group = new THREE.Group(), tex = canvasTex(AW, AH, drawPrints), wrap = new Mesh3(), pieces = []; group.name = 'present'
  const paperUV = (m, x, y) => [m[0] + x * 2.18, 1 - (m[1] + y * 2.18 * AW / AH), 1] // metres on the paper → picture
  // sides: corner, along (with its length), across (with its length), outside; order = stage in which they go
  const hw = W / 2 + 0.002, hd = DP / 2 + 0.002, h = H + 0.002
  const SIDES = [
    { o: V(-hw, h, hd), a: V(1, 0, 0), la: hw * 2, b: V(0, 0, -1), lb: hd * 2, n: V(0, 1, 0), m: [0.02, 0.02], cuts: 5, st: 1 },
    { o: V(-hw, 0, hd), a: V(1, 0, 0), la: hw * 2, b: V(0, 1, 0), lb: h, n: V(0, 0, 1), m: [0.11, 0.09], cuts: 4, st: 2 },
    { o: V(hw, 0, hd), a: V(0, 0, -1), la: hd * 2, b: V(0, 1, 0), lb: h, n: V(1, 0, 0), m: [0.35, 0.12], cuts: 3, st: 3 },
    { o: V(-hw, 0, -hd), a: V(0, 0, 1), la: hd * 2, b: V(0, 1, 0), lb: h, n: V(-1, 0, 0), m: [0.05, 0.15], cuts: 3, st: 3 },
    { o: V(hw, 0, -hd), a: V(-1, 0, 0), la: hw * 2, b: V(0, 1, 0), lb: h, n: V(0, 0, -1), m: [0.18, 0.06], cuts: 4, st: 4 },
  ]
  const NI = 10, ROW = [0, 1, 1, 2, 3, 3, 4] // across a strip: rim | print … print | rim
  for (const s of SIDES) {
    const jag = Array.from({ length: s.cuts + 1 }, (_, k) => { const edge = k === 0 || k === s.cuts, f = R() * 6; return Array.from({ length: 41 }, (_, i) => edge ? 0 : (Math.sin(i * 0.33 + f) * 0.35 + (R() - 0.5) * 0.75) * 0.019) }), J = (k, x) => { const f = clamp(x / s.la, 0, 1) * 40, i = Math.min(39, Math.floor(f)); return s.lb * k / s.cuts + mix(jag[k][i], jag[k][i + 1], f - i) }
    for (let c = 0; c < s.cuts; c++) {
      const middle = s.la * (0.38 + R() * 0.24), tear = Array.from({ length: 5 }, () => (R() - 0.5) * 0.03), first = R() * 0.05, order = R() < 0.5, late = s.st < 4 && c === (s.st * 2) % s.cuts ? 0.2 : 0 // one torn scrap per side hangs on for another stage
      for (const half of [0, 1]) {
        const id = pieces.length, t0 = 0.2 * s.st + (s.st === 1 && c === 0 && half ? -0.09 : first + (order === !!half ? 0.012 + late : 0)), from = wrap.count, away = half ? 1 : -1 // the middle comes loose first, the roll runs to the end
        const pc = { kind: 'paper', id, lift: c * 0.0003, from, t0, dur: 0.135, s, away, mid: middle, L: half ? s.la - middle : middle, r: 0.013 + R() * 0.010, bc: s.lb * (c + 0.5) / s.cuts, turn: [(R() - 0.5) * 9, (R() - 0.5) * 9, (R() - 0.5) * 9], vel: s.n.clone().multiplyScalar(0.55 + R() * 0.5).addScaledVector(s.a, away * (0.2 + R() * 0.4)).add(V((R() - 0.5) * 0.4, 0.55 + R() * 0.5, (R() - 0.5) * 0.4)), q: [] }
        wrap.sheet(ROW.length, NI, (j, i) => {
          const v = ROW[j] / 4, rimmed = j < 2 || j > 4, u = i / (NI - 1), m = middle + tear[ROW[j]], x = half ? mix(m, s.la, u) : mix(m, 0, u), lo = J(c, x) - (c ? 0.012 : 0), hi = J(c + 1, x), rim = 0.0045, y = v === 0 ? lo : v === 1 ? hi : v === 0.25 ? lo + (c ? rim : 0) : v === 0.75 ? hi - (c < s.cuts - 1 ? rim : 0) : (lo + hi) / 2
          pc.q.push(x, y, rimmed ? 1 : 0); const uv = paperUV(s.m, x, s.lb - y); return { p: s.o.clone().addScaledVector(s.a, x).addScaledVector(s.b, y).addScaledVector(s.n, c * 0.0003), n: s.n, c: WHITE, m: [0.36, 0.3], t: uv }
        }, { flip: s.a.clone().cross(s.b).dot(s.n) > 0 === !!half })
        pc.to = wrap.count; pieces.push(pc)
      }
    }
  }
  /* ribbon: four half bands from the bow over the edge and down; they spring loose first */
  const e = 0.0025, rw = 0.044, band = (dir, side, half, wait) => {
    const from = wrap.count, NR = 18, path = (u) => { const l = u * (half + h); return l < half ? V().addScaledVector(dir, l).setY(h + e) : V().addScaledVector(dir, half + e).setY(h + e - (l - half)) }
    wrap.sheet(5, NR, (i, j) => { const w = [-0.5, -0.4, 0, 0.4, 0.5][i], u = j / (NR - 1), l = u * (half + h); return { p: path(u).addScaledVector(side, w * rw), n: l < half ? V(0, 1, 0) : dir, c: i === 0 || i === 4 ? GOLD : RED, m: SATIN } }, { flip: dir.clone().cross(V(0, 1, 0)).dot(side) < 0 })
    pieces.push({ kind: 'band', from, to: wrap.count, t0: 0.03 + wait, dur: 0.15, dir, side, half, NR, spin: 0.7 + R() * 0.5, sw: R() * 6 })
  }
  band(V(0, 0, 1), V(1, 0, 0), hd, 0); band(V(0, 0, -1), V(1, 0, 0), hd, 0.012); band(V(1, 0, 0), V(0, 0, 1), hw, 0.006); band(V(-1, 0, 0), V(0, 0, 1), hw, 0.018)
  /* bow: big loops, small loops, tails and a knot */
  const loose = (t0, dur, c, vel, turn, fn) => { const from = wrap.count; fn(); pieces.push({ kind: 'loose', from, to: wrap.count, t0, dur, c, vel, turn }) }
  loose(0.0, 0.19, V(0, h + 0.03, 0), V(0.25, 1.35, 0.5), [5, 3, 7], () => {
    const loop = (a, L, up, w, tw) => { const d = V(Math.cos(a), 0, Math.sin(a)), s = V(-Math.sin(a), 0, Math.cos(a)); wrap.sheet(5, 19, (i, j) => { const t = j / 18 * TAU, k = [-0.5, -0.4, 0, 0.4, 0.5][i], r = (1 - Math.cos(t)) / 2, width = w * (0.45 + 0.55 * Math.sin(Math.min(1, r * 1.25) * Math.PI / 2)); return { p: V(0, h + 0.012, 0).addScaledVector(d, L * r).addScaledVector(s, k * width + tw * r * 0.02).setY(h + 0.010 + up * r + Math.sin(t) * -0.030 * (0.4 + r) + 0.012 * Math.sin(r * Math.PI)), c: i === 0 || i === 4 ? GOLD : RED, m: SATIN } }) }
    for (const [a, L, up, w] of [[0.30, 0.118, 0.034, 0.05], [Math.PI + 0.30, 0.118, 0.034, 0.05], [Math.PI / 2 + 0.38, 0.092, 0.052, 0.045], [-Math.PI / 2 + 0.38, 0.092, 0.052, 0.045]]) loop(a, L, up, w, R() - 0.5)
    for (const a of [1.22, Math.PI - 0.75]) { const d = V(Math.cos(a), 0, Math.sin(a)), s = V(-Math.sin(a), 0, Math.cos(a)); wrap.sheet(3, 9, (i, j) => { const u = j / 8, k = (i - 1) * 0.5; return { p: V().addScaledVector(d, 0.012 + u * 0.115 - (i === 1 && j === 8 ? 0.014 : 0)).addScaledVector(s, k * 0.036).setY(h + 0.006 + 0.012 * Math.sin(u * 7) * (1 - u * 0.4) + 0.006), c: RED, m: SATIN } }) }
    wrap.sheet(12, 8, (i, j) => { const a = j / 7 * Math.PI, b = i / 12 * TAU; return { p: V(Math.sin(a) * Math.cos(b) * 0.021, h + 0.026 + Math.cos(a) * -0.017, Math.sin(a) * Math.sin(b) * -0.024), c: RED, m: SATIN } }, { loop: true })
  })
  /* tag, on a thread from the bow */
  const TM = at(0.112, h + 0.010, 0.074, 0.10, 0.22, 0.03), tw = 0.105, th = 0.040
  loose(0.05, 0.15, V(0.112, h + 0.01, 0.074), V(0.75, 0.75, 0.5), [6, -4, 8], () => {
    const n = V(0, 1, 0).transformDirection(TM); wrap.sheet(5, 2, (i, j) => { const x = [-0.5, -0.46, 0, 0.46, 0.5][i], y = (j - 0.5) * ((i === 0 || i === 4) ? 0.8 : 1); return { p: V(x * tw, 0, -y * th).applyMatrix4(TM), n, c: WHITE, m: [0.6, 0.4], t: [(x + 0.5) * 500 / AW, (y + 0.5) * 176 / AH, 1] } })
    wrap.tube([V(0.01, h + 0.02, 0.01), V(0.02, h + 0.022, 0.05), V(-tw * 0.47, 0.001, 0).applyMatrix4(TM)], 0.0011, GOLD, SATIN, 5)
  })
  const wg = wrap.geometry(true), wm = solid(wg, printed(tex, { both: true }), 'wrapping'); wm.frustumCulled = false
  const P = wg.attributes.position.array, N = wg.attributes.normal.array, T = wg.attributes.pic.array, P0 = P.slice(), N0 = N.slice(), T0 = T.slice(), I = wg.index.array
  // which triangles belong to which piece, so that only moving pieces need new normals
  for (const p of pieces) p.tri = []; { const own = new Uint8Array(wrap.count); pieces.forEach((p, k) => own.fill(k, p.from, p.to)); for (let q = 0; q < I.length; q += 3) pieces[own[I[q]]].tri.push(I[q], I[q + 1], I[q + 2]) }

  /* the box */
  const w = W - 0.004, d = DP - 0.004, wall = 0.004, hb = H - 0.004, body = new Mesh3(), lid = new Mesh3(), CARD = [0.85, 0.35], front = (f, u, v) => f === 4 ? [u, 1 - (1104 - v * 304) / AH, 1] : null
  body.box(w - 0.006, hb, d - 0.006, 0.0015, KRAFT, CARD, at(0, hb / 2, 0), { skip: [2], pic: front })
  { const iw = w / 2 - 0.003 - wall, id = d / 2 - 0.003 - wall, warm = col(0xffcf7a), pt = [V(-iw, 0, id), V(iw, 0, id), V(iw, 0, -id), V(-iw, 0, -id)], ow = iw + wall, od = id + wall, qt = [V(-ow, 0, od), V(ow, 0, od), V(ow, 0, -od), V(-ow, 0, -od)]
    for (let k = 0; k < 4; k++) { const a = pt[k], b = pt[(k + 1) % 4], n = V(-(b.z - a.z), 0, b.x - a.x).normalize().negate(); if (n.dot(a) > 0) n.negate(); body.sheet(2, 4, (i, j) => ({ p: (i ? b : a).clone().setY([hb, hb * 0.6, hb * 0.25, wall][j]), n, c: warm, m: CARD, ao: [0.9, 0.6, 0.45, 0.35][j] })); body.sheet(2, 2, (i, j) => ({ p: ((j ? qt : pt)[(k + i) % 4]).clone().setY(hb), n: V(0, 1, 0), c: KRAFT, m: CARD }), { flip: true }) }
    // crumpled tissue at the bottom
    body.sheet(12, 9, (i, j) => { const x = i / 11 * 2 - 1, z = j / 8 * 2 - 1; return { p: V(x * iw, 0.045 + 0.016 * Math.sin(i * 2.7 + j * 1.3) * Math.cos(j * 2.1 - i) + 0.03 * Math.max(x * x, z * z), -z * id), c: col(0xfdf4e2), m: [0.8, 0.8], ao: 0.8 } }) }
  const lh = 0.036; lid.box(w, lh, d, 0.002, KRAFT, CARD, at(0, 0, 0), { skip: [3], pic: (f, u, v, z) => f === 2 ? [u, 1 - (1104 - (1 - z) * 304) / AH, 1] : null }); lid.box(w - 0.005, lh, d - 0.005, 0.001, col(0xb98a52), CARD, at(0, -0.003, 0), { skip: [3] })
  { const from = lid.i.length / 2; for (let q = from; q < lid.i.length; q += 3) { const a = lid.i[q]; lid.i[q] = lid.i[q + 1]; lid.i[q + 1] = a } for (let q = lid.n.length / 2; q < lid.n.length; q++) lid.n[q] *= -1 }
  const card = printed(tex), box = solid(body.geometry(), card, 'box'), top = solid(lid.geometry(), card, 'lid')
  /* glow: a soft cone of light that needs no lamp */
  const GU = { k: { value: 0 }, t: { value: 0 } }, cone = new Mesh3()
  cone.sheet(28, 8, (i, j) => { const a = -i / 28 * TAU, u = j / 7, q = 1 / Math.max(Math.abs(Math.cos(a)) / 0.165, Math.abs(Math.sin(a)) / 0.118), r = mix(mix(q, 0.13, u * 0.6), 0.34, u); return { p: V(Math.cos(a) * r, 0.192 + u * 0.5, Math.sin(a) * r), c: WHITE, t: [i / 28, u, 1] } }, { loop: true })
  cone.sheet(2, 2, (i, j) => ({ p: V((i - 0.5) * 0.33, 0.085, (0.5 - j) * 0.235), n: V(0, 1, 0), c: WHITE, t: [i, j, 2] }))
  const glow = new THREE.Mesh(cone.geometry(), new THREE.ShaderMaterial({ uniforms: GU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'attribute vec3 pic; varying vec3 vP, vN, vE; void main(){ vP = pic; vec4 e = modelViewMatrix * vec4(position, 1.); vE = -e.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * e; }',
    fragmentShader: `uniform float k, t; varying vec3 vP, vN, vE; void main(){ float a;
      if (vP.z > 1.5) { vec2 q = vP.xy * 2. - 1.; a = .55 * (1. - smoothstep(.2, 1.15, length(q))); }
      else { float f = abs(dot(normalize(vN), normalize(vE))), h = vP.y; a = pow(f, 2.2) * pow(1. - h, 1.7) * (.34 + .06 * sin(vP.x * 37.7 + t * .9) + .04 * sin(vP.x * 69.1 - t * 1.4)); }
      gl_FragColor = vec4(vec3(1., .62, .22) * a * k, 1.);
      #include <colorspace_fragment>
    }` })); glow.name = 'glow'; glow.visible = false; glow.renderOrder = 3
  group.add(wm, box, top, glow)

  /* motion */
  const p3 = V(), q3 = V(), Q = new THREE.Quaternion(), E = new THREE.Euler(), C = V(); let done = -1
  function place (pc, p) {
    const { from, to } = pc
    if (p <= 0 || p >= 1) { for (let i = from * 3; i < to * 3; i++) { P[i] = p <= 0 ? P0[i] : 0; N[i] = N0[i] } return }
    if (pc.kind === 'paper') {
      const { s, away, L, q } = pc, peel = smooth(0, 0.5, p) * L * 1.03, fly = clamp((p - 0.38) / 0.62, 0, 1), r0 = pc.r * (1 + 1.1 * fly), size = 1 - smooth(0.72, 1, fly), a0 = pc.mid + away * (L * 0.75)
      C.copy(s.o).addScaledVector(s.a, a0).addScaledVector(s.b, pc.bc); Q.setFromEuler(E.set(pc.turn[0] * fly * fly, pc.turn[1] * fly * fly, pc.turn[2] * fly * fly))
      for (let i = from, k = 0; i < to; i++, k += 3) {
        const x = (q[k] - pc.mid) * away; let along = x, up = 0
        if (x < peel) { const l = peel - x, r = r0 + l * 0.035, t = l / r; along = peel - r * Math.sin(t); up = r * (1 - Math.cos(t)) }
        p3.copy(s.o).addScaledVector(s.a, pc.mid + along * away).addScaledVector(s.b, q[k + 1]).addScaledVector(s.n, up + pc.lift + 0.004 * Math.min(1, p * 8)).sub(C).multiplyScalar(size).applyQuaternion(Q).add(C).addScaledVector(pc.vel, fly * 0.75); p3.y -= 1.0 * fly * fly
        P[i * 3] = p3.x; P[i * 3 + 1] = p3.y; P[i * 3 + 2] = p3.z
      }
    } else if (pc.kind === 'band') {
      const k = smooth(0, 0.4, p), size = 1 - smooth(0.74, 1, p)
      for (let j = 0; j < pc.NR; j++) {
        const u = j / (pc.NR - 1), a = u * 7.5 * pc.spin + p * 5 + pc.sw, r = 0.05 + 0.03 * u // a springy curl that leaps outwards and drops
        q3.set(0, h + 0.10 * Math.sin(p * Math.PI) - 0.55 * p * p + Math.sin(a) * r, 0).addScaledVector(pc.dir, pc.half * 0.6 + 0.75 * p + u * 0.22 + Math.cos(a) * r)
        for (let i = 0; i < 5; i++) { const o = (from + j * 5 + i) * 3, w = [-0.5, -0.4, 0, 0.4, 0.5][i] * rw; for (let c = 0; c < 3; c++) { const f = q3.getComponent(c) + pc.side.getComponent(c) * (w * size + (u - 0.5) * 0.06); P[o + c] = mix(P0[o + c], size < 1 ? mix(q3.getComponent(c) - pc.dir.getComponent(c) * u * 0.2, f, size) : f, k) } }
      }
    } else {
      const size = 1 - smooth(0.74, 1, p), f = p * p * (1.6 - 0.6 * p); Q.setFromEuler(E.set(pc.turn[0] * f, pc.turn[1] * f, pc.turn[2] * f))
      for (let i = from * 3; i < to * 3; i += 3) { p3.set(P0[i], P0[i + 1], P0[i + 2]).sub(pc.c).multiplyScalar(size).applyQuaternion(Q).add(pc.c).addScaledVector(pc.vel, p * 0.62); p3.y -= 0.75 * p * p; P[i] = p3.x; P[i + 1] = p3.y; P[i + 2] = p3.z }
    }
    // normals of this piece
    N.fill(0, from * 3, to * 3); const t = pc.tri
    for (let q = 0; q < t.length; q += 3) { const a = t[q] * 3, b = t[q + 1] * 3, c = t[q + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const o of [a, b, c]) { N[o] += x; N[o + 1] += y; N[o + 2] += z } }
  }
  const START = (s, c, away) => Math.min(...pieces.filter((p) => p.kind === 'paper' && p.s === s && Math.abs(p.bc - c) < s.lb / s.cuts * 1.2).map((p) => p.t0))
  for (const pc of pieces) if (pc.kind === 'paper') pc.white = START(pc.s, pc.bc)
  const api = {
    group, size: [W, H, DP],
    tear (k) {
      k = clamp(k, 0, 1); if (k === done) return
      for (const pc of pieces) {
        const p = clamp((k - pc.t0) / pc.dur, 0, 1); if (p === pc.was) { if (pc.kind !== 'paper' || pc.pale === k > pc.white) continue } else { place(pc, p); pc.was = p }
        if (pc.kind === 'paper' && pc.pale !== k > pc.white) { pc.pale = k > pc.white; for (let i = pc.from, q = 2; i < pc.to; i++, q += 3) if (pc.q[q]) T[i * 3 + 2] = pc.pale ? 0 : 1; wg.attributes.pic.needsUpdate = true }
      }
      wg.attributes.position.needsUpdate = wg.attributes.normal.needsUpdate = true; wm.visible = k < 1; done = k
    },
    open (k) {
      k = clamp(k, 0, 1); const a = smooth(0, 0.45, k), b = smooth(0.32, 1, k), y0 = hb - lh / 2 + 0.004, x1 = W / 2 + 0.028
      top.position.set(x1 * b + 0.16 * Math.sin(b * Math.PI), mix(y0 + 0.13 * a, W / 2 - 0.006, b * b) + 0.05 * Math.sin(b * Math.PI), 0); top.rotation.set(0.05 * Math.sin(b * Math.PI), 0, 0.10 * a * (1 - b) - (Math.PI / 2 - 0.10) * b)
      GU.k.value = smooth(0.04, 0.6, k); glow.visible = k > 0.03
    },
    update (dt) { GU.t.value += dt },
    reset () { api.tear(0); api.open(0) },
  }
  api.reset(); return api
}

/* ---------- bench, shelter, kit box ---------- */
function buildBench (mat, glassMat) {
  const group = new THREE.Group(), seatY = 0.47, length = 2.5, b = new Mesh3(), WOOD = [0.62, 0.35], wood = [col(0xb9793f), col(0xc6874a), col(0xad6e38)], METAL = [0.4, 0.2], blue = col(0x1b47a0), dark = col(0x20262f); group.name = 'bench'
  const plank = (y, z, w, tilt, k, lift = 0) => b.box(length, 0.036, w, 0.008, wood[k % 3], WOOD, at(0, y, z, tilt, 0, 0))
  plank(seatY - 0.018, 0.155, 0.125, 0, 0); plank(seatY - 0.018, 0.015, 0.125, 0, 1); plank(seatY - 0.018, -0.125, 0.125, 0, 2)
  plank(seatY + 0.235, -0.262, 0.12, Math.PI / 2 - 0.16, 1); plank(seatY + 0.385, -0.288, 0.12, Math.PI / 2 - 0.16, 0)
  for (const x of [-length / 2 + 0.22, 0, length / 2 - 0.22]) {
    b.tube([V(x, 0.02, 0.19), V(x, seatY - 0.07, 0.19), V(x, seatY - 0.045, 0.165), V(x, seatY - 0.045, -0.20), V(x, seatY + 0.05, -0.245), V(x, seatY + 0.46, -0.325)], 0.019, blue, METAL, 7); b.tube([V(x, 0.02, -0.24), V(x, seatY - 0.05, -0.19)], 0.019, blue, METAL, 7)
    for (const z of [0.19, -0.24]) b.box(0.075, 0.02, 0.075, 0, dark, METAL, at(x, 0.01, z)); b.tube([V(x, 0.14, 0.19), V(x, 0.14, -0.228)], 0.012, blue, METAL, 6)
  }
  // a little snow where nobody sits
  b.snow(0.62, 0.16, 0.035, at(-0.92, seatY, -0.10), 1); b.snow(0.40, 0.14, 0.030, at(1.03, seatY, -0.11), 3); b.snow(2.3, 0.05, 0.032, at(0, seatY + 0.443, -0.297), 5, 24, 5); b.snow(0.5, 0.26, 0.04, at(-1.1, 0, 0.27), 2); b.snow(0.36, 0.2, 0.035, at(1.16, 0, 0.24), 4)
  // water bottles
  const bottle = (x, y, z, c, tip = 0, turn = 0) => { const w = [0.22, 0.6], P = [c, w], C = [col(0xf4f6fa), [0.35, 0.3]], K = [blue, [0.4, 0.3]]; b.lathe([[0.001, 0, ...P], [0.031, 0.001, ...P], [0.035, 0.008, ...P], [0.035, 0.055, ...P], [0.0355, 0.056, ...C], [0.0355, 0.115, ...C], [0.035, 0.116, ...P], [0.033, 0.150, ...P], [0.027, 0.170, ...P], [0.0275, 0.171, ...K], [0.0275, 0.190, ...K], [0.012, 0.196, ...K], [0.011, 0.215, ...C], [0.001, 0.218, ...C]], at(x, y + (tip ? 0.035 : 0), z, 0, turn, tip), 10) }
  bottle(0.72, seatY, 0.02, col(0x7fc4ee)); bottle(0.815, seatY, -0.05, col(0x7fc4ee)); bottle(-0.62, 0.0, 0.30, col(0x7fc4ee)); bottle(0.66, 0.0, 0.34, col(0xe04a3c), Math.PI / 2, 0.5)
  group.add(solid(b.geometry(), mat, 'bench'))

  /* shelter: a curved clear hood behind and above */
  const shelter = new THREE.Group(), s = new Mesh3(), hood = new Mesh3(), L2 = length / 2 + 0.12, alu = col(0xd5dbe4); shelter.name = 'shelter'
  const arc = (u) => { const a = u * 1.95; return V(0, 0.10 + 1.02 * Math.min(u / 0.45, 1) + (u > 0.45 ? 0.95 * Math.sin((u - 0.45) / 0.55 * Math.PI / 2) : 0), -0.62 + (u > 0.45 ? 1.02 * (1 - Math.cos((u - 0.45) / 0.55 * Math.PI / 2)) : 0) + 0 * a) }, NA = 11, pts = Array.from({ length: NA }, (_, i) => arc(i / (NA - 1)))
  for (const x of [-L2, 0, L2]) s.tube([V(x, 0, -0.62), ...pts.map((p) => p.clone().setX(x))], 0.022, alu, METAL, 7)
  for (const u of [0, 0.45, 1]) { const p = arc(u); s.tube([V(-L2, p.y, p.z), V(L2, p.y, p.z)], 0.016, alu, METAL, 6) }
  s.box(L2 * 2, 0.20, 0.03, 0, blue, METAL, at(0, 0.10, -0.63))
  s.sheet(24, 7, (i, j) => { // snow lying on the curve of the roof
    const x = i / 23 * 2 - 1, v = j / 6, t = mix(0.95 + 0.10 * Math.sin(x * 9), 1.54, v), e = 0.055 * Math.sqrt(Math.max(0, 1 - x ** 8)) * Math.sqrt(Math.max(0, 1 - (v * 2 - 1) ** 4)) * (0.8 + 0.2 * Math.sin(x * 11 + v * 3)) + 0.004
    return { p: V(x * (L2 - 0.02), 1.12 + 0.95 * Math.sin(t) + Math.sin(t) * e, -0.62 + 1.02 * (1 - Math.cos(t)) - Math.cos(t) * e), c: col(0xf4f8ff), m: [0.95, 0.9] }
  }, { flip: true })
  hood.sheet(2, NA, (i, j) => ({ p: pts[j].clone().setX((i ? 1 : -1) * L2), c: col(0xbfe0ff), m: [0.08, 0.1] }))
  shelter.add(solid(s.geometry(), mat, 'shelter-frame')); { const g = new THREE.Mesh(hood.geometry(), glassMat); g.name = 'shelter-glass'; g.renderOrder = 2; shelter.add(g) } group.add(shelter)

  /* kit box with a folded towel: his leg rests on it */
  const stool = new THREE.Group(), k = new Mesh3(), kw = 0.48, kh = 0.30, kd = 0.36, red = col(0xc4141f), white = col(0xf1f3f6); stool.name = 'stool'
  k.box(kw, kh, kd, 0.022, red, [0.42, 0.3], at(0, kh / 2 + 0.012, 0)); k.box(kw + 0.012, 0.022, kd + 0.012, 0.008, white, [0.42, 0.3], at(0, kh * 0.74, 0)); for (const x of [-1, 1]) { k.box(0.045, 0.06, 0.016, 0, alu, METAL, at(x * 0.13, kh * 0.74, kd / 2 + 0.008)); for (const z of [-1, 1]) k.box(0.05, 0.024, 0.05, 0, dark, METAL, at(x * (kw / 2 - 0.05), 0.012, z * (kd / 2 - 0.05))) }
  k.box(0.10, 0.034, 0.012, 0, white, [0.5, 0.3], at(0, kh * 0.38, kd / 2 + 0.001)); k.box(0.034, 0.10, 0.012, 0, white, [0.5, 0.3], at(0, kh * 0.38, kd / 2 + 0.0012)); for (const x of [-1, 1]) k.tube([V(x * (kw / 2), kh * 0.62, -0.06), V(x * (kw / 2 + 0.03), kh * 0.60, -0.05), V(x * (kw / 2 + 0.03), kh * 0.60, 0.05), V(x * (kw / 2), kh * 0.62, 0.06)], 0.010, dark, METAL, 6)
  for (let i = 0; i < 2; i++) k.box(0.36 - i * 0.012, 0.024, 0.27 - i * 0.01, 0.011, i ? white : col(0xdfe9f7), [0.95, 0.8], at(0, kh + 0.022 + i * 0.022, 0, 0, i * 0.03, 0)); k.box(0.362, 0.0246, 0.03, 0.010, blue, [0.95, 0.8], at(0, kh + 0.0445, 0.085, 0, 0.03, 0))
  stool.add(solid(k.geometry(), mat, 'stool')); stool.topY = kh + 0.056; stool.position.set(0, 0, 0.78); group.add(stool)
  return { group, seatY, length, shelter, stool }
}

/* ---------- ice pack: a gel cushion full of cubes, hanging over the ankle ---------- */
function buildIce (mat) {
  const m = new Mesh3(), group = new THREE.Group(), R0 = 0.101, A = 0.112, B = 0.088, gel = col(0x2f8fe0), deep = col(0x1a5cb4), cube = col(0xa9dcff), CX = 0.056, CZ = 0.0587, NU = 41, NV = 31; group.name = 'ice'
  const lay = (x, z, hgt) => { const l = Math.hypot(x, z) || 1e-6, a = l / (R0 + 0.010), r = R0 + hgt; return V(x / l * Math.sin(a) * r, Math.cos(a) * r - R0, z / l * Math.sin(a) * r) } // bends the flat cushion over the ball
  // four by three soft pillows, each with an ice cube showing through, inside a welded rim
  const cell = (x, c, n) => { const u = x / c + n / 2, f = Math.abs(u - Math.floor(u) - 0.5) * 2; return u < 0 || u > n ? 0 : 1 - f ** 4 }
  const round = (u, v) => { const l = Math.max(Math.abs(u), Math.abs(v)), q = 0.80, k = l > q ? 1 - 0.09 * smooth(q, 1, Math.min(Math.abs(u), Math.abs(v))) : 1; return [u * k, v * k] }
  for (const up of [1, 0]) { const nu = up ? NU : 13, nv = up ? NV : 11; m.sheet(nu, nv, (i, j) => {
    const [u, v] = round(i / (nu - 1) * 2 - 1, 1 - j / (nv - 1) * 2), x = u * A * 1.1, z = v * B * 1.1, a = cell(x, CX * 0.98, 4), b = cell(z, CZ, 3), k = a * b, rim = Math.max(Math.abs(u), Math.abs(v)) > 0.915, core = smooth(0.55, 0.9, k)
    return { p: lay(x, z, up ? 0.004 + 0.021 * Math.sqrt(k) : 0.0015), c: rim ? deep : gel.clone().lerp(deep, 0.6 * (1 - Math.min(1, k * 2))).lerp(cube, core * 0.8), m: [rim ? 0.32 : 0.13, 0.8], ao: rim ? 0.95 : mix(0.6, 1, Math.min(1, k * 1.6)), glow: 0.06 }
  }, { flip: !up }) }
  group.add(solid(m.geometry(), mat, 'ice')); return { group }
}

export function createGiftProps ({ canvasTex, renderer }) {
  const plain = printed(null), glass = new THREE.MeshStandardMaterial({ color: 0xcfe6ff, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })
  const controller = { group: new THREE.Group() }; controller.group.name = 'controller'
  const present = buildPresent(canvasTex), bench = buildBench(plain, glass), ice = buildIce(plain)
  const ready = preload().then(([buf, map]) => { controller.group.add(buildController(buf, map, renderer)) })
  return { ready, bench, ice, present, controller }
}
