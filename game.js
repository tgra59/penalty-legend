/* Penalty Legend — 3D swipe-to-shoot penalty game (Three.js) */
import * as THREE from './lib/three.module.js'
import { makeHuman } from './rig.js'
import { createKeeper, decideSave } from './keeper.js'
import { createStriker } from './striker.js'
import { createEnding, TRIP, endText } from './ending.js'
import { createFace } from './face.js'
import { createTaunts } from './taunts.js'
import { createKeeperFace } from './keeper-face.js'
import { createMedics } from './medics.js'
import { createGift } from './gift.js'
import { buildStadium, setupLook, ballTexture } from './stadium.js'
import { loadLegendHead, loadKeeperHead, toyHead } from './toyhead.js'
import { TXT, pick, fillPage, fitText } from './textes.js'
import { createTalk, react } from './bulles.js'

const $ = (id) => document.getElementById(id)
fillPage()
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const lerp = (a, b, t) => a + (b - a) * t
const easeOut = (t) => 1 - Math.pow(1 - t, 3)
const easeInOut = (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
const rand = (a, b) => a + Math.random() * (b - a)
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1) // progress of t through [a, b]

const PARAMS = new URLSearchParams(location.search)
const ROUNDS = TXT.tours
const FINAL = ROUNDS.length - 1
const KICKS = 5
const NEEDED = 3
const GOAL_W = 7.32, GOAL_H = 2.44, HALF_W = GOAL_W / 2, POST_R = 0.06, BALL_R = 0.11
const SPOT = V(0, BALL_R, 11)
const NET_D = 1.8

/* ======================================================================
   Renderer / scene
   ====================================================================== */
const texturesReady = new Promise((resolve) => { THREE.DefaultLoadingManager.onLoad = resolve })
const canvas = $('c')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
setupLook(renderer) // tone mapping, exposure, shadow type

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 300)
const camLook = V()

const fx = $('fx'), fxc = fx.getContext('2d')
let W = 1, H = 1
// picture sharpness adapts to the device: drops a notch when frames run long, and goes back
// for good if that didn't buy any speed (then something else, like a 30 fps screen, is the limit)
const SHARP = [2, 1.6, 1.3, 1].filter((v) => v < (window.devicePixelRatio || 1))
SHARP.unshift(Math.min(window.devicePixelRatio || 1, 2))
const quality = { level: 0, acc: 0, n: 0, skip: 90, before: 0, locked: false }
function setSharp (level) { quality.level = level; quality.skip = 20; renderer.setPixelRatio(SHARP[level]); stadium.setLevel(level); resize() }
function watchSpeed (ms) {
  if (quality.locked) return
  if (document.hidden || ms > 250) { quality.skip = 30; return }
  if (quality.skip > 0) { quality.skip--; return }
  quality.acc += ms
  if (++quality.n < 45) return
  const avg = quality.acc / quality.n; quality.acc = quality.n = 0
  if (quality.before && avg > quality.before * 0.88) { quality.locked = true; setSharp(quality.level - 1); return }
  quality.before = 0
  if (avg > 22 && quality.level < SHARP.length - 1) { quality.before = avg; setSharp(quality.level + 1) }
}
function resize () {
  W = window.innerWidth; H = document.body.clientHeight || window.innerHeight
  renderer.setSize(W, H, false)
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  fx.width = W * dpr; fx.height = H * dpr; fxc.setTransform(dpr, 0, 0, dpr, 0, 0)
  const aspect = W / H
  camera.aspect = aspect
  // keep roughly a 40° horizontal view in portrait so the whole goal fits
  camera.fov = aspect < 1 ? clamp(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(17.5)) / aspect) * 180 / Math.PI, 50, 76) : 50
  camera.updateProjectionMatrix()
}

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

const stadium = buildStadium({ scene, world, renderer, canvasTex, goalW: GOAL_W, goalH: GOAL_H, netD: NET_D }) // pitch, lines, goal, net, crowd, snow
const { netHit, updateNet } = stadium

const flakeTex = canvasTex(32, 32, (g) => {
  const rg = g.createRadialGradient(16, 16, 0, 16, 16, 16); rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = rg; g.fillRect(0, 0, 32, 32)
})
let T = 0

