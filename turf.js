/*
  turf.js — the pitch: a lawn baked in Blender, painted lines and light, real blades around the camera,
  and soft contact shadows under feet and ball.

  The grass picture was rendered from a low angle and stretched back onto the ground, so blades look
  upright from the game's camera. It is turned in quarter steps to follow the view, cross-fading in between.
*/
import * as THREE from './lib/three.module.js'

const TILE = 1.6, FIELD = 7.5, TUFTS = 8000, BLOBS = 3

// light pool, mowing stripes and pitch markings, shared by the ground and the blades (p = world x, z)
const TURF = `
  uniform sampler2D uNoise; uniform vec2 uPool; uniform vec3 uBlob[${BLOBS}];
  float stroke (float d, float hw, float fw) { return clamp((hw - abs(d)) / fw + .5, 0., 1.) * min(1., 2. * hw / fw); }
  float span (float v, float a, float b, float fw) { return clamp((v - a) / fw + .5, 0., 1.) * clamp((b - v) / fw + .5, 0., 1.); }
  float marks (vec2 p, vec2 fw) {
    float ax = abs(p.x), f = max(fw.x, fw.y), m = stroke(p.y, .06, fw.y);
    m = max(m, stroke(p.y - 5.5, .06, fw.y) * span(ax, -1., 9.22, fw.x));
    m = max(m, stroke(p.y - 16.5, .06, fw.y) * span(ax, -1., 20.22, fw.x));
    m = max(m, stroke(ax - 9.16, .06, fw.x) * span(p.y, 0., 5.5, fw.y));
    m = max(m, stroke(ax - 20.16, .06, fw.x) * span(p.y, 0., 16.5, fw.y));
    vec2 q = p - vec2(0., 11.); float r = length(q);
    m = max(m, stroke(r - 9.15, .06, f) * step(16.5, p.y));
    return max(m, clamp((.17 - r) / f + .5, 0., 1.));
  }
  vec3 turfTint (vec2 p) {
    float band = smoothstep(-.22, .22, sin(p.y * 1.1424));
    vec3 c = mix(vec3(.42, .60, .60), vec3(.92, 1.0, .72), band);
    float n = texture2D(uNoise, p * vec2(.09, .07)).r * .6 + texture2D(uNoise, p * vec2(.31, .37)).r * .4;
    c *= .62 + .76 * n;
    float action = 1. - smoothstep(.5, 4.1, length((p - uPool) * vec2(.62, 1.)));
    float mouth = 1. - smoothstep(2.5, 9.5, length((p - vec2(0., 2.6)) * vec2(.8, 1.)));
    float pool = .22 + .78 * action + .80 * mouth * (1. - action);
    return c * pool * mix(vec3(.60, .92, 1.25), vec3(1.14, 1.0, .85), clamp(pool * 1.6 - .3, 0., 1.));
  }`

