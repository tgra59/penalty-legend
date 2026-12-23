/*
  toykit.js — shared kit for the toy figures: one mesh builder and one "vinyl toy" material.

  Every vertex carries, next to its colour, a `fin` (finish) vector:
    x  occlusion      1 = open, 0 = deep in a crease (computed once at startup, in the rest pose)
    y  roughness      0.15 wet gloss … 0.95 felt
    z  translucency   how softly light creeps round the form (skin ≈ 0.9, vinyl ≈ 0.25)
    w  free           body.js uses it for the stripes across the chest
  so a whole figure (cloth, skin, gloss, fur) is a single draw call.
*/
import * as THREE from './lib/three.module.js'

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
export const mix = (a, b, t) => a + (b - a) * t
export const col = (h) => new THREE.Color(h)

// finishes: [roughness, translucency]
export const FIN = {
  vinyl: [0.44, 0.3], skin: [0.41, 0.9], gloss: [0.17, 0.1], sock: [0.62, 0.4], felt: [0.92, 0.55], fur: [0.95, 0.9],
  rubber: [0.5, 0.5], hair: [0.6, 0.3], eye: [0.07, 0], lace: [0.6, 0.4], sole: [0.42, 0.25],
}

/* ---------- the shoulder ---------- */
/*
  Joints alone cannot bend a shoulder: whatever the weights, cloth folds in on itself above a raised arm. So the shirt
  round the shoulder follows a soft surface that is worked out for the arm as it really is: ribcage + trapezius + upper
  arm, melted together. Same formula twice: here for the mesh, in SHOULDER_GLSL for every frame.
  Lengths are in units of the rig scale, seen from the chest joint, on the wearer's left (x > 0).
  S = shoulder joint, D = direction of the upper arm, t = thickness of the torso
*/
export function shoulderDist (x, y, z, S, D, t) {
  const up = D.y * 0.5 + 0.5, w = smooth(0.35, 1, up), sq = Math.sqrt
  const ax = 0.168 * t, ay = 0.106, az = 0.121 * t, ex = x / ax, ey = Math.max(y - 0.19, 0) / ay, ez = z / az, k = sq(ex * ex + ey * ey + ez * ez) + 1e-4
  const chest = k * (k - 1) / sq(ex * ex / ax / ax + ey * ey / ay / ay + ez * ez / az / az + 1e-6)
  const rod = (ax, ay, az, bx, by, bz, ra, rb) => { const X = bx - ax, Y = by - ay, Z = bz - az, px = x - ax, py = y - ay, pz = z - az, h = clamp((px * X + py * Y + pz * Z) / (X * X + Y * Y + Z * Z), 0, 1), dx = px - X * h, dy = py - Y * h, dz = pz - Z * h; return sq(dx * dx + dy * dy + dz * dz) - ra - (rb - ra) * h }
  const trap = rod(0.055, 0.256, -0.006, S.x - 0.034, S.y - 0.006 + 0.028 * w, -0.004, 0.036 * t, 0.043 * t)
  const arm = rod(S.x + D.x * 0.03, S.y + D.y * 0.03, S.z + D.z * 0.03, S.x + D.x * 0.16, S.y + D.y * 0.16, S.z + D.z * 0.16, 0.066 * t, 0.0685 * t)
  return smin(smin(chest, trap, 0.05), arm, mix(0.045, 0.075, w) * (1 - 0.7 * w * smooth(-0.02, 0.04, y - S.y)))
}
const SHOULDER_GLSL = `
  attribute vec2 cloth; uniform mat4 shTo, shBack; uniform vec3 shS[2], shD[2]; uniform vec2 shK; varying vec4 vCloth;
  float shRod(vec3 p, vec3 a, vec3 b, float ra, float rb){ vec3 d = b - a, q = p - a; float h = clamp(dot(q, d) / dot(d, d), 0., 1.); return length(q - d * h) - mix(ra, rb, h); }
  float shMin(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
  vec2 shDist(vec3 p, vec3 S, vec3 D){
    float t = shK.y, w = smoothstep(.35, 1., D.y * .5 + .5); vec3 r = vec3(.168 * t, .106, .121 * t), e = vec3(p.x, max(p.y - .19, 0.), p.z) / r;
    float k = length(e) + 1e-4, chest = k * (k - 1.) / length(vec4(e / r, 1e-3));
    float trap = shRod(p, vec3(.055, .256, -.006), vec3(S.x - .034, S.y - .006 + .028 * w, -.004), .036 * t, .043 * t);
    float arm = shRod(p, S + D * .03, S + D * .16, .066 * t, .0685 * t), body = shMin(chest, trap, .05), K = mix(.045, .075, w) * (1. - .7 * w * smoothstep(-.02, .04, p.y - S.y)); // generous in the armpit, tight beside the neck
    return vec2(shMin(body, arm, K), max(K - abs(body - arm), 0.) / K);
  }
  // moves p (object space) onto the soft surface, turns n with it, returns how deep in the crease it lies
  float shoulder(inout vec3 p, inout vec3 n, float m){
    vec3 q = (shTo * vec4(p, 1.)).xyz / shK.x; float sd = q.x < 0. ? -1. : 1.; q.x *= sd;
    int i = sd < 0. ? 1 : 0; vec3 S = shS[i], D = shD[i], g = vec3(0.); S.x *= sd; D.x *= sd;
    const vec2 h = vec2(.0025, -.0025); float move = 1.; vec3 q0 = q;
    for (int k = 0; k < 4; k++) {
      float a = shDist(q + h.xyy, S, D).x, b = shDist(q + h.yyx, S, D).x, c = shDist(q + h.yxy, S, D).x, d = shDist(q + h.xxx, S, D).x, v = (a + b + c + d) * .25;
      g = normalize(h.xyy * a + h.yyx * b + h.yxy * c + h.xxx * d + vec3(1e-9));
      if (k == 0) move = m * smoothstep(-.05, -.026, v) * (1. - smoothstep(.1, .15, v));
      if (k < 3) q -= g * v;
    }
    q = mix(q0, q, move); g.x *= sd; q.x *= sd;
    p = (shBack * vec4(q * shK.x, 1.)).xyz; n = normalize(mix(n, normalize(mat3(shBack) * g), move));
    q.x *= sd; return move * shDist(q, S, D).y;
  }
`
// soft creases in the cloth, from the rest position seen from the chest joint
const FOLD_GLSL = `
  varying vec4 vCloth;
  float clothFold(vec3 p){
    float s = abs(p.x), side = smoothstep(.03, .13, s), w = exp(-pow((p.y + .095) / .062, 2.));
    float a = sin(p.y * 92. + s * s * 260. + sin(p.x * 23. + p.z * 19.) * 1.3) * w * (.18 + .82 * side);
    vec2 q = vec2(s - .15, p.y - .175); float l = length(q);
    float b = sin(atan(q.y, q.x) * 8. + 1.2) * exp(-pow((l - .062) / .03, 2.)) * (1. - smoothstep(-.03, .02, q.y)) * smoothstep(.015, .06, abs(p.z)) * .8;
    float c = sin(atan(p.z, p.x) * 8. + sin(p.x * 26.) * .8) * (1. - smoothstep(-.31, -.2, p.y)) * .75;
    return a + b + c;
  }
`
// the uniforms for one figure; call update() before it is drawn
export function shoulderRig (R, t) {
  const { s } = R.dims, u = { shTo: { value: new THREE.Matrix4() }, shBack: { value: new THREE.Matrix4() }, shS: { value: [V(), V()] }, shD: { value: [V(), V()] }, shK: { value: new THREE.Vector2(s, t) } }, m = new THREE.Matrix4(), e = V()
  return {
    uniforms: u,
    update () {
      const C = R.j.chest.matrixWorld; m.copy(C).invert(); u.shTo.value.multiplyMatrices(m, R.root.matrixWorld); u.shBack.value.copy(u.shTo.value).invert()
      for (let i = 0; i < 2; i++) { const p = i ? 'r' : 'l', S = u.shS.value[i].setFromMatrixPosition(R.j[p + 'Sh'].matrixWorld).applyMatrix4(m); u.shD.value[i].copy(e.setFromMatrixPosition(R.j[p + 'El'].matrixWorld).applyMatrix4(m)).sub(S).normalize(); S.divideScalar(s) }
    },
  }
}
// lets a material follow the shoulder
function wearShoulder (sh, rig) {
  Object.assign(sh.uniforms, rig.uniforms)
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + SHOULDER_GLSL)
    .replace('#include <skinning_vertex>', `#include <skinning_vertex>
      vCloth = vec4(0., 0., 0., cloth.y);
      if (cloth.x > .001) {
        vec3 shN = objectNormal; float crease = shoulder(transformed, shN, cloth.x);
        vNormal = normalize(normalMatrix * shN); vCloth.x = crease;
      }`)
}

