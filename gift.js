/*
  gift.js — after the stretcher: he sits on the bench, Bram brings a parcel, the player taps it open, and out comes the
  real Christmas present.

  const gift = createGift({ ...see game.js })
    gift.prepare()     builds the props (once, early, so that nothing stutters later)
    gift.start()       wipes to the bench; gift.on is true until reset(), gift.here once the bench is in the picture
    gift.update(dt)    once per frame, real seconds
    gift.reset()       everything away again, from any moment

  The bench stands at the side of the pitch. All of the scene is written as if he faced +z there; `stage` turns it round
  its own middle C, so that a place in the stage and in the world is the same at C (the pool of light on the grass follows him).
  Three clocks: t (story, up to the first tap), taps, and d (from the last tap on). What they ask for goes through springs,
  so quick tapping never makes a limb jump.
*/
import * as THREE from './lib/three.module.js'
import { createGiftProps } from './gift-props.js'
import { person, track, stand, step, bones } from './medics.js'

export const TEXT = {
  title: 'LE BANC DE TOUCHE', titleSub: 'Son poste naturel',
  parcel: 'UN COLIS POUR LUAPOZ',
  prompt: 'TAPOTE POUR DÉBALLER', remind: 'Allez, tape !',
  tear: ['Doucement…', 'Il a deux mains gauches.', 'Et deux pieds gauches.', 'Plus fort !', 'Ça vient…'],
  card: 'JOYEUX NOËL, LUAPOZ !',
  cardText: 'Un habillage sur mesure pour ta manette PS5. Du foot sans entorse, enfin.',
  small: 'En cours de livraison. Arrivée prévue début janvier, si tout va bien.',
  zoom: 'Double-tape pour zoomer', unzoom: 'Double-tape pour revenir',
  sign: 'Bisou, Tgra',
  button: 'MERCI TGRA',
}

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), PI = Math.PI
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
const bell = (t, at, w) => Math.exp(-(((t - at) / w) ** 2))
const jolt = (t, at, amp, f, d) => t < at ? 0 : amp * Math.sin((t - at) * f) * Math.exp(-(t - at) * d)

const C = V(-13.6, 0, 21.5) // the middle of the bench in the world
const HE = -0.3 // where he sits along the bench
const TAPS = TEXT.tear.length
const READY = 10.1 // the story waits here for the taps
const OPEN = { lid: 0.55, off: 1.5, dip: 1.6, grab: 2.05, up: 2.7, show: 3.35, fly: 4.55, hero: 5.5, card: 5.9 } // seconds after the last tap