/* ======================================================================
   Ball
   ====================================================================== */
const ballTex = ballTexture(canvasTex)
const ball = mesh(new THREE.SphereGeometry(BALL_R, 40, 24), mat(0xffffff, { map: ballTex, normalMap: ballTex.userData.normalMap, normalMapType: THREE.ObjectSpaceNormalMap, roughness: 0.27 }), { cast: true, receive: true })
scene.add(ball)

/* ======================================================================
   Characters (articulated rigs from rig.js)
   ====================================================================== */
const texFn = (w, h, draw) => canvasTex(w, h, draw)

/* ---------- the legend: exactly 2 m tall, long and lanky, sculpted head ---------- */
const LEGEND_H = 2.0
const P = makeHuman({ scale: 0.86, legs: 1.24, arms: 1.24, neck: 1.25, shoulders: 1.05, build: { limb: 0.98, torso: 0.98, muscle: 0.95, hand: 1.08, boot: 1.08, foot: 1.03 }, folds: 0.0022, neckR: 0.077, neckLean: 0.012, headY: 0.23, headR: 0.17, kit98: { name: 'LUAP', number: '10' }, colors: { skin: 0xeaae8e, kit: 0x0d5ac8, kit2: 0xd8121b, shorts: 0xf4f1ea, socks: 0xd0161f, boots: 0x141418 } })
scene.add(P.root)
const legendHead = new THREE.Group(); P.j.head.add(legendHead)
const headReady = loadLegendHead().then((h) => {
  // size the head so that boots to hair is LEGEND_H
  const box = new THREE.Box3().setFromObject(h), neckTop = P.hipH + P.dims.s * 0.55 + P.dims.neckLen
  const k = (LEGEND_H - neckTop) / (box.max.y - 0.062)
  h.scale.setScalar(k); h.position.set(0, -0.062 * k, 0.066 * k); legendHead.add(h)
})
const face = createFace(legendHead)
let faceWiggle = 0
const _hp = V(), _q = new THREE.Quaternion()

/* ---------- keeper: stocky, 1.8 m ---------- */
const K = makeHuman({ scale: 0.9, arms: 1.06, build: { limb: 1.18, torso: 1.16, foot: 1.05 }, shoulders: 1.12, longSleeves: true, headY: 0.18, headR: 0.17, neckR: 0.074, neckFit: [0.0774, 0.0813, 0.07], number: '1', texFn, colors: { skin: 0xe0a27c, kit: 0x18a04f, kit2: 0xf4f1ea, shorts: 0x1c1f26, socks: 0x18a04f, boots: 0xf4f1ea, sole: 0x18a04f, gloves: 0xffc21a } })
const keeperHead = new THREE.Group(); K.j.head.add(keeperHead)
const keeperHeadReady = loadKeeperHead().then((h) => { h.scale.setScalar(0.98); keeperHead.add(h) })
const keeperHolder = new THREE.Group(); scene.add(keeperHolder)
keeperHolder.add(K.root); K.root.position.y = -K.hipH // holder pivots at the pelvis
const K_BASE = V(0, K.hipH, 0.35)
const K_FEET = K.hipH, K_HANDS = 1.2 // pelvis→feet / pelvis→fingertips with arms overhead