/* ---------- material ---------- */
// light that wraps round the form (big soft lamps, waxy skin) and occlusion on ambient, reflected and, gently, direct light
export const TOY_PARS = `
  float toyAo = 1., toySoft = 0.;
  // where a surface turns away from the lamp its own shadow is only noise: the soft wrap below does that part
  float toyShadow(float nl, float s){ return mix(1., s, smoothstep(.02, .42, nl)); }
  vec3 toyBounce(vec3 alb){ // light that bounces about inside a crease picks up the colour of the toy
    return max(vec3(toyAo), ((toyAo * (2.04 * alb - .33) + (.64 - 4.80 * alb)) * toyAo + (2.76 * alb + .69)) * toyAo);
  }
  void RE_Direct_Toy(const in IncidentLight L, const in vec3 P, const in vec3 N, const in vec3 E, const in vec3 Nc, const in PhysicalMaterial m, inout ReflectedLight r){
    RE_Direct_Physical(L, P, N, E, Nc, m, r);
    float nl = dot(N, L.direction), k = mix(.12, .42, toySoft), w = max(0., (nl + k) / (1. + k));
    r.directDiffuse += max(0., w * w - max(nl, 0.)) * L.color * m.diffuseContribution * RECIPROCAL_PI * mix(vec3(1.), vec3(1.35, .62, .42), smoothstep(.6, .9, toySoft));
  }
  #undef RE_Direct
  #define RE_Direct RE_Direct_Toy
`
export const TOY_END = `
  {
    vec3 b = toyBounce(material.diffuseColor * .5);
    float nv = saturate(dot(geometryNormal, geometryViewDir)), so = saturate(pow(nv + toyAo, 1.6) - 1. + toyAo);
    reflectedLight.indirectDiffuse *= b * (1. + toySoft * .5 * pow(1. - nv, 3.));
    reflectedLight.indirectSpecular *= so;
    reflectedLight.directDiffuse *= mix(vec3(1.), b, .72);
    reflectedLight.directSpecular *= mix(1., toyAo, .8);
    // skin under cool lamps must not turn violet: part of the lamp's colour is lost in the warm layers below
    float warm = smoothstep(.6, .85, toySoft) * .5; vec3 alb = max(material.diffuseColor, vec3(.004)), li = reflectedLight.directDiffuse / alb;
    reflectedLight.directDiffuse = alb * mix(li, vec3(dot(li, vec3(.3, .6, .1))), warm);
  }
`
export const toyLights = () => THREE.ShaderChunk.lights_fragment_begin.replace(/getShadow\((.*?)\) : 1\.0;/g, 'toyShadow(dot(geometryNormal, directLight.direction), getShadow($1)) : 1.0;')
/**
 * toyMaterial({ bands, half, rig, chest }): bands = [colour, edge colour] of the panel across chest and back, half = half its
 * width; rig = shoulderRig(), chest = rest position of the chest joint (both only for bodies)
 */
