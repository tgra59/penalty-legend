/*
  toyhead.js — heads for the toy figures.
  loadLegendHead(): the sculpted head from assets/head.bin (made by 3D/toy-style/export_head.py), with the photo
  blended over the face in the shader. loadKeeperHead(): the keeper's scanned head (3D/toy-style/export_keeper_head.py).
  toyHead(): simple rounded heads for the medics.
*/
import * as THREE from './lib/three.module.js'
import { V, Builder, toyMaterial, TOY_PARS, TOY_END, toyLights, smooth, mix, clamp, col, smin, noise } from './toykit.js'

const TYPES = { position: [Float32Array, 3, false], normal: [Int8Array, 4, true], uv: [Float32Array, 2, false], color: [Uint8Array, 4, true], beard: [Uint8Array, 4, true] }

export const loadLegendHead = () => loadHead('assets/head.bin', 'assets/head-face.jpg')

async function loadHead (bin, photo) {
  const [buf, face] = await Promise.all([
    fetch(bin).then((r) => { if (!r.ok) throw new Error(bin + ' ' + r.status); return r.arrayBuffer() }),
    new THREE.TextureLoader().loadAsync(photo),
  ])
  face.colorSpace = THREE.SRGBColorSpace; face.anisotropy = 4
  const hl = new DataView(buf).getUint32(0, true), parts = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))), base = 4 + hl
  const group = new THREE.Group(), geos = parts.map((p) => {
    const g = new THREE.BufferGeometry()
    for (const [k, [T, n, norm]] of Object.entries(TYPES)) g.setAttribute(k === 'color' ? 'aCol' : k, new THREE.BufferAttribute(new T(buf, base + p[k][0], p[k][1]), n, norm))
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(buf, base + p.index[0], p.index[1]), 1))
    return g
  })
  shadeHead(parts, geos)
  parts.forEach((p, i) => {
    const hair = p.kind === 'hair', m = headMaterial(face, hair), me = new THREE.Mesh(geos[i], m); me.castShadow = true; me.receiveShadow = !hair; me.name = p.kind
    if (hair) { me.onBeforeShadow = () => geos[i].setDrawRange(0, geos[i].userData.shadowCount); me.onAfterShadow = () => geos[i].setDrawRange(0, Infinity) }
    group.add(me)
  })
  return group
}