/* ---------- medics (for the ending; how they move and their stretcher: medics.js) ---------- */
const medics = []
for (let i = 0; i < 2; i++) {
  const skin = [0xe9b896, 0x9c6a48][i]
  const m = makeHuman({ scale: 0.9, cross: true, texFn, headY: 0.18, headR: 0.17, colors: { skin, kit: 0xf4f6fa, kit2: 0xd00000, shorts: 0x1f3b73, socks: 0x1f3b73, sockTop: 0x1f3b73, boots: 0x141418 } })
  m.j.head.add(toyHead({ skin, hair: [0x6b4423, 0x161210][i], hat: 'cap', size: 0.9 }))
  m.root.visible = false; scene.add(m.root); medics.push(m)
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
function banner (text, { cls = '', hold = false } = {}) {
  const b = $('banner')
  b.className = ''
  void b.offsetWidth
  b.className = `${cls} ${hold ? 'hold' : 'show'}`
  fitText($('bannerText'), text)
}
function hideBanner () { $('banner').className = '' }
const talk = createTalk({ heads: { luapoz: legendHead, macwon: keeperHead }, camera })
function showBonus (list) { // under the score
  const b = $('plus'); b.className = ''; void b.offsetWidth
  b.replaceChildren(...list.map((t) => { const s = document.createElement('span'); s.textContent = t; return s })); if (list.length) b.className = 'show'
}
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
  rhythm: { talks: 0, taunts: 0, tense: false, last: -9, taunt: false }, // of this round; last = the kick that was interrupted last
  cam: { pos: V(), look: V(), k: 3 },
}
const ballS = { pos: SPOT.clone(), vel: V(), mode: 'rest', t: 0, prev: null }
const keeper = { pos: K_BASE.clone(), roll: 0, mood: 'ready' }
const keeperMotion = createKeeper({ R: K, holder: keeperHolder, state: keeper, base: K_BASE, halfW: HALF_W, onThud: () => { S.shake = Math.max(S.shake, 0.12) } })
const player = { pos: V(), rotY: 0, pose: 'idle', t: 0 }
const keeperFace = createKeeperFace(keeperHead)
const taunts = createTaunts({ km: keeperMotion, R: K, scene, face: keeperFace, tone, noise, shake: (v) => { S.shake = Math.max(S.shake, v) } })
const strikerMotion = createStriker({ R: P, ball: SPOT })

const AIM_CAM = { pos: V(0, 2.35, 16.4), look: V(0, 1.15, 0) }
const P_IDLE = V(-0.95, 0, 12.35)
const P_HOME = V(-0.93, 0, 12.62) // where he waits; the ending starts from P_IDLE

function setState (s) { S.state = s; S.st = 0 }
function camTo (pos, look, k = 3, cut = false) {
  S.cam.pos.copy(pos); S.cam.look.copy(look); S.cam.k = k
  if (cut) { camera.position.copy(pos); camLook.copy(look) }
}

// how good he is, round by round. Placement decides. Going in, first round to final: around the middle 20 to 7 %, hard into a top corner 69 to 41 %,
// into a bottom corner 64 to 49 %; always the same corner is worse. Very precise players get to the present in about one game out of six
function skill () {
  const r = Math.min(S.round, 4), more = Math.max(0, S.round - 4)
  const h = S.habit, n = h.length, side = n > 1 && Math.sign(h[n - 1]) === Math.sign(h[n - 2]) ? Math.sign(h[n - 1]) : 0 // twice to the same side: he expects a third
  return {
    middle: [0.8, 0.86, 0.9, 0.93, 0.95][r], // how often he reads a shot around the middle…
    read: [0.3, 0.36, 0.42, 0.48, 0.53][r] + Math.min(0.2, more * 0.05), // … and one into a corner (pocket() in keeper.js)
    err: [0.85, 0.81, 0.75, 0.68, 0.63][r], // metres of misread
    reach: [2.5, 2.6, 2.7, 2.8, 2.9][r] + Math.min(0.15, more * 0.05), // metres the pelvis can travel
    dive: Math.max(0.22, 0.33 - r * 0.03),
    react: Math.max(0.04, 0.12 - r * 0.02),
    side,
  }
}
function roundText () { return ROUNDS[S.round] || TXT.prolongation(S.round - ROUNDS.length + 1) }

