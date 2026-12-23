/*
  goal.js — goal frame, net and the snow lying on things.
  The net is one mesh of camera-facing cords shaded as round string. Cords never get thinner than about
  a pixel (they fade instead), so the net does not flicker from the shooting spot and is chunky up close.
*/
import * as THREE from './lib/three.module.js'

const rng = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
/** joins geometries (positions, normals, indices) into one */
export function merge (list) {
  const P = [], N = [], I = []
  for (const g of list) { const b = P.length / 3; for (const v of g.attributes.position.array) P.push(v); for (const v of g.attributes.normal.array) N.push(v); for (const i of g.index.array) I.push(b + i) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); return g
}

export function buildGoal ({ world, W, H, D }) {
  /* ---------- frame ---------- */
  const R = 0.078, r2 = 0.036, hw = W / 2
  const tube = (r, l, x, y, z, ax) => { const g = new THREE.CylinderGeometry(r, r, l, r > 0.05 ? 20 : 8, 1, true); if (ax === 'x') g.rotateZ(Math.PI / 2); if (ax === 'z') g.rotateX(Math.PI / 2); return g.translate(x, y, z) }
  const knob = (r, x, y, z) => new THREE.SphereGeometry(r, 20, 12).translate(x, y, z)
  const parts = [tube(R, W, 0, H, 0, 'x')]
  for (const s of [-1, 1]) parts.push(tube(R, H, s * hw, H / 2, 0), knob(R, s * hw, H, 0), tube(r2, H, s * hw, H / 2, -D), tube(r2, D, s * hw, H, -D / 2, 'z'), knob(r2, s * hw, H, -D))
  parts.push(tube(r2, W, 0, 0.03, -D, 'x'))
  const frame = new THREE.Mesh(merge(parts), new THREE.MeshStandardMaterial({ color: 0xfbfaf6, roughness: 0.2, envMapIntensity: 2.2, emissive: 0x1a1c22 }))
  frame.castShadow = true; world.add(frame)

  /* ---------- net ---------- */
  const NX = Math.round(W / 0.16), NY = Math.round(H / 0.16), NZ = Math.round(D / 0.16)
  const P = [], T = [], S = [], I = [], node = [] // node: back-net grid point per vertex, -1 elsewhere
  const cord = (n, at, id) => { // at(i) → point i of n + 1 along the cord
    const base = S.length
    for (let i = 0; i <= n; i++) {
      const p = at(i), a = at(Math.max(0, i - 1)), b = at(Math.min(n, i + 1)), l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
      for (const s of [-1, 1]) { P.push(...p); T.push((b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l); S.push(s); node.push(id ? id(i) : -1) }
      if (i < n) { const k = base + i * 2; I.push(k, k + 1, k + 2, k + 2, k + 1, k + 3) }
    }
  }
  const X = (i) => -hw + W * i / NX, Y = (j) => H * j / NY, Z = (k) => -D * k / NZ
  const sag = (x, z) => -0.05 * Math.sin(Math.PI * (x / W + 0.5)) * Math.sin(Math.PI * -z / D)
  for (let i = 1; i < NX; i++) { cord(NY, (j) => [X(i), Y(j), -D], (j) => j * (NX + 1) + i); cord(NZ, (k) => [X(i), H + sag(X(i), Z(k)), Z(k)]) }
  for (let j = 1; j < NY; j++) { cord(NX, (i) => [X(i), Y(j), -D], (i) => j * (NX + 1) + i); for (const s of [-1, 1]) cord(1, (k) => [s * hw, Y(j), -D * k]) }
  for (let k = 1; k < NZ; k++) { cord(NX, (i) => [X(i), H + sag(X(i), Z(k)), Z(k)]); for (const s of [-1, 1]) cord(1, (j) => [s * hw, H * j, Z(k)]) }
  const geo = new THREE.BufferGeometry(), push = new THREE.BufferAttribute(new Float32Array(S.length), 1)
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('along', new THREE.Float32BufferAttribute(T, 3)); geo.setAttribute('edge', new THREE.Float32BufferAttribute(S, 1)); geo.setAttribute('push', push); geo.setIndex(I)
  push.setUsage(THREE.DynamicDrawUsage)
  const res = { value: 1600 }
  const net = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uRes: res },
    vertexShader: `attribute vec3 along; attribute float edge, push; uniform float uRes; varying float vS, vA, vL, vK;
      void main () {
        vec4 v = modelViewMatrix * vec4(position + vec3(0., 0., push), 1.);
        vec3 t = mat3(modelViewMatrix) * along, eye = normalize(-v.xyz), s = cross(t, eye); s /= max(length(s), .05);
        float px = -v.z * 2. / (projectionMatrix[1][1] * uRes), r = .0105, w = max(r, px * .62);
        vA = min(1., r / w * 1.1); vS = edge;
        vec3 l = normalize(mat3(viewMatrix) * vec3(.35, .75, .55)); vL = dot(s, l); vK = max(dot(eye, l), 0.);
        v.xyz += s * edge * w; gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: `varying float vS, vA, vL, vK;
      void main () {
        float d = max(vS * vL + sqrt(max(1. - vS * vS, 0.)) * vK, 0.);
        gl_FragColor = vec4(vec3(.20, .23, .30) + vec3(.62, .58, .50) * d, vA * .92);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  net.frustumCulled = false; world.add(net)

  // the back net is a sheet of springs; edges stay tied to the frame
  const n = (NX + 1) * (NY + 1), vel = new Float32Array(n), off = new Float32Array(n), tie = new Float32Array(n)
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) tie[j * (NX + 1) + i] = Math.min(1, 2.4 * Math.sin(Math.PI * i / NX)) * Math.min(1, 2 * Math.sin(Math.PI * j / NY))
  let calm = true
  function netHit (x, y, power) {
    calm = false
    for (let i = 0; i < n; i++) { const dx = X(i % (NX + 1)) - x, dy = Y(Math.floor(i / (NX + 1))) - y; vel[i] -= Math.exp(-(dx * dx + dy * dy) / 0.7) * power * 7 * tie[i] }
  }
  function updateNet (dt) {
    if (calm) return
    const damp = Math.pow(0.04, dt); let most = 0
    for (let i = 0; i < n; i++) { vel[i] = (vel[i] - off[i] * 60 * dt) * damp; off[i] += vel[i] * dt; most = Math.max(most, Math.abs(off[i]) + Math.abs(vel[i]) * 0.1) }
    if (most < 0.0008) { calm = true; off.fill(0); vel.fill(0) }
    for (let v = 0; v < node.length; v++) if (node[v] >= 0) push.array[v] = off[node[v]]
    push.needsUpdate = true
  }
  return { netHit, updateNet, res }
}