function headMaterial (face, hair) {
  const m = new THREE.MeshStandardMaterial({ map: face, roughness: 1, metalness: 0, side: hair ? THREE.DoubleSide : THREE.FrontSide })
  // aCol.rgb is the sculpt's own colour (square-rooted), aCol.a how much of the photo to show; fin as in toykit.js
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aCol, beard, fin; varying vec4 vCol, vFin; varying float vBeard; varying vec3 vObj; varying vec2 vStr;${hair ? ' attribute vec4 strand; varying vec3 vTan;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvCol = aCol; vFin = fin; vBeard = beard.x; vObj = position; vStr = uv;${hair ? ' vTan = normalMatrix * strand.xyz;' : ''}`)
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vCol, vFin; varying float vBeard; varying vec3 vObj; varying vec2 vStr;${hair ? ' varying vec3 vTan;' : ''}
      float h31(vec3 p){ p = fract(p * vec3(.1031,.1030,.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
      float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
        return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + TOY_PARS + (hair ? HAIR_PARS : ''))
      .replace('#include <map_fragment>', `
      toyAo = vFin.x; toySoft = vFin.z;
      vec3 own = vCol.rgb * vCol.rgb;
      ${hair
        ? `float st = n3(vec3(vStr.y * 26., vStr.x * 2.2, 3.)); own = max(own, vec3(.10, .052, .024)) * mix(.72, 1.28, st);
           own *= mix(vec3(.42, .33, .27), vec3(1.14, 1.12, 1.06), smoothstep(.15, .95, toyAo)); hairTan = normalize(vTan); hairStrand = st;`
        : 'own *= mix(1., mix(.7, 1.3, n3(vObj * vec3(420., 210., 420.))), vBeard); own = mix(own, texture2D(map, vMapUv).rgb * 1.45, vCol.a);'}
      diffuseColor.rgb *= own;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFin.y;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>' + (hair ? '\nmaterial.specularColor = material.specularColorBlended = vec3(.034, .024, .015); material.specularF90 = .3;' : ''))
      .replace('#include <lights_fragment_begin>', toyLights())
      .replace('#include <aomap_fragment>', TOY_END + (hair ? `{
        // cool lamps must not turn brown hair violet: keep their strength, drop most of their colour
        vec3 c = max(material.diffuseColor, vec3(.004)), e = reflectedLight.directDiffuse / c, a = reflectedLight.indirectDiffuse / c;
        reflectedLight.directDiffuse = c * mix(e, vec3(dot(e, vec3(.3, .6, .1))), .65); reflectedLight.indirectDiffuse = c * mix(a, vec3(dot(a, vec3(.3, .6, .1))), .8);
      }` : ''))
      // a little light of its own, so the face never drops into black under the stadium lamps
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += diffuseColor.rgb * ${hair ? '0.10' : '0.22'} * toyAo;`)
  }
  m.customProgramCacheKey = () => 'legend-' + (hair ? 'hair' : 'skin')
  return m
}

// a soft sheen that runs across the strands, in the colour of the hair
const HAIR_PARS = `
  vec3 hairTan = vec3(0., 1., 0.); float hairStrand = 1.;
  void RE_Direct_Hair(const in IncidentLight L, const in vec3 P, const in vec3 N, const in vec3 E, const in vec3 Nc, const in PhysicalMaterial m, inout ReflectedLight r){
    RE_Direct_Toy(L, P, N, E, Nc, m, r);
    float t = dot(hairTan, normalize(L.direction + E)), s = max(0., 1. - t * t), s8 = s * s * s * s * s * s * s * s;
    float lit = smoothstep(-.1, .5, dot(N, L.direction)), k = dot(L.color, vec3(.3, .6, .1)) * lit * hairStrand;
    r.directSpecular += (vec3(1., .74, .46) * s8 * s8 * s8 * .032 + m.diffuseColor * s8 * .10) * k;
  }
  #undef RE_Direct
  #define RE_Direct RE_Direct_Hair
`

/*
  Occlusion for the sculpted head, worked out once from the mesh itself:
  hair: how deep a point lies below the outermost hair in its direction; skin: creases, under the chin, under the hair.
  Also stores the direction of the strands for the sheen.
*/
function shadeHead (parts, geos) {
  const A = 72, E = 36, top = new Float32Array(A * E), C = V()
  const hi = parts.findIndex((p) => p.kind === 'hair'), hp = hi < 0 ? [] : geos[hi].attributes.position.array
  const box = new THREE.Box3().setFromBufferAttribute(geos[parts.findIndex((p) => p.kind === 'head')].attributes.position); box.getCenter(C)
  const cell = (x, y, z) => { const r = Math.hypot(x, y, z) || 1; return [(Math.atan2(z, x) / Math.PI * 0.5 + 0.5) * A, Math.acos(clamp(y / r, -1, 1)) / Math.PI * E, r] }
  for (let i = 0; i < hp.length; i += 3) { const [a, e, r] = cell(hp[i] - C.x, hp[i + 1] - C.y, hp[i + 2] - C.z), k = Math.min(E - 1, e | 0) * A + (a | 0) % A; if (r > top[k]) top[k] = r }
  const at = (a, e) => top[clamp(e, 0, E - 1) * A + (a + A) % A]
  const outer = (a, e) => { a -= 0.5; e -= 0.5; const i = Math.floor(a), j = Math.floor(e), u = a - i, v = e - j; return mix(mix(at(i, j), at(i + 1, j), u), mix(at(i, j + 1), at(i + 1, j + 1), u), v) }
  const size = box.max.y - box.min.y
  geos.forEach((g, gi) => {
    const P = g.attributes.position.array, N = g.attributes.normal.array, I = g.index.array, UV = g.attributes.uv.array, n = P.length / 3, hair = gi === hi, root = parts[gi].kind === 'head' && g.attributes.aCol.array, fin = new Uint8Array(n * 4)
    const cave = new Float32Array(n)
    if (hair) {
      const T = new Float32Array(n * 3), out = new Int8Array(n * 4)
      for (let t = 0; t < I.length; t += 3) {
        const a = I[t], b = I[t + 1], c = I[t + 2], u1 = UV[b * 2] - UV[a * 2], v1 = UV[b * 2 + 1] - UV[a * 2 + 1], u2 = UV[c * 2] - UV[a * 2], v2 = UV[c * 2 + 1] - UV[a * 2 + 1], s = Math.sign(u1 * v2 - u2 * v1)
        for (let k = 0; k < 3; k++) { const q = ((P[b * 3 + k] - P[a * 3 + k]) * v2 - (P[c * 3 + k] - P[a * 3 + k]) * v1) * s; T[a * 3 + k] += q; T[b * 3 + k] += q; T[c * 3 + k] += q }
      }
      for (let i = 0; i < n; i++) { const l = 127 / (Math.hypot(T[i * 3], T[i * 3 + 1], T[i * 3 + 2]) || 1); for (let k = 0; k < 3; k++) out[i * 4 + k] = T[i * 3 + k] * l }
      g.setAttribute('strand', new THREE.BufferAttribute(out, 4, true))
    } else {
      // how far the neighbours stand out in front of each point
      let D = new Float32Array(n * 3); const w = new Float32Array(n)
      for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { const a = I[t + k], b = I[t + (k + 1) % 3]; for (let q = 0; q < 3; q++) { const d = P[b * 3 + q] - P[a * 3 + q]; D[a * 3 + q] += d; D[b * 3 + q] -= d } w[a]++; w[b]++ }
      for (let i = 0; i < n; i++) cave[i] = (D[i * 3] * N[i * 4] + D[i * 3 + 1] * N[i * 4 + 1] + D[i * 3 + 2] * N[i * 4 + 2]) / 127 / (w[i] || 1)
      for (let r = 0; r < 2; r++) { const S = cave.slice(), m = new Float32Array(n).fill(1); for (let t = 0; t < I.length; t++) { const a = I[t], b = I[t % 3 === 2 ? t - 2 : t + 1]; S[a] += cave[b]; S[b] += cave[a]; m[a]++; m[b]++ } for (let i = 0; i < n; i++) cave[i] = S[i] / m[i] }
    }
    for (let i = 0; i < n; i++) {
      const x = P[i * 3] - C.x, y = P[i * 3 + 1] - C.y, z = P[i * 3 + 2] - C.z, [a, e, r] = cell(x, y, z), over = outer(a, e) - r
      let ao
      if (hair) ao = mix(0.12, 1, smooth(0.17, 0.015, over / size)) * mix(0.75, 1, smooth(-0.1, 0.25, y / size))
      else ao = (1 - 0.6 * smooth(0.0, 0.10, over / size)) * (1 - 0.75 * smooth(0.0006, 0.005, cave[i] / size)) * (1 - 0.5 * smooth(-0.35, -0.95, N[i * 4 + 1] / 127) * smooth(-0.2, -0.4, y / size))
      // the scalp under the locks gets the dark colour of the hair roots
      if (!hair && root) { const k = smooth(0.035, 0.075, over / size) * smooth(0.02, 0.2, y / size + (z < 0 ? 0.25 : 0)); if (k > 0) { root[i * 4] = mix(root[i * 4], 84, k); root[i * 4 + 1] = mix(root[i * 4 + 1], 60, k); root[i * 4 + 2] = mix(root[i * 4 + 2], 42, k); root[i * 4 + 3] *= 1 - k } }
      fin[i * 4] = ao * 255; fin[i * 4 + 1] = 0.5 * 255; fin[i * 4 + 2] = (hair ? 0.25 : 0.85) * 255
    }
    g.setAttribute('fin', new THREE.BufferAttribute(fin, 4, true))
    if (hair) {
      // outer locks first: they hide the inner ones, which then cost nothing, and they alone are enough for the shadow
      const n3 = I.length / 3, bin = (t) => 255 - Math.max(fin[I[t * 3] * 4], fin[I[t * 3 + 1] * 4], fin[I[t * 3 + 2] * 4]), at = new Uint32Array(257), sorted = new Uint32Array(I.length)
      for (let t = 0; t < n3; t++) at[bin(t) + 1]++
      for (let k = 0; k < 256; k++) at[k + 1] += at[k]
      for (let t = 0; t < n3; t++) { const j = at[bin(t)]++ * 3; sorted[j] = I[t * 3]; sorted[j + 1] = I[t * 3 + 1]; sorted[j + 2] = I[t * 3 + 2] }
      g.index.array.set(sorted); g.userData.shadowCount = Math.ceil(n3 * 0.45) * 3
    }
  })
}

/* ---------- keeper ---------- */
/**
 * The scanned head, chin at y = 0. The file holds the skin, eyes and mouth in one mesh, all with the scan's own photo, and the spines of
 * his locks, from which the hair is built here. The skin mesh carries userData.face for keeper-face.js, which moves it.
 */
export async function loadKeeperHead () {
  const bin = 'assets/keeper-head.bin'
  const [buf, photo] = await Promise.all([
    fetch(bin).then((r) => { if (!r.ok) throw new Error(bin + ' ' + r.status); return r.arrayBuffer() }),
    new THREE.TextureLoader().loadAsync('assets/keeper-face.jpg'),
  ])
  photo.colorSpace = THREE.SRGBColorSpace; photo.anisotropy = 4
  const hl = new DataView(buf).getUint32(0, true), { parts: [skin, hair], face } = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)))
  const get = (T, [at, size]) => new T(buf, 4 + hl + at, size), [lo, hi] = skin.range, units = (a) => { const out = new Float32Array(a.length); for (let i = 0; i < a.length; i++) out[i] = lo + a[i] / 65535 * (hi - lo); return out }
  const group = new THREE.Group(), attr = (g, name, a, k, norm = false) => { const b = new THREE.BufferAttribute(a, k, norm); g.setAttribute(name, b); return b }

  /* skin */
  {
    const g = new THREE.BufferGeometry(), n = skin.n, P = units(get(Uint16Array, skin.position)), N8 = get(Int8Array, skin.normal), N = new Int16Array(n * 3), part = get(Uint8Array, skin.part), kind = new Float32Array(n * 2)
    for (let i = 0; i < n * 3; i++) N[i] = N8[i] * 258
    for (let i = 0; i < n; i++) kind[i * 2] = part[i]
    attr(g, 'position', P, 3).setUsage(THREE.DynamicDrawUsage); attr(g, 'normal', N, 3, true).setUsage(THREE.DynamicDrawUsage); attr(g, 'aRest', P.slice(), 3); attr(g, 'kind', kind, 2)
    attr(g, 'uv', get(Uint16Array, skin.uv), 2, true); attr(g, 'aCol', get(Uint8Array, skin.color), 4, true); attr(g, 'fin', get(Uint8Array, skin.fin), 4, true); { const h = get(Uint8Array, skin.hairy), b = new Uint8Array(n * 4); for (let i = 0; i < n; i++) b[i * 4] = h[i]; attr(g, 'beard', b, 4, true) } // where hair grows: no shine of skin
    g.setIndex(new THREE.BufferAttribute(get(Uint16Array, skin.index), 1)); g.boundingSphere = new THREE.Sphere(V(0, 0.17, 0), 0.32)
    const m = headMaterial(photo, false), first = m.onBeforeCompile, uniforms = {
      uLook: { value: new THREE.Vector2() }, uShut: { value: new THREE.Vector2() }, // where the eyes look; how far each is shut
    }
    m.onBeforeCompile = (sh) => {
      first(sh); Object.assign(sh.uniforms, uniforms)
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aRest; attribute vec2 kind; varying vec2 vKind;').replace('vObj = position;', 'vObj = aRest; vKind = kind;')
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vKind; uniform vec2 uLook, uShut;')
        .replace('texture2D(map, vMapUv)', 'texture2D(map, vMapUv + (vKind.x > 3.5 && vKind.x < 5.5 ? uLook : vec2(0.)))')
        // a shut lid is stretched skin: let the tone of the skin beside it come through
        .replace('diffuseColor.rgb *= own;', 'own *= mix(vec3(1.), vec3(.60, .64, .68), vBeard); if (vKind.x < 1.5) own = mix(own, vec3(.66, .31, .195), smoothstep(.1, .8, vKind.y) * (vObj.x > 0. ? uShut.x : uShut.y) * .85); diffuseColor.rgb *= own;')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 1. - vBeard; material.specularColorBlended *= 1. - vBeard; material.specularF90 *= 1. - .9 * vBeard; toySoft *= 1. - .7 * vBeard;')
        .replace('* 0.22 * toyAo;', '* 0.22 * toyAo * (1. - vFin.w) * (1. - .55 * vBeard);') // fin.w: 1 where the head has become neck and must look like the body
    }
    m.customProgramCacheKey = () => 'keeper-skin'
    const mesh = new THREE.Mesh(g, m); mesh.name = 'head'; mesh.castShadow = mesh.receiveShadow = true
    mesh.userData.face = { ...face, part, live: skin.live, liveTris: skin.liveTris, uniforms, heights: units(get(Uint16Array, face.height.z)) }
    group.add(mesh)
  }

  /* hair: every lock a flat rounded blade with a shallow groove */
  {
    const S = hair.seg, R = 6, rows = S + 1, n = hair.n * rows * R, spine = units(get(Uint16Array, hair.position)), up = get(Int8Array, hair.normal), light = get(Uint8Array, hair.ao), lock = get(Uint8Array, hair.lock)
    const P = new Float32Array(n * 3), uv = new Float32Array(n * 2), aCol = new Uint8Array(n * 4), fin = new Uint8Array(n * 4), strand = new Int8Array(n * 4), idx = new Uint16Array(hair.n * S * (R - 1) * 6)
    const t = V(), u = V(), sd = V(), p = V(), HI = [-0.25, 0.7, 0.96, 1, 0.72, -0.25], AC = [-1, -0.74, -0.2, 0.3, 0.76, 1], deep = [0.235, 0.168, 0.122], warm = [0.33, 0.236, 0.165]; let q = 0
    for (let l = 0; l < hair.n; l++) {
      const wd = lock[l * 4] / 255 * 0.02, short = lock[l * 4 + 1] / 255, g = lock[l * 4 + 2] / 255, light1 = g > 0.86 ? 1 : g * 0.42, o = l * rows * R
      for (let a = 0; a < rows; a++) {
        const k = l * rows + a, k0 = l * rows + Math.max(0, a - 1), k1 = l * rows + Math.min(S, a + 1), f = a / S
        t.set(spine[k1 * 3] - spine[k0 * 3], spine[k1 * 3 + 1] - spine[k0 * 3 + 1], spine[k1 * 3 + 2] - spine[k0 * 3 + 2]).normalize(); u.set(up[k * 3], up[k * 3 + 1], up[k * 3 + 2]).normalize(); sd.crossVectors(t, u).normalize(); u.crossVectors(sd, t)
        const ww = wd * (Math.min(1, f * 4 + 0.45) * Math.sqrt(Math.max(0, 1 - f ** 2.6)) + 0.03)
        for (let r = 0; r < R; r++) {
          const i = o + a * R + r, ao = light[k] / 255 * (r === 0 || r === R - 1 ? 0.72 : 1), tone = clamp(light1 * (0.35 + 0.65 * f) + (r === 3 ? 0.12 : 0), 0, 1)
          p.set(spine[k * 3], spine[k * 3 + 1], spine[k * 3 + 2]).addScaledVector(sd, AC[r] * ww).addScaledVector(u, HI[r] * ww * 0.19); P[i * 3] = p.x; P[i * 3 + 1] = p.y; P[i * 3 + 2] = p.z
          uv[i * 2] = g * 20 + f * mix(1.5, 0.6, short); uv[i * 2 + 1] = g * 37 + (AC[r] * 0.5 + 0.5) * mix(0.9, 0.6, short)
          for (let c = 0; c < 3; c++) { aCol[i * 4 + c] = Math.sqrt(mix(deep[c], warm[c], tone) ** 2.2) * 255; strand[i * 4 + c] = t.getComponent(c) * 127 }
          strand[i * 4 + 3] = f * f * (1 - short) * smooth(0.2, 0.3, p.y) * 127 // how much it swings
          fin[i * 4] = clamp(ao, 0, 1) * 255; fin[i * 4 + 1] = 0.5 * 255; fin[i * 4 + 2] = 0.25 * 255
          if (a < S && r < R - 1) { idx[q++] = i; idx[q++] = i + 1; idx[q++] = i + R; idx[q++] = i + 1; idx[q++] = i + R + 1; idx[q++] = i + R }
        }
      }
    }
    const g = new THREE.BufferGeometry(); attr(g, 'position', P, 3); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals()
    attr(g, 'uv', uv, 2); attr(g, 'aCol', aCol, 4, true); attr(g, 'fin', fin, 4, true); attr(g, 'strand', strand, 4, true); attr(g, 'beard', new Uint8Array(n * 4), 4, true)
    const m = headMaterial(photo, true), first = m.onBeforeCompile, uSwing = { value: V() }
    m.onBeforeCompile = (sh) => {
      first(sh); sh.uniforms.uSwing = uSwing
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uSwing;').replace('vTan = normalMatrix * strand.xyz;', 'vTan = normalMatrix * strand.xyz; transformed += uSwing * strand.w;')
      sh.fragmentShader = sh.fragmentShader.replace('vec3(.10, .052, .024)', 'vec3(.012, .007, .004)')
    }
    m.customProgramCacheKey = () => 'keeper-hair'
    const mesh = new THREE.Mesh(g, m); mesh.name = 'hair'; mesh.castShadow = true; mesh.userData.swing = uSwing.value; group.add(mesh)
  }
  return group
}