export function toyMaterial (o = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 })
  const bands = o.bands, rig = o.rig
  m.onBeforeCompile = (sh) => {
    if (bands) { sh.uniforms.bandA = { value: col(bands[0]) }; sh.uniforms.bandB = { value: col(bands[1]) }; sh.uniforms.bandW = { value: o.half } }
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 fin; varying vec4 vFin;${bands ? ' varying float vSide;' : ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvFin = fin;${bands ? ' vSide = position.x;' : ''}`)
    if (rig) {
      wearShoulder(sh, rig); sh.uniforms.chest0 = { value: o.chest }
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 chest0; varying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = (position - chest0) / shK.x;')
        .replace('vCloth.x = crease;', 'vCloth.x = crease; vFin.x *= 1. - .42 * crease * crease;')
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;' + FOLD_GLSL).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (vCloth.w > .001) {
          float f = clothFold(vRest) * vCloth.w; vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px);
          float det = dot(px, r1) * faceDirection; normal = normalize(abs(det) * normal - sign(det) * (dFdx(f) * r1 + dFdy(f) * r2));
        }`)
    }
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec4 vFin;${bands ? ' uniform vec3 bandA, bandB; uniform float bandW; varying float vSide;' : ''}`)
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + TOY_PARS)
      .replace('#include <color_fragment>', `#include <color_fragment>
        toyAo = saturate(vFin.x); toySoft = vFin.z;
        ${bands ? `{ float d = abs(vFin.w), e = fwidth(vFin.w) * .7 + 1e-4, f = fwidth(vSide) * .7 + 1e-5, in1 = 1. - smoothstep(bandW - f, bandW + f, abs(vSide));
          diffuseColor.rgb = mix(diffuseColor.rgb, bandB, (1. - smoothstep(1. - e, 1. + e, d)) * in1);
          diffuseColor.rgb = mix(diffuseColor.rgb, bandA, (1. - smoothstep(.625 - e, .625 + e, d)) * in1); }` : ''}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFin.y;')
      .replace('#include <lights_fragment_begin>', toyLights())
      .replace('#include <aomap_fragment>', TOY_END)
  }
  m.customProgramCacheKey = () => 'toy' + (bands ? '-bands' : '') + (rig ? '-body' : '')
  return m
}

