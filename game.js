/* Penalty Legend — 3D swipe-to-shoot penalty game (Three.js) */
import * as THREE from './lib/three.module.js'
import { makeHuman, lerpPose } from './rig.js'

const $ = (id) => document.getElementById(id)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const lerp = (a, b, t) => a + (b - a) * t
const easeOut = (t) => 1 - Math.pow(1 - t, 3)
const easeIn = (t) => t * t * t
const easeInOut = (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
const rand = (a, b) => a + Math.random() * (b - a)
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1) // progress of t through [a, b]

const PARAMS = new URLSearchParams(location.search)
const ROUNDS = ['GROUP STAGE', 'ROUND OF 16', 'QUARTER-FINAL', 'SEMI-FINAL', 'THE FINAL']
const FINAL = ROUNDS.length - 1
const KICKS = 5
const NEEDED = 3
const GOAL_W = 7.32, GOAL_H = 2.44, HALF_W = GOAL_W / 2, POST_R = 0.06, BALL_R = 0.11
const SPOT = V(0, BALL_R, 11)
const NET_D = 1.8

/* ======================================================================
   Renderer / scene
   ====================================================================== */
const canvas = $('c')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.1
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap

const scene = new THREE.Scene()
scene.background = new THREE.Color(0x060d1f)
scene.fog = new THREE.Fog(0x060d1f, 45, 120)
const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 300)
const camLook = V()

const fx = $('fx'), fxc = fx.getContext('2d')
let W = 1, H = 1
function resize () {
  W = window.innerWidth; H = window.innerHeight
  renderer.setSize(W, H, false)
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  fx.width = W * dpr; fx.height = H * dpr; fxc.setTransform(dpr, 0, 0, dpr, 0, 0)
  const aspect = W / H
  camera.aspect = aspect
  // keep roughly a 40° horizontal view in portrait so the whole goal fits
  camera.fov = aspect < 1 ? clamp(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(17.5)) / aspect) * 180 / Math.PI, 50, 76) : 50
  camera.updateProjectionMatrix()
}

/* lights */
scene.add(new THREE.HemisphereLight(0xc8d8ff, 0x20401f, 1.1))
const sun = new THREE.DirectionalLight(0xfff4e0, 2.6)
sun.position.set(9, 22, 20); sun.target.position.set(0, 0, 6)
sun.castShadow = true
sun.shadow.mapSize.set(1024, 1024)
Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 70 })
sun.shadow.bias = -0.0005
scene.add(sun, sun.target)
const rim = new THREE.DirectionalLight(0x9fc4ff, 1.0)
rim.position.set(-10, 12, -20); scene.add(rim)

/* ---------- helpers ---------- */
function canvasTex (w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = renderer.capabilities.getMaxAnisotropy()
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]) }
  return t
}
function mulberry (a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.65, metalness: 0, ...o })
function mesh (geo, material, { cast = true, receive = false } = {}) {
  const m = new THREE.Mesh(geo, material); m.castShadow = cast; m.receiveShadow = receive; return m
}

/* ======================================================================
   Stadium
   ====================================================================== */
const world = new THREE.Group(); scene.add(world)

