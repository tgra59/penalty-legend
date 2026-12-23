/*
  stadium.js — the look of the toy stadium: camera-like tones, light, pitch, goal, boards, crowd and snow.
  The parts live in turf.js (lawn, lines, contact shadows), goal.js (frame, net, snow) and backdrop.js (soft crowd).
*/
import * as THREE from './lib/three.module.js'
import { buildTurf } from './turf.js'
import { buildGoal, buildSnow, buildSnowfall } from './goal.js'
import { buildBackdrop } from './backdrop.js'
import { TXT } from './textes.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)

/** film-like contrast: deep shadows, rich colours, soft highlights. Call once, before anything is drawn. */
export function setupLook (renderer) {
  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(/vec3 CustomToneMapping\( vec3 color \) \{[^}]*\}/, `
    vec3 CustomToneMapping( vec3 color ) {
      color = max(color * toneMappingExposure, 0.);
      vec3 c = color * (2.51 * color + .03) / (color * (2.43 * color + .59) + .14);
      float l = dot(color, vec3(.2126, .7152, .0722)), m = l * (2.51 * l + .03) / (l * (2.43 * l + .59) + .14);
      return saturate(mix(c, color * (m / max(l, 1e-4)), .25));
    }`)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.CustomToneMapping
  renderer.toneMappingExposure = 0.66
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
}

export function buildStadium ({ scene, world, renderer, canvasTex, goalW, goalH, netD }) {
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); world.add(o); return o }

  /* ---------- light: a tiny softbox room gives every toy its glossy reflections ---------- */
  {
    const room = new THREE.Scene(); room.background = new THREE.Color(0x111b3a)
    const panel = (c, i, w, h, p) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.copy(p); m.lookAt(0, 0, 0); room.add(m) }
    panel(0xffeeda, 11, 4.5, 2.6, V(6, 7, 8)); panel(0xb9d2ff, 5, 5, 3, V(-8, 6, 4)); panel(0xfff0dc, 8, 8, 2, V(0, 8, -8)); panel(0x2c6a2c, 0.6, 30, 30, V(0, -6, 0.01))
    const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(room, 0.04).texture; scene.environmentIntensity = 0.45; pm.dispose()
  }
  renderer.setClearColor(0x02040c, 1)
  scene.fog = new THREE.Fog(0x0a1330, 13, 70)
  scene.add(new THREE.HemisphereLight(0xa9bcf0, 0x24502a, 0.75))
  const key = new THREE.DirectionalLight(0xffe6c6, 3.3)
  key.position.set(9, 17, 23); key.target.position.set(0, 0, 6.5); key.castShadow = true
  key.shadow.mapSize.set(1536, 1536); Object.assign(key.shadow.camera, { left: -9, right: 9, top: 11, bottom: -10, near: 4, far: 48 })
  key.shadow.bias = -0.0008; key.shadow.normalBias = 0.03; key.shadow.radius = 2.6
  const rimL = new THREE.DirectionalLight(0x9dbcff, 1.7); rimL.position.set(-12, 10, -14)
  const rimR = new THREE.DirectionalLight(0xffd39a, 1.5); rimR.position.set(13, 9, -12)
  scene.add(key, key.target, rimL, rimR)

  const backdrop = buildBackdrop({ scene })
  const turf = buildTurf({ world, renderer })
  const goal = buildGoal({ world, W: goalW, H: goalH, D: netD })
  buildSnow({ world, W: goalW, H: goalH })
  const snowfall = buildSnowfall({ scene })

  /* ---------- ad boards (read slightly soft, like the stands behind them) ---------- */
  // one long strip of sponsors (textes.js) for the whole 48 m: every text gets the same width per letter, squeezed to fit
  const adW = Math.min(8192, renderer.capabilities.maxTextureSize)
  const adTex = canvasTex(adW, 128, (g, w, h) => {
    const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, '#0f3a98'); l.addColorStop(1, '#07205e'); g.fillStyle = l; g.fillRect(0, 0, w, h)
    g.font = '900 78px "Arial Black", -apple-system, Arial'; g.textBaseline = 'middle'
    // the first text always, seven others at random, in a random order
    const mix = (list) => list.map((t) => [Math.random(), t]).sort((p, q) => p[0] - q[0]).map((p) => p[1])
    const drawn = mix([TXT.panneaux[0], ...mix(TXT.panneaux.slice(1)).slice(0, 7)])
    const colors = ['#ffffff', '#ffd23a', '#46e884'], items = drawn.flatMap((t, i) => [[t, colors[i % 3]], ['★', i % 2 ? '#ffffff' : '#ff4b4b']])
    const total = items.reduce((s, [t]) => s + g.measureText(t).width, 0), gap = w * 0.0055, k = Math.min(1, (w - gap * items.length) / total), rest = (w - total * k) / items.length
    let x = rest / 2; for (const [t, c] of items) { g.setTransform(k, 0, 0, 1, x, 0); g.fillStyle = c; g.fillText(t, 0, h / 2 + 4); x += g.measureText(t).width * k + rest }
  }, [1, 1])
  const adMat = new THREE.MeshLambertMaterial({ map: adTex, emissive: 0xffffff, emissiveMap: adTex, emissiveIntensity: 0.62, color: 0xa8a8a8 })
  adMat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', 'vec4 ad = texture2D(map, vMapUv, 1.1); diffuseColor *= ad;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= ad.rgb;') }
  add(new THREE.BoxGeometry(48, 0.95, 0.18), adMat, 0, 0.48, -5)
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(39, 0.95, 0.18), adMat, s * 24, 0.48, 14.5).rotation.y = Math.PI / 2

  const size = new THREE.Vector2(), before = scene.onBeforeRender
  scene.onBeforeRender = (r, s, camera, target) => { // every picture, whichever camera it is taken with
    before(r, s, camera, target)
    turf.follow(camera); r.getDrawingBufferSize(size)
    goal.res.value = snowfall.uniforms.uRes.value = size.y
    camera.getWorldDirection(snowfall.uniforms.uC.value).multiplyScalar(8).add(camera.position)
  }

  return {
    adTex, key, turf, backdrop, netHit: goal.netHit, updateNet: goal.updateNet,
    /** 0 = everything; higher levels drop grass blades, flakes and backdrop sharpness on slow phones */
    setLevel (l) { turf.setLevel(l); backdrop.setLevel(l); snowfall.setLevel(l) },
    /** humans: rigs from rig.js, the shooter first */
    contacts: turf.contacts,
    update (t, dt, excited) {
      backdrop.update(t, dt, excited); snowfall.uniforms.uT.value = (snowfall.uniforms.uT.value + dt) % 1000
      adTex.offset.x = (adTex.offset.x + dt * 0.008) % 1
    },
  }
}