/* ---------- mesh builder ---------- */
const _a = V(), _b = V(), _c = V(), _n = V()
export class Builder {
  constructor (names) {
    this.idx = names && Object.fromEntries(names.map((n, i) => [n, i]))
    this.p = []; this.c = []; this.f = []; this.si = []; this.sw = []; this.i = []
    this.same = [] // same[i] = the vertex that i duplicates (for a clean colour edge); they share a normal
    this.no = [] // normals that are already known
    this.cloth = [] // per vertex, only where set: [how much it follows the shoulder, height of the folds]
    this.later = [] // [from, to, fn(position, normal) → occlusion factor]
  }

  get count () { return this.p.length }

  // finish m: name in FIN; w: [[bone, weight], …]
  vert (p, c, m, ao = 1, w = null, same = -1, band = 9) {
    const F = FIN[m] || m
    this.p.push(p.clone ? p.clone() : p); this.c.push(c); this.f.push([ao, F[0], F[1], band]); this.same.push(same)
    if (this.idx) {
      const ws = w.length > 4 ? [...w].sort((x, y) => y[1] - x[1]).slice(0, 4) : w, sum = ws.reduce((s, x) => s + x[1], 0) || 1
      for (let k = 0; k < 4; k++) { this.si.push(ws[k] ? this.idx[ws[k][0]] : 0); this.sw.push(ws[k] ? ws[k][1] / sum : 0) }
    }
    return this.p.length - 1
  }