const grassTex = canvasTex(256, 256, (g, w, h) => {
  const r = mulberry(7)
  g.fillStyle = '#2f8f3e'; g.fillRect(0, 0, w, h / 2)
  g.fillStyle = '#28803a'; g.fillRect(0, h / 2, w, h / 2)
  for (let i = 0; i < 5000; i++) {
    g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${r() * 0.06})`
    g.fillRect(r() * w, r() * h, 1, 2)
  }
}, [10, 12])
const pitch = mesh(new THREE.PlaneGeometry(100, 100), mat(0xffffff, { map: grassTex, roughness: 0.95 }), { cast: false, receive: true })
pitch.rotation.x = -Math.PI / 2; pitch.position.z = 12; world.add(pitch)

const lineMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, emissive: 0x333333 })
function line (x1, z1, x2, z2, w = 0.12) {
  const len = Math.hypot(x2 - x1, z2 - z1)
  const m = mesh(new THREE.PlaneGeometry(len + w, w), lineMat, { cast: false, receive: true })
  m.rotation.x = -Math.PI / 2; m.rotation.z = -Math.atan2(z2 - z1, x2 - x1)
  m.position.set((x1 + x2) / 2, 0.006, (z1 + z2) / 2); world.add(m)
}
line(-34, 0, 34, 0)
line(-9.16, 0, -9.16, 5.5); line(9.16, 0, 9.16, 5.5); line(-9.16, 5.5, 9.16, 5.5)
line(-20.16, 0, -20.16, 16.5); line(20.16, 0, 20.16, 16.5); line(-20.16, 16.5, 20.16, 16.5)
{
  const a0 = Math.acos(5.5 / 9.15), n = 14
  for (let i = 0; i < n; i++) {
    const a = -a0 + (2 * a0) * i / n, b = -a0 + (2 * a0) * (i + 1) / n
    line(Math.sin(a) * 9.15, 11 + Math.cos(a) * 9.15, Math.sin(b) * 9.15, 11 + Math.cos(b) * 9.15)
  }
  const spot = mesh(new THREE.CircleGeometry(0.15, 20), lineMat, { cast: false, receive: true })
  spot.rotation.x = -Math.PI / 2; spot.position.set(0, 0.007, 11); world.add(spot)
}

// goal frame
const postMat = mat(0xffffff, { roughness: 0.3 })
const supportMat = mat(0xd0d0d0)
for (const x of [-HALF_W, HALF_W]) {
  const p = mesh(new THREE.CylinderGeometry(POST_R, POST_R, GOAL_H + POST_R, 16), postMat)
  p.position.set(x, (GOAL_H + POST_R) / 2, 0); world.add(p)
  const back = mesh(new THREE.CylinderGeometry(0.03, 0.03, GOAL_H, 8), supportMat)
  back.position.set(x, GOAL_H / 2, -NET_D); world.add(back)
  const top = mesh(new THREE.CylinderGeometry(0.03, 0.03, NET_D, 8), supportMat)
  top.rotation.x = Math.PI / 2; top.position.set(x, GOAL_H, -NET_D / 2); world.add(top)
}
{
  const bar = mesh(new THREE.CylinderGeometry(POST_R, POST_R, GOAL_W + POST_R * 2, 16), postMat)
  bar.rotation.z = Math.PI / 2; bar.position.set(0, GOAL_H, 0); world.add(bar)
}
// net
const netTex = canvasTex(64, 64, (g, w, h) => {
  g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 4
  g.strokeRect(0, 0, w, h)
})
netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping
function netMat (rx, ry) {
  const t = netTex.clone(); t.needsUpdate = true; t.repeat.set(rx, ry)
  return new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.25, side: THREE.DoubleSide, depthWrite: false, opacity: 0.85 })
}
const CELL = 0.16
const netBackGeo = new THREE.PlaneGeometry(GOAL_W, GOAL_H, 30, 12)
const netBack = new THREE.Mesh(netBackGeo, netMat(GOAL_W / CELL, GOAL_H / CELL))
netBack.position.set(0, GOAL_H / 2, -NET_D); world.add(netBack)
const netBase = Float32Array.from(netBackGeo.attributes.position.array)
const netVel = new Float32Array(netBase.length / 3)
const netOff = new Float32Array(netBase.length / 3)
{
  const roof = new THREE.Mesh(new THREE.PlaneGeometry(GOAL_W, NET_D), netMat(GOAL_W / CELL, NET_D / CELL))
  roof.rotation.x = Math.PI / 2; roof.position.set(0, GOAL_H, -NET_D / 2); world.add(roof)
  for (const s of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.PlaneGeometry(NET_D, GOAL_H), netMat(NET_D / CELL, GOAL_H / CELL))
    side.rotation.y = Math.PI / 2; side.position.set(s * HALF_W, GOAL_H / 2, -NET_D / 2); world.add(side)
  }
}
function netHit (x, y, power) {
  for (let i = 0; i < netOff.length; i++) {
    const dx = netBase[i * 3] - x, dy = netBase[i * 3 + 1] + GOAL_H / 2 - y
    netVel[i] -= Math.exp(-(dx * dx + dy * dy) / 0.7) * power * 7
  }
}
function updateNet (dt) {
  const pos = netBackGeo.attributes.position
  for (let i = 0; i < netOff.length; i++) {
    netVel[i] += -netOff[i] * 60 * dt
    netVel[i] *= Math.pow(0.04, dt)
    netOff[i] += netVel[i] * dt
    pos.array[i * 3 + 2] = netBase[i * 3 + 2] + netOff[i]
  }
  pos.needsUpdate = true
}

// crowd stands (two texture frames: calm / jumping)
function crowdTex (seed) {
  return canvasTex(1024, 256, (g, w, h) => {
    const r = mulberry(seed)
    g.fillStyle = '#0d1424'; g.fillRect(0, 0, w, h)
    const cols = ['#e63946', '#f1faee', '#ffd400', '#1d7bd8', '#ff7a00', '#2ec4b6', '#ffffff', '#c1121f', '#7b2cbf', '#2a9d8f']
    const skin = ['#f1c9a5', '#e0ac85', '#c68863', '#8d5a3b', '#f6d7bd']
    const rowH = 32
    for (let row = 0; row < h / rowH; row++) {
      const y = row * rowH
      g.fillStyle = '#1b2437'; g.fillRect(0, y + rowH - 8, w, 8)
      for (let x = (row % 2) * 6; x < w; x += 13 + r() * 3) {
        if (r() < 0.06) continue
        const up = seed === 2 && r() < 0.6 ? -6 : 0
        const c = cols[Math.floor(r() * cols.length)]
        g.fillStyle = c; g.fillRect(x, y + 12 + up, 10, 14)
        g.fillStyle = skin[Math.floor(r() * skin.length)]
        g.beginPath(); g.arc(x + 5, y + 8 + up, 4.5, 0, 7); g.fill()
        if (r() < 0.07) { g.fillStyle = '#d90f1f'; g.beginPath(); g.moveTo(x, y + 6 + up); g.lineTo(x + 10, y + 6 + up); g.lineTo(x + 7, y - 4 + up); g.fill() } // santa hats
        if (seed === 2 && up && r() < 0.5) { g.fillStyle = c; g.fillRect(x - 2, y - 4 + up, 3, 12); g.fillRect(x + 9, y - 4 + up, 3, 12) }
      }
    }
  })
}
const crowdA = crowdTex(1), crowdB = crowdTex(2)
const crowdMats = []
function stand (w, h, pos, rotY, tilt) {
  const t1 = crowdA.clone(), t2 = crowdB.clone()
  for (const t of [t1, t2]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(w / 26, h / 6.5); t.needsUpdate = true }
  const m = new THREE.MeshLambertMaterial({ map: t1 }); m.userData = { a: t1, b: t2 }
  crowdMats.push(m)
  const s = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m)
  s.position.copy(pos); s.rotation.order = 'YXZ'; s.rotation.y = rotY; s.rotation.x = -tilt
  world.add(s)
  const roof = new THREE.Mesh(new THREE.BoxGeometry(w, 0.6, 9), mat(0x111827))
  roof.position.set(0, h / 2 + 1.5, -3); roof.rotation.x = tilt; s.add(roof)
}
stand(64, 24, V(0, 11, -24), 0, 0.62)
stand(72, 24, V(-31, 11, 20), Math.PI / 2, 0.62)
stand(72, 24, V(31, 11, 20), -Math.PI / 2, 0.62)
{
  const wall = new THREE.Mesh(new THREE.BoxGeometry(110, 2.2, 1), mat(0x0b1220))
  wall.position.set(0, 1.1, -14.5); world.add(wall)
}

// LED ad boards
const adTex = canvasTex(2048, 96, (g, w, h) => {
  const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#0b3d91'); grd.addColorStop(1, '#06204d')
  g.fillStyle = grd; g.fillRect(0, 0, w, h)
  g.font = '900 italic 62px -apple-system, Arial'; g.textBaseline = 'middle'
  const items = [['MERRY CHRISTMAS', '#ffd400'], ['★', '#ffffff'], ['PENALTY LEGEND', '#ffffff'], ['★', '#ff3b3b'], ['HO HO HO', '#2ee66b'], ['★', '#ffffff']]
  let x = 20
  for (const [txt, c] of items) { g.fillStyle = c; g.fillText(txt, x, h / 2 + 3); x += g.measureText(txt).width + 50 }
}, [3, 1])
const adMat = new THREE.MeshBasicMaterial({ map: adTex, toneMapped: false })
{
  const b = new THREE.Mesh(new THREE.BoxGeometry(60, 0.95, 0.15), adMat)
  b.position.set(0, 0.48, -5); world.add(b)
  for (const s of [-1, 1]) {
    const sb = new THREE.Mesh(new THREE.BoxGeometry(40, 0.95, 0.15), adMat)
    sb.rotation.y = Math.PI / 2; sb.position.set(s * 24, 0.48, 14); world.add(sb)
  }
}

// floodlights
const glowTex = canvasTex(128, 128, (g, w, h) => {
  const rg = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2)
  rg.addColorStop(0, 'rgba(255,255,240,1)'); rg.addColorStop(0.25, 'rgba(255,250,220,.6)'); rg.addColorStop(1, 'rgba(255,250,220,0)')
  g.fillStyle = rg; g.fillRect(0, 0, w, h)
})
for (const [x, z] of [[-34, -20], [34, -20], [-34, 40], [34, 40]]) {
  const pole = new THREE.Mesh(new THREE.BoxGeometry(0.8, 34, 0.8), mat(0x1b2335))
  pole.position.set(x, 17, z); world.add(pole)
  const panel = new THREE.Mesh(new THREE.BoxGeometry(7, 3.5, 0.6), new THREE.MeshBasicMaterial({ color: 0xfffbe8 }))
  panel.position.set(x, 34, z); panel.lookAt(0, 0, 8); world.add(panel)
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xfff6d8, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }))
  glow.scale.set(26, 26, 1); glow.position.set(x, 34, z); world.add(glow)
}

// snow
const SNOW = 1400
const snowGeo = new THREE.BufferGeometry()
const snowPos = new Float32Array(SNOW * 3)
for (let i = 0; i < SNOW; i++) { snowPos[i * 3] = rand(-30, 30); snowPos[i * 3 + 1] = rand(0, 26); snowPos[i * 3 + 2] = rand(-15, 30) }
snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3))
const flakeTex = canvasTex(32, 32, (g) => {
  const rg = g.createRadialGradient(16, 16, 0, 16, 16, 16); rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = rg; g.fillRect(0, 0, 32, 32)
})
const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ size: 0.13, map: flakeTex, transparent: true, depthWrite: false, opacity: 0.9 }))
scene.add(snow)
let T = 0
function updateSnow (dt) {
  for (let i = 0; i < SNOW; i++) {
    snowPos[i * 3 + 1] -= dt * (0.9 + (i % 7) * 0.12)
    snowPos[i * 3] += Math.sin(T + i) * dt * 0.25
    if (snowPos[i * 3 + 1] < 0) snowPos[i * 3 + 1] = 26
  }
  snowGeo.attributes.position.needsUpdate = true
}

/* ======================================================================
   Ball
   ====================================================================== */
const ballTex = canvasTex(512, 256, (g, w, h) => {
  g.fillStyle = '#fafafa'; g.fillRect(0, 0, w, h)
  g.fillStyle = '#111'
  const pent = (cx, cy, r, sx = 1) => {
    g.beginPath()
    for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * Math.PI * 2 / 5; g.lineTo(cx + Math.cos(a) * r * sx, cy + Math.sin(a) * r) }
    g.fill()
  }
  for (let i = 0; i < 5; i++) { pent(i * w / 5 + w / 10, h * 0.36, 26, 1.1); pent(i * w / 5, h * 0.68, 26, 1.1); pent(i * w / 5 + w, h * 0.68, 26, 1.1) }
  pent(w / 2, 10, 40, 6); pent(w / 2, h - 10, 40, 6)
})
const ball = mesh(new THREE.SphereGeometry(BALL_R, 32, 18), mat(0xffffff, { map: ballTex, roughness: 0.35 }), { cast: false })
scene.add(ball)
const ballShadow = new THREE.Mesh(new THREE.CircleGeometry(BALL_R * 1.1, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }))
ballShadow.rotation.x = -Math.PI / 2; scene.add(ballShadow)

/* ======================================================================
   Characters (articulated rigs from rig.js)
   ====================================================================== */
const texFn = (w, h, draw) => canvasTex(w, h, draw)
const faceTex = new THREE.TextureLoader().load('assets/face.png')
faceTex.colorSpace = THREE.SRGBColorSpace
const FACE_ASPECT = 405 / 600

/* ---------- the legend: 2 m tall, photo face ---------- */
const P = makeHuman({ scale: 1.0, legs: 1.1, arms: 1.05, number: '10', texFn, chestBand: [0xffffff, 0xd8121b], cuffs: 0xd8121b, colors: { skin: 0xf0b08e, kit: 0x1b2a6b, kit2: 0xd8121b, shorts: 0xffffff, socks: 0xd8121b, boots: 0x111111 } })
scene.add(P.root)
const HEAD_H = 0.66
// back of the head (seen from behind): ginger hair
const hairBlob = mesh(new THREE.SphereGeometry(0.17, 20, 16), mat(0xc77a3d, { roughness: 0.9 }))
hairBlob.scale.set(1, 1.4, 1.1); hairBlob.position.set(0, 0.24, -0.02); P.j.head.add(hairBlob)
// invisible head that still casts a shadow (sprites don't)
const headShadow = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }))
headShadow.scale.set(1, 1.5, 1); headShadow.position.y = 0.26; headShadow.castShadow = true; P.j.head.add(headShadow)
// the photo face: pivot at the chin so it stays on the neck, rotated to follow the head on screen
const faceMat = new THREE.SpriteMaterial({ map: faceTex, toneMapped: false, transparent: true, alphaTest: 0.05 })
const faceSprite = new THREE.Sprite(faceMat)
faceSprite.center.set(0.5, 0.04)
faceSprite.scale.set(HEAD_H * FACE_ASPECT, HEAD_H, 1); faceSprite.position.set(0, -0.03, 0.05)
P.j.head.add(faceSprite)
let faceWiggle = 0
const _hp = V(), _hf = V(), _hu = V(), _q = new THREE.Quaternion(), _tc = V(), _p1 = V(), _p2 = V()
function updateHeadBillboard () {
  P.j.head.getWorldPosition(_hp)
  P.j.head.getWorldQuaternion(_q)
  _hf.set(0, 0, 1).applyQuaternion(_q)
  _hu.set(0, 1, 0).applyQuaternion(_q)
  _tc.copy(camera.position).sub(_hp).normalize()
  const dot = _hf.dot(_tc), front = dot > 0.02
  faceSprite.visible = front
  faceSprite.scale.x = HEAD_H * FACE_ASPECT * (0.55 + 0.45 * clamp(dot * 1.6, 0, 1))
  hairBlob.visible = !front
  // screen-space angle of the head's "up" so the face tilts with the body (lying down, falling...)
  _p1.copy(_hp).project(camera)
  _p2.copy(_hp).addScaledVector(_hu, 0.3).project(camera)
  const dx = (_p2.x - _p1.x) * camera.aspect, dy = _p2.y - _p1.y
  faceMat.rotation = (Math.hypot(dx, dy) > 1e-5 ? Math.atan2(-dx, dy) : 0) + faceWiggle
}

/* ---------- keeper: 1.85 m, Santa hat ---------- */
const K = makeHuman({ scale: 0.95, number: '1', texFn, colors: { skin: 0xd9a27e, kit: 0x18a558, kit2: 0x0b5d2e, shorts: 0x111111, socks: 0x18a558, boots: 0x222222, gloves: 0xf5f5f5 } })
function simpleHead (R, skinMat, hairColor) {
  const h = R.j.head
  const sk = mesh(new THREE.SphereGeometry(0.115, 18, 14), skinMat); sk.scale.set(0.92, 1.08, 1); sk.position.y = 0.12; h.add(sk)
  const hair = mesh(new THREE.SphereGeometry(0.12, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2.1), mat(hairColor, { roughness: 0.9 })); hair.position.set(0, 0.135, -0.01); h.add(hair)
  for (const sd of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), mat(0x111111)); e.position.set(sd * 0.04, 0.14, 0.1); h.add(e)
    const ear = mesh(new THREE.SphereGeometry(0.03, 8, 6), skinMat); ear.scale.set(0.5, 1, 0.8); ear.position.set(sd * 0.108, 0.12, 0); h.add(ear)
  }
  const nose = mesh(new THREE.ConeGeometry(0.02, 0.05, 8), skinMat); nose.rotation.x = Math.PI / 2; nose.position.set(0, 0.11, 0.12); h.add(nose)
  return h
}
{
  const h = simpleHead(K, K.mats.skin, 0x2b1a10)
  const hat = mesh(new THREE.ConeGeometry(0.13, 0.32, 18), mat(0xd90f1f)); hat.position.set(0, 0.36, -0.05); hat.rotation.x = -0.5; h.add(hat)
  const brim = mesh(new THREE.TorusGeometry(0.115, 0.032, 8, 20), mat(0xffffff)); brim.rotation.x = Math.PI / 2 - 0.15; brim.position.set(0, 0.22, -0.01); h.add(brim)
  const pom = mesh(new THREE.SphereGeometry(0.045, 10, 8), mat(0xffffff)); pom.position.set(0, 0.47, -0.2); h.add(pom)
}
const keeperHolder = new THREE.Group(); scene.add(keeperHolder)
keeperHolder.add(K.root); K.root.position.y = -K.hipH // holder pivots at the pelvis
const K_BASE = V(0, K.hipH, 0.35)
const K_FEET = K.hipH, K_HANDS = 1.2 // pelvis→feet / pelvis→fingertips with arms overhead

/* ---------- medics + stretcher (for the ending) ---------- */
const medics = []
for (let i = 0; i < 2; i++) {
  const m = makeHuman({ scale: 0.93, cross: true, texFn, colors: { skin: [0xe9b896, 0x9c6a48][i], kit: 0xffffff, kit2: 0xd00000, shorts: 0x1f3b73, socks: 0x1f3b73, boots: 0x111111 } })
  const h = simpleHead(m, m.mats.skin, [0x6b4423, 0x111111][i])
  const cap = mesh(new THREE.SphereGeometry(0.122, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.4), mat(0x1f3b73)); cap.position.set(0, 0.14, 0); h.add(cap)
  const peak = mesh(new THREE.BoxGeometry(0.16, 0.015, 0.09), mat(0x1f3b73)); peak.position.set(0, 0.17, 0.12); h.add(peak)
  m.root.visible = false; scene.add(m.root); medics.push(m)
}
const stretcher = new THREE.Group()
{
  const bed = mesh(new THREE.BoxGeometry(2.0, 0.05, 0.6), mat(0xff6b1a)); stretcher.add(bed)
  const pillow = mesh(new THREE.BoxGeometry(0.3, 0.06, 0.45), mat(0xffffff)); pillow.position.set(0.85, 0.05, 0); stretcher.add(pillow)
  for (const z of [-0.32, 0.32]) {
    const pole = mesh(new THREE.CylinderGeometry(0.022, 0.022, 2.9, 8), mat(0xcccccc, { metalness: 0.6, roughness: 0.3 })); pole.rotation.z = Math.PI / 2; pole.position.z = z; stretcher.add(pole)
  }
}
stretcher.visible = false; scene.add(stretcher)
const HANDLES = [V(-1.38, 0, -0.32), V(-1.38, 0, 0.32), V(1.38, 0, -0.32), V(1.38, 0, 0.32)]

/* ---------- poses ---------- */
const POSE = {
  idle: (t) => ({
    spine: [0.04 + Math.sin(t * 2) * 0.015, 0, 0], chest: [-0.02, 0, 0], neck: [-0.04, 0, 0],
    lSh: [0.05, 0, 0.14], rSh: [0.05, 0, -0.14], lEl: [-0.25, 0, 0], rEl: [-0.25, 0, 0], lWr: [0, 0, -0.1], rWr: [0, 0, 0.1],
    lHip: [0, 0, 0.07], rHip: [0, 0, -0.07], lKnee: [0.06, 0, 0], rKnee: [0.06, 0, 0], hips: [0, Math.sin(t * 0.7) * 0.05, 0],
  }),
  run: (ph, amp = 1, lean = 0.16) => {
    const s = Math.sin(ph), c = Math.cos(ph)
    const kL = 0.25 + 1.35 * Math.pow(Math.max(0, c), 1.4), kR = 0.25 + 1.35 * Math.pow(Math.max(0, -c), 1.4)
    const hL = -0.8 * s * amp, hR = 0.8 * s * amp
    return {
      hips: [0, 0.16 * s * amp, 0], spine: [lean, -0.08 * s * amp, 0], chest: [0.02, -0.14 * s * amp, 0], neck: [-lean * 0.8, 0.18 * s * amp, 0],
      lHip: [hL, 0, 0.03], rHip: [hR, 0, -0.03], lKnee: [kL * amp, 0, 0], rKnee: [kR * amp, 0, 0],
      lAnk: [-(hL + kL * amp) * 0.8 + 0.35 * Math.max(0, -c) * amp, 0, 0], rAnk: [-(hR + kR * amp) * 0.8 + 0.35 * Math.max(0, c) * amp, 0, 0],
      lSh: [0.7 * s * amp, 0, 0.12], rSh: [-0.7 * s * amp, 0, -0.12], lEl: [-1.45, 0, 0], rEl: [-1.45, 0, 0],
    }
  },
  // k: 0 → 1 = wind-up, strike, follow-through (right foot)
  kick: (k) => {
    const w = easeOut(seg(k, 0, 0.45)), st = seg(k, 0.45, 0.72), f = seg(k, 0.72, 1)
    const rHip = k < 0.45 ? lerp(-0.1, 0.8, w) : k < 0.72 ? lerp(0.8, -1.2, easeIn(st) * 0.4 + st * 0.6) : lerp(-1.2, -1.45, f)
    const rKnee = k < 0.45 ? lerp(0.4, 2.0, w) : k < 0.72 ? lerp(2.0, 0.08, easeOut(st)) : 0.12
    return {
      hips: [0, lerp(-0.35, 0.35, st), 0], spine: [lerp(0.18, 0.02, st) - 0.12 * f, lerp(-0.2, 0.25, st), 0], chest: [0, lerp(-0.15, 0.2, st), 0], neck: [0.3, 0, 0],
      lHip: [-0.3, 0, 0.1], lKnee: [0.5, 0, 0],
      rHip: [rHip, 0, -0.06], rKnee: [rKnee, 0, 0], rAnk: [0.8, 0, 0],
      lSh: [-0.3, 0, lerp(0.4, 1.35, w)], lEl: [-0.5, 0, 0], rSh: [lerp(0.2, 0.75, st), 0, -0.5], rEl: [-0.6, 0, 0],
    }
  },
  slide: (t) => ({
    spine: [-0.38, 0, 0], chest: [-0.15, 0, 0], neck: [-0.4, Math.sin(t * 3) * 0.2, 0],
    lHip: [0, 0, 0.14], rHip: [0, 0, -0.14], lKnee: [1.62, 0, 0], rKnee: [1.62, 0, 0], lAnk: [0.95, 0, 0], rAnk: [0.95, 0, 0],
    lSh: [-0.35, 0, 2.25 + Math.sin(t * 10) * 0.12], rSh: [-0.35, 0, -2.25 - Math.sin(t * 10) * 0.12], lEl: [-0.6, 0, 0], rEl: [-0.6, 0, 0],
  }),
  // keeper
  ready: (t) => ({
    spine: [0.38, 0, 0], chest: [0.1, 0, 0], neck: [-0.45, 0, 0],
    lHip: [-0.6, 0, 0.3], rHip: [-0.6, 0, -0.3], lKnee: [0.95, 0, 0], rKnee: [0.95, 0, 0],
    lSh: [-0.75, 0, 0.55 + Math.sin(t * 4.6) * 0.06], rSh: [-0.75, 0, -0.55 - Math.sin(t * 4.6) * 0.06], lEl: [-0.7, 0, 0], rEl: [-0.7, 0, 0], lWr: [-0.3, 0, 0], rWr: [-0.3, 0, 0],
  }),
  dive: (side) => ({
    spine: [0.05, 0, side * 0.15], chest: [0, 0, side * 0.1], neck: [0, 0, side * 0.2],
    lSh: [-0.1, 0, 2.95], rSh: [-0.1, 0, -2.95], lEl: [-0.15, 0, 0], rEl: [-0.15, 0, 0],
    lHip: [side > 0 ? -0.1 : -0.5, 0, 0.12], lKnee: [side > 0 ? 0.15 : 0.9, 0, 0], rHip: [side > 0 ? -0.5 : -0.1, 0, -0.12], rKnee: [side > 0 ? 0.9 : 0.15, 0, 0],
    lAnk: [0.6, 0, 0], rAnk: [0.6, 0, 0],
  }),
  cheer: (t) => ({
    spine: [-0.1, 0, 0], neck: [-0.3, 0, 0], lHip: [-0.2, 0, 0.08], rHip: [-0.2, 0, -0.08], lKnee: [0.4, 0, 0], rKnee: [0.4, 0, 0],
    lSh: [-0.2, 0, 2.5 + Math.sin(t * 16) * 0.25], rSh: [-0.2, 0, -2.5 - Math.sin(t * 16) * 0.25], lEl: [-1.3, 0, 0], rEl: [-1.3, 0, 0],
  }),
}
// hands on the head (despair / shock), done with IK so the hands really land on the head
const _ik1 = V(), _ik2 = V(), _side = V(), _fwd = V(), _up = V()
function handsOnHead (R, headTop = 0.22, spread = 0.1) {
  R.j.head.getWorldPosition(_ik1)
  R.j.head.getWorldQuaternion(_q)
  _up.set(0, 1, 0).applyQuaternion(_q); _fwd.set(0, 0, 1).applyQuaternion(_q); _side.set(1, 0, 0).applyQuaternion(_q)
  for (const sd of [1, -1]) {
    const tgt = _ik1.clone().addScaledVector(_up, headTop).addScaledVector(_side, sd * spread).addScaledVector(_fwd, -0.06)
    R.j[sd > 0 ? 'lSh' : 'rSh'].getWorldPosition(_ik2)
    const pole = _ik2.clone().addScaledVector(_side, sd * 0.9).addScaledVector(_fwd, 0.15).addScaledVector(_up, -0.25)
    R.ik(sd > 0 ? 'lArm' : 'rArm', tgt, pole)
  }
}
function placeRoot (R, pos, rotY, rotX = 0) {
  R.root.position.copy(pos); R.root.rotation.y = rotY; R.root.rotation.x = rotX
}

/* ======================================================================
   Audio (all synthesised, no files)
   ====================================================================== */
const A = { ctx: null, muted: localStorage.getItem('pl_mute') === '1', crowd: null }
function initAudio () {
  if (A.ctx) { if (A.ctx.state === 'suspended') A.ctx.resume(); return }
  const AC = window.AudioContext || window.webkitAudioContext
  if (!AC) return
  const a = A.ctx = new AC()
  A.master = a.createGain(); A.master.gain.value = A.muted ? 0 : 0.9; A.master.connect(a.destination)
  const len = a.sampleRate * 2, buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
  A.noise = buf
  const src = a.createBufferSource(); src.buffer = buf; src.loop = true
  const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 650; bp.Q.value = 0.5
  const g = a.createGain(); g.gain.value = 0.07
  src.connect(bp).connect(g).connect(A.master); src.start()
  A.crowd = g
}
function env (node, t, peak, a, d) {
  node.gain.setValueAtTime(0.0001, t)
  node.gain.exponentialRampToValueAtTime(peak, t + a)
  node.gain.exponentialRampToValueAtTime(0.0001, t + a + d)
}
function tone (type, f0, f1, vol, a, d, delay = 0, lowpass = 0) {
  if (!A.ctx) return null
  const c = A.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain()
  o.type = type; o.frequency.setValueAtTime(f0, t)
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + a + d)
  env(g, t, vol, a, d)
  if (lowpass) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lowpass; o.connect(f).connect(g) } else o.connect(g)
  g.connect(A.master); o.start(t); o.stop(t + a + d + 0.05)
  return o
}
function noise (vol, freq, a, d, type = 'bandpass', delay = 0) {
  if (!A.ctx) return
  const c = A.ctx, t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
  s.buffer = A.noise; f.type = type; f.frequency.value = freq; f.Q.value = 0.7
  env(g, t, vol, a, d); s.connect(f).connect(g).connect(A.master); s.start(t, Math.random()); s.stop(t + a + d + 0.05)
}
function vibrato (o, rate, depth, start, stop) {
  if (!o) return
  const l = A.ctx.createOscillator(), lg = A.ctx.createGain()
  l.frequency.value = rate; lg.gain.value = depth; l.connect(lg).connect(o.frequency)
  l.start(A.ctx.currentTime + start); l.stop(A.ctx.currentTime + stop)
}
function crowdTo (v, time = 0.4) {
  if (!A.crowd) return
  const t = A.ctx.currentTime
  A.crowd.gain.cancelScheduledValues(t); A.crowd.gain.setValueAtTime(A.crowd.gain.value, t)
  A.crowd.gain.linearRampToValueAtTime(v, t + time)
}
const sfx = {
  kick () { tone('sine', 170, 45, 0.9, 0.004, 0.2); noise(0.3, 2500, 0.003, 0.05) },
  whistle () { for (const f of [2650, 2920]) vibrato(tone('sine', f, f, 0.06, 0.02, 0.35), 28, 70, 0, 0.45) },
  post () { for (const f of [880, 1320, 2210]) tone('triangle', f, f, 0.25, 0.002, 0.8) },
  net () { noise(0.4, 1200, 0.005, 0.3) },
  save () { noise(0.6, 400, 0.005, 0.12); sfx.groan() },
  groan () { tone('sawtooth', 260, 140, 0.07, 0.1, 0.9, 0, 600); crowdTo(0.03, 0.3); setTimeout(() => crowdTo(0.07, 1.5), 900) },
  roar () { crowdTo(0.6, 0.2); setTimeout(() => crowdTo(0.07, 2.5), 900) },
  heartbeat () { tone('sine', 62, 48, 0.9, 0.01, 0.12); tone('sine', 58, 44, 0.6, 0.01, 0.12, 0.22) },
  whoosh () { noise(0.35, 500, 0.3, 0.5, 'lowpass') },
  crack () { noise(1.0, 3500, 0.001, 0.07, 'highpass'); tone('square', 900, 120, 0.5, 0.001, 0.08); tone('sine', 120, 40, 1, 0.003, 0.3); noise(0.6, 1800, 0.001, 0.12, 'bandpass', 0.05) },
  gasp () { noise(0.7, 900, 0.15, 1.2); crowdTo(0.02, 1.5) },
  trombone () {
    [[392, 0], [370, 0.45], [349, 0.9]].forEach(([f, d]) => tone('sawtooth', f, f * 0.98, 0.12, 0.03, 0.38, d, 1400))
    vibrato(tone('sawtooth', 330, 300, 0.13, 0.03, 1.6, 1.35, 1400), 6, 10, 1.35, 3)
  },
  applause () { for (let i = 0; i < 22; i++) noise(0.15, rand(1500, 3500), 0.01, 0.05, 'bandpass', i * 0.11 + rand(0, 0.08)); crowdTo(0.15, 1) },
  jingle () { [659, 659, 659, 0, 659, 659, 659, 0, 659, 784, 523, 587, 659].forEach((f, i) => f && tone('triangle', f, f, 0.12, 0.01, 0.2, i * 0.16)) },
}
let hbTimer = null
function heartbeat (on, interval = 900) {
  clearInterval(hbTimer); hbTimer = null
  if (on) { sfx.heartbeat(); hbTimer = setInterval(sfx.heartbeat, interval) }
}

/* ======================================================================
   Overlay helpers
   ====================================================================== */
function banner (text, { sub = '', cls = '', hold = false } = {}) {
  const b = $('banner')
  b.className = ''
  void b.offsetWidth
  $('bannerText').textContent = text
  $('bannerSub').textContent = sub
  $('bannerSub').style.display = sub ? '' : 'none'
  b.className = `${cls} ${hold ? 'hold' : 'show'}`
}
function hideBanner () { $('banner').className = '' }
function cinematic (on, red = false) {
  $('bars').classList.toggle('on', on)
  $('vignette').classList.toggle('on', on)
  $('vignette').classList.toggle('red', red)
}
function flash () { const f = $('flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go') }

/* ======================================================================
   Game state
   ====================================================================== */
const S = {
  state: 'menu', st: 0,
  round: 0, kick: 0, results: [], score: 0, goals: 0,
  best: +localStorage.getItem('pl_best') || 0,
  ts: 1, tsTarget: 1, shake: 0, excite: 0,
  shot: null, outcome: null, decisive: null, hinted: false,
  cam: { pos: V(), look: V(), k: 3 },
}
const ballS = { pos: SPOT.clone(), vel: V(), mode: 'rest', t: 0, prev: null }
const keeper = { pos: K_BASE.clone(), roll: 0, dive: null, mood: 'ready' }
const player = { pos: V(), rotY: 0, pose: 'idle', t: 0 }

const AIM_CAM = { pos: V(0, 2.35, 16.4), look: V(0, 1.15, 0) }
const P_IDLE = V(-0.95, 0, 12.35)
const P_PLANT = V(-0.14, 0, 11.12)

function setState (s) { S.state = s; S.st = 0 }
function camTo (pos, look, k = 3, cut = false) {
  S.cam.pos.copy(pos); S.cam.look.copy(look); S.cam.k = k
  if (cut) { camera.position.copy(pos); camLook.copy(look) }
}

function skill () {
  const r = S.round
  return {
    read: [0.2, 0.28, 0.36, 0.44, 0.38][Math.min(r, 4)] + Math.max(0, r - 4) * 0.07,
    err: Math.max(0.5, 1.2 - r * 0.15), // metres of misread
    reach: Math.min(3.3, 2.2 + r * 0.22), // metres the pelvis can travel
    dive: Math.max(0.24, 0.4 - r * 0.03),
    react: Math.max(0.04, 0.14 - r * 0.02),
  }
}
function roundName () { return S.round < ROUNDS.length ? ROUNDS[S.round] : `LEGEND MODE ${S.round - ROUNDS.length + 1}` }

function updateHud () {
  $('roundName').textContent = roundName()
  $('score').textContent = S.score
  $('tag').textContent = S.decisive === 'win' ? 'MATCH POINT' : S.decisive === 'lose' ? 'MUST SCORE' : ''
  const dots = $('dots'); dots.innerHTML = ''
  for (let i = 0; i < KICKS; i++) {
    const d = document.createElement('i')
    if (S.results[i] === true) d.className = 'goal'
    else if (S.results[i] === false) d.className = 'miss'
    else if (i === S.kick) d.className = 'now'
    dots.appendChild(d)
  }
}

/* ---------- flow ---------- */
function startGame () {
  S.round = PARAMS.has('final') ? FINAL : 0
  S.score = 0; S.goals = 0
  $('menu').classList.add('hidden'); $('hud').classList.remove('hidden'); $('muteBtn').classList.remove('hidden')
  $('modal').classList.add('hidden'); $('modal').classList.remove('ending')
  medics.forEach((m) => { m.root.visible = false }); stretcher.visible = false
  cinematic(false); heartbeat(false)
  startRound()
}
function startRound () {
  S.kick = 0; S.results = []
  $('modal').classList.add('hidden')
  resetKick()
  setState('intro')
  sfx.whistle()
  banner(roundName(), { cls: 'small white low', sub: S.round === FINAL ? 'ONE ROUND FROM GLORY' : `SCORE ${NEEDED} OF ${KICKS} TO GO THROUGH` })
}
function resetKick () {
  ballS.pos.copy(SPOT); ballS.vel.set(0, 0, 0); ballS.mode = 'rest'; ball.rotation.set(0, 0, 0)
  keeper.pos.copy(K_BASE); keeper.roll = 0; keeper.dive = null; keeper.mood = 'ready'
  player.pos.copy(P_IDLE); player.rotY = 0.35; player.pose = 'idle'; player.t = 0
  P.root.rotation.x = 0
  faceWiggle = 0
  S.outcome = null
  const goals = S.results.filter(Boolean).length, left = KICKS - S.results.length
  S.decisive = goals === NEEDED - 1 ? 'win' : goals + left - 1 < NEEDED ? 'lose' : null
  S.tsTarget = 1
  updateHud()
}
function beginAim () {
  if (S.decisive) {
    setState('tension')
    cinematic(true)
    heartbeat(true, 850)
    crowdTo(0.015, 1.2)
    const theMoment = S.round === FINAL && S.decisive === 'win'
    banner(S.decisive === 'win' ? 'MATCH POINT' : 'MUST SCORE', {
      cls: S.decisive === 'win' ? 'small low' : 'small red low',
      sub: theMoment ? 'SCORE THIS TO WIN THE FINAL' : S.decisive === 'win' ? 'SCORE TO GO THROUGH' : 'MISS AND YOU ARE OUT',
    })
  } else {
    setState('aim')
    camTo(AIM_CAM.pos, AIM_CAM.look, 3)
  }
}

/* ---------- input ---------- */
/* ---------- input: drag up to aim (live target on the goal), release to shoot ---------- */
const raycaster = new THREE.Raycaster(), _ndc = new THREE.Vector2()
const aimRing = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.33, 32), new THREE.MeshBasicMaterial({ color: 0xffd400, transparent: true, opacity: 0.95, depthTest: false, toneMapped: false }))
const aimDot = new THREE.Mesh(new THREE.CircleGeometry(0.07, 16), aimRing.material)
aimRing.add(aimDot); aimRing.renderOrder = 999; aimDot.renderOrder = 999
aimRing.visible = false; scene.add(aimRing)
const PATH_N = 16
const pathGeo = new THREE.BufferGeometry(); pathGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PATH_N * 3), 3))
const aimPath = new THREE.Points(pathGeo, new THREE.PointsMaterial({ size: 0.14, map: flakeTex, color: 0xffffff, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false }))
aimPath.renderOrder = 998; aimPath.visible = false; scene.add(aimPath)

function screenOf (v) { const p = v.clone().project(camera); return { x: (p.x + 1) / 2 * W, y: (1 - p.y) / 2 * H } }
function goalPointAt (sx, sy) {
  _ndc.set(sx / W * 2 - 1, -(sy / H) * 2 + 1)
  raycaster.setFromCamera(_ndc, camera)
  const o = raycaster.ray.origin, d = raycaster.ray.direction
  if (d.z > -1e-4) return null
  const t = -o.z / d.z
  return { x: clamp(o.x + d.x * t, -9, 9), y: clamp(o.y + d.y * t, BALL_R, 5.5) }
}
function readSwipe (pts) {
  // Tuned for thumbs: height grows gently with how far UP you drag (as a share of the screen),
  // left/right comes from the swipe ANGLE. Medium swipe = mid-height, long swipe = top corner, longer = over.
  const a = pts[0], b = pts[pts.length - 1]
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy)
  const up = Math.max(0, -dy) / H
  const h = Math.pow(clamp((up - 0.07) / 0.31, 0, 1.45), 1.35) // 0 = along the ground, 1 = crossbar height
  const ty = BALL_R + h * (GOAL_H - BALL_R)
  const angle = dx / Math.max(-dy, H * 0.05) // tan of the swipe angle from vertical
  const tx = clamp(Math.sign(angle) * Math.pow(Math.abs(angle), 1.15) * 3.4, -8, 8) // ~45° reaches the post
  let dev = 0
  if (len > 1) for (const p of pts) { const d = ((p.x - a.x) * dy - (p.y - a.y) * dx) / len; if (Math.abs(d) > Math.abs(dev)) dev = d }
  const curve = len > 40 ? clamp(dev / len, -0.4, 0.4) : 0
  return { tx, ty, curve, dx, dy, len }
}
function shotCtrl (tx, ty, curve) {
  const hf = clamp((ty - BALL_R) / (GOAL_H - BALL_R), 0, 1.6)
  return { hf, ctrl: V(tx / 2 - curve * 7, (BALL_R + ty) / 2 + hf * 0.9, SPOT.z / 2) }
}
function onTarget (x, y) { return Math.abs(x) < HALF_W - POST_R - BALL_R * 0.5 && y < GOAL_H - POST_R - BALL_R * 0.5 }
const SHOW_AIM = false // no target marker: keeps the surprise of whether it goes in
function updateAimPreview () {
  if (!SHOW_AIM) return
  if (!swipe || S.state !== 'aim' || swipe.pts.length < 2) { aimRing.visible = false; aimPath.visible = false; return }
  const r = readSwipe(swipe.pts)
  if (r.dy > -12) { aimRing.visible = false; aimPath.visible = false; return }
  aimRing.visible = aimPath.visible = true
  aimRing.position.set(r.tx, r.ty, 0.05)
  aimRing.material.color.set(onTarget(r.tx, r.ty) ? 0xffd400 : 0xff3b3b)
  const { ctrl } = shotCtrl(r.tx, r.ty, r.curve)
  const arr = pathGeo.attributes.position.array
  for (let i = 0; i < PATH_N; i++) {
    const t = (i + 1) / (PATH_N + 1), u = 1 - t
    arr[i * 3] = u * u * SPOT.x + 2 * u * t * ctrl.x + t * t * r.tx
    arr[i * 3 + 1] = u * u * SPOT.y + 2 * u * t * ctrl.y + t * t * r.ty
    arr[i * 3 + 2] = u * u * SPOT.z + 2 * u * t * ctrl.z
  }
  pathGeo.attributes.position.needsUpdate = true
}

let swipe = null
canvas.addEventListener('pointerdown', (e) => {
  initAudio()
  if (S.state !== 'aim') return
  e.preventDefault()
  swipe = { pts: [{ x: e.clientX, y: e.clientY, t: performance.now() }] }
  $('hint').classList.add('hidden')
  try { canvas.setPointerCapture(e.pointerId) } catch (_) {}
})
canvas.addEventListener('pointermove', (e) => {
  if (!swipe) return
  const co = e.getCoalescedEvents ? e.getCoalescedEvents() : []
  const evs = co.length ? co : [e]
  for (const ev of evs) swipe.pts.push({ x: ev.clientX, y: ev.clientY, t: performance.now() })
})
canvas.addEventListener('pointerup', (e) => {
  if (!swipe) return
  swipe.pts.push({ x: e.clientX, y: e.clientY, t: performance.now() })
  const s = swipe; swipe = null
  aimRing.visible = false; aimPath.visible = false
  if (S.state === 'aim') shoot(s.pts)
})
canvas.addEventListener('pointercancel', () => { swipe = null; aimRing.visible = false; aimPath.visible = false })

function shoot (pts) {
  const r = readSwipe(pts)
  if (r.dy > -H * 0.035 || r.len < H * 0.04) return // too small: treat as a tap, no shot
  // power from the final flick (last ~150 ms): fast flick = hard, hard-to-save shot
  const b = pts[pts.length - 1]
  let fl = 0, ft = 1
  for (const p of pts) { if (b.t - p.t <= 150) { fl = Math.hypot(b.x - p.x, b.y - p.y); ft = Math.max(30, b.t - p.t); break } }
  const speed = (fl / ft) * (390 / Math.min(W, 500))
  const power = clamp((speed - 0.25) / 1.8, 0, 1)
  // a little scatter on full-power blasts, like the real thing
  const sc = power * 0.12
  const tx = r.tx + rand(-sc, sc), ty = Math.max(BALL_R, r.ty + rand(-sc, sc))
  const { hf } = shotCtrl(tx, ty, r.curve)
  S.shot = { tx, ty, hf, curve: r.curve, power, dur: lerp(0.95, 0.48, power) }
  S.hinted = true; $('hint').classList.add('hidden')
  player.t = 0
  if (S.round === FINAL && S.decisive === 'win') { startTrip(); return }
  player.pose = 'runup'
  setState('runup')
  if (S.decisive) { S.tsTarget = 0.45; sfx.whoosh(); heartbeat(true, 520) }
}

function launch () {
  const sh = S.shot
  ballS.mode = 'flight'; ballS.t = 0
  ballS.from = SPOT.clone()
  ballS.to = V(sh.tx, sh.ty, 0)
  ballS.ctrl = shotCtrl(sh.tx, sh.ty, sh.curve).ctrl
  sfx.kick()
  keeperDecide()
  player.pose = 'follow'; player.t = 0
  setState('flight')
  if (S.decisive) S.tsTarget = 0.28
}

function keeperDecide () {
  const k = skill(), sh = S.shot
  let gx, gy
  // bent shots fool him; soft shots give him time to read it
  if (Math.random() < (k.read + (1 - sh.power) * 0.25) * (1 - Math.abs(sh.curve) * 1.2)) {
    gx = sh.tx + rand(-k.err, k.err) + sh.curve * 2
    gy = sh.ty + rand(-k.err, k.err) * 0.6
  } else {
    gx = [-3, -1.6, 0, 1.6, 3][Math.floor(Math.random() * 5)]
    gy = rand(0.3, 2.1)
  }
  gx = clamp(gx, -3.5, 3.5); gy = clamp(gy, 0.15, 2.3)
  let roll = -clamp(gx / HALF_W, -1, 1) * 1.35
  if (Math.abs(gx) < 0.7) roll *= 0.3
  const up = V(-Math.sin(roll), Math.cos(roll), 0)
  const c = V(gx, gy, K_BASE.z).sub(up.clone().multiplyScalar(0.9))
  c.y = Math.max(c.y, 0.32)
  const d = c.clone().sub(K_BASE); d.z = 0
  if (d.length() > k.reach) { d.setLength(k.reach); c.copy(K_BASE).add(d) }
  keeper.dive = { to: c, roll, delay: k.react, dur: k.dive, t: 0, from: null }
  keeper.mood = 'dive'
}
function keeperSegment () {
  const up = V(-Math.sin(keeper.roll), Math.cos(keeper.roll), 0)
  const feet = keeper.pos.clone().sub(up.clone().multiplyScalar(K_FEET))
  const hands = keeper.pos.clone().add(up.clone().multiplyScalar(K_HANDS))
  return [feet, hands]
}
function segDist (p, a, b) {
  const ab = b.clone().sub(a), t = clamp(p.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1)
  return p.distanceTo(a.clone().add(ab.multiplyScalar(t)))
}

function resolveShot () {
  const { tx: x, ty: y, curve } = S.shot
  const r = BALL_R
  const nearPost = Math.abs(Math.abs(x) - HALF_W) < r + POST_R && y < GOAL_H + r
  const nearBar = Math.abs(y - GOAL_H) < r + POST_R && Math.abs(x) < HALF_W + r
  if (nearPost || nearBar) return outcome('post', { bar: nearBar && !nearPost })
  if (Math.abs(x) > HALF_W - POST_R || y > GOAL_H - POST_R) return outcome('wide')
  const [f, h] = keeperSegment()
  if (segDist(V(x, y, keeper.pos.z), f, h) < 0.26 + r) return outcome('save')
  return outcome('goal', { topBins: Math.abs(x) > 2.7 && y > 1.55, banana: Math.abs(curve) > 0.15 })
}

function outcome (type, extra = {}) {
  S.tsTarget = 1
  heartbeat(false)
  const sh = S.shot
  S.outcome = type
  ballS.mode = 'phys'
  if (type === 'goal') {
    S.results[S.kick] = true; S.goals++
    let pts = 100; const sub = []
    if (extra.topBins) { pts += 50; sub.push('TOP BINS +50') }
    if (extra.banana) { pts += 25; sub.push('BANANA +25') }
    if (S.decisive) { pts += 50; sub.push('CLUTCH +50') }
    S.score += pts
    banner('GOAL!', { sub: sub.join(' · ') })
    ballS.vel.set(0, -0.5, -9)
    netHit(sh.tx, sh.ty, 1)
    S.excite = 3; S.shake = 0.5
    sfx.net(); sfx.roar(); flash()
    keeper.mood = 'beaten'
    player.pose = 'celebrate'; player.t = 0
  } else {
    S.results[S.kick] = false
    player.pose = 'sad'; player.t = 0
    if (type === 'save') {
      const side = Math.sign(sh.tx - keeper.pos.x) || 1
      ballS.vel.set(side * rand(2, 4), rand(1, 4), rand(4, 7))
      banner('SAVED!', { cls: 'red' })
      keeper.mood = 'happy'
      sfx.save(); S.shake = 0.25
    } else if (type === 'post') {
      ballS.vel.set(Math.sign(sh.tx || 1) * 2.5, sh.ty > 2.2 ? 3.5 : 1, 6)
      banner(extra.bar ? 'CROSSBAR!' : 'OFF THE POST!', { cls: 'red small' })
      sfx.post(); sfx.groan(); S.shake = 0.35
      keeper.mood = 'relief'
    } else {
      ballS.vel.copy(ballS.to).sub(ballS.prev || SPOT).setLength(18)
      banner(sh.ty > GOAL_H ? 'OVER THE BAR!' : 'WIDE!', { cls: 'red small' })
      sfx.groan()
      keeper.mood = 'relief'
    }
  }
  S.kick++
  updateHud()
  setState('after')
}

function afterKick () {
  const goals = S.results.filter(Boolean).length
  const left = KICKS - S.results.length
  cinematic(false); crowdTo(0.07, 1)
  if (goals >= NEEDED) return roundWon()
  if (goals + left < NEEDED) return gameOver()
  resetKick()
  setState('setup')
}
function roundWon () {
  S.decisive = null
  const perfect = S.results.length === NEEDED && S.results.every(Boolean)
  if (perfect) S.score += 150
  saveBest(); updateHud()
  sfx.whistle()
  const w = S.results.filter(Boolean).length, l = S.results.length - w
  const next = S.round + 1 === FINAL
  showModal('THROUGH!', `${roundName()} won <b>${w}–${l}</b>.<br>Score <b>${S.score}</b>${perfect ? '<br>Flawless round <b>+150</b>' : ''}${next ? '<br><br>Next up: <b>THE FINAL</b>.' : ''}`, next ? 'TO THE FINAL' : 'NEXT ROUND', () => { S.round++; startRound() })
}
function gameOver () {
  S.decisive = null; updateHud()
  saveBest()
  sfx.whistle()
  showModal('KNOCKED OUT', `Out in the <b>${roundName()}</b>.<br>Goals <b>${S.goals}</b> · Score <b>${S.score}</b><br>Best <b>${S.best}</b>`, 'PLAY AGAIN', startGame, -14)
}
function saveBest () {
  if (S.score > S.best) { S.best = S.score; localStorage.setItem('pl_best', S.best) }
  $('bestMenu').textContent = S.best
}
function showModal (title, html, btn, fn, faceRot = 6, delay = 600) {
  setState('modal')
  $('modalTitle').textContent = title
  $('modalText').innerHTML = html
  $('modalBtn').textContent = btn
  $('modalBtn').onclick = () => { initAudio(); fn() }
  $('modalFace').style.transform = `rotate(${faceRot}deg)`
  setTimeout(() => $('modal').classList.remove('hidden'), delay)
}

/* ======================================================================
   THE MOMENT — the winning kick of the Final: he trips over the ball
   ====================================================================== */
// times on the trip's own clock (the run-up and the fall run in slow motion)
const TRIP = { stomp: 2.3, fall: 3.15, freeze: 3.7, face: 4.0, medics: 6.8, arrive: 9.2, lift: 9.7, leave: 10.6, end: 13.8 }
const trip = { t: 0 }
function startTrip () {
  setState('trip')
  Object.assign(trip, { t: 0, cracked: false, medicsIn: false, ended: false, facecut: false, faceCamDone: false, troms: false, liftFrom: null })
  player.pose = 'trip'
  heartbeat(true, 480)
  sfx.whoosh()
  cinematic(true)
  hideBanner()
}
const BROKEN_LEG = { lHip: [-0.75, 0, 0.25], lKnee: [0.55, 0.5, 0.85], lAnk: [0.4, 0, 0.6] } // shin sticking out sideways
function updateTrip (dt) {
  const t = trip.t
  const R = P
  let pose, mode = 'clamp', ik = null, faceCam = false
  if (t < TRIP.stomp) {
    // slow-motion run-up, tracked side-on and low
    const runP = seg(t, 0, TRIP.stomp)
    player.pos.lerpVectors(P_IDLE, V(-0.08, 0, 11.72), easeInOut(runP))
    player.rotY = lerp(0.35, Math.PI, Math.min(1, runP * 3))
    pose = POSE.run(t * 4.2, 1, 0.2); mode = 'plant'
    camTo(V(player.pos.x + 3.6, 1.3, player.pos.z - 0.4), V(player.pos.x, 1.3, player.pos.z), 4)
  } else if (!trip.cracked) {
    // the stomp: puts his foot ON the ball, ball squirts away, he pitches forward
    const p = seg(t, TRIP.stomp, TRIP.fall)
    player.rotY = Math.PI
    const fall = easeIn(seg(p, 0.25, 1))
    pose = {
      broken: true,
      spine: [0.2, 0, 0.1 * Math.sin(t * 9)], neck: [-0.5 * fall, 0, 0],
      rHip: [lerp(-0.5, -1.0, p), 0, -0.1], rKnee: [lerp(0.5, 0.2, p), 0, 0], rAnk: [0.5, 0, 0],
      lHip: [lerp(0.1, 0.5, p), 0, 0.1], lKnee: [lerp(0.1, -0.95, easeIn(p)), 0, 0.3 * p], // the planted knee bends the wrong way
      lSh: [Math.sin(t * 20) * 0.7, 0, lerp(0.3, 2.6, p)], rSh: [Math.cos(t * 20) * 0.7, 0, lerp(-0.3, -2.3, p)], lEl: [-0.6, 0, 0], rEl: [-0.4, 0, 0],
    }
    R.root.rotation.x = fall * 1.42
    player.pos.z = 11.72 - fall * 0.3
    if (p < 0.3) ik = () => R.ik('rLeg', ball.position.clone().add(V(0, 0.16, 0)), R.root.position.clone().add(V(0, 0.5, -2))) // foot lands on top of the ball
    camTo(V(4.4, 1.5, 10.4), V(-0.1, 0.5, 10.6), 2.5)
    if (ballS.mode === 'rest' && p > 0.3) {
      ballS.mode = 'phys'; ballS.vel.set(1.0, 0.7, 1.6)
      tone('sine', 140, 60, 0.4, 0.003, 0.1)
    }
    if (p >= 1) {
      trip.cracked = true
      sfx.crack(); flash(); S.shake = 1.2
      banner('CRACK!', { cls: 'crack' })
      heartbeat(false)
      cinematic(true, true)
      setTimeout(() => sfx.gasp(), 250)
    }
  } else if (t < TRIP.face) {
    // freeze frame: keep the last pose
    pose = null
  } else if (t < TRIP.medics) {
    // close-up of the agony: on his back, clutching the broken leg
    const p = seg(t, TRIP.face, TRIP.medics)
    if (!trip.facecut) {
      trip.facecut = true
      player.pos.set(-0.05, 0, 9.2); player.rotY = Math.PI
      banner('ARRGH!', { cls: 'small white low', sub: 'THAT DOES NOT LOOK GOOD' })
    }
    faceCam = true
    R.root.rotation.x = -1.42
    pose = {
      broken: true, ...BROKEN_LEG,
      spine: [0.25 + Math.sin(t * 6) * 0.08, Math.sin(t * 4) * 0.15, 0], chest: [0.15, 0, 0], neck: [0.2, Math.sin(t * 5) * 0.45, 0],
      rHip: [-0.3 + Math.sin(t * 7) * 0.25, 0, -0.1], rKnee: [0.6 + Math.sin(t * 7) * 0.3, 0, 0],
      lSh: [-1, 0, 0.5], rSh: [-1, 0, -0.5],
    }
    faceWiggle = Math.sin(t * 22) * 0.22 * (1 - p * 0.5)
    ik = () => {
      // both hands grab the broken knee
      const knee = R.j.lKnee.getWorldPosition(V())
      R.j.lSh.getWorldPosition(_ik2)
      R.ik('lArm', knee.clone().add(V(0.08, 0.06, 0)), _ik2.clone().add(V(0.5, 0.3, 0)))
      R.j.rSh.getWorldPosition(_ik2)
      R.ik('rArm', knee.clone().add(V(-0.08, 0.06, 0.05)), _ik2.clone().add(V(-0.5, 0.3, 0)))
    }
    if (!trip.troms && t > TRIP.face + 1.0) { trip.troms = true; sfx.trombone() }
    keeper.mood = 'shock'
  } else {
    // medics bring the stretcher on, load him up, carry him off
    faceWiggle = Math.sin(t * 14) * 0.08
    if (!trip.medicsIn) {
      trip.medicsIn = true
      medics.forEach((m) => { m.root.visible = true }); stretcher.visible = true
      banner('MEDIC!', { cls: 'small white low' })
      sfx.applause()
    }
    const sz = 10.25
    const arriveP = easeOut(seg(t, TRIP.medics, TRIP.arrive))
    const leaveP = easeIn(seg(t, TRIP.leave, TRIP.end))
    const sx = lerp(14, 1.0, arriveP) + leaveP * 16
    const walking = t < TRIP.arrive || t > TRIP.leave
    const carrying = t > TRIP.lift
    const bedY = carrying ? lerp(0.3, 0.85, easeInOut(seg(t, TRIP.lift, TRIP.lift + 0.6))) : lerp(0.85, 0.3, easeInOut(seg(t, TRIP.arrive - 0.5, TRIP.arrive)))
    stretcher.position.set(sx, bedY, sz)
    stretcher.updateMatrixWorld(true)
    medics.forEach((m, i) => {
      const end = i ? 1 : -1
      placeRoot(m, V(sx + end * 1.72, 0, sz), lerp(-Math.PI / 2, Math.PI / 2, easeInOut(seg(t, TRIP.lift, TRIP.lift + 0.6))))
      const bend = !walking && !carrying ? 0.9 : 0 // crouch to set it down / pick it up
      m.pose({ ...(walking ? POSE.run(t * 8 + i * Math.PI, 0.45, 0.05) : {}), spine: [0.15 + bend * 0.5, 0, 0], lHip: [-bend, 0, 0.06], rHip: [-bend, 0, -0.06], lKnee: [bend * 1.4, 0, 0], rKnee: [bend * 1.4, 0, 0] })
      m.ground('plant')
      // each medic grips the two handles at his end: left hand on the handle to his left
      const left = V(Math.cos(m.root.rotation.y), 0, -Math.sin(m.root.rotation.y))
      for (const hz of [0.32, -0.32]) {
        const tgt = stretcher.localToWorld(V(end * 1.38, 0, hz))
        const arm = tgt.clone().sub(m.root.position).dot(left) > 0 ? 'lArm' : 'rArm'
        m.j[arm === 'lArm' ? 'lSh' : 'rSh'].getWorldPosition(_ik2)
        m.ik(arm, tgt, _ik2.clone().add(V(0, -0.5, 0)).addScaledVector(left, arm === 'lArm' ? 0.4 : -0.4))
      }
    })
    if (t > TRIP.arrive - 0.4) {
      if (!trip.liftFrom) trip.liftFrom = player.pos.clone()
      const lp = easeInOut(seg(t, TRIP.arrive - 0.2, TRIP.lift))
      // lying on his back on the stretcher (feet towards the front), waving weakly
      const on = stretcher.position.clone().add(V(-0.95, 0.2, 0))
      player.pos.lerpVectors(trip.liftFrom, on, lp)
      player.rotY = lerp(Math.PI, -Math.PI / 2, lp)
      R.root.rotation.x = -Math.PI / 2 + 0.08
      pose = { broken: true, ...BROKEN_LEG, neck: [0.35, 0, 0], lSh: [0, 0, 0.3], lEl: [-0.3, 0, 0], rSh: [0, 0, -2.5 + Math.sin(t * 6) * 0.4], rEl: [-0.3, 0, 0] }
      mode = 'clamp' // only pushes up if anything dips below the grass while he's being lifted
    } else {
      R.root.rotation.x = -1.42
      pose = { broken: true, ...BROKEN_LEG, neck: [0.2, Math.sin(t * 3) * 0.3, 0], lSh: [-0.3, 0, 0.6], rSh: [-0.3, 0, -0.6], lEl: [-1.2, 0, 0], rEl: [-1.2, 0, 0] }
    }
    camTo(V(sx * 0.75 + 1.5, 2.6, sz + 7.5), V(sx + 1.2, 0.8, sz), 2.5)
    if (t > TRIP.end && !trip.ended) { trip.ended = true; ending() }
  }
  if (pose) {
    R.root.position.copy(player.pos); R.root.rotation.y = player.rotY
    R.pose(pose)
    if (mode === 'none') { R.offset.position.set(0, 0, 0); R.root.updateMatrixWorld(true) } else R.ground(mode)
    if (ik) ik()
  }
  if (faceCam) {
    // cut in tight above his face, then drift slowly up and away
    P.j.head.getWorldPosition(_hp)
    P.j.head.getWorldQuaternion(_q)
    const faceC = _hp.clone().addScaledVector(V(0, 1, 0).applyQuaternion(_q), 0.3) // centre of the photo face
    const first = !trip.faceCamDone; trip.faceCamDone = true
    if (first) camTo(faceC.clone().add(V(0.25, 0.95, -0.55)), faceC, 6, true)
    else camTo(faceC.clone().add(V(0.5, 1.6, -1.1)), faceC, 0.5)
  }
  // the ball dribbles away, nowhere near the goal
  if (ballS.mode === 'phys') {
    ballS.vel.y -= 9.8 * dt
    ballS.pos.addScaledVector(ballS.vel, dt)
    if (ballS.pos.y < BALL_R) { ballS.pos.y = BALL_R; ballS.vel.y *= -0.3; ballS.vel.x *= 0.97; ballS.vel.z *= 0.97 }
    ball.rotation.x += ballS.vel.z * dt * 8; ball.rotation.z -= ballS.vel.x * dt * 8
  }
}

function ending () {
  cinematic(false)
  saveBest()
  sfx.jingle()
  crowdTo(0.07, 2)
  $('modal').classList.add('ending')
  showModal('SO CLOSE…', `One kick from winning <b>THE FINAL</b>…<br>…and then the leg went. 🦵💥<br><br>Goals <b>${S.goals}</b> · Score <b>${S.score}</b><br><br>Get well soon, legend.<br><b>Merry Christmas 🎄</b>`, 'PLAY AGAIN', startGame, -80, 300)
}

/* ======================================================================
   Per-frame updates
   ====================================================================== */
function updatePlayer (dt) {
  const R = P
  player.t += dt
  const t = player.t
  if (player.pose === 'trip') return
  let pose, mode = 'plant', ik = null
  faceWiggle = 0
  if (player.pose === 'idle') {
    pose = POSE.idle(T)
    player.rotY = lerp(player.rotY, 0.35 + Math.sin(T * 0.7) * 0.1, Math.min(1, dt * 3))
  } else if (player.pose === 'runup') {
    // curved run from the idle spot to the plant spot, then the kick
    const runT = 0.7, p = clamp(t / runT, 0, 1)
    const mid = V(-0.85, 0, 12.7)
    const a = P_IDLE.clone().lerp(mid, p), b = mid.clone().lerp(P_PLANT, p)
    player.pos.copy(a).lerp(b, p)
    const heading = Math.atan2(b.x - a.x, b.z - a.z)
    player.rotY = lerp(player.rotY, p > 0.6 ? Math.PI : heading, Math.min(1, dt * 14))
    if (p < 0.6) pose = POSE.run(p * 15, 1)
    else pose = lerpPose(POSE.run(0.6 * 15, 1), POSE.kick(seg(p, 0.6, 1) * 0.8), Math.min(1, seg(p, 0.6, 0.7) * 1))
    if (S.state === 'runup' && p > 0.8) {
      // launch when the kicking toe actually reaches the ball (failsafe at the end of the run)
      R.root.position.copy(player.pos); R.root.rotation.y = player.rotY; R.pose(pose); R.ground('plant')
      const toe = R.j.rToe.getWorldPosition(V())
      if (toe.z <= SPOT.z + 0.12 || p >= 1) { S.kickK = seg(p, 0.6, 1) * 0.8; launch() }
    }
  } else if (player.pose === 'follow') {
    pose = POSE.kick(clamp(S.kickK + t * 1.2, S.kickK, 1))
    if (t > 0.35) pose = lerpPose(pose, POSE.idle(T), seg(t, 0.35, 0.9))
  } else if (player.pose === 'celebrate') {
    // sprint a few steps towards the camera, then knee slide with arms wide
    player.rotY = lerp(player.rotY, 0.15, Math.min(1, dt * 7))
    const slideStart = 0.45
    const speed = t < slideStart ? 5.5 : 5.5 * (1 - easeOut(seg(t, slideStart, 1.6)))
    player.pos.z += speed * dt; player.pos.x += speed * dt * 0.18
    if (t < slideStart) pose = POSE.run(t * 17, 1, 0.25)
    else pose = lerpPose(POSE.run(slideStart * 17, 1, 0.25), POSE.slide(t), seg(t, slideStart, slideStart + 0.2))
    faceWiggle = Math.sin(t * 9) * 0.12
  } else if (player.pose === 'sad') {
    player.rotY = lerp(player.rotY, 0.25, Math.min(1, dt * 4))
    pose = { ...POSE.idle(T), spine: [0.18, 0, 0], neck: [0.25, 0, 0], lKnee: [0.15, 0, 0], rKnee: [0.15, 0, 0], lSh: [-1, 0, 1.3], rSh: [-1, 0, -1.3] }
    ik = () => handsOnHead(R, 0.4, 0.22) // big caricature head: grab the hair, not the eyes
    faceWiggle = Math.sin(t * 7) * 0.15 * Math.max(0, 1.2 - t)
  }
  placeRoot(R, player.pos, player.rotY, 0)
  R.pose(pose)
  R.ground(mode)
  if (ik) ik()
}

function updateKeeper (dt) {
  const R = K
  let pose, mode = 'plant', ik = null
  if (keeper.mood === 'ready') {
    keeper.pos.x = K_BASE.x + Math.sin(T * 2.3) * 0.5
    keeper.pos.y = K_BASE.y
    keeper.roll = 0
    pose = POSE.ready(T)
    mode = 'hop'
  } else if (keeper.mood === 'shock') {
    const spot = V(0.6, K_BASE.y, 3.4)
    const far = keeper.pos.distanceTo(spot) > 0.25
    keeper.pos.lerp(spot, Math.min(1, dt * 0.8)); keeper.pos.y = K_BASE.y
    keeper.roll = lerp(keeper.roll, 0, Math.min(1, dt * 4))
    pose = far ? POSE.run(T * 8, 0.5) : POSE.idle(T)
    ik = () => handsOnHead(R)
  } else if (keeper.dive) {
    const d = keeper.dive
    d.t += dt
    const side = Math.sign(-d.roll) || 1
    const upright = Math.abs(d.roll) <= 0.6
    const celebrating = keeper.mood === 'happy' && S.st > 0.8
    if (celebrating) {
      // gets up and celebrates the save
      keeper.pos.y = lerp(keeper.pos.y, K_BASE.y, Math.min(1, dt * 5))
      keeper.roll = lerp(keeper.roll, 0, Math.min(1, dt * 5))
      pose = POSE.cheer(T)
      mode = 'jump'
    } else if (d.t >= d.delay) {
      if (!d.from) d.from = { pos: keeper.pos.clone(), roll: keeper.roll }
      const p = clamp((d.t - d.delay) / d.dur, 0, 1), e = easeOut(p)
      if (p < 1) {
        keeper.pos.lerpVectors(d.from.pos, d.to, e)
        keeper.pos.y += Math.sin(p * Math.PI) * 0.25
        keeper.roll = lerp(d.from.roll, d.roll, e)
        d.vy = 0
      } else {
        // dive finished: gravity always pulls him down; the ground contact below stops him
        if (!(d.landed && upright)) { d.vy = (d.vy || 0) - 9.8 * dt; keeper.pos.y += d.vy * dt } // upright landings stand via foot planting
        if (d.landed) d.landT += dt
        keeper.roll = lerp(keeper.roll, upright ? 0 : Math.sign(d.roll) * 1.57, Math.min(1, dt * (upright ? 6 : 3)))
      }
      d.done = p >= 1
      pose = d.landed && upright ? lerpPose(POSE.dive(side), POSE.ready(T), Math.min(1, d.landT * 4)) : lerpPose(POSE.ready(T), POSE.dive(side), Math.min(1, p * 3))
      mode = d.landed && upright ? 'plant' : 'clamp'
    } else { pose = POSE.ready(T); mode = 'hop' }
  } else pose = POSE.ready(T)

  keeperHolder.position.copy(keeper.pos)
  keeperHolder.rotation.z = keeper.roll
  keeperHolder.updateMatrixWorld(true)
  R.root.rotation.y = 0
  R.pose(pose)
  if (mode === 'clamp') {
    // never let any part of him go under the grass
    R.offset.position.set(0, 0, 0)
    const min = R.lowest()
    if (min < 0) {
      keeper.pos.y -= min; keeperHolder.position.y -= min; keeperHolder.updateMatrixWorld(true)
      const d = keeper.dive
      if (d && d.done) { d.vy = 0; if (!d.landed) { d.landed = true; d.landT = 0; S.shake = Math.max(S.shake, 0.12) } } // thud
    }
  } else if (mode === 'hop') R.ground('plant', Math.abs(Math.sin(T * 4.6)) * 0.05)
  else if (mode === 'jump') R.ground('plant', Math.abs(Math.sin(T * 8)) * 0.3)
  else R.ground('plant')
  if (ik) ik()
}

function updateBall (dt) {
  if (ballS.mode === 'flight') {
    const sh = S.shot
    ballS.prev = ballS.pos.clone()
    ballS.t += dt / sh.dur
    const t = clamp(ballS.t, 0, 1), u = 1 - t
    const { from: a, ctrl: c, to: b } = ballS
    ballS.pos.set(u * u * a.x + 2 * u * t * c.x + t * t * b.x, u * u * a.y + 2 * u * t * c.y + t * t * b.y, u * u * a.z + 2 * u * t * c.z + t * t * b.z)
    ball.rotation.x -= dt * 30; ball.rotation.y += dt * sh.curve * 60
    if (ballS.t >= 1) resolveShot()
  } else if (ballS.mode === 'phys') {
    ballS.vel.y -= 9.8 * dt
    ballS.pos.addScaledVector(ballS.vel, dt)
    if (ballS.pos.y < BALL_R) { ballS.pos.y = BALL_R; ballS.vel.y *= -0.45; ballS.vel.x *= 0.85; ballS.vel.z *= 0.85 }
    if (S.outcome === 'goal') {
      if (ballS.pos.z < -NET_D + 0.15) { ballS.pos.z = -NET_D + 0.15; ballS.vel.z *= -0.15; ballS.vel.x *= 0.5 }
      ballS.pos.x = clamp(ballS.pos.x, -HALF_W + 0.15, HALF_W - 0.15)
      if (ballS.pos.y > GOAL_H - 0.15) { ballS.pos.y = GOAL_H - 0.15; ballS.vel.y = -Math.abs(ballS.vel.y) * 0.3 }
    }
    ball.rotation.x -= ballS.vel.z * dt * 6; ball.rotation.z += ballS.vel.x * dt * 6
  }
}

function updateCamera (dt) {
  const st = S.state
  if (st === 'modal' && player.pose !== 'trip') {
    camTo(V(7, 6.5, 23), V(0, 1, 3), 1.2)
  } else if (st === 'menu') {
    const a = T * 0.12
    camTo(V(Math.sin(a) * 15, 4.5 + Math.sin(T * 0.3), 9 + Math.cos(a) * 9), V(0, 1.2, 4), 1.5)
  } else if (st === 'intro') {
    // sweeping fly-in from above the goal to the shooter's view
    const p = easeInOut(seg(S.st, 0, 2.6))
    const from = V(-9, 9, -6), mid = V(5, 4.5, 7)
    const pos = from.clone().lerp(mid, p).lerp(mid.clone().lerp(AIM_CAM.pos, p), p)
    camTo(pos, V(0, 1, lerp(2, 0, p)), 8, S.st === 0)
    if (S.st > 2.7) beginAim()
  } else if (st === 'setup') {
    camTo(AIM_CAM.pos, AIM_CAM.look, 4)
    if (S.st > 0.5) beginAim()
  } else if (st === 'tension') {
    // start tight on his face, then pull back to the shooting view
    P.j.head.getWorldPosition(_hp)
    const p = easeInOut(seg(S.st, 0.8, 3.2))
    const close = V(_hp.x + 0.3, _hp.y + 0.15, _hp.z + 1.6)
    camTo(close.clone().lerp(AIM_CAM.pos, p), V(_hp.x, _hp.y + 0.2, _hp.z).lerp(AIM_CAM.look, p), 10, S.st === 0)
    if (S.st > 3.4) { setState('aim'); camTo(AIM_CAM.pos, AIM_CAM.look, 3) }
  } else if (st === 'aim') {
    const push = S.decisive ? Math.min(1, S.st / 6) : 0
    camTo(AIM_CAM.pos.clone().lerp(V(0, 2.1, 15.2), push), AIM_CAM.look, 1.5)
    if (!S.hinted && S.st > 0.6) $('hint').classList.remove('hidden')
  } else if (st === 'runup') {
    camTo(V(0.4, 2.4, 15.4), V(0, 0.8, 2), 3)
  } else if (st === 'flight') {
    if (S.decisive) {
      // slow-mo chase cam: behind the ball on the line to where it's going, so ball and goal both stay in frame
      const tgt = ballS.to || V(0, 1.2, 0)
      const back = ballS.pos.clone().sub(tgt).setY(0).normalize()
      const cam = ballS.pos.clone().addScaledVector(back, 2.6).add(V(0.35, 0.55, 0))
      cam.z = Math.min(cam.z, Math.max(ballS.pos.z + 1.4, 12.6)) // never behind the shooter's body
      if (cam.z > 11.6 && Math.abs(cam.x - player.pos.x) < 0.6) cam.x = player.pos.x + 0.7
      camTo(cam, ballS.pos.clone().lerp(tgt, 0.35), 12)
    }
    else camTo(V(0.3, 2.3, 15.2), ballS.pos.clone().lerp(V(0, 1.1, 0), 0.6), 3)
  } else if (st === 'after') {
    const cutAt = S.outcome === 'goal' ? 0.45 : 0.7
    if (S.st > cutAt) {
      P.j.head.getWorldPosition(_hp)
      const first = !S.camCut; S.camCut = true
      if (S.outcome === 'goal') camTo(V(_hp.x + 0.9, _hp.y - 0.35, _hp.z + 3.2), V(_hp.x, _hp.y - 0.45, _hp.z), 4, first)
      else camTo(V(_hp.x + 0.4, _hp.y + 0.05, _hp.z + 2.4), V(_hp.x, _hp.y - 0.25, _hp.z), 3, first)
    } else {
      S.camCut = false
      camTo(V(1.8, 2.7, 14.6), ballS.pos.clone().lerp(V(0, 1, 0), 0.5), 3)
    }
    if (S.st > (S.outcome === 'goal' ? 3.0 : 2.6)) afterKick()
  }
}

let last = performance.now()
function frame (now) {
  requestAnimationFrame(frame)
  const rdt = Math.min(0.05, (now - last) / 1000); last = now
  try { step(rdt) } catch (err) { console.error(err) }
}
function step (rdt) {
  S.ts += (S.tsTarget - S.ts) * Math.min(1, rdt * 8)
  let dt = rdt * S.ts
  if (S.state === 'trip') {
    // the trip has its own clock: slow-mo run-up and fall, a hard freeze on the CRACK, then real time
    const t = trip.t
    const scale = t < TRIP.fall && !trip.cracked ? 0.5 : t < TRIP.freeze ? 0.03 : 1
    dt = rdt * scale
    trip.t += t < TRIP.fall && !trip.cracked ? dt : rdt
  }
  T += dt
  S.st += S.state === 'trip' ? rdt : dt

  if (S.state === 'trip') updateTrip(dt)
  updatePlayer(dt)
  updateKeeper(dt)
  if (S.state !== 'trip') updateBall(dt)
  ball.position.copy(ballS.pos)
  ballShadow.position.set(ballS.pos.x, 0.008, ballS.pos.z)
  const bh = ballS.pos.y - BALL_R
  ballShadow.material.opacity = 0.35 * clamp(1 - bh / 3, 0.15, 1)
  ballShadow.scale.setScalar(1 + bh * 0.4)
  updateNet(dt)
  updateSnow(rdt)
  updateCamera(dt)


  S.excite = Math.max(0, S.excite - rdt)
  const jump = S.excite > 0 && Math.floor(T * 9) % 2
  for (const m of crowdMats) { const want = jump ? m.userData.b : m.userData.a; if (m.map !== want) { m.map = want; m.needsUpdate = true } }
  adTex.offset.x = (adTex.offset.x + rdt * 0.03) % 1

  const k = 1 - Math.exp(-S.cam.k * rdt)
  camera.position.lerp(S.cam.pos, k)
  camLook.lerp(S.cam.look, k)
  camera.lookAt(camLook)
  S.shake = Math.max(0, S.shake - rdt * 1.8)
  if (S.shake > 0) {
    const s = S.shake * 0.06
    camera.position.x += rand(-s, s); camera.position.y += rand(-s, s)
  }
  camera.updateMatrixWorld()
  updateHeadBillboard()
  updateAimPreview()
  renderer.render(scene, camera)
  drawSwipe()
}

function drawSwipe () {
  fxc.clearRect(0, 0, W, H)
  if (!swipe || swipe.pts.length < 2) return
  const pts = swipe.pts, now = performance.now()
  fxc.lineCap = 'round'; fxc.lineJoin = 'round'
  for (let i = 1; i < pts.length; i++) {
    const age = (now - pts[i].t) / 300
    if (age > 1) continue
    fxc.strokeStyle = `rgba(255,255,255,${0.75 * (1 - age)})`; fxc.lineWidth = 12 * (1 - age) + 2
    fxc.beginPath(); fxc.moveTo(pts[i - 1].x, pts[i - 1].y); fxc.lineTo(pts[i].x, pts[i].y); fxc.stroke()
  }
}

/* ======================================================================
   Boot
   ====================================================================== */
window.addEventListener('resize', resize)
window.addEventListener('orientationchange', () => setTimeout(resize, 250))
document.addEventListener('gesturestart', (e) => e.preventDefault())
document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false })
document.addEventListener('visibilitychange', () => { if (A.ctx) document.hidden ? A.ctx.suspend() : A.ctx.resume() })

$('playBtn').addEventListener('click', () => { initAudio(); startGame() })
$('muteBtn').textContent = A.muted ? '🔇' : '🔊'
$('muteBtn').addEventListener('click', () => {
  A.muted = !A.muted; localStorage.setItem('pl_mute', A.muted ? '1' : '0')
  $('muteBtn').textContent = A.muted ? '🔇' : '🔊'
  if (A.master) A.master.gain.value = A.muted ? 0 : 0.9
})
$('bestMenu').textContent = S.best

resize()
resetKick()
camera.position.set(12, 5, 14); camLook.set(0, 1, 4)
requestAnimationFrame(frame)

// test hooks
window.__pl = { aimRing, aimPath, getSwipe: () => swipe, readSwipe, S, shoot, startGame, ballS, keeper, player, trip, TRIP, P, K, POSE, medics, stretcher, camera }