function updateHud () {
  $('roundName').textContent = roundText().court
  $('score').textContent = S.score
  $('tag').textContent = S.decisive === 'win' ? TXT.balleDeMatchCourt : S.decisive === 'lose' ? TXT.butObligatoireCourt : ''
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
  S.score = 0; S.goals = 0; S.habit = []
  $('menu').classList.add('hidden'); $('hud').classList.remove('hidden'); $('muteBtn').classList.remove('hidden')
  $('modal').classList.add('hidden'); $('modal').classList.remove('ending')
  cinematic(false); heartbeat(false)
  if (PARAMS.has('cadeau')) { resetKick(); gift.start(); return }
  startRound()
}
function startRound () {
  S.kick = 0; S.results = []; S.rhythm = { talks: 0, taunts: 0, tense: false, last: -9, taunt: false }
  if (S.round === FINAL) gift.prepare()
  $('modal').classList.add('hidden')
  resetKick()
  setState('intro')
  camTo(V(-9, 9, -6), V(0, 1, 2), 8, true) // a cut, so nobody sees him jump back to his place
  sfx.whistle()
  banner(roundText().nom, { cls: 'small white low' })
}
function resetKick () {
  ballS.pos.copy(SPOT); ballS.vel.set(0, 0, 0); ballS.mode = 'rest'; ball.rotation.set(0, 0, 0)
  keeper.mood = 'ready' // he walks back to the middle by himself
  taunts.cancel(); talk.stop()
  player.pose = 'idle'
  faceWiggle = 0
  S.outcome = null
  const goals = S.results.filter(Boolean).length, left = KICKS - S.results.length
  S.decisive = goals === NEEDED - 1 ? 'win' : goals + left - 1 < NEEDED ? 'lose' : null
  const home = S.round === FINAL && S.decisive === 'win' ? P_IDLE : P_HOME
  gift.reset(); medicsMotion.reset(); ending.reset()
  strikerMotion.reset(home.x, home.z)
  S.tsTarget = 1
  updateHud()
}
const announceDecisive = () => banner(pick(S.decisive === 'win' ? TXT.balleDeMatch : TXT.butObligatoire), { cls: S.decisive === 'win' ? 'small low' : 'small red low' })
function beginAim () {
  const theMoment = S.round === FINAL && S.decisive === 'win'
  if (S.decisive && (theMoment || !S.rhythm.tense)) { // the big build-up once a round; after that the announcement and the heartbeat, without the wait
    S.rhythm.tense = true
    setState('tension')
    cinematic(true)
    heartbeat(true, 850)
    crowdTo(0.015, 1.2)
    if (theMoment) talk.play([['luapoz', TXT.balleDeFinale, { wait: 0.35 }]])
    else announceDecisive()
  } else {
    setState('aim')
    camTo(AIM_CAM.pos, AIM_CAM.look, 3)
    if (S.decisive) { announceDecisive(); heartbeat(true, 850); crowdTo(0.015, 1.2) }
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
  if (S.state === 'taunt' && S.st > 0.5) { afterKick(); return }
  if (S.state === 'after') { talk.next(); return }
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
  if (S.round === FINAL && S.decisive === 'win') { startTrip(); return }
  strikerMotion.kick(kickOf(S.shot))
  player.pose = 'runup'
  setState('runup')
  if (S.decisive) { S.tsTarget = 0.45; sfx.whoosh(); heartbeat(true, 520) }
}

const kickOf = (sh) => ({ power: sh.power, curve: sh.curve, hf: sh.hf, aim: shotCtrl(sh.tx, sh.ty, sh.curve).ctrl.sub(SPOT) })
function startTrip () { Object.assign(trip, { t: 0, medicsIn: false, ended: false }); medicsMotion.reset(); ending.start(kickOf(S.shot || { tx: 1.5, ty: 1.2, hf: 0.5, curve: 0, power: 0.6 })) }
// late = seconds since the strike, seen from the start of this frame (≤ 0). The keeper's clock is already exact, so he needs no nudge
function launch (late) {
  ballS.mode = 'flight'; ballS.t = late / S.shot.dur
  sfx.kick()
  player.pose = 'follow'
  setState('flight')
  if (S.decisive) S.tsTarget = 0.28
}

const KICK_T = 0.675 // seconds from the keeper's decision to the strike
function ballAt (t, out) {
  const u = 1 - t, { from: a, ctrl: c, to: b } = ballS
  return out.set(u * u * a.x + 2 * u * t * c.x + t * t * b.x, u * u * a.y + 2 * u * t * c.y + t * t * b.y, u * u * a.z + 2 * u * t * c.z + t * t * b.z)
}
// decided during the run-up, so the keeper's whole movement can lead up to the moment he meets the ball
function keeperDecide (lead) {
  const sh = S.shot
  ballS.from = SPOT.clone(); ballS.to = V(sh.tx, sh.ty, 0); ballS.ctrl = shotCtrl(sh.tx, sh.ty, sh.curve).ctrl
  const guess = decideSave(skill(), sh, K_BASE, K_FEET, K_HANDS, T + KICK_T, BALL_R, HALF_W)
  sh.touch = guess.touch; S.habit.push(Math.abs(sh.tx) > 0.7 ? sh.tx : 0)
  sh.saveT = keeperMotion.shoot({ at: ballAt, dur: sh.dur }, verdict() === 'save', guess, lead, verdict())
}

function verdict () {
  const { tx: x, ty: y } = S.shot, r = BALL_R
  if (Math.abs(Math.abs(x) - HALF_W) < r + POST_R && y < GOAL_H + r) return 'post'
  if (Math.abs(y - GOAL_H) < r + POST_R && Math.abs(x) < HALF_W + r) return 'bar'
  if (Math.abs(x) > HALF_W - POST_R || y > GOAL_H - POST_R) return 'wide'
  return S.shot.touch ? 'save' : 'goal'
}
function resolveShot () {
  const { tx: x, ty: y, curve } = S.shot, v = verdict()
  if (v === 'goal') return outcome('goal', { topBins: Math.abs(x) > 2.7 && y > 1.55, banana: Math.abs(curve) > 0.15 })
  if (v === 'bar') return outcome('post', { bar: true })
  outcome(v)
}

const FAST = 0.85 // from this power on, somebody may remark on it
// Every shot gets its announcement. On top of that, one bubble (or exchange) and one gesture of the keeper a round at most, never after two shots in a row, nothing after the
// first shot; and in the first round he keeps his gestures to himself until the second miss
function comment (kind, fast, extra = {}) {
  const r = S.rhythm, calm = S.kick > 0 && S.kick - r.last > 1, misses = S.results.filter((v) => v === false).length
  r.taunt = calm && kind !== 'but' && !r.taunts && misses >= (S.round ? 1 : 2) && (r.talks > 0 || Math.random() < 0.5)
  const d = TXT.tirs[kind], goal = kind === 'but'
  const lines = react(kind, calm && !S.decisive && !r.taunt && !r.talks && (fast || Math.random() < 0.6), fast)
  banner(pick(goal ? (S.decisive && d.decisif) || (extra.topBins && d.lucarne) || (extra.banana && d.courbe) || (fast && Math.random() < 0.5 && d.patate) || d.titres : d.titres), { cls: goal ? '' : kind === 'arret' ? 'red' : 'red small' })
  if (r.taunt) { r.taunts++; r.last = S.kick }
  if (lines) { r.talks++; r.last = S.kick }
  if (!lines) return
  const wait = 1.85 // once the announcement has been read
  talk.play(lines.map(([who, text], i) => [who, text, { ...(i ? {} : { wait }), on: () => { if (who === 'macwon' && lines.length > 1) keeperFace.to('smug', 0.2) } }]))
}

function outcome (type, extra = {}) {
  S.tsTarget = 1
  heartbeat(false)
  const sh = S.shot
  S.outcome = type
  ballS.mode = 'phys'
  const high = sh.ty > GOAL_H, fast = sh.power > FAST
  if (type === 'goal') {
    S.results[S.kick] = true; S.goals++
    let pts = 100; const plus = []
    if (extra.topBins) { pts += 50; plus.push(TXT.bonus.lucarne) }
    if (extra.banana) { pts += 25; plus.push(TXT.bonus.courbe) }
    if (S.decisive) { pts += 50; plus.push(TXT.bonus.decisif) }
    S.score += pts; showBonus(plus)
    ballS.vel.set(0, -0.5, -9)
    netHit(sh.tx, sh.ty, 1)
    S.excite = 3; S.shake = 0.5
    sfx.net(); sfx.roar(); flash()
    keeper.mood = 'beaten'
    player.pose = 'celebrate'
    strikerMotion.celebrate({ big: S.decisive || extra.topBins, early: S.kick < 2 })
    comment('but', fast, extra)
  } else {
    S.results[S.kick] = false
    player.pose = 'sad'
    strikerMotion.despair(type)
    if (type === 'save') {
      const side = Math.sign(sh.tx - keeper.pos.x) || 1
      ballS.vel.set(side * rand(2, 4), rand(1, 4), rand(4, 7))
      keeper.mood = 'happy'
      sfx.save(); S.shake = 0.25
    } else if (type === 'post') {
      ballS.vel.set(Math.sign(sh.tx || 1) * 2.5, sh.ty > 2.2 ? 3.5 : 1, 6)
      sfx.post(); sfx.groan(); S.shake = 0.35
      keeper.mood = 'relief'
    } else {
      ballS.vel.copy(ballS.to).sub(ballS.prev || SPOT).setLength(18)
      sfx.groan()
      keeper.mood = 'relief'
    }
    comment(type === 'save' ? 'arret' : type === 'post' ? (extra.bar ? 'barre' : 'poteau') : high ? 'dessus' : 'aCote', fast)
  }
  S.kick++
  updateHud()
  setState('after')
}

// after some of the shots that miss (comment): a close look at what he thinks of you. Tap to skip
function startTaunt () {
  if (!taunts.play()) return false
  setState('taunt'); cinematic(true); crowdTo(0.05, 1)
  hideBanner(); talk.stop()
  const said = TXT.provocations[taunts.name]
  if (said) talk.play([['macwon', pick(said), { wait: 2.4 }]])
  return true
}
function afterKick () {
  if (S.outcome !== 'goal' && S.state === 'after' && S.rhythm.taunt && startTaunt()) return
  hideBanner(); talk.stop()
  const goals = S.results.filter(Boolean).length
  const left = KICKS - S.results.length
  cinematic(false); crowdTo(0.07, 1)
  if (goals >= NEEDED) return roundWon()
  if (goals + left < NEEDED) return gameOver()
  resetKick()
  setState('setup')
  camTo(AIM_CAM.pos, AIM_CAM.look, 4, true) // cut: he is back on his mark
}
const maybe = (list) => list.length && Math.random() < 0.5 ? `${pick(list)}<br><br>` : ''
function roundWon () {
  S.decisive = null
  const perfect = S.results.length === NEEDED && S.results.every(Boolean)
  if (perfect) S.score += 150
  saveBest(); updateHud()
  sfx.whistle()
  const w = S.results.filter(Boolean).length, l = S.results.length - w
  const next = S.round + 1 === FINAL
  if (next) setTimeout(gift.prepare, 600) // loads the props of the last scene while he reads
  showModal(TXT.gagne.titre, maybe(TXT.gagne.phrases) + TXT.resultat(w, l, S.score) + (perfect ? `<br>${TXT.sansFaute(150)}` : ''), next ? TXT.versFinale : TXT.suivant, () => { S.round++; startRound() })
}
function gameOver () {
  S.decisive = null; updateHud()
  saveBest()
  sfx.whistle()
  showModal(TXT.perdu.titre, maybe(TXT.perdu.phrases) + TXT.bilan(roundText().en, S.goals, S.score, S.best), TXT.rejouer, startGame, -14)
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
  setTimeout(() => { if (S.state === 'modal') $('modal').classList.remove('hidden') }, delay)
}

/* ======================================================================
   THE MOMENT — the winning kick of the Final: he trips over the ball
   ====================================================================== */
const trip = { t: 0 }
const ending = createEnding({
  P, striker: strikerMotion, face, trip, ballS, ball, scene, camera, camTo, keeper, sfx, tone, noise, heartbeat, crowdTo, banner, hideBanner, talk, cinematic, flash,
  shake: (v) => { S.shake = Math.max(S.shake, v) }, onStart: () => { setState('trip'); player.pose = 'trip' },
})
const medicsMotion = createMedics({ P, medics, scene, face, ankle: ending.ankle, camTo, on: (what) => {
  if (what === 'enter') sfx.applause()
  if (what === 'putDown') noise(0.25, 300, 0.004, 0.09, 'lowpass')
  if (what === 'yelp') { talk.play([['luapoz', TXT.chute.mauvaisPied]]); sfx.gasp(); S.shake = Math.max(S.shake, 0.5) }
  if (what === 'drop') { noise(0.5, 260, 0.004, 0.12, 'lowpass'); S.shake = Math.max(S.shake, 0.35) }
  if (what === 'off') sfx.applause()
} })
// the medics, from TRIP.medics on their own clock; they say when they have hold of him
function updateMedics (rdt) {
  if (trip.t < TRIP.medics) return
  if (!trip.medicsIn) { trip.medicsIn = true; medicsMotion.start() }
  medicsMotion.update(rdt)
  if (medicsMotion.done && !trip.ended) { trip.ended = true; gift.start() }
}
// then the bench, and the real present
const gift = createGift({
  P, medics, scene, camera, renderer, face, ankle: ending.ankle, stadium, camTo, canvasTex, sfx, tone, noise, crowdTo, onLeave: theEnd,
  onStart: () => { medicsMotion.reset(); player.pose = 'trip'; keeper.mood = 'ready'; setState('gift'); cinematic(false); hideBanner(); talk.stop(); $('hud').classList.add('hidden') },
})

function theEnd () {
  cinematic(false); hideBanner()
  saveBest()
  sfx.jingle()
  crowdTo(0.07, 2)
  $('modal').classList.add('ending')
  showModal(TXT.fin.titre, endText(S.goals, S.score), TXT.fin.rejouer, startGame, -80, 300)
}

/* ======================================================================
   Per-frame updates
   ====================================================================== */
function updatePlayer (dt) {
  if (player.pose === 'trip') return // ending.js, then the medics
  faceWiggle = 0
  strikerMotion.update(dt, S.state, ballS.pos, camera.position)
  player.pos.copy(P.root.position); player.rotY = P.root.rotation.y
  if (S.state !== 'runup') return
  const left = strikerMotion.toStrike
  if (!S.shot.told && left <= KICK_T) { S.shot.told = true; keeperDecide(left + dt) } // his clock moves on by dt later in this frame
  if (left <= 0) launch(-left - dt)
}

const _look = V()
function updateKeeper (dt) {
  // he watches the ball; in the ending, the man on the ground
  if (keeper.mood === 'shock') P.j.hips.getWorldPosition(_look); else _look.copy(taunts.busy || (talk.who === 'macwon' && S.state === 'after') ? camera.position : ballS.pos)
  // you take your time? so does he
  if (S.state === 'aim' && !swipe && !S.decisive && S.round > 0 && !S.rhythm.taunts && S.st > 9 && !taunts.busy && taunts.play()) S.rhythm.taunts++
  keeperMotion.update(dt, keeper.mood, _look)
  taunts.update()
  if (keeper.mood !== keeper.felt) { keeper.felt = keeper.mood; if (!taunts.busy) keeperFace.to(...({ happy: ['laugh', 0.2], beaten: ['rage', 0.15], relief: ['smug', 0.3], shock: ['shock', 0.15] }[keeper.mood] || ['neutral', 0.4])) }
  keeperFace.update(dt)
}

function updateBall (dt) {
  if (ballS.mode === 'flight') {
    const sh = S.shot
    ballS.prev = ballS.pos.clone()
    ballS.t += dt / sh.dur
    const saved = ballS.t >= sh.saveT, t = saved ? sh.saveT : clamp(ballS.t, 0, 1) // a save happens at his hands, just in front of the line
    ballAt(t, ballS.pos)
    ball.rotation.x -= dt * 30; ball.rotation.y += dt * sh.curve * 60
    if (saved || ballS.t >= 1) resolveShot()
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
    camTo(AIM_CAM.pos.clone().lerp(V(-0.15, 2.2, 15.95), push), AIM_CAM.look, 1.5)
    if (!S.hinted && S.st > 0.6) $('hint').classList.remove('hidden')
  } else if (st === 'runup') {
    camTo(V(-0.25, 2.4, 16), V(-0.15, 0.8, 2), 3)
  } else if (st === 'flight') {
    if (S.decisive) {
      // slow-mo chase cam: behind the ball on the line to where it's going, so ball and goal both stay in frame
      const tgt = ballS.to || V(0, 1.2, 0)
      const back = ballS.pos.clone().sub(tgt).setY(0).normalize()
      const cam = ballS.pos.clone().addScaledVector(back, 2.6).add(V(0.35, 0.55, 0))
      cam.z = Math.min(cam.z, Math.max(ballS.pos.z + 1.4, 12.6)) // never behind the shooter's body
      cam.x = Math.max(cam.x, player.pos.x + 0.95 * clamp(2.2 - Math.abs(cam.z - player.pos.z), 0, 1)) // passes him on his right
      camTo(cam, ballS.pos.clone().lerp(tgt, 0.35), 12)
    }
    else camTo(V(0.3, 2.3, 15.2), ballS.pos.clone().lerp(V(0, 1.1, 0), 0.6), 3)
  } else if (st === 'taunt') {
    if (taunts.shot(_ik1, _ik2)) camTo(_ik1, _ik2, 30, S.st === 0 || !S.tauntCut)
    S.tauntCut = true
    if ((!taunts.busy && !talk.busy) || S.st > 9) { S.tauntCut = false; afterKick() }
  } else if (st === 'after') {
    S.tauntCut = false
    const cutAt = S.outcome === 'goal' ? 0.45 : 0.7
    if (S.st > cutAt) {
      const on = talk.who === 'macwon' ? 'macwon' : 'luapoz', first = S.camCut !== on; S.camCut = on
      if (on === 'macwon') { // whoever speaks is in the picture
        keeperHead.getWorldPosition(_hp)
        camTo(_ik1.set(_hp.x + 0.3, Math.max(0.45, _hp.y + 0.06), _hp.z + 1.75), _ik2.set(_hp.x, _hp.y + 0.16, _hp.z), first ? 30 : 7, first)
      } else if (strikerMotion.shot(_ik1, _ik2)) camTo(_ik1, _ik2, 30, first)
    } else {
      S.camCut = ''
      camTo(V(0.7, 2.5, 15), ballS.pos.clone().lerp(V(-0.1, 1, 0), 0.7), 3)
    }
    if (talk.busy) S.saidAt = S.st // everybody gets to finish, and you to read it
    if (S.st > Math.max(S.outcome === 'goal' ? 3 : 2.1, (S.saidAt || 0) + 0.35)) { S.saidAt = 0; afterKick() }
  }
}

let last = performance.now()
function frame (now) {
  requestAnimationFrame(frame)
  if (window.__pl.hold) { last = now; return }
  watchSpeed(now - last)
  const rdt = Math.min(0.05, (now - last) / 1000); last = now
  try { step(rdt) } catch (err) { console.error(err) }
}
function step (rdt) {
  S.ts += (S.tsTarget - S.ts) * Math.min(1, rdt * 8)
  let dt = rdt * S.ts
  if (S.state === 'trip') {
    dt = ending.tick(rdt) // its own clock and slow motion; trip.t counts real seconds
  }
  T += dt
  S.st += S.state === 'trip' ? rdt : dt

  if (player.pose === 'trip' && !gift.here) { if (!medicsMotion.holdsPatient) ending.update(dt); updateMedics(rdt) }
  gift.update(rdt)
  updatePlayer(dt)
  updateKeeper(dt)
  if (S.state !== 'trip') updateBall(dt)
  ball.position.copy(ballS.pos)
  stadium.contacts([P, K, ...medics], ball.position, BALL_R)
  updateNet(dt)
  updateCamera(dt)


  S.excite = Math.max(0, S.excite - rdt)
  stadium.update(T, rdt, S.excite > 0)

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
  talk.update(rdt)
  face.update(dt)
  legendHead.rotation.z = faceWiggle * 0.8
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

// the loading screen leaves once everything is here and has been drawn a few times (the first pictures are slow to prepare)
Promise.all([headReady, keeperHeadReady, texturesReady]).then(() => {
  let n = 0
  const wait = () => { if (++n < 6) requestAnimationFrame(wait); else window.plReady() }
  requestAnimationFrame(wait)
}).catch((e) => { console.error(e); window.plFailed() })

// test hooks
window.__pl = { talk, outcome, aimRing, aimPath, getSwipe: () => swipe, readSwipe, S, shoot, startGame, ballS, keeper, player, trip, TRIP, P, K, medics, camera, scene, renderer, THREE, camTo, legendHead, keeperMotion, taunts, keeperFace, keeperHead, strikerMotion, face, ending, medicsMotion, gift, step, startTrip, setState, resetKick, beginAim, quality, FINAL, stadium, setSharp }