  // joins neighbouring rows of vertices; out = ±1, or an array with the centre of every row to find the outside
  strip (rows, out = 1, { closed = true, skip } = {}) {
    const n = rows[0].length, last = closed ? n : n - 1, P = this.p
    if (Array.isArray(out)) {
      let vol = 0
      for (let i = 0; i < rows.length - 1; i++) {
        for (let j = 0; j < last; j++) {
          const a = P[rows[i][j]], b = P[rows[i][(j + 1) % n]], c = P[rows[i + 1][j]]
          _n.subVectors(b, a).cross(_a.subVectors(c, a)); vol += _n.dot(_b.addVectors(b, c).multiplyScalar(0.5).sub(_c.addVectors(out[i], out[i + 1]).multiplyScalar(0.5)))
        }
      }
      out = vol >= 0 ? 1 : -1
    }
    for (let i = 0; i < rows.length - 1; i++) {
      for (let j = 0; j < last; j++) {
        if (skip && skip(i, j)) continue
        const a = rows[i][j], b = rows[i][(j + 1) % n], c = rows[i + 1][(j + 1) % n], d = rows[i + 1][j]
        out > 0 ? this.i.push(a, b, c, a, c, d) : this.i.push(a, c, b, a, d, c)
      }
    }
    return out
  }

  /*
    loft(rings, { seg, pow }): rings = [{ p, rx, rz, c, w, m, ao, u, v, fix }].
    A change of colour or finish duplicates the ring, so the edge stays crisp.
    fix(q, angle) may move a point; ao may be a function of the angle. r = 0 closes an end.
  */
  loft (rings, { seg = 18, pow = 1 } = {}) {
    const rows = [], mid = [], from = this.count, U = V(1, 0, 0), W = V(0, 0, 1), q = V()
    const e = (x) => pow === 1 ? x : Math.sign(x) * Math.pow(Math.abs(x), pow)
    rings.forEach((r, i) => {
      const prev = rings[i - 1]
      const put = (c, m, dup) => {
        const row = []
        for (let j = 0; j < seg; j++) {
          const a = j / seg * Math.PI * 2
          q.copy(r.p).addScaledVector(r.u || U, e(Math.cos(a)) * r.rx).addScaledVector(r.v || W, e(Math.sin(a)) * r.rz)
          if (r.fix) r.fix(q, a)
          row.push(this.vert(q, c, m, typeof r.ao === 'function' ? r.ao(a) : r.ao ?? 1, r.w, dup ? dup[j] : -1))
        }
        rows.push(row); mid.push(r.p); return row
      }
      const m = r.m || 'vinyl', change = prev && (prev.c !== r.c || (prev.m || 'vinyl') !== m)
      put(r.c, m, change ? put(prev.c, prev.m || 'vinyl') : null)
    })
    this.strip(rows, mid)
    return [from, this.count]
  }

  // a soft rod through points with radii: fingers, laces, brows, locks
  rod (pts, rs, c, m, w, { seg = 8, flat = 1, ao = 1, side } = {}) {
    const rings = [], n = pts.length, d = V()
    pts.forEach((p, i) => {
      d.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize()
      const u = (side ? side.clone() : Math.abs(d.x) > 0.8 ? V(0, 1, 0) : V(1, 0, 0)); u.addScaledVector(d, -u.dot(d)).normalize()
      const v = V().crossVectors(d, u), R = (k, off) => rings.push({ p: p.clone().addScaledVector(d, off), rx: rs[i] * k * flat, rz: rs[i] * k, u, v, c, m, w, ao })
      if (i === 0) for (const k of [0.02, 0.62]) R(k, -rs[0] * Math.sqrt(1 - k * k))
      R(1, 0)
      if (i === n - 1) for (const k of [0.62, 0.02]) R(k, rs[i] * Math.sqrt(1 - k * k))
    })
    return this.loft(rings, { seg })
  }