export function buildTurf ({ world, renderer, blobMax = 30 }) {
  const uniforms = {
    uGrass: { value: null }, uNoise: { value: null }, uDirA: { value: new THREE.Vector2(0, -1) }, uDirB: { value: new THREE.Vector2(0, -1) }, uMix: { value: 0 },
    uBlob: { value: Array.from({ length: BLOBS }, () => new THREE.Vector3(0, -99, 1)) },
    uCenter: { value: new THREE.Vector2() }, uPool: { value: new THREE.Vector2(-0.1, 10.4) }, uGrow: { value: 1 },
  }
  // stand-in colour until the picture has loaded
  const flat = new THREE.DataTexture(new Uint8Array([74, 123, 57, 255]), 1, 1); flat.colorSpace = THREE.SRGBColorSpace; flat.needsUpdate = true; uniforms.uGrass.value = flat
  new THREE.TextureLoader().load('assets/grass.webp', (t) => {
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); uniforms.uGrass.value = t
  })
  { // smooth tiling noise for slow colour changes
    const N = 64, d = new Uint8Array(N * N * 4), lat = Array.from({ length: 256 }, (_, i) => { const s = Math.sin(i * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s) })
    const at = (x, y, p) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, h = (a, b) => lat[(((a % p) + p) % p * 7 + ((b % p) + p) % p * 31 + p * 13) & 255], u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy); return (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const v = at(x / 16, y / 16, 4) * 0.5 + at(x / 8, y / 8, 8) * 0.3 + at(x / 4, y / 4, 16) * 0.2; d.fill(v * 255, (y * N + x) * 4, (y * N + x) * 4 + 4) }
    const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; uniforms.uNoise.value = t
  }

  /* ---------- ground ---------- */
  const ground = new THREE.MeshLambertMaterial({ color: 0xffffff })
  ground.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = (modelMatrix * vec4(position, 1.)).xz;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vP; uniform sampler2D uGrass; uniform vec2 uDirA, uDirB; uniform float uMix; ${TURF}
      vec3 lawn (vec2 d) { return texture2D(uGrass, vec2(dot(vP, vec2(-d.y, d.x)), dot(vP, d)) / ${TILE.toFixed(2)}).rgb; }`)
      .replace('#include <color_fragment>', `
        vec3 g = lawn(uDirA); if (uMix > 0.) g = mix(g, lawn(uDirB), uMix);
        float lum = g.g * 4.85;
        g = mix(vec3(.074, .206, .042), g, .70); // a little less grain than the bake
        vec2 fw = max(fwidth(vP), vec2(.004)), wob = (lum - 1.) * vec2(.012, .02);
        float w = marks(vP + wob, fw); vec3 tint = turfTint(vP);
        float light = dot(tint, vec3(.9));
        diffuseColor.rgb = mix(g * vec3(.57, 1.14, 1.18) * tint, vec3(.80, .84, .80) * (.34 + .5 * clamp(lum, 0., 1.5)) * min(light, 1.1), w * .94);`)
  }
  // ends where the stands begin: whatever lies beyond is drawn by the backdrop
  const g = new THREE.PlaneGeometry(49.4, 43.3); g.rotateX(-Math.PI / 2)
  const pitch = new THREE.Mesh(g, ground); pitch.position.set(0, 0, 13.95); pitch.receiveShadow = true; world.add(pitch)

  /* ---------- blades: one patch that wraps around the point the camera looks at ---------- */
  const bg = new THREE.InstancedBufferGeometry()
  {
    const P = [], K = [], n = 5
    for (let b = 0; b < n; b++) {
      const a = b * 2.4 + 0.4, r = 0.012 + b * 0.0045, ox = Math.cos(a) * r, oz = Math.sin(a) * r, t = b * 1.9, dx = Math.cos(t) * 0.0037, dz = Math.sin(t) * 0.0037, h = 0.046 + (b % 3) * 0.009
      P.push(ox - dx, 0, oz - dz, ox + dx, 0, oz + dz, ox * 1.9 + Math.sin(t * 3) * 0.012, h, oz * 1.9 + Math.cos(t * 5) * 0.012); K.push(0, 0, 1)
    }
    bg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); bg.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); bg.setAttribute('tip', new THREE.Float32BufferAttribute(K, 1))
    const A = new Float32Array(TUFTS * 4); let s = 9; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }
    for (let i = 0; i < A.length; i++) A[i] = r()
    bg.setAttribute('seed', new THREE.InstancedBufferAttribute(A, 4)); bg.instanceCount = TUFTS
  }
  const bladeMat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide })
  bladeMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nattribute float tip; attribute vec4 seed; uniform vec2 uCenter; uniform float uGrow; varying vec3 vC; ${TURF}`)
      .replace('#include <begin_vertex>', `
        vec2 at = seed.xy * ${FIELD.toFixed(2)}; at += floor((uCenter - at) / ${FIELD.toFixed(2)} + .5) * ${FIELD.toFixed(2)};
        vec2 off = (at - uCenter) / ${(FIELD / 2).toFixed(2)};
        float grow = (1. - smoothstep(.45, .98, length(off))) * uGrow * step(at.y, 35.) * step(-7., at.y), dark = 1.;
        for (int i = 0; i < ${BLOBS}; i++) { float d = length(at - uBlob[i].xy) / uBlob[i].z; grow *= smoothstep(.45, 1.15, d); dark *= mix(.35, 1., smoothstep(.5, 1.5, d)); }
        float w = marks(at, vec2(.01)); grow *= 1. - .45 * w;
        float ca = cos(seed.z * 6.283), sa = sin(seed.z * 6.283);
        vec3 transformed = position * (.7 + .65 * seed.w) * vec3(1., grow, 1.); transformed.xz = mat2(ca, sa, -sa, ca) * transformed.xz + at;
        vec3 tint = turfTint(at);
        vec3 blade = mix(vec3(.024, .13, .034), mix(vec3(.056, .285, .056), vec3(.12, .32, .058), step(.86, seed.z)), tip) * (.84 + .36 * seed.w) * tint;
        vC = mix(blade, vec3(.72, .76, .72) * mix(.45, 1., tip) * min(dot(tint, vec3(.9)), 1.1), w) * dark;
        if (grow < .02) transformed = vec3(0., -5., 0.);`)
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vC;').replace('#include <color_fragment>', 'diffuseColor.rgb = vC;')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;') // both sides are lit from above
  }
  const blades = new THREE.Mesh(bg, bladeMat); blades.receiveShadow = true; blades.frustumCulled = false; world.add(blades)

  /* ---------- soft contact shadows ---------- */
  const blobGeo = new THREE.PlaneGeometry(2, 2); blobGeo.rotateX(-Math.PI / 2)
  const blobMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vU; varying float vA; void main () { vU = position.xz; vA = instanceColor.r; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec2 vU; varying float vA; void main () { float d = 1. - min(1., dot(vU, vU)); gl_FragColor = vec4(0., .012, .01, d * d * vA); }',
  })
  const blobs = new THREE.InstancedMesh(blobGeo, blobMat, blobMax); blobs.frustumCulled = false; blobs.renderOrder = 1; blobs.count = 0; blobs.setColorAt(0, new THREE.Color()); world.add(blobs)
  const e = blobs.instanceMatrix.array, a = new THREE.Vector3(), b = new THREE.Vector3()
  const blob = (x, z, dx, dz, len, wid, alpha) => { // a soft ellipse, long axis along (dx, dz)
    if (alpha < 0.02 || blobs.count >= blobMax) return
    const i = blobs.count++; e.fill(0, i * 16, i * 16 + 16)
    e[i * 16] = dx * len; e[i * 16 + 2] = dz * len; e[i * 16 + 5] = 1; e[i * 16 + 8] = -dz * wid; e[i * 16 + 10] = dx * wid; e[i * 16 + 12] = x; e[i * 16 + 13] = 0.012; e[i * 16 + 14] = z; e[i * 16 + 15] = 1
    blobs.instanceColor.array[i * 3] = alpha
  }
  const under = (j1, j2, r, k, reach) => {
    a.setFromMatrixPosition(j1.matrixWorld); b.setFromMatrixPosition(j2.matrixWorld)
    const h = Math.max(0, (a.y + b.y) / 2 - 0.05), dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz)
    blob((a.x + b.x) / 2, (a.z + b.z) / 2, l > 1e-4 ? dx / l : 1, l > 1e-4 ? dz / l : 0, l / 2 + r + h * 0.3, r + h * 0.3, k * Math.max(0, 1 - h / reach) ** 1.5)
  }

  const dir = new THREE.Vector3(), HALF = Math.PI / 2, level = { value: 0 }
  return {
    ground: pitch,
    setLevel (l) { level.value = l; bg.instanceCount = [TUFTS, TUFTS * 0.7, TUFTS * 0.45, 0][Math.min(3, l)] | 0; blades.visible = l < 3 },
    follow (camera) {
      camera.getWorldDirection(dir)
      const l = Math.hypot(dir.x, dir.z) || 1, x = dir.x / l, z = dir.z / l
      const q = Math.atan2(x, -z) / HALF, k = Math.floor(q), f = q - k, m = Math.min(1, Math.max(0, (f - 0.38) / 0.24)), mix = m * m * (3 - 2 * m)
      const step = (v, n) => v.set(Math.round(Math.sin(n * HALF)), -Math.round(Math.cos(n * HALF)))
      if (mix >= 1) { step(uniforms.uDirA.value, k + 1); uniforms.uMix.value = 0 } else { step(uniforms.uDirA.value, k); step(uniforms.uDirB.value, k + 1); uniforms.uMix.value = mix }
      const h = camera.position.y, ahead = Math.min(5.4, Math.max(1.4, h * 2.3))
      uniforms.uCenter.value.set(camera.position.x + x * ahead, camera.position.z + z * ahead)
      uniforms.uGrow.value = Math.min(1, Math.max(0, (5.5 - h) / 1.5))
    },
    contacts (humans, ball, ballR) {
      blobs.count = 0
      for (const R of humans) {
        if (!R.root.visible) continue
        const j = R.j
        for (const s of ['l', 'r']) { under(j[s + 'Ank'], j[s + 'Toe'], 0.17, 0.95, 0.4); under(j[s + 'Knee'], j[s + 'Ank'], 0.2, 0.65, 0.42) }
        under(j.hips, j.chest, 0.34, 0.85, 0.75); under(j.neck, j.head, 0.3, 0.8, 0.7)
      }
      const bh = Math.max(0, ball.y - ballR)
      blob(ball.x, ball.z, 1, 0, ballR * 1.45 + bh * 0.25, ballR * 1.45 + bh * 0.25, 0.9 * Math.max(0, 1 - bh / 2.5) ** 2)
      blobs.instanceMatrix.needsUpdate = blobs.instanceColor.needsUpdate = true
      // the pool of light rests on the spot and drifts after him when he runs off to celebrate
      const root = humans[0].root.position, away = Math.min(1, Math.max(0, (root.z - 12.6) / 1.5)), pool = uniforms.uPool.value
      pool.x += (away * root.x - 0.1 - pool.x) * 0.08; pool.y += (10.4 + away * (root.z - 10.8) - pool.y) * 0.08
      // the nearest feet and the ball press the blades down
      const u = uniforms.uBlob.value, j = humans[0].j
      ;['l', 'r'].forEach((s, i) => { a.setFromMatrixPosition(j[s + 'Ank'].matrixWorld); b.setFromMatrixPosition(j[s + 'Toe'].matrixWorld); const up = a.y > 0.3; u[i].set((a.x + b.x) / 2, up ? -99 : (a.z + b.z) / 2, 0.13) })
      u[2].set(ball.x, bh > 0.08 ? -99 : ball.z, ballR * 0.8)
    },
  }
}