/* ---------- medics ---------- */
/** a friendly rounded toy head; its chin sits at y = 0. o: { skin, hair, beard, hat: 'cap', size } — one mesh, one draw call */
export function toyHead (o) {
  const B = new Builder(), skin = col(o.skin), hair = col(o.hair), hairLight = hair.clone().lerp(col(0xc98a52), 0.22), rosy = skin.clone().lerp(col(0xd9482f), 0.3), black = col(0x120d0b)
  const paint = (range, c, fn) => { for (let i = range[0]; i < range[1]; i++) { const k = clamp(fn(B.p[i]), 0, 1); if (k > 0) B.c[i] = B.c[i].clone().lerp(c, k) } }
  const near = (c, r) => (p) => smooth(r, r * 0.25, p.distanceTo(c))

  /* face: skull, cheeks, nose and ears melt into one soft skin */
  const from = B.count
  B.blob(V(0, 0.18, 0), 0.162, 0.184, 0.165, skin, 'skin', { seg: 30, rows: 20 })
  B.blob(V(0, 0.152, 0.17), 0.034, 0.029, 0.031, skin, 'skin', { seg: 18, rows: 10 })
  const ears = B.count
  for (const s of [-1, 1]) B.blob(V(s * 0.163, 0.168, -0.002), 0.021, 0.04, 0.031, skin, 'skin', { seg: 16, rows: 12, fix: (q, d) => { q.x -= s * 0.016 * smooth(0.55, 0.95, s * d.x) } })
  const face = [from, B.count], ell = (cx, cy, cz, a, b, c) => (x, y, z) => { const X = (x - cx) / a, Y = (y - cy) / b, Z = (z - cz) / c, k = Math.sqrt(X * X + Y * Y + Z * Z), p = X / a, q = Y / b, r = Z / c; return k < 1e-4 ? -a : k * (k - 1) / Math.sqrt(p * p + q * q + r * r) }
  const skull = ell(0, 0.18, 0, 0.162, 0.184, 0.165), nose = ell(0, 0.152, 0.17, 0.034, 0.029, 0.031), cheeks = [-1, 1].map((s) => ell(s * 0.083, 0.137, o.beard ? 0.097 : 0.09, 0.056, 0.05, 0.05))
  B.melt([from, ears], (x, y, z) => smin(smin(skull(x, y, z), Math.min(cheeks[0](x, y, z), cheeks[1](x, y, z)), 0.06), nose(x, y, z), 0.014), 0.01, 0.03)
  for (const s of [-1, 1]) {
    B.shade(face, (p) => 1 - 0.62 * smooth(0.024, 0.006, Math.hypot(p.x - s * 0.178, p.y - 0.17, (p.z - 0.002) * 1.2))) // inside the ear
    B.shade(face, (p, n) => 1 - 0.4 * smooth(0.03, 0.012, Math.abs(s * p.x - 0.15)) * smooth(0.05, 0.03, Math.hypot(p.y - 0.168, p.z))) // where it meets the head
    paint(face, rosy, (p) => 0.75 * near(V(s * 0.092, 0.142, 0.14), 0.055)(p)); paint(face, rosy, (p) => 0.7 * smooth(0.158, 0.178, s * p.x))
  }
  paint(face, rosy, (p) => 0.55 * near(V(0, 0.15, 0.198), 0.042)(p))

  /* eyes with a catch light, lids and brows */
  for (const s of [-1, 1]) {
    const e = V(s * 0.0575, 0.2075, 0.1475)
    B.blob(e, 0.0172, 0.0215, 0.0115, black, 'eye', { seg: 14, rows: 8, rot: new THREE.Euler(-0.1, s * 0.36, 0) })
    B.blob(V(e.x + 0.0052, e.y + 0.0085, e.z + 0.0098), 0.0042, 0.0048, 0.003, col(0xffffff), 'fur', { seg: 7, rows: 4, rot: new THREE.Euler(-0.1, s * 0.3, 0) })
    B.blob(V(e.x - 0.0045, e.y - 0.0095, e.z + 0.0092), 0.0022, 0.0024, 0.002, col(0xb9c4d8), 'fur', { seg: 5, rows: 4 })
    B.shade(face, (p) => 1 - 0.25 * smooth(0.032, 0.018, Math.hypot(p.x - e.x, (p.y - e.y) * 0.85, p.z - e.z)))
    const br = B.rod([V(s * 0.031, 0.2495, 0.153), V(s * 0.05, 0.2575, 0.1455), V(s * 0.072, 0.2555, 0.136), V(s * 0.092, 0.2415, 0.1225)], [0.0085, 0.0112, 0.0105, 0.0065], hair, 'hair', null, { seg: 10 })
    tuft(B, br, 0.0016, 95, hair, hairLight)
    B.shade(face, (p) => 1 - 0.3 * smooth(0.022, 0.008, Math.hypot((Math.abs(p.x - s * 0.06) > 0.03 ? 1 : 0), p.y - 0.24)) * smooth(0.08, 0.12, p.z))
  }

  let bd = null
  if (o.beard) {
    // a thick soft beard: high on the cheeks, hollow under the nose, combed into tufts
    bd = B.blob(V(0, 0.096, 0.012), 0.163, 0.138, 0.166, hair, 'hair', { seg: 38, rows: 22, fix: (q, d) => {
      const f = Math.max(0, d.z), side = Math.abs(d.x)
      if (d.y > 0) q.y *= mix(0.62, 1.2, smooth(0.45, 0.95, side)) * (1 - 0.35 * smooth(0.75, 1, f)) // the upper edge rises to the ears
      if (d.y < 0) q.y *= 1.06 + 0.05 * f
      q.z += 0.012 * f * smooth(0.4, -0.5, d.y)
      q.multiplyScalar(1 - 0.4 * smooth(-0.02, -0.4, d.z)) // stops behind the ears
    } })
    tuft(B, bd, 0.0085, 34, hair, hairLight, true)
    // moustache: two combed halves; a small friendly smile below
    for (const s of [-1, 1]) {
      const mo = B.rod([V(s * 0.004, 0.1265, 0.187), V(s * 0.022, 0.1255, 0.189), V(s * 0.045, 0.116, 0.178), V(s * 0.066, 0.1125, 0.16), V(s * 0.079, 0.1205, 0.1455)], [0.0125, 0.0162, 0.0145, 0.0095, 0.005], hair, 'hair', null, { seg: 11 })
      tuft(B, mo, 0.0032, 70, hair, hairLight)
    }
    const lip = [-0.032, -0.017, 0, 0.017, 0.032]
    B.rod(lip.map((x) => V(x, 0.0925 + x * x * 13, 0.1895 - x * x * 9)), [0.003, 0.0052, 0.006, 0.0052, 0.003], col(0x3a0f0c), 'hair', null, { seg: 8, ao: 0.6 })
    B.rod(lip.map((x) => V(x * 0.7, 0.0855 + x * x * 7, 0.1895 - x * x * 9)), [0.0025, 0.0046, 0.0054, 0.0046, 0.0025], col(0xc4624c), 'skin', null, { seg: 8 })
    B.shade(bd, (p) => 1 - 0.5 * smooth(0.03, 0.012, Math.hypot(p.x * 0.55, p.y - 0.098)) * smooth(0.1, 0.15, p.z))
    B.shade(face, (p) => 1 - 0.45 * smooth(0.02, 0, p.y - mix(0.135, 0.2, smooth(0.07, 0.155, Math.abs(p.x)))) * smooth(-0.02, 0.05, p.z))
  } else {
    const smile = [-0.034, -0.018, 0, 0.018, 0.034]
    B.rod(smile.map((x) => V(x, 0.093 + x * x * 13, 0.1545 - x * x * 7)), [0.0025, 0.004, 0.0046, 0.004, 0.0025], col(0x4a1a14), 'hair', null, { seg: 8, ao: 0.6 })
    B.shade(face, (p) => 1 - 0.3 * smooth(0.022, 0.006, Math.hypot(p.x * 0.45, p.y - 0.095)) * smooth(0.1, 0.13, p.z))
  }

  /* hair at the back and sides */
  const hr = B.blob(V(0, 0.196, -0.012), 0.171, 0.182, 0.17, hair, 'hair', { seg: 32, rows: 16, fix: (q, d) => {
    // hairline: under the hat in front, above the ears at the sides, down to the nape at the back
    const back = -d.z / (Math.hypot(d.x, d.z) || 1), low = back > -0.1 ? mix(o.beard ? -0.12 : 0.02, -0.66, smooth(-0.05, 0.4, back)) : mix(o.beard ? -0.12 : 0.02, 0.5, smooth(0.1, 0.6, -back))
    q.multiplyScalar(1 - 0.15 * smooth(low + 0.06, low - 0.06, d.y))
  } })
  tuft(B, hr, 0.0055, 44, hair, hairLight, true)

  if (o.hat === 'cap') {
    const blue = col(0x1f3b73), edge = col(0x16294f)
    const dome = B.blob(V(0, 0.216, -0.006), 0.186, 0.184, 0.187, blue, 'sock', { seg: 32, rows: 18, fix: (q, d) => { q.y = Math.max(q.y, 0.012); const seam = Math.abs(((Math.atan2(d.z, d.x) / Math.PI * 3 + 6.5) % 1) - 0.5); q.multiplyScalar(1 - 0.012 * smooth(0.035, 0, seam) * smooth(0.02, 0.3, d.y)) } })
    B.shade(dome, (p) => mix(0.7, 1, smooth(0.226, 0.25, p.y)))
    B.loft([[0.178, -0.004, 0.4], [0.1865, -0.002, 0.8], [0.1895, 0.004, 1], [0.1895, 0.018, 1], [0.187, 0.0225, 0.8]].map(([r, y, ao]) => ({ p: V(0, 0.224 + y, -0.006), rx: r, rz: r * 1.004, c: edge, m: 'sock', ao })), { seg: 36 })
    B.blob(V(0, 0.401, -0.006), 0.014, 0.008, 0.014, edge, 'sock', { seg: 10, rows: 6 })
    // a curved peak with a rounded edge
    const pr = [], pm = []
    for (const [k, y, ao] of [[0.02, 0.0055, 0.8], [0.6, 0.006, 0.95], [0.95, 0.0052, 1], [1, 0, 1], [0.95, -0.0052, 0.8], [0.6, -0.006, 0.45], [0.02, -0.006, 0.3]]) {
      const row = []; for (let j = 0; j < 30; j++) { const a = j / 30 * Math.PI * 2, x = Math.cos(a) * 0.128 * k, z = 0.142 + Math.sin(a) * (Math.sin(a) > 0 ? 0.108 : 0.05) * k; row.push(B.vert(V(x, 0.25 + y - x * x * 1.3 - Math.max(0, z - 0.15) * 0.06, z), blue, 'sock', ao)) } pr.push(row); pm.push(V(0, 0.25, 0.142))
    }
    B.strip(pr, pm)
    // a small red cross on the front
    const red = col(0xd0161f), cz = 0.182
    for (const [a, b] of [[V(-0.02, 0.303, cz - 0.012), V(0.02, 0.303, cz - 0.012)], [V(0, 0.283, cz - 0.004), V(0, 0.323, cz - 0.023)]]) B.rod([a, V().addVectors(a, b).multiplyScalar(0.5).add(V(0, 0, 0.0012)), b], [0.0075, 0.0075, 0.0075], red, 'vinyl', null, { seg: 8 })
    B.shade(face, (p) => mix(0.35, 1, smooth(0.232, 0.185, p.y)) ); B.shade(face, (p) => 1 - 0.25 * smooth(0.06, 0.13, p.z) * smooth(0.14, 0.23, p.y))
  }

  B.normals()
  // hidden for good: skull and hair under the hat, chin and cheeks under the beard, the inside of hair and beard
  const inSkull = (p) => skull(p.x, p.y, p.z) < -0.004, underBeard = (p) => p.y < 0.105 && p.z > 0.03
  B.drop(face, (p) => p.y > 0.3 || (o.beard && underBeard(p))); B.drop(hr, (p) => p.y > 0.3 || inSkull(p)); if (bd) B.drop(bd, inSkull)
  const mesh = new THREE.Mesh(B.geometry(), toyMaterial()), g = new THREE.Group()
  mesh.castShadow = mesh.receiveShadow = true; g.add(mesh)
  g.scale.setScalar(o.size || 1)
  return g
}

// little tufts of fur: rounded lumps with sharp valleys, about -1..1
const fluff = (p, f) => { const a = noise(p.x * f, p.y * f, p.z * f), b = noise(p.x * f * 2.1 + 7, p.y * f * 2.1, p.z * f * 2.1); return (1 - 2 * Math.abs(a)) * 0.7 + b * 0.4 }
// combs a surface into soft locks: pushes points in and out, darkens the valleys, lightens the ridges
function tuft (B, [from, to], depth, f, dark, light, down = false) {
  const c = V(); for (let i = from; i < to; i++) c.add(B.p[i]); c.divideScalar(to - from)
  for (let i = from; i < to; i++) {
    const q = B.p[i], a = Math.atan2(q.x, q.z) * 0.16, k = down ? fluff(V(a + q.y * 0.12, q.y * 0.3, 0.3), f) : fluff(V(q.x, q.y * 0.4, q.z * 0.4), f), v = V().subVectors(q, c).normalize()
    q.addScaledVector(v, depth * k); B.f[i][0] *= 0.55 + 0.45 * smooth(-0.7, 0.45, k); B.c[i] = dark.clone().lerp(light, smooth(-0.3, 0.9, k))
  }
}