  // ellipsoid; fix(q, n) may push points about, n = direction from the centre
  blob (p, rx, ry, rz, c, m, { w, seg = 20, rows = 12, ao = 1, fix, rot } = {}) {
    const rings = [], from = this.count, d = V()
    for (let i = 0; i <= rows; i++) { const a = i / rows * Math.PI, k = Math.max(0.004, Math.sin(a)); rings.push({ p: V(0, -Math.cos(a), 0), rx: k, rz: k, c, m, w, ao }) }
    this.loft(rings, { seg })
    for (let i = from; i < this.count; i++) {
      const q = this.p[i]; d.copy(q).normalize(); q.set(d.x * rx, d.y * ry, d.z * rz)
      if (fix) fix(q, d, i)
      if (rot) q.applyEuler(rot)
      q.add(p)
    }
    return [from, this.count]
  }

  /*
    Pulls the surface of overlapping parts onto one soft skin given by a distance function, so fingers grow out of
    the palm without a seam. Points that are buried deeper than `deep` stay hidden. Also reads occlusion from it.
  */
  melt ([from, to], sdf, deep, reach) {
    const h = reach * 0.06, g = V()
    const grad = (p) => { // four taps on the corners of a tetrahedron
      const a = sdf(p.x + h, p.y - h, p.z - h), b = sdf(p.x - h, p.y - h, p.z + h), c = sdf(p.x - h, p.y + h, p.z - h), d = sdf(p.x + h, p.y + h, p.z + h)
      return g.set(a - b - c + d, -a - b + c + d, -a + b - c + d).normalize()
    }
    for (let i = from; i < to; i++) {
      const p = this.p[i]; let d = sdf(p.x, p.y, p.z)
      if (d < -deep) continue
      for (let k = 0; k < 2; k++) { p.addScaledVector(grad(p), -d); d = sdf(p.x, p.y, p.z) }
      grad(p); this.no[i] = g.clone()
      let o = 0
      for (const [t, w] of [[0.25, 0.9], [0.6, 0.65], [1.2, 0.4]]) { const l = t * reach; o += w * Math.max(0, l - sdf(p.x + g.x * l, p.y + g.y * l, p.z + g.z * l)) / l }
      this.f[i][0] *= clamp(1 - o * 0.75, 0.1, 1)
    }
  }

  // irons out a stretch of surface: every point moves towards the middle of its neighbours by weight(point)
  relax ([from, to], weight, times) {
    const root = (i) => { while (this.same[i] >= 0) i = this.same[i]; return i }, w = new Map(), near = new Map()
    for (let i = from; i < to; i++) if (this.same[i] < 0) { const k = weight(this.p[i]); if (k > 0) { w.set(i, k); near.set(i, new Set()) } }
    for (let t = 0; t < this.i.length; t += 3) for (let k = 0; k < 3; k++) { const a = root(this.i[t + k]), b = root(this.i[t + (k + 1) % 3]); near.get(a)?.add(b); near.get(b)?.add(a) }
    for (let r = 0; r < times; r++) {
      const next = []
      for (const [i, k] of w) { if (!near.get(i).size) continue; const m = V(); for (const j of near.get(i)) m.add(this.p[j]); next.push([i, m.divideScalar(near.get(i).size).sub(this.p[i]).multiplyScalar(k)]) }
      for (const [i, d] of next) this.p[i].add(d)
    }
    for (let i = from; i < to; i++) if (this.same[i] >= 0) this.p[i].copy(this.p[root(i)])
  }

  // throws away faces nobody can ever see: every corner lies where hidden(point) says so
  drop ([from, to], hidden) { this.i = this.i.reduce((out, _, t, I) => { if (t % 3 === 0 && !(I[t] >= from && I[t] < to && hidden(this.p[I[t]]) && hidden(this.p[I[t + 1]]) && hidden(this.p[I[t + 2]]))) out.push(I[t], I[t + 1], I[t + 2]); return out }, []) }

  shade (range, fn) { this.later.push([...range, fn]) }