/* ---------- lying snow: long lumpy drifts, each a loft along a line ---------- */
export function buildSnow ({ world, W, H }) {
  const r = rng(5), list = []
  // from, to: ends of the line; wid / hgt: [least, most]; lump: length of a lump; under: how far it curls below the edge
  const drift = (from, to, { wid, hgt, lump, step, under = 0.2, around = 7 }) => {
    const len = Math.hypot(to[0] - from[0], to[2] - from[2]), n = Math.round(len / step), ux = (to[0] - from[0]) / len, uz = (to[2] - from[2]) / len, h = new Float32Array(n + 1), w = new Float32Array(n + 1), c = new Float32Array(n + 1)
    for (let x = -lump; x < len + lump; x += lump * (0.45 + r() * 0.5)) {
      const a = 0.35 + r() * 0.65, b = 0.4 + r() * 0.6, rad = lump * (0.7 + r() * 0.7), side = r() - 0.5
      for (let i = Math.max(0, Math.ceil((x - rad) / step)); i <= Math.min(n, (x + rad) / step); i++) { const d = (i * step - x) / rad, q = Math.sqrt(Math.max(0, 1 - d * d)); h[i] = Math.max(h[i], a * q); w[i] = Math.max(w[i], b * q); c[i] += side * q * 0.3 }
    }
    const P = [], I = [], m = around + 1
    for (let i = 0; i <= n; i++) {
      const soft = (f) => (f[Math.max(0, i - 1)] + 2 * f[i] + f[Math.min(n, i + 1)]) / 4, end = Math.min(1, Math.min(i, n - i) * step / (lump * 0.6)), k = Math.sqrt(end * (2 - end))
      const hh = (hgt[0] + (hgt[1] - hgt[0]) * soft(h)) * k, ww = (wid[0] + (wid[1] - wid[0]) * soft(w)) * k, off = soft(c) * wid[0]
      for (let j = 0; j < m; j++) { const a = -under + (Math.PI + 2 * under) * j / around, s = Math.cos(a) * ww + off; P.push(from[0] + ux * i * step - uz * s, from[1] + Math.sin(a) * (a < 0 || a > Math.PI ? 0.09 : hh), from[2] + uz * i * step + ux * s) }
      if (i < n) for (let j = 0; j < around; j++) { const k0 = i * m + j; I.push(k0, k0 + 1, k0 + m, k0 + m, k0 + 1, k0 + m + 1) }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); list.push(g)
  }
  drift([-W / 2 - 0.05, H + 0.045, 0], [W / 2 + 0.05, H + 0.045, 0], { wid: [0.055, 0.085], hgt: [0.045, 0.115], lump: 0.17, step: 0.045, under: 0.35 })
  drift([-24, 0.97, -5], [24, 0.97, -5], { wid: [0.13, 0.19], hgt: [0.05, 0.19], lump: 0.42, step: 0.11, under: 0.3 })
  drift([-24, -0.03, -4.45], [24, -0.03, -4.45], { wid: [0.3, 0.72], hgt: [0.1, 0.36], lump: 0.75, step: 0.18, under: 0 })
  for (const s of [-1, 1]) { drift([s * 24, 0.97, -5], [s * 24, 0.97, 34], { wid: [0.13, 0.19], hgt: [0.05, 0.19], lump: 0.5, step: 0.24, around: 5 }); drift([s * 23.5, -0.03, -4], [s * 23.5, -0.03, 34], { wid: [0.3, 0.7], hgt: [0.1, 0.34], lump: 0.8, step: 0.34, under: 0, around: 5 }) }
  drift([-24, -0.03, 34.6], [24, -0.03, 34.6], { wid: [0.4, 0.9], hgt: [0.2, 0.6], lump: 1, step: 0.25, under: 0, around: 5 })
  const m = new THREE.Mesh(merge(list), new THREE.MeshLambertMaterial({ color: 0xe6eefc, side: THREE.DoubleSide })); world.add(m)
}