export function createGift ({ P, medics, scene, camera, renderer, face, ankle, stadium, camTo, canvasTex, sfx, tone, noise, crowdTo, onStart, onLeave }) {
  const bram = medics[0], stage = new THREE.Group(), $ = (id) => document.getElementById(id)
  stage.rotation.y = PI / 2; stage.position.copy(C).applyAxisAngle(V(0, 1, 0), PI / 2).multiplyScalar(-1).add(C); stage.visible = false; scene.add(stage)
  const him = person(P), he = person(bram), J = P.j, D = P.dims
  let props = null, ready = false, shine, glow, rays, confetti
  const api = { on: false, done: false, get here () { return t >= 0 }, prepare, start, update, reset, debug: { get zoom () { return zoom }, get t () { return t }, get d () { return d }, get taps () { return taps }, tap, stage, him, he, C, OPEN, READY, get props () { return props }, skip (to) { if (t < to) t = to } } }
  const at = (x, y, z) => V(C.x + x, y, C.z + z) // bench coordinates → stage

  /* ---------- props, light, confetti ---------- */
  function prepare () {
    if (props) return
    props = createGiftProps({ canvasTex, renderer }); const { bench, ice, present, controller } = props
    bench.group.position.copy(at(0, 0, 0)); stage.add(bench.group, ice.group, present.group, controller.group)
    bench.stool.position.set(balloonAt[0] + 0.03, 0, balloonAt[2] + 0.03); bench.stool.rotation.y = 0.18; balloonAt[1] = bench.stool.topY + 0.098; ice.group.scale.setScalar(1.12)
    shine = present.group.getObjectByName('glow'); shine.material.fragmentShader = shine.material.fragmentShader.replace('vec3(1., .72, .30)', 'vec3(1., .56, .26)') // the props' own light: warmer over the green, and turned down while the controller is in front of it
    // more of the light that pours out of the box
    const soft = canvasTex(128, 128, (g) => { const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64); rg.addColorStop(0, 'rgba(255,240,200,1)'); rg.addColorStop(0.35, 'rgba(255,205,110,.45)'); rg.addColorStop(1, 'rgba(255,180,60,0)'); g.fillStyle = rg; g.fillRect(0, 0, 128, 128) })
    glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 })); stage.add(glow)
    const beam = canvasTex(64, 128, (g, w, h) => { const im = g.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = Math.abs(x / (w - 1) * 2 - 1), v = 1 - y / (h - 1), a = Math.pow(1 - u, 1.5) * Math.pow(1 - v, 1.4), i = (y * w + x) * 4; im.data[i] = 255; im.data[i + 1] = 225; im.data[i + 2] = 150; im.data[i + 3] = 255 * a } g.putImageData(im, 0, 0) })
    rays = new THREE.Group(); for (let i = 0; i < 7; i++) { const g = new THREE.PlaneGeometry(0.16, 1.1).translate(0, 0.55, 0), m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: beam, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, side: THREE.DoubleSide, toneMapped: false })); m.rotation.z = (i - 3) * 0.24; rays.add(m) } stage.add(rays)
    const N = 130, cols = [0xffd23a, 0xff3b3b, 0x2ee66b, 0x3f8cff, 0xffffff, 0xff7ad0], col = new THREE.Color()
    confetti = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.03, 0.018), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), N); confetti.frustumCulled = false; confetti.visible = false
    const h = (i, k) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x) }
    confetti.userData.s = Array.from({ length: N }, (_, i) => { confetti.setColorAt(i, col.set(cols[i % cols.length])); return Array.from({ length: 8 }, (_, k) => h(i, k)) }); stage.add(confetti)
    present.reset(); controller.group.visible = false
    fetched(props.ready, 0)
  }
  function fetched (promise, tries) { // the picture may come late: until then he keeps sulking on the bench
    promise.then(() => {
      brighten(props.controller.group); if (!api.on) stage.visible = true
      const p = renderer.compileAsync ? renderer.compileAsync(stage, camera, scene) : null; if (!api.on) stage.visible = false
      ready = true; return p
    }).then(() => { if (!api.on) warm = 2 }).catch((e) => {
      if (ready) { console.error(e); return }
      if (tries >= 6) { console.error(e); ready = true; return } // no network at all: at least the card
      setTimeout(() => { const again = createGiftProps({ canvasTex, renderer }), c = again.controller; c.group.visible = false; stage.remove(props.controller.group); stage.add(c.group); props.controller = c; fetched(again.ready, tries + 1) }, 2500)
    })
  }
  // the floodlights are warm and a little dim for a photograph: the printed parts glow by themselves and are tinted cooler
  const SKIN = { glow: 0.34, tint: [0.98, 0.9, 1.14] }
  function brighten (group) {
    group.traverse((m) => {
      const g = m.geometry, f = g && g.attributes.fin, p = g && g.attributes.pic, c = g && g.attributes.color; if (!f || !p) return
      for (let i = 0; i < f.count; i++) if (p.getZ(i) > 0.5) { f.setW(i, SKIN.glow); c.setXYZ(i, ...SKIN.tint) }
      f.needsUpdate = c.needsUpdate = true
    })
  }
  // draws everything once behind the player's back, so that nothing has to be sent to the graphics chip during the scene
  let warm = 0; const veil = [], cone = new THREE.Frustum(), ball = new THREE.Sphere(V(C.x, 1, C.z), 3.5), m4 = new THREE.Matrix4()
  function warmUp () {
    if (veil.length) { for (const [o, seen, cull] of veil) { o.visible = seen; o.frustumCulled = cull } veil.length = 0; stage.visible = false }
    if (cone.setFromProjectionMatrix(m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)).intersectsSphere(ball)) return
    if (--warm < 0) return
    if (warm === 0) { warm = -1; return }
    stage.traverse((o) => { veil.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false })
  }
  const dm = new THREE.Object3D()
  function sprinkle (k) { // k = seconds since the burst; keeps snowing down for as long as it takes
    confetti.visible = k > 0; if (k <= 0) return
    confetti.userData.s.forEach((s, i) => {
      const up = 1.9 + 1.5 * s[1], fall = 0.42 + 0.3 * s[2], burst = i % 2 === 0
      let x, y, z
      if (burst && k < 6) { const a = s[0] * 6.28, e = (1 - Math.exp(-2.2 * k)) / 2.2; x = HE + Math.cos(a) * (0.5 + 1.6 * s[3]) * e; z = 0.35 + Math.sin(a) * (0.4 + 1.1 * s[3]) * e; y = 0.95 + (up + 2) * e - fall * Math.max(0, k - 0.3) } else { x = HE + (s[0] - 0.5) * 2.6; z = -0.3 + s[3] * 1.5; y = burst ? 2.6 - ((k - 6) * fall + s[4] * 2.8) : 2.7 + s[4] * 1.4 - k * fall; if (y < -0.1) y = 2.7 - ((-y) % 2.8) }
      dm.position.copy(at(x + 0.06 * Math.sin(k * 2.1 + s[5] * 6), Math.max(0.03, y), z)); dm.rotation.set(k * (2 + 4 * s[6]) + s[5] * 6, k * (1 + 3 * s[7]), s[5] * 9); dm.updateMatrix(); confetti.setMatrixAt(i, dm.matrix)
    })
    confetti.instanceMatrix.needsUpdate = true
  }

  /* ---------- words on the screen ---------- */
  const ui = document.createElement('div'); ui.id = 'gift'; ui.className = 'hidden'
  ui.innerHTML = '<div id="giftWipe"></div><div id="giftSay"><b></b><small></small></div><div id="giftTap"><i></i><b></b><small></small></div><div id="giftCard" role="dialog"><h2></h2><p></p><small></small><button></button></div><div id="giftZoom"></div>'
  document.body.appendChild(ui)
  const wipe = ui.children[0], say = ui.children[1], tapBox = ui.children[2], card = ui.children[3], zoomBox = ui.children[4]
  tapBox.children[1].textContent = TEXT.prompt; tapBox.children[2].textContent = TEXT.remind
  card.children[0].textContent = TEXT.card; card.children[1].textContent = TEXT.cardText; card.children[1].append(Object.assign(document.createElement('em'), { textContent: TEXT.sign })); card.children[2].textContent = TEXT.small; card.children[3].textContent = TEXT.button
  card.children[3].addEventListener('click', () => { if (!api.on || api.done) return; api.done = true; ui.classList.add('hidden'); onLeave() })
  function caption (text, sub = '', cls = '') { say.className = ''; void say.offsetWidth; say.children[0].textContent = text; say.children[1].textContent = sub; say.children[1].style.display = sub ? '' : 'none'; say.className = 'show ' + cls }

  /* ---------- springs ---------- */
  let bank = {}
  function spring (name, target, w, dt) {
    let s = bank[name]; if (!s) s = bank[name] = { x: target.slice(), v: target.map(() => 0) }
    const e = Math.exp(-w * dt)
    for (let i = 0; i < target.length; i++) { const f = s.x[i] - target[i], j = s.v[i] + w * f; s.x[i] = target[i] + (f + j * dt) * e; s.v[i] = (s.v[i] - w * j * dt) * e }
    return s.x
  }
  const kick = (name, v) => { const s = bank[name]; if (s) for (let i = 0; i < v.length; i++) s.v[i] += v[i] }

  /* ---------- the story: keys on t ---------- */
  let t = -1, d = -1, taps = 0, tapAt = [], idle = 0, torn = 0, fired = 0, dFired = 0, wipeT = -1, box = null, drag = null, pinch = null, lastTap = null, turn = { yaw: 0, pitch: 0 }, sway = 1, press = null
  const SEAT = () => props.bench.seatY
  // lean, side bend, twist
  const TRUNK = track([[0, [0.5, 0.04, 0]], [0.8, [0.5, 0.04, 0]], [1.4, [0.3, 0, 0]], [2.1, [0.52, 0, 0.05]], [2.7, [0.72, -0.1, 0.3]], [3.12, [0.86, -0.14, 0.34]], [3.32, [0.3, 0.14, -0.05]], [3.9, [0.4, 0.05, -0.1]], [4.7, [0.48, 0.06, -0.22]], [5.7, [0.5, 0, 0.1]], [6.05, [0.4, 0, 0.1]], [6.25, [-0.02, 0.1, -0.1]], [6.9, [0.08, 0.06, -0.05]], [7.7, [0.12, 0, 0]], [8.1, [0.06, 0.12, 0.05]], [8.55, [0.02, 0.2, 0.05]], [9.05, [0.26, -0.04, 0]], [9.3, [0.2, 0, 0]], [9.45, [0.27, -0.04, 0]], [READY, [0.24, 0, 0]]])
  // hands: palm place (bench coordinates, x from his middle), fingers, palm normal
  const h = (x, y, z, fx, fy, fz, px, py, pz) => [x, y, z, fx, fy, fz, px, py, pz]
  const lapR = h(-0.13, 0.665, 0.4, 0.35, -0.35, 1, 0.1, -1, -0.25), lapL = h(0.1, 0.665, 0.33, -0.3, -0.35, 1, -0.1, -1, -0.25)
  let RIGHT, LEFT
  function handKeys () {
    const [w, hh] = props.present.size, y = LAP() + hh * 0.45, sideR = h(-w / 2, y, 0.3, 0.2, -0.1, 1, 1, 0, 0), sideL = h(w / 2, y, 0.3, -0.2, -0.1, 1, -1, 0, 0), b = balloonAt
    const guardR = h(-0.02, 0.95, 0.52, 0.5, 0.9, 0.1, 0, 0, 1), guardL = h(0.36, 0.92, 0.5, 0.2, 1, 0.1, 0.1, -0.1, 1), openR = h(-0.42, 1.0, 0.25, -0.4, 0.7, 0.5, 0.6, 0.5, 0.1), openL = h(0.4, 1.0, 0.2, 0.4, 0.7, 0.5, -0.6, 0.5, 0.1)
    RIGHT = track([[0, lapR], [5.95, lapR], [6.25, guardR], [6.9, guardR], [7.6, openR], [8.3, openR], [8.65, sideR], [READY, sideR]])
    const poke = h(b[0] - HE - 0.05, b[1] + 0.19, b[2] - 0.05, 0.3, -1, 0.35, -0.2, -0.3, -1), near = poke.slice(); near[1] += 0.12; near[2] -= 0.06; const hurt = h(0.12, 1.02, 0.3, -0.1, 1, 0.2, -0.8, 0, 0.3)
    LEFT = track([[0, lapL], [2.3, lapL], [2.85, near], [3.1, poke], [3.17, poke], [3.36, hurt], [3.75, hurt], [4.3, lapL], [5.95, lapL], [6.22, guardL], [6.9, guardL], [7.6, openL], [8.3, openL], [8.7, sideL], [READY, sideL]])
  }
  const LAP = () => SEAT() + 0.205 // the top of his thighs
  const balloonAt = [0.2, 0.575, 0.68] // his left ankle, on the cushion
  const FLAT = [0, 0, 0, 1, 0, 0]

  // Bram: comes from the right with the parcel high in front of his face, stops a finger's breadth from the foot, goes round it
  const W = -PI / 2, bramFeet = () => {
    const f = [stand(3.2, 0.62, W), stand(3.2, 0.48, W)].map((l) => { l[0].x += C.x; l[0].z += C.z + 0.12; return l }), go = (i, land, x, z, yaw, o) => step(f[i], land, C.x + x, C.z + z, yaw, o)
    let x = 3.2, i = 0; for (let k = 0; k < 6; k++, i = 1 - i) { x -= 0.36; go(i, 4.55 + k * 0.27, x, 0.66 + (i ? -0.07 : 0.07), W, { dur: 0.3, lift: 0.09, strike: 0.2 }) }
    go(0, 6.02, 0.92, 0.75, W, { dur: 0.2, strike: 0.3 }); go(1, 6.2, 0.98, 0.58, W, { dur: 0.16, lift: 0.04 })
    go(1, 7.05, 1.0, 0.4, W); go(0, 7.3, 0.86, 0.56, W - 0.1); go(1, 7.55, 0.52, 0.26, W - 0.1); go(0, 7.8, 0.43, 0.42, W - 0.1)
    // round the end of the bench, to look over his shoulder
    go(0, 10.0, 0.86, 0.56, 0.6); go(1, 10.25, 1.12, 0.42, 1.3); go(0, 10.5, 1.4, 0.44, 1.7); go(1, 10.75, 1.5, 0.14, 2.7); go(0, 11.0, 1.6, -0.18, 3.5); go(1, 11.25, 1.34, -0.42, 4.5); go(0, 11.5, 1.06, -0.52, 4.71); go(1, 11.75, 0.76, -0.4, 4.71); go(0, 12.0, 0.46, -0.52, 4.8); go(1, 12.25, 0.24, -0.46, 5.5); go(0, 12.5, 0.27, -0.5, 6.1); go(1, 12.72, 0.1, -0.5, 2 * PI)
    return f
  }
  const BFEET = bramFeet()
  const BPEL = track([[4.2, [3.2, 0.82, 0.68]], [4.4, [3.1, 0.82, 0.68]], [5.9, [1.05, 0.82, 0.68]], [6.06, [0.95, 0.8, 0.67]], [6.2, [1.0, 0.8, 0.67]], [6.75, [0.98, 0.83, 0.66]], [7.1, [0.98, 0.82, 0.54]], [7.6, [0.76, 0.82, 0.4]], [7.95, [0.62, 0.8, 0.36]], [8.55, [0.52, 0.76, 0.34]], [8.8, [0.6, 0.79, 0.34]], [9.05, [0.52, 0.79, 0.32]], [9.6, [0.54, 0.79, 0.32]], [10.0, [0.72, 0.82, 0.44]], [10.25, [0.94, 0.82, 0.46]], [10.5, [1.2, 0.82, 0.4]], [10.75, [1.42, 0.82, 0.24]], [11.0, [1.5, 0.82, -0.04]], [11.25, [1.42, 0.82, -0.32]], [11.5, [1.18, 0.82, -0.46]], [11.75, [0.9, 0.82, -0.47]], [12.0, [0.62, 0.82, -0.47]], [12.25, [0.38, 0.82, -0.48]], [12.5, [0.24, 0.82, -0.49]], [12.9, [0.18, 0.81, -0.49]]].map(([k, v]) => [k, [v[0] + C.x, v[1], v[2] + C.z]]))
  const BROT = track([[4.2, [W, 0.02, 0, 0]], [5.85, [W, 0.02, 0, 0]], [6.05, [W, -0.2, 0, 0]], [6.2, [W, 0.3, 0, 0]], [6.45, [W, 0.12, 0.05, 0]], [6.9, [W, 0.05, 0, 0]], [7.7, [W - 0.08, 0.1, 0, 0]], [8.55, [W - 0.1, 0.8, 0, 0]], [8.8, [W - 0.1, 0.3, 0, 0]], [9.05, [W - 0.1, 0.3, 0, 0.2]], [9.6, [W - 0.1, 0.28, 0, 0.2]], [9.8, [-1.3, 0.1, 0, 0]], [10.1, [0.4, 0.06, 0, 0]], [10.45, [1.5, 0.08, 0, 0]], [10.95, [3.0, 0.08, 0, 0]], [11.35, [4.5, 0.08, 0, 0]], [12.0, [4.75, 0.06, 0, 0]], [12.6, [2 * PI - 0.05, 0.08, 0, 0]], [13.2, [2 * PI, 0.26, 0.08, 0]]])
  // the parcel: x, y (its bottom), z, turn, tilt
  let PARCEL
  function parcelKeys () { const l = LAP(); PARCEL = track([[4.2, [2.85, 1.06, 0.68, 0, 0]], [4.4, [2.75, 1.06, 0.68, 0, 0]], [5.9, [0.7, 1.06, 0.68, 0, 0]], [6.08, [0.5, 0.98, 0.68, 0, 0.3]], [6.24, [0.62, 1.08, 0.67, 0, -0.16]], [6.45, [0.63, 1.06, 0.67, 0, 0.05]], [6.8, [0.62, 1.06, 0.66, 0, 0]], [7.1, [0.62, 1.06, 0.54, 0, 0]], [7.6, [0.4, 1.02, 0.41, 0, 0]], [7.95, [0.2, 0.96, 0.36, 0, 0]], [8.5, [HE, l, 0.3, 0, 0]], [8.56, [HE, l, 0.3, 0, 0]]]) }

  /* ---------- posing ---------- */
  const v1 = V(), v2 = V(), v3 = V(), v4 = V(), q1 = Q(), q2 = Q(), q3 = Q(), e1 = new THREE.Euler(), M4 = new THREE.Matrix4(), look = V(), gx = V(), gy = V(), gz = V()
  const LFOOT = stand(C.x + HE + 0.3, C.z + 0.4, 0.4), RFOOT = stand(C.x + HE - 0.17, C.z + 0.52, -0.18)
  const FREE = () => [0.15, -0.4, 0.1, 0.8, -0.3, -0.5]
  const hand = [[], []], holdOf = (i) => ({ a: -99, b: -98, c: 1e8, d: 1e9, fn: (g) => { const p = hand[i]; g.at.set(p[0] + C.x + HE, p[1], p[2] + C.z); g.f.set(p[3], p[4], p[5]); g.p.set(p[6], p[7], p[8]); g.depth = 0.016 }, pole: [0.75, -0.6, -0.35] })
  const headGuard = { at: V(0, -9, 0), r: 0.2 }, HANDS = [0, 1].map((i) => ({ free: FREE, keepOff: headGuard, bent: 9, holds: [holdOf(i)] }))

  // where he looks; in bench coordinates
  const LOOK = [[0, 'grass'], [0.95, 'cam'], [2.1, 'foot'], [3.95, 'away'], [5.55, 'bram'], [6.0, 'foot'], [6.6, 'bram'], [8.0, 'box'], [9.0, 'bram'], [9.55, 'cam'], [10.0, 'box']]
  function gaze (out) {
    let k = 'box'
    if (d >= 0) k = d < 0.3 ? 'cam' : d < 1.2 ? 'box' : d < OPEN.up + 0.2 ? 'pad' : d < OPEN.show + 0.5 ? 'pad' : d < OPEN.fly ? 'cam' : 'hero'
    else if (t >= READY) { const u = (idle % 5); k = idle > 2.2 && u > 2.2 && u < 3.6 ? 'cam' : 'box' } else for (const [a, n] of LOOK) if (t >= a) k = n
    if (k === 'grass') return out.copy(at(HE + 0.12, 0.62, 1.3)); if (k === 'foot') return out.copy(at(balloonAt[0] + 0.1, 0.85, 0.95)); if (k === 'away') return out.copy(at(HE - 1.3, 0.95, 1.2))
    if (k === 'bram') return out.copy(he.eye); if (k === 'cam' || k === 'hero') { stage.worldToLocal(out.copy(camera.position)); if (k === 'hero') out.y -= 0.25; return out }
    if (k === 'pad') { out.copy(props.controller.group.position); out.y += 0.12; out.z += 0.5; return out }
    out.copy(props.present.group.position); out.y += props.present.size[1] + 0.22; out.z += 0.8; return out
  }

  // the unwrapping hands: on the sides; a tap lets one of them grab the paper and fling it away
  function workHands (i) {
    const sd = i ? -1 : 1, [w, hh, dd] = props.present.size, y = LAP(), z = 0.3
    if (d < 0) {
      let u = 9; for (let k = tapAt.length - 1; k >= 0; k--) if (k % 2 === (i ? 0 : 1)) { u = clockT - tapAt[k]; break }
      if (u < 0.1) return h(sd * w * 0.12, y + hh + 0.03, z + 0.03, -sd * 0.5, -0.35, 0.5, 0, -1, 0.2)
      if (u < 0.34) return h(sd * (w / 2 + 0.24), y + hh + 0.3, z + 0.12, sd * 0.7, 0.9, 0.3, -sd * 0.4, 0, 1)
      return h(sd * w / 2, y + hh * 0.45, z, -sd * 0.2, -0.1, 1, -sd, 0, 0)
    }
    if (d < 0.3) return h(sd * w / 2, y + hh * 0.5, z, -sd * 0.2, 0, 1, -sd, 0, 0)
    const k = lidAt(d), a = sm(0, 0.45, k), b = sm(0.32, 1, k)
    if (d < OPEN.off) {
      if (i) return b < 0.02 ? h(-w / 2 - 0.004, y + hh - 0.02 + 0.13 * a, z + 0.02, 0.15, -0.05, 1, 1, 0, 0) : h(-w / 2 - 0.1, y + hh + 0.16, z, 0.2, 0.5, 1, 1, 0, 0)
      const f = sm(0.02, 0.25, k); return h(mix(w / 2 + 0.004, (w / 2 + 0.028) * b + 0.16 * Math.sin(b * PI) + 0.09 * (1 - b), f), mix(y + hh - 0.02, y + hh - 0.02 + 0.13 * a * (1 - b) + 0.05 * Math.sin(b * PI) - 0.02 * b, f), mix(z + 0.02, z + dd / 2 + 0.012, f), mix(-0.15, -0.9, f), mix(-0.05, 0.25, f), mix(1, 0.1, f), mix(-1, 0, f), 0, mix(0, -1, f))
    }
    const c = padAt(d), grip = 0.074
    if (d < OPEN.grab) { const k = sm(OPEN.dip, OPEN.grab, d); return h(sd * mix(w / 2 + 0.03, grip, k), mix(y + hh + 0.14, c[1] - 0.01, k), mix(z, c[2] + 0.005, k), -sd * 0.35, mix(0.2, 0.05, k), 1, -sd, mix(-0.4, 0, k), 0) }
    if (d < OPEN.fly + 0.12) return h(sd * grip, c[1] - 0.012, c[2] - 0.0, -sd * 0.35, 0.3, 1, -sd, 0, 0)
    // it is out of his hands: he cannot believe it
    const up = 0.03 * Math.sin((d - OPEN.fly) * 7) * sm(OPEN.fly, OPEN.fly + 1, d)
    return h(sd * 0.13, 1.0 + up, 0.34, -sd * 0.35, 1, 0.1, -sd, 0, 0.1)
  }
  const lidAt = (time) => clamp((time - OPEN.lid - 0.12) / (OPEN.off - OPEN.lid - 0.12), 0, 1)
  // the controller in his hands (x from his middle)
  const PAD = track([[0, [0, 0, 0.3, 0]], [OPEN.grab, [0, 0, 0.3, 0]], [OPEN.up, [0, 0.27, 0.36, 0.1]], [OPEN.show, [0, 0.33, 0.6, 0]], [OPEN.show + 0.25, [0, 0.31, 0.58, 0]], [OPEN.fly, [0, 0.32, 0.6, 0]]])
  const padOut = [0, 0, 0, 0], padAt = (time) => { const p = PAD(time); padOut[0] = p[0]; padOut[1] = p[1] + LAP() + 0.1; padOut[2] = p[2]; padOut[3] = p[3]; return padOut }

  function poseHim (dt) {
    const w = t >= READY ? 17 : 26, [lean, side, tw] = TRUNK(t), breathe = Math.sin(clockT * 1.7) * 0.018, lift = sm(0, 0.3, d)
    // shakes with every tap, sits up when it comes out
    const L = d < 0 ? lean + 0.05 * taps / TAPS * -1 : d < OPEN.off ? mix(lean, 0.16, lift) : d < OPEN.grab ? 0.4 : d < OPEN.show ? 0.1 : -0.02
    const rot = spring('rot', [0, L + breathe, side, tw], w, dt), nod = spring('nod', [t < READY ? 0.15 * sm(1.6, 2.2, t) * (1 - sm(5.2, 5.6, t)) : 0, t > 3.95 && t < 5.3 ? -0.15 : 0], 9, dt)
    gaze(v4); const lk = spring('look', [v4.x, v4.y, v4.z], d > OPEN.fly ? 6 : 9, dt); look.set(lk[0], lk[1], lk[2])
    const keys = [LEFT, RIGHT]
    for (let i = 0; i < 2; i++) { const p = t < READY && !taps ? keys[i](t) : workHands(i), s = spring('hand' + i, Array.from(p), t < READY ? 34 : d > OPEN.grab && d < OPEN.fly ? 40 : 24, dt); for (let k = 0; k < 9; k++) hand[i][k] = s[k] }
    const hop = d > OPEN.fly ? 0.012 * Math.abs(Math.sin((d - OPEN.fly) * 7)) * (1 - sm(OPEN.card + 1, OPEN.card + 3, d)) : 0
    him.pose(clockT, [C.x + HE, SEAT() + 0.105 + hop, C.z - 0.02], rot, [LFOOT, RFOOT], look, 1, nod, HANDS, 0.02)
    // the sore leg lies on the crate; it twitches when it is touched, or when somebody comes too near
    const jerk = jolt(t, 3.12, 0.035, 34, 6) + jolt(t, 6.02, 0.05, 26, 5) + (d < 0 ? 0 : hop)
    q1.copy(J.hips.quaternion); v1.set(J.lHip.position.x, J.lHip.position.y, 0).applyQuaternion(q1).add(him.pel); v2.copy(at(balloonAt[0], balloonAt[1] + Math.abs(jerk), balloonAt[2]))
    bones(J.lHip, J.lKnee, q1, v1, v2, v3.set(0.12, 1, 0.1), D.thigh, D.shin, true, v4, gx, q2)
    q3.setFromEuler(e1.set(-1.15 + jerk * 3, 0.5, 0.15, 'YXZ')); J.lAnk.quaternion.copy(q2).invert().multiply(q3)
    P.root.updateMatrixWorld(true); headGuard.at.set(0, 0.2, 0); stage.worldToLocal(J.head.localToWorld(headGuard.at))
    // the ice pack: lies on the balloon, and slides a little with it
    const swell = 0.032 + 0.088 * ankle.swollen * (1 + 0.1 * Math.max(0, Math.sin(clockT * 8.5)) * ankle.throb)
    e1.set(-0.3, 0.5, -0.12 + jerk * 1.5, 'YXZ'); props.ice.group.rotation.copy(e1); props.ice.group.position.copy(v3.set(0, swell, 0).applyEuler(e1)).add(v2); props.ice.group.position.y += 0.028
  }
  const bl = V(), bramHold = (i) => (g) => { // his left hand is on the camera's side: the parcel's front and back
    const p = props.present.group, [, hh, dd] = props.present.size, s = i ? -1 : 1; g.at.set(0.14, hh * 0.42, s * dd / 2).applyQuaternion(p.quaternion).add(p.position); g.f.set(-1, -0.12, -s * 0.15); g.p.set(0, 0, -s); g.depth = 0.016
  }
  const pat = (g) => { const tap = 0.05 * Math.max(0, Math.sin((clockT - 9.0) * 11)) * sm(9.0, 9.1, t) * (1 - sm(9.55, 9.6, t)); stage.worldToLocal(J.lSh.getWorldPosition(g.at)); g.at.y += 0.062 + tap; g.at.x += 0.01; g.f.set(-1, -0.15, -0.1); g.p.set(0, -1, 0); g.depth = 0.02 }
  const clasp = (i) => (g, _, b) => { const s = i ? -1 : 1, cheer = api.cheer; g.at.set(s * mix(0, 0.24, cheer), mix(0.16, 0.52, cheer) + 0.02 * Math.sin(clockT * 9) * (1 - cheer), mix(0.27, 0.12, cheer)).applyQuaternion(b.qChest).add(b.chest); g.f.set(s * 0.2 * cheer, 1, mix(0.3, 0.1, cheer)).applyQuaternion(b.qChest); g.p.set(-s, 0, cheer).applyQuaternion(b.qChest); g.depth = 0.018 }
  const HANG = track([[0, [0.07, -0.46, 0.1, 0.5, -0.2, -0.9]], [1, [0.07, -0.46, 0.1, 0.5, -0.2, -0.9]]])
  const BHANDS = [0, 1].map((i) => ({ free: HANG, bent: 0.97, holds: [{ a: -9, b: -8, c: 8.58, d: 8.8, fn: bramHold(i), pole: [0.9, -0.5, 0] }, ...i ? [{ a: 8.75, b: 8.98, c: 9.62, d: 9.85, fn: pat, pole: [0.9, -0.3, 0] }] : [], { a: 12.5 + i * 0.08, b: 13.0, c: 1e8, d: 1e9, fn: clasp(i), pole: [1, -0.5, 0] }] }))
  function poseBram (dt) {
    bram.root.visible = t > 4.15; if (!bram.root.visible) return
    const p = BPEL(clockT), r = BROT(clockT), walk = sm(4.2, 4.5, t) * (1 - sm(5.8, 6.0, t)), ph = (t - 4.55) / 0.27 * PI
    api.cheer = spring('cheer', [d > OPEN.up && d < OPEN.card + 2.5 ? 1 : 0], 9, dt)[0]
    const hop = Math.abs(Math.sin((d < 0 ? 0 : d) * 8)) * 0.07 * api.cheer * sm(OPEN.up, OPEN.up + 0.3, d), bounce = 0.01 * Math.sin(clockT * 5) * sm(12.8, 13.3, clockT)
    const lk = spring('blook', t < 6.05 ? [C.x - 2, 1.2, C.z + 1.2] : t < 6.75 ? [C.x + balloonAt[0], 0.55, C.z + 0.68] : t < 7.4 ? [C.x + HE, 1.25, C.z + 0.1] : t < 8.7 ? [C.x + HE, 0.7, C.z + 0.3] : t < READY ? [C.x + HE, 1.25, C.z + 0.1] : d > OPEN.up ? [C.x + HE, 1.3, C.z + 1.6] : [C.x + HE - 0.1, 1.12, C.z + 1.3], 10, dt)
    he.pose(clockT, [p[0], p[1] - 0.022 * Math.cos(2 * ph) * walk + bounce + hop * 0.4, p[2] + 0.018 * Math.sin(ph) * walk], [r[0], r[1], r[2], r[3] + 0.06 * Math.sin(ph) * walk], BFEET, bl.set(lk[0], lk[1], lk[2]), 1, [0.1 * bell(t, 9.7, 0.1), 0], BHANDS)
    if (hop) bram.root.position.y = hop
    bram.root.updateMatrixWorld(true)
  }

  /* ---------- the parcel and what is in it ---------- */
  const hp = V(), hq = Q(), from = V(), fq = Q(), swing = Q()
  // a closer look: k, x, y = wanted size and place (pixels from the middle of the screen), s, cx, cy = where it is now
  const zoom = { k: 1, x: 0, y: 0, s: 1, cx: 0, cy: 0 }, MAXZOOM = 3.6
  function zoomTo (k, x, y) {
    const W = window.innerWidth, H = window.innerHeight, was = zoom.k > 1
    if (k < 1.08) { k = 1; x = 0; y = -0.06 * H }
    const mx = 0.42 * W * k, my = 0.29 * W * k // half its size; its edge never leaves the middle of the screen
    zoom.k = Math.min(k, MAXZOOM); zoom.x = clamp(x, -mx, mx); zoom.y = k === 1 ? y : clamp(y, -my, my)
    if (was !== zoom.k > 1) { card.classList.toggle('in', !was ? false : true); zoomBox.textContent = was ? TEXT.zoom : TEXT.unzoom; zoomBox.classList.toggle('low', !was) }
  }
  function zoomStep (dt) {
    if (zoom.k === 1) zoom.y = -0.06 * window.innerHeight
    const q = d < OPEN.hero ? 1 : 1 - Math.exp(-(pinch || drag ? 30 : 11) * dt); zoom.s += (zoom.k - zoom.s) * q; zoom.cx += (zoom.x - zoom.cx) * q; zoom.cy += (zoom.y - zoom.cy) * q
  }
  function heroPose () { // in front of the lens: as large as the picture allows, above the card
    const f = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), wide = f * camera.aspect, dist = Math.max(0.16 / (2 * wide * 0.84), 0.105 / (2 * f * 0.3)); api.dist = dist
    const px = 2 * wide * dist / window.innerWidth // one screen pixel, there
    hp.set(zoom.cx * px, -zoom.cy * px, -dist).applyQuaternion(camera.quaternion).add(camera.position); hq.copy(camera.quaternion)
  }
  function poseParcel (dt) {
    const g = props.present.group, p = PARCEL(t); g.visible = t > 4.15
    const shake = tapAt.length ? clockT - tapAt[tapAt.length - 1] : 9, sh = d < 0 ? Math.exp(-shake * 9) * Math.sin(shake * 55) : d < OPEN.lid ? 0.35 * Math.sin(d * 70) * sm(0.1, 0.5, d) : 0
    g.position.copy(at(p[0], p[1] + Math.abs(sh) * 0.012, p[2])); g.rotation.set(sh * 0.03, p[3] + sh * 0.05, p[4] + sh * 0.07)
    torn = spring('torn', [taps / TAPS], 15, dt)[0]; props.present.tear(taps === TAPS && torn > 0.985 ? 1 : clamp(torn, 0, 1)); props.present.open(lidAt(d)); props.present.update(dt)
    const [, hh] = props.present.size, open = sm(OPEN.lid + 0.1, OPEN.lid + 0.6, d) * (1 - 0.75 * sm(OPEN.fly, OPEN.hero, d)), fl = 0.9 + 0.1 * Math.sin(clockT * 9)
    glow.position.copy(at(HE, LAP() + hh + 0.02, 0.32)); glow.scale.setScalar(0.5 + 0.9 * open); glow.material.opacity = 0.2 * open * fl; if (shine) shine.material.uniforms.k.value *= 0.62 * (1 - 0.7 * sm(OPEN.up, OPEN.show, d)); glow.visible = rays.visible = open > 0.01
    rays.position.copy(at(HE, LAP() + hh * 0.55, 0.3)); rays.children.forEach((m, i) => { m.rotation.z = (i - 3) * 0.24 + 0.05 * Math.sin(clockT * 1.3 + i * 2); m.material.opacity = 0.26 * open * (1 - 0.6 * sm(OPEN.up, OPEN.show, d)) * (0.7 + 0.3 * Math.sin(clockT * 2.1 + i * 1.7)) })
    // the controller
    const c = props.controller.group; c.visible = d > OPEN.lid; if (!c.visible) return
    const q = padAt(d); c.position.copy(at(HE + q[0], q[1], q[2])); c.rotation.set(-0.12 + 0.06 * Math.sin(d * 5) * sm(OPEN.show, OPEN.show + 0.3, d), 0, q[3])
    if (d > OPEN.fly) {
      const k = sm(OPEN.fly, OPEN.hero, d); zoomStep(dt); heroPose(); stage.worldToLocal(hp); stage.getWorldQuaternion(swing); hq.premultiply(swing.invert())
      sway += ((drag || zoom.k > 1 ? 0 : 1) - sway) * (1 - Math.exp(-5 * dt)); if (!drag) { turn.yaw *= Math.exp(-1.6 * dt); turn.pitch *= Math.exp(-1.6 * dt) }
      const h0 = Math.max(0, d - OPEN.hero), yaw = clamp(0.5 * sway * Math.sin(h0 * 0.8) * sm(0, 1.5, h0) + turn.yaw, -0.54, 0.54), pitch = 0.1 * sway * Math.sin(h0 * 0.53) * sm(0, 1.5, h0) + turn.pitch
      hq.multiply(swing.setFromEuler(e1.set(pitch, yaw, 0, 'YXZ')))
      from.copy(c.position); c.position.lerp(hp, k); c.position.y += 0.05 * Math.sin(k * PI); c.quaternion.slerp(hq, k); c.scale.setScalar(mix(1, zoom.s, k))
    }
  }

  /* ---------- pictures ---------- */
  let shot = -1
  function film () {
    const s = [
      () => { const k = sm(0.6, 1.7, t) * (1 - sm(2.1, 3.0, t)); return [-0.02 - 0.06 * k, mix(0.92, 1.05, k), 2.85 - 0.25 * sm(0, 4, t) - 0.75 * k, -0.05 - 0.12 * k, mix(0.98, 1.08, k), 0] },
      () => [0.17, 1.02, 3.2, 0.17, 1.04, 0.1],
      () => { const k = d < 0 ? taps / TAPS : 1; return [HE + 0.22 - 0.12 * k, 1.36 - 0.04 * k, 2.3 - 0.5 * k, HE + 0.09 - 0.07 * k, 0.94, 0.15] },
      () => [HE + 0.02, 1.36, 1.92 - 0.12 * sm(OPEN.up, OPEN.fly, d), HE, 1.06 + 0.12 * sm(OPEN.grab, OPEN.show, d), 0.2],
      () => [HE + 0.04, 1.12, 1.95, HE + 0.03, 0.45, 0],
    ], n = d > OPEN.fly ? 4 : d > OPEN.off ? 3 : t > 9.2 ? 2 : t > 4.35 ? 1 : 0, p = s[n]()
    v1.copy(at(p[0], p[1], p[2])); v2.copy(at(p[3], p[4], p[5])); stage.localToWorld(v1); stage.localToWorld(v2)
    camTo(v1, v2, n === 1 || n === 2 ? 3.2 : 4, shot < 0); shot = n
  }

  /* ---------- sounds, faces, words ---------- */
  const rip = (k) => { for (let i = 0; i < 9; i++) noise(0.3 + 0.12 * (i % 2), 1500 + 420 * i + 300 * k, 0.003, 0.035, 'bandpass', i * 0.021); noise(0.16, 5200, 0.02, 0.16, 'highpass', 0.04) }
  const CUES = [
    [0, () => { face.reset(); face.to('whimper', 0.3, 0.9); face.look(0, -0.6); crowdTo(0.04, 1) }], [0.55, () => caption(TEXT.title, TEXT.titleSub)], [1.45, () => noise(0.16, 700, 0.12, 0.6, 'lowpass')], [2.2, () => face.look(0.4, -0.8)], [2.7, () => face.to('dazed', 0.3, 0.35)],
    [3.12, () => { tone('sine', 300, 620, 0.25, 0.01, 0.14); face.to('pain', 0.07); face.shake(0.7) }], [3.75, () => { face.to('whimper', 0.35); face.shake(0.3); face.look(0, -0.3) }], [4.35, () => { for (const [i, f] of [523, 659, 784].entries()) tone('triangle', f, f, 0.12, 0.01, 0.2, i * 0.11) }], [4.7, () => caption(TEXT.parcel)],
    [5.95, () => { noise(0.3, 900, 0.01, 0.16); tone('sine', 520, 1100, 0.14, 0.02, 0.22) }], [6.02, () => { face.to('shock', 0.06); face.look(0, -0.5); face.shake(0) }], [6.95, () => { face.to('whimper', 0.3, 0.7); face.look(0, 0) }], [8.5, () => { noise(0.3, 240, 0.004, 0.1, 'lowpass'); face.to('neutral', 0.3); face.look(0, -0.5) }],
    [9.02, () => noise(0.22, 420, 0.004, 0.06, 'lowpass')], [9.35, () => noise(0.22, 420, 0.004, 0.06, 'lowpass')], [9.5, () => { face.to('weakSmile', 0.35, 0.6); face.look(0, 0) }],
  ]
  const DCUES = [
    [0.02, () => { face.to('shock', 0.15, 0.6); face.look(0, 0); crowdTo(0.015, 0.4) }], [0.15, () => { for (let i = 0; i < 12; i++) tone('triangle', 180 + i * 6, 190 + i * 6, 0.09, 0.004, 0.03, i * 0.035) }], [OPEN.lid + 0.1, () => { tone('sine', 220, 520, 0.3, 0.01, 0.16); for (let i = 0; i < 6; i++) tone('sine', [523, 659, 784, 1047, 1319, 1568][i], [523, 659, 784, 1047, 1319, 1568][i], 0.07, 0.03, 0.9, 0.08 + i * 0.08); face.to('shock', 0.15, 0.9); face.look(0, -0.6) }],
    [OPEN.grab, () => face.to('joy', 0.4)], [OPEN.up, () => { face.look(0, 0) }], [OPEN.show - 0.1, () => { for (const f of [392, 523, 659, 784]) tone('sawtooth', f, f, 0.07, 0.02, 0.7, 0, 2200); sfx.applause(); crowdTo(0.35, 0.3) }], [OPEN.fly, () => { noise(0.3, 700, 0.2, 0.5, 'lowpass'); sfx.jingle(); crowdTo(0.1, 2.5) }], [OPEN.card, () => { card.classList.add('in') }], [OPEN.card + 0.6, () => { zoomBox.style.setProperty('--card', card.offsetHeight + 'px'); zoomBox.classList.add('in') }],
  ]
  const FACES = [['shock', 0.3], ['weakSmile', 1], ['joy', 0.4], ['joy', 0.65], ['joy', 0.95]].map(([n, k], i) => () => { face.to(n, 0.2, k); face.look(0, -0.45 + 0.08 * i) })
  let clockT = 0
  function tap () {
    if (!api.on || api.done || t < READY - 0.35 || taps >= TAPS) return
    if (tapAt.length && clockT - tapAt[tapAt.length - 1] < 0.09) return
    tapAt.push(clockT); idle = 0; caption(TEXT.tear[taps], '', 'line'); taps++; FACES[taps - 1](); rip(taps); kick('rot', [0, -1.3, (taps % 2 ? 1 : -1) * 1.1, 0]); tapBox.classList.remove('late'); tapBox.style.setProperty('--k', taps); if (taps === TAPS) tapBox.classList.remove('in')
  }
  function onDown (e) {
    if (!api.on || e.target.closest('button')) return
    if (d < 0) { tap(); return }
    if (d < OPEN.hero || e.target.id !== 'c') return
    fingers.set(e.pointerId, mid(e))
    if (fingers.size === 2 && d > OPEN.card + 0.6) { const [p, q] = [...fingers.values()]; pinch = { gap: Math.max(20, Math.hypot(p.x - q.x, p.y - q.y)), k: zoom.k, x: (p.x + q.x) / 2 - zoom.x, y: (p.y + q.y) / 2 - zoom.y }; drag = lastTap = null } else if (fingers.size === 1) drag = { x: e.clientX, y: e.clientY, yaw: turn.yaw, pitch: turn.pitch, zx: zoom.x, zy: zoom.y, at: performance.now(), moved: false }
  }
  const fingers = new Map(), mid = (e) => ({ x: e.clientX - window.innerWidth / 2, y: e.clientY - window.innerHeight / 2 })
  function onMove (e) {
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, mid(e))
    if (pinch && fingers.size === 2) { // what lies between the fingers stays between the fingers
      const [p, q] = [...fingers.values()], k = clamp(pinch.k * Math.hypot(p.x - q.x, p.y - q.y) / pinch.gap, 1, MAXZOOM)
      zoomTo(k, (p.x + q.x) / 2 - pinch.x * k / pinch.k, (p.y + q.y) / 2 - pinch.y * k / pinch.k); return
    }
    if (!drag) return
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.hypot(dx, dy) > 12) drag.moved = true
    if (zoom.k > 1) zoomTo(zoom.k, drag.zx + dx, drag.zy + dy); else { turn.yaw = clamp(drag.yaw + dx * 0.009, -0.54, 0.54); turn.pitch = clamp(drag.pitch + dy * 0.006, -0.4, 0.4) }
  }
  function onUp (e) {
    fingers.delete(e.pointerId); if (pinch) { if (fingers.size < 2) pinch = null; return }
    const was = drag; drag = null; if (!was || was.moved || e.type === 'pointercancel') { lastTap = null; return }
    const now = performance.now(), p = mid(e); if (now - was.at > 350 || d < OPEN.card + 0.6) return
    if (lastTap && now - lastTap.at < 380 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 44) { // double tap: that spot, large, in the middle
      lastTap = null; const k = 2.6; if (zoom.k > 1) zoomTo(1, 0, 0); else zoomTo(k, -(p.x - zoom.x) * k, -(p.y - zoom.y) * k)
    } else lastTap = { at: now, ...p }
  }
  addEventListener('pointerdown', onDown); addEventListener('pointermove', onMove); addEventListener('pointerup', onUp); addEventListener('pointercancel', onUp)

  /* ---------- running it ---------- */
  const key = stadium.key, light = { p: key.position.clone(), t: key.target.position.clone(), cam: ['left', 'right', 'top', 'bottom'].map((k) => key.shadow.camera[k]) }
  function setLight (here) {
    if (here) { key.target.position.copy(C); key.position.copy(C).add(light.p).sub(light.t) } else { key.position.copy(light.p); key.target.position.copy(light.t) }
    ['left', 'right', 'top', 'bottom'].forEach((k, i) => { key.shadow.camera[k] = here ? [-3.6, 3.6, 3.6, -3.6][i] : light.cam[i] }); key.shadow.camera.updateProjectionMatrix()
  }
  const WIPE = 0.42 // to cover the picture; as long again to leave it
  function start () { prepare(); if (veil.length) { warm = 0; for (const [o, seen, cull] of veil) { o.visible = seen; o.frustumCulled = cull } veil.length = 0; stage.visible = false } api.on = true; api.done = false; wipeT = 0; t = -1; ui.classList.remove('hidden'); wipe.style.transform = 'translateX(-130%) skewX(-12deg)'; noise(0.25, 900, 0.18, 0.3) }
  function enter () { // behind the wipe
    onStart(); t = clockT = 0; d = -1; taps = 0; tapAt = []; idle = 0; torn = 0; fired = dFired = 0; bank = {}; shot = -1; turn.yaw = turn.pitch = 0; drag = null
    handKeys(); parcelKeys(); props.present.reset(); stage.add(P.root, bram.root); stage.visible = true; P.root.visible = true; setLight(true)
    fingers.clear(); pinch = lastTap = null; zoomTo(1, 0, 0); zoom.s = 1; zoom.cx = 0; zoom.cy = zoom.y; zoomBox.className = ''; zoomBox.textContent = TEXT.zoom; 
    ankle.set(1.05, 0.8); tapBox.className = ''; tapBox.style.setProperty('--k', 0); card.className = ''
  }
  function update (dt) {
    if (!api.on) { if (warm > 0 || veil.length) warmUp(); return }
    if (wipeT >= 0) {
      wipeT += dt; const k = clamp(wipeT / WIPE, 0, 2), x = k < 1 ? mix(-130, 0, k * k * (3 - 2 * k)) : mix(0, 130, sm(1, 2, k))
      wipe.style.transform = `translateX(${x}%) skewX(-12deg)`; if (wipeT >= WIPE && t < 0) enter(); else if (t < 0) return
      if (k >= 2) wipeT = -1
    }
    clockT += dt; const was = t; t = Math.min(ready ? READY : READY - 0.4, t + dt); if (t >= READY && was < READY) tapBox.classList.add('in')
    if (d < 0 && t >= READY) {
      idle += dt; if (idle > 4.5) tapBox.classList.add('late')
      if (idle > (taps ? 4 : 11)) tap() // nobody there? then he manages by himself
      if (taps === TAPS && clockT - tapAt[TAPS - 1] > 0.42) d = 0
    } else if (d >= 0) d += dt
    while (fired < CUES.length && t >= CUES[fired][0]) CUES[fired++][1]()
    while (dFired < DCUES.length && d >= DCUES[dFired][0]) DCUES[dFired++][1]()
    if (t > 3.05 && t < 4) ankle.set(1.05 + jolt(t, 3.12, 0.13, 30, 6), 0.8)
    stage.updateMatrixWorld(true); film(); poseParcel(dt); poseBram(dt); poseHim(dt); ankle.tick(dt); sprinkle(d - OPEN.show + 0.05)
  }
  function reset () {
    if (stage.visible || P.root.parent === stage) { scene.add(P.root, bram.root); P.root.rotation.set(0, 0, 0); P.offset.position.set(0, 0, 0); for (const k in J) J[k].rotation.set(0, 0, 0); J.hips.position.set(0, P.hipH, 0); bram.root.visible = false; bram.root.position.set(0, 0, 0); setLight(false) }
    api.on = api.done = false; stage.visible = false; ui.classList.add('hidden'); card.className = tapBox.className = say.className = ''; t = d = wipeT = -1; drag = null; fingers.clear(); pinch = null; zoom.k = zoom.s = 1; zoomBox.className = ''
  }
  api.cheer = 0
  return api
}