  normals () {
    const n = this.count, N = new Float32Array(n * 3), P = this.p, I = this.i, root = (i) => { while (this.same[i] >= 0) i = this.same[i]; return i }
    const r = new Uint32Array(n); for (let i = 0; i < n; i++) r[i] = root(i)
    for (let t = 0; t < I.length; t += 3) {
      const a = P[I[t]], b = P[I[t + 1]], c = P[I[t + 2]]
      const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
      for (let k = 0; k < 3; k++) { const j = r[I[t + k]] * 3; N[j] += x; N[j + 1] += y; N[j + 2] += z }
    }
    this.n = P.map((_, i) => { if (this.no[i]) return this.no[i]; const j = r[i] * 3; _n.set(N[j], N[j + 1], N[j + 2]); return _n.lengthSq() > 1e-20 ? _n.clone().normalize() : V(0, 1, 0) })
    for (const [from, to, fn] of this.later) for (let i = from; i < to; i++) this.f[i][0] *= fn(P[i], this.n[i])
    return this.n
  }

  geometry () {
    if (!this.n) this.normals()
    const n = this.count, g = new THREE.BufferGeometry(), A = (k, T, size, fill, norm = false) => { const arr = new T(n * size); for (let i = 0; i < n; i++) fill(arr, i, i * size); g.setAttribute(k, new THREE.BufferAttribute(arr, size, norm)) }
    A('position', Float32Array, 3, (a, i, j) => { const v = this.p[i]; a[j] = v.x; a[j + 1] = v.y; a[j + 2] = v.z })
    A('normal', Float32Array, 3, (a, i, j) => { const v = this.n[i]; a[j] = v.x; a[j + 1] = v.y; a[j + 2] = v.z })
    A('color', Float32Array, 3, (a, i, j) => { const v = this.c[i]; a[j] = v.r; a[j + 1] = v.g; a[j + 2] = v.b })
    A('fin', Float32Array, 4, (a, i, j) => a.set(this.f[i], j))
    if (this.idx) {
      A('cloth', Float32Array, 2, (a, i, j) => { const c = this.cloth[i]; if (c) { a[j] = c[0]; a[j + 1] = c[1] } })
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4))
    }
    g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1))
    return g
  }
}

/* ---------- helpers for soft shapes and occlusion ---------- */
// how much a ball at c blocks the sky for a point p with normal n (1 = nothing)
export const ballShade = (c, r, k = 1) => (p, n) => {
  const x = c.x - p.x, y = c.y - p.y, z = c.z - p.z, d2 = x * x + y * y + z * z, d = Math.sqrt(d2) || 1e-6
  const nl = (n.x * x + n.y * y + n.z * z) / d, h2 = Math.min(1, r * r / d2)
  return 1 - k * h2 * clamp(nl * 0.8 + 0.2, 0, 1)
}
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25 }
// distance to a rod between two points whose radius goes from ra to rb
export const rodDist = (a, b, ra, rb) => {
  const bx = b.x - a.x, by = b.y - a.y, bz = b.z - a.z, l = bx * bx + by * by + bz * bz || 1e-9
  return (x, y, z) => { const px = x - a.x, py = y - a.y, pz = z - a.z, k = (px * bx + py * by + pz * bz) / l, t = k < 0 ? 0 : k > 1 ? 1 : k, X = px - bx * t, Y = py - by * t, Z = pz - bz * t; return Math.sqrt(X * X + Y * Y + Z * Z) - ra - (rb - ra) * t }
}
// smooth 3D noise in -1..1
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 2147483648 - 1 }
export function noise (x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = (t) => t * t * (3 - 2 * t), u = f(x - i), v = f(y - j), w = f(z - k)
  const L = (dy, dz) => mix(hash(i, j + dy, k + dz), hash(i + 1, j + dy, k + dz), u)
  return mix(mix(L(0, 0), L(1, 0), v), mix(L(0, 1), L(1, 1), v), w)
}