/* ---------- falling snow: moved entirely on the graphics chip, in a box that follows the camera ---------- */
export function buildSnowfall ({ scene, count = 900 }) {
  const r = rng(21), P = new Float32Array(count * 3), S = new Float32Array(count * 2)
  for (let i = 0; i < count; i++) { P[i * 3] = r(); P[i * 3 + 1] = r(); P[i * 3 + 2] = r(); S[i * 2] = r(); S[i * 2 + 1] = r() }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('kind', new THREE.BufferAttribute(S, 2))
  const u = { uT: { value: 0 }, uRes: { value: 1600 }, uC: { value: new THREE.Vector3() } }
  const m = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: u,
    vertexShader: `attribute vec2 kind; uniform float uT, uRes; uniform vec3 uC; varying float vA, vB;
      const vec3 BOX = vec3(17., 11., 21.);
      void main () {
        vec3 p = position * BOX; p.y -= uT * (.75 + .7 * kind.x); p.x += sin(uT * (.5 + kind.y) + kind.x * 40.) * .35; p.z += cos(uT * (.4 + kind.x) + kind.y * 40.) * .25;
        vec3 c = uC + vec3(0., 1.5, 0.), q = mod(p - c, BOX) - BOX * .5, w = c + q;
        vec3 e = abs(q) / (BOX * .5);
        vec4 v = viewMatrix * vec4(w, 1.); float z = max(-v.z, .05), f = projectionMatrix[1][1] * uRes * .5;
        float size = mix(.022, .07, kind.y * kind.y) * f / z, blur = max(0., 1. / z - .22) * f * .04, total = size + blur;
        vA = .92 * pow(size / total, .8) * min(1., total * .5) * (1. - smoothstep(.8, 1., max(e.x, max(e.y, e.z)))) * smoothstep(.25, .6, z) * step(.0, w.y);
        vB = clamp(blur / total, 0., 1.);
        gl_PointSize = clamp(total, 2., uRes * .07); gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: `varying float vA, vB;
      void main () {
        float d = length(gl_PointCoord - .5) * 2.; float a = 1. - smoothstep(mix(.45, .62, vB), 1., d);
        gl_FragColor = vec4(vec3(.80, .85, .95), a * vA);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  m.frustumCulled = false; m.renderOrder = 5; scene.add(m)
  return { points: m, uniforms: u, setLevel (l) { g.setDrawRange(0, Math.round(count * [1, 0.8, 0.6, 0.4][Math.min(3, l)])) } }
}