/**
 * panelled football: a truncated icosahedron painted onto a sphere map. The returned colour map carries a matching
 * normal map in userData.normalMap (object space, so it turns with the ball) with puffed panels and rounded seams.
 */
export function ballTexture (canvasTex) {
  const p = (1 + Math.sqrt(5)) / 2, ico = [], hex = []
  for (const a of [1, -1]) for (const b of [p, -p]) ico.push(V(0, a, b), V(a, b, 0), V(b, 0, a))
  ico.forEach((v) => v.normalize())
  for (let i = 0; i < 12; i++) for (let j = 0; j < i; j++) for (let k = 0; k < j; k++) if (ico[i].dot(ico[j]) > 0.4 && ico[j].dot(ico[k]) > 0.4 && ico[i].dot(ico[k]) > 0.4) hex.push(V().add(ico[i]).add(ico[j]).add(ico[k]).normalize())
  // the pattern is its own mirror image in x, y and z: work out one eighth and copy it
  const w = 1024, h = 512, C = [...ico, ...hex], n = C.length, cx = C.map((v) => v.x), cy = C.map((v) => v.y), cz = C.map((v) => v.z)
  const color = new ImageData(w, h), bump = new ImageData(w, h), step = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
  const white = [240, 238, 232], black = [20, 20, 24]
  for (let y = 0; y < h / 2; y++) {
    const v = (y + 0.5) / h * Math.PI, sv = Math.sin(v), Y = Math.cos(v)
    for (let x = 0; x < w / 4; x++) {
      const u = (x + 0.5) / w * Math.PI * 2, X = -Math.cos(u) * sv, Z = Math.sin(u) * sv
      let a = -9, b = -9, A = 0, B = 0
      for (let q = 0; q < n; q++) { const d = X * cx[q] + Y * cy[q] + Z * cz[q] - (q < 12 ? 0.018 : 0); if (d > a) { b = a; B = A; a = d; A = q } else if (d > b) { b = d; B = q } }
      // e: distance to the seam; the surface rolls down into it, and the panel is slightly puffed
      let ex = cx[B] - cx[A], ey = cy[B] - cy[A], ez = cz[B] - cz[A]
      const l = Math.hypot(ex, ey, ez), e = (a - b) / l, tilt = 0.72 * Math.exp(-Math.pow(e / 0.021, 2)) * step(0, 0.009, e) + 0.1 * step(0.2, 0, e), dn = (ex * X + ey * Y + ez * Z) / l
      ex = ex / l - X * dn; ey = ey / l - Y * dn; ez = ez / l - Z * dn
      const nx = X + ex * tilt, ny = Y + ey * tilt, nz = Z + ez * tilt, nl = 127 / Math.hypot(nx, ny, nz)
      const deep = step(0, 0.011, e), soft = 0.84 + 0.16 * step(0, 0.055, e), c = A < 12 ? black : white
      for (let m = 0; m < 4; m++) {
        const right = m & 1, down = m & 2
        for (const back of [0, 1]) {
          // u → half turn minus u flips x, u → minus u flips z
          const px = right ? (back ? w / 2 + x : w / 2 - 1 - x) : (back ? w - 1 - x : x), i = ((down ? h - 1 - y : y) * w + px) * 4
          for (let k = 0; k < 3; k++) color.data[i + k] = c[k] * soft * (A < 12 ? 0.5 + 0.5 * deep : 0.3 + 0.7 * deep)
          color.data[i + 3] = bump.data[i + 3] = 255
          bump.data[i] = 128 + (right ? -nx : nx) * nl; bump.data[i + 1] = 128 + (down ? -ny : ny) * nl; bump.data[i + 2] = 128 + (back ? -nz : nz) * nl
        }
      }
    }
  }
  const map = canvasTex(w, h, (g) => g.putImageData(color, 0, 0)), normalMap = canvasTex(w, h, (g) => g.putImageData(bump, 0, 0))
  normalMap.colorSpace = THREE.NoColorSpace; map.userData.normalMap = normalMap
  return map
}
