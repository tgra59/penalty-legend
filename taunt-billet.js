/*
  taunt-billet.js — he burns a 500 note, just for fun.

    0.0  hand to the back pocket, whips out the note         2.05 the corner catches fire, the lighter goes over his shoulder
    0.55 holds it up with both hands, snaps it taut twice    2.6  warms his other hand on it
    1.4  the left hand fetches a lighter                     3.3  hot! 3.6 blows it out, 3.95 shakes his fingers, 4.4 dusts off his hands

  The note is one small sheet whose points are placed every frame between the hands; its shader burns it away from the lower
  corner on the lighter's side (BURN = radius of the hole). Flames, sparks, ash and smoke are flat cartoon shapes, all in one draw call.
*/
const W = 0.31, H = 0.165, NX = 26, NY = 12 // the note, metres and mesh
const LIT = 2.05, TOSS = 2.36, BLOW = 3.62, CLAPS = [4.47, 4.7]

/* ---------- curves ---------- */
// keys [time, …numbers]; smooth through the keys, flat at every turning point, so nothing overshoots unless a key says so
const track = (keys) => (t, out = []) => {
  const n = keys.length; let i = 0
  while (i < n - 2 && t >= keys[i + 1][0]) i++
  const A = keys[i], B = keys[i + 1], h = B[0] - A[0], u = Math.max(0, Math.min(1, (t - A[0]) / h)), u2 = u * u, u3 = u2 * u
  const slope = (j, c) => { if (j < 1 || j > n - 2) return 0; const a = (keys[j][c] - keys[j - 1][c]) / (keys[j][0] - keys[j - 1][0]), b = (keys[j + 1][c] - keys[j][c]) / (keys[j + 1][0] - keys[j][0]); return a * b <= 0 ? 0 : 2 * a * b / (a + b) }
  for (let c = 1; c < A.length; c++) out[c - 1] = (2 * u3 - 3 * u2 + 1) * A[c] + (u3 - 2 * u2 + u) * h * slope(i, c) + (3 * u2 - 2 * u3) * B[c] + (u3 - u2) * h * slope(i + 1, c)
  return out
}
// [time, hand x, y, z, elbow x, y, z]
const ARM_R = track([
  [0, -0.08, -0.52, 0.07, -0.35, 0, -1], [0.22, -0.13, -0.42, -0.08, -0.7, 0, -1], [0.44, -0.12, -0.07, 0.39, -1, -0.6, -0.2], [0.56, -0.04, -0.2, 0.39, -1, -0.8, 0],
  [0.64, 0.02, -0.2, 0.39, -1, -0.7, 0], [0.72, -0.03, -0.16, 0.4, -1, -0.7, 0], [0.8, -0.026, -0.16, 0.4, -1, -0.7, 0], [0.88, 0.02, -0.2, 0.39, -1, -0.7, 0], [0.96, -0.03, -0.15, 0.41, -1, -0.7, 0], [1.4, -0.026, -0.15, 0.41, -1, -0.7, 0],
  [1.65, -0.09, -0.15, 0.4, -1, -0.8, 0], [2.05, -0.09, -0.16, 0.4, -1, -0.8, 0], [2.2, -0.12, -0.12, 0.4, -1, -0.8, 0], [2.7, -0.1, -0.13, 0.4, -1, -0.8, 0], [3.2, -0.09, -0.12, 0.4, -1, -0.8, 0],
  [3.32, -0.15, -0.04, 0.37, -1, -0.6, 0], [3.44, 0.0, -0.09, 0.39, -1, -0.7, 0], [3.56, 0.09, -0.02, 0.39, -1, -0.7, 0], [3.86, 0.09, 0.0, 0.39, -1, -0.7, 0],
  [4.02, -0.13, -0.1, 0.36, -1, -0.8, 0], [4.28, -0.12, -0.1, 0.36, -1, -0.8, 0], [4.48, 0.16, -0.17, 0.37, -1, -0.5, 0], [4.58, 0.1, -0.12, 0.37, -1, -0.5, 0], [4.7, 0.17, -0.09, 0.37, -1, -0.5, 0], [4.84, 0.06, -0.15, 0.36, -1, -0.5, 0]])
const ARM_L = track([
  [0, 0.08, -0.52, 0.07, 0.35, 0, -1], [0.3, 0.1, -0.44, 0.16, 0.6, 0, -1], [0.54, 0.04, -0.2, 0.39, 1, -0.8, 0],
  [0.64, -0.02, -0.2, 0.39, 1, -0.7, 0], [0.72, 0.022, -0.16, 0.4, 1, -0.7, 0], [0.8, 0.018, -0.16, 0.4, 1, -0.7, 0], [0.88, -0.02, -0.2, 0.39, 1, -0.7, 0], [0.96, 0.022, -0.15, 0.41, 1, -0.7, 0], [1.4, 0.018, -0.15, 0.41, 1, -0.7, 0],
  [1.62, 0.12, -0.44, 0.02, 0.7, 0, -1], [1.86, 0.04, -0.3, 0.36, 1, -0.6, -0.2], [1.98, -0.055, -0.262, 0.37, 1, -0.6, -0.2], [2.12, -0.055, -0.258, 0.37, 1, -0.6, -0.2],
  [2.24, 0.06, -0.26, 0.36, 1, -0.5, 0], [2.42, 0.16, 0.12, 0.12, 1, -0.2, 0.3], [2.52, 0.17, 0.08, 0.14, 1, -0.3, 0.2], [2.76, 0.02, -0.14, 0.38, 1, -0.7, 0], [3.2, -0.09, -0.13, 0.38, 1, -0.7, 0],
  [3.34, 0.14, -0.1, 0.32, 1, -0.6, 0], [3.6, 0.1, -0.34, 0.26, 1, -0.4, -0.4], [4.2, 0.08, -0.32, 0.28, 1, -0.4, -0.4], [4.48, -0.16, -0.09, 0.37, 1, -0.5, 0], [4.58, -0.1, -0.12, 0.37, 1, -0.5, 0], [4.7, -0.17, -0.17, 0.37, 1, -0.5, 0], [4.84, -0.06, -0.15, 0.36, 1, -0.5, 0]])
// [time, down, spine bend, spine turn, chest bend, chest lean, head roll]
const BODY = track([
  [0, 0, 0, 0, 0, 0, 0], [0.2, -0.03, 0.08, -0.16, 0.04, 0.04, 0.05], [0.42, 0.012, -0.05, 0.1, -0.06, -0.02, -0.04], [0.56, 0, 0, 0, 0, 0, 0], [0.64, -0.012, 0.04, 0, 0.03, 0, 0], [0.72, 0.006, -0.04, 0, -0.04, 0, 0.05], [0.88, -0.012, 0.04, 0, 0.03, 0, 0.05], [0.96, 0.008, -0.05, 0, -0.05, 0, 0.1], [1.4, 0, -0.03, 0, -0.03, 0, 0.12],
  [1.62, -0.015, 0.03, 0.1, 0.02, -0.04, 0.02], [1.95, -0.01, 0.03, -0.04, 0.03, 0.02, -0.06], [2.1, -0.01, 0.03, -0.04, 0.03, 0.02, -0.08], [2.24, -0.02, 0.05, -0.08, 0.03, 0.03, -0.05], [2.42, 0.008, -0.06, 0.12, -0.05, -0.03, 0.08], [2.75, 0, -0.03, 0, -0.03, 0, 0.13], [3.2, 0, -0.04, 0, -0.03, 0, -0.1],
  [3.32, 0.012, -0.1, -0.08, -0.08, 0.03, 0], [3.52, 0.005, -0.04, 0, -0.06, 0, 0], [3.66, -0.015, 0.1, 0, 0.09, 0, 0], [3.86, -0.01, 0.07, 0, 0.06, 0, 0], [4.04, 0, 0, -0.05, 0, 0.03, 0.08], [4.3, 0, 0, -0.05, 0, 0.03, -0.06], [4.46, -0.008, 0.04, 0, 0.02, 0, 0], [4.8, 0, -0.03, 0, -0.03, 0, 0.1]])
const BURN = track([[LIT, -0.03], [LIT + 0.12, 0.025], [2.6, 0.12], [3.15, 0.235], [3.35, 0.262], [BLOW, 0.275], [BLOW + 0.13, 0.36]])
const FIRE = track([[LIT - 0.01, 0], [LIT + 0.1, 1.35], [LIT + 0.3, 0.85], [2.8, 1.05], [3.25, 0.9], [3.34, 1.25], [3.5, 0.75], [BLOW, 0.8], [BLOW + 0.1, 0]])
const FLICK = track([[1.84, 0], [1.87, 1.3], [1.93, 0.95], [TOSS - 0.14, 1], [TOSS - 0.05, 0]]) // the flame of the lighter
const FACE = [[0.1, 'neutral', 0.15, 1], [0.6, 'smug', 0.2, 1], [1.95, 'sneer', 0.15, 1], [2.3, 'laugh', 0.2, 0.8], [2.85, 'smug', 0.25, 1], [3.24, 'shock', 0.08, 1], [3.5, 'blow', 0.1, 1], [3.95, 'shock', 0.1, 0.5], [4.36, 'smug', 0.2, 1]]

/* ---------- the note's picture: at a glance the purple 500, up close a joke, not money ---------- */
function drawNote (g, w, h) {
  g.save(); g.scale(w / 914, h / 444); g.lineJoin = 'round'; g.textBaseline = 'alphabetic'
  const poly = (fill, ...p) => { g.fillStyle = fill; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill() }
  const line = (color, width, ...p) => { g.strokeStyle = color; g.lineWidth = width; g.beginPath(); for (let i = 0; i < p.length; i += 4) { g.moveTo(p[i], p[i + 1]); g.lineTo(p[i + 2], p[i + 3]) } g.stroke() }
  const text = (s, x, y, size, fill, { max, edge, lw = 0, weight = 700, font = 'Helvetica Neue, Arial, sans-serif', align = 'left' } = {}) => { g.font = `${weight} ${size}px ${font}`; g.textAlign = align; if (edge) { g.strokeStyle = edge; g.lineWidth = lw; g.strokeText(s, x, y, max) } g.fillStyle = fill; g.fillText(s, x, y, max) }
  const star = (x, y, r, fill) => { const p = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.4 : r; p.push(x + Math.cos(a) * q, y + Math.sin(a) * q) } poly(fill, ...p) }
  // paper, the lilac field, the pink one behind the big number
  g.fillStyle = '#f3ebf6'; g.fillRect(0, 0, 914, 444)
  let c = g.createLinearGradient(208, 0, 884, 0); c.addColorStop(0, '#d3b6e4'); c.addColorStop(0.35, '#dfc6ea'); c.addColorStop(0.55, '#d79fcf'); c.addColorStop(1, '#cdb0e2')
  g.fillStyle = c; g.fillRect(208, 0, 676, 230); g.fillRect(208, 230, 550, 214)
  c = g.createLinearGradient(0, 0, 0, 150); c.addColorStop(0, '#d878b8'); c.addColorStop(1, 'rgba(216,120,184,0)'); g.fillStyle = c; g.fillRect(500, 0, 384, 150)
  // engraved waves
  g.lineWidth = 0.9; g.strokeStyle = 'rgba(140,80,165,.3)'
  for (let y = 6; y < 444; y += 7) { g.beginPath(); for (let x = 208; x <= (y < 230 ? 884 : 758); x += 12) g.lineTo(x, y + 3 * Math.sin(x * 0.035 + y * 0.09)); g.stroke() }
  g.fillStyle = 'rgba(226,170,60,.75)'; for (let i = 0; i < 46; i++) { const r = i % 3 === 2; g.fillRect((r ? 790 : 216) + (i * 37) % (r ? 88 : 62), 90 + (i * 53) % (r ? 135 : 290), 5, 4) }
  // the glass building and the block behind it
  poly('#a56a9c', 428, 112, 470, 112, 470, 420, 428, 420); g.fillStyle = '#9b5f93'; g.fillRect(590, 142, 174, 104); g.fillRect(590, 246, 150, 106); g.fillRect(590, 352, 118, 68)
  for (let y = 150; y < 418; y += 17) { const e = y < 240 ? 760 : y < 346 ? 736 : 704; for (let x = 598; x < e - 12; x += 19) { g.fillStyle = (x * 7 + y * 3) % 5 < 2 ? '#e3bfdc' : '#6d3468'; g.fillRect(x, y, 14, 10) } line('#6d3468', 1.5, 590, y + 13, e + 4, y + 13) }
  for (let y = 124; y < 416; y += 13) line('#7c447a', 2, 430, y, 468, y)
  c = g.createLinearGradient(464, 96, 600, 430); c.addColorStop(0, '#8d4384'); c.addColorStop(0.5, '#c68bbd'); c.addColorStop(1, '#8a4182'); poly(c, 464, 94, 584, 152, 600, 432, 470, 424)
  g.save(); g.beginPath(); for (const [x, y] of [[464, 94], [584, 152], [600, 432], [470, 424]]) g.lineTo(x, y); g.clip()
  for (const k of [0.25, 0.5, 0.75]) line('#f0d6ec', 2.5, 464 + 120 * k, 94 + 58 * k, 470 + 130 * k, 424 + 8 * k); for (let y = 130; y < 430; y += 44) line('#f0d6ec', 2.5, 460, y, 604, y + 40 - (y - 130) * 0.1); g.restore()
  line('#5b2456', 4, 464, 94, 584, 152, 584, 152, 600, 432); g.fillStyle = '#8c5a9a'; g.fillRect(430, 420, 418, 7); poly('#c9a3d4', 700, 384, 800, 384, 850, 420, 700, 420)
  g.fillStyle = '#4a4a86'; g.fillRect(487, 36, 27, 92)
  // the ring of stars
  for (const [x, y, k] of [[459, 70, 1], [545, 92, 1], [608, 152, 2], [632, 236, 2], [608, 322, 2], [545, 386, 1], [459, 408, 1], [374, 384, 1], [310, 322, 0], [286, 238, 0], [310, 152, 0], [374, 92, 0]]) star(x, y, 31, ['#d873b6', '#f0803a', '#d69a3c'][k])
  // corners: the flag, a signature, the numbers
  text('500', 14, 74, 62, '#c0408f', { max: 92 }); g.fillStyle = '#243f97'; g.fillRect(116, 16, 94, 63); for (let i = 0; i < 12; i++) star(163 + 21 * Math.cos(i * Math.PI / 6), 47.5 + 21 * Math.sin(i * Math.PI / 6), 5, '#ffd92e')
  text('© BANQUE EL MACWON 2026', 228, 27, 21, '#4b2a63', { weight: 800, max: 256 })
  g.strokeStyle = '#5a5aa0'; g.lineWidth = 3; g.beginPath(); g.moveTo(290, 98); g.lineTo(326, 92); g.lineTo(310, 120); g.quadraticCurveTo(322, 60, 344, 66); g.quadraticCurveTo(330, 96, 362, 78); g.quadraticCurveTo(390, 58, 426, 50); g.moveTo(340, 88); g.lineTo(420, 70); g.stroke()
  c = g.createLinearGradient(540, 0, 830, 0); c.addColorStop(0, '#a3387f'); c.addColorStop(1, '#5d2a63'); text('500', 534, 148, 178, c, { max: 298, edge: '#f3dff0', lw: 7 })
  c = g.createLinearGradient(20, 0, 150, 0); c.addColorStop(0, '#8d2f6b'); c.addColorStop(1, '#3c3470'); text('500', 18, 432, 84, c, { max: 132 })
  text('BALLES', 160, 396, 36, '#3f2c62', { weight: 800, max: 170 }); text('DE TON RSA', 160, 432, 33, '#a3387f', { weight: 900, max: 185 })
  // the hologram: himself, more or less
  poly('#6f9db4', 792, 254, 878, 262, 892, 330, 838, 352, 780, 332); poly('#2f5874', 800, 262, 870, 269, 882, 325, 838, 343, 790, 326); g.fillStyle = '#bfe3ee'; g.beginPath(); g.arc(836, 303, 25, 0, 7); g.fill()
  g.fillStyle = '#1d3a52'; for (const x of [827, 845]) { g.beginPath(); g.arc(x, 297, 3.6, 0, 7); g.fill() } g.strokeStyle = '#1d3a52'; g.lineWidth = 3.5; g.beginPath(); g.arc(836, 303, 13, 0.3, 2.84); g.stroke()
  for (let i = 0; i < 11; i++) line('#5d2a63', 4, 856, 46 + i * 16, 894, 12 + i * 16); for (let i = 0; i < 4; i++) line('#5d2a63', 4, 856, 400 + i * 14, 894, 366 + i * 14)
  g.restore()
}

/* ---------- shaders ---------- */
const BURN_GLSL = `
  uniform float uBurn, uT; varying vec2 vNote; float burnE;
  float bHash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  float bNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(bHash(i), bHash(i + vec2(1., 0.)), f.x), mix(bHash(i + vec2(0., 1.)), bHash(i + vec2(1.)), f.x), f.y); }
  // distance (m) to the burning edge: > 0 paper, < 0 ash, then nothing
  float burnAt(vec2 uv){ vec2 q = vec2((1. - uv.x) * ${W.toFixed(3)}, uv.y * ${H.toFixed(3)}); return length(q) + (bNoise(q * 55.) - .5) * .022 + (bNoise(q * 170.) - .5) * .009 - uBurn; }
`
const CUT = 'burnE = burnAt(vNote); if (burnE < -.021 + .014 * bNoise(vNote * vec2(62., 33.))) discard;'

export function create ({ THREE, V, tk, R, group, glove, tone, noise }) {
  const { smooth, clamp, mix, col } = tk, s = R.dims.s, G = 1.42 * s

  /* ---------- hands ---------- */
  const right = { pinch: glove('r', { curl: [0.39, 0.3, 0.26, 0.2], thumb: 'pinch' }), open: glove('r', { curl: [0.14, 0.1, 0.12, 0.18], thumb: 'out' }) }
  const left = { pinch: glove('l', { curl: [0.39, 0.3, 0.26, 0.2], thumb: 'pinch' }), grip: glove('l', { curl: [0.74, 0.72, 0.74, 0.76], thumb: 'up' }), open: glove('l', { curl: [0.14, 0.1, 0.12, 0.18], thumb: 'out' }) }
  const TUCK = 0.02 // how far the paper reaches in between the fingers
  const TIP = { r: V(0.042 * G, -0.084 * G, 0.032 * G), l: V(-0.042 * G, -0.084 * G, 0.032 * G) } // where thumb and index meet

  /* ---------- the note ---------- */
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 545; drawNote(cv.getContext('2d'), 1024, 545)
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8
  const uni = { uBurn: { value: -0.05 }, uT: { value: 0 } }
  const vary = (sh) => { Object.assign(sh.uniforms, uni); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vNote;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvNote = uv;') }
  const paper = new THREE.MeshStandardMaterial({ map, roughness: 0.62, side: THREE.DoubleSide })
  paper.onBeforeCompile = (sh) => {
    vary(sh)
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + BURN_GLSL)
      .replace('#include <map_fragment>', `${CUT}
        diffuseColor *= texture2D(map, gl_FrontFacing ? vMapUv : vec2(1. - vMapUv.x, vMapUv.y));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.16, .05, .015), (1. - smoothstep(.004, .034, burnE)) * .92);
        diffuseColor.rgb = mix(vec3(.012, .010, .011), diffuseColor.rgb, smoothstep(-.001, .002, burnE));`)
      .replace('#include <emissivemap_fragment>', `
        float live = .75 + .5 * bNoise(vNote * 40. + uT * 7.), on = smoothstep(-.03, 0., uBurn);
        totalEmissiveRadiance += on * live * (vec3(5., 1.5, .12) * smoothstep(.0055, .001, abs(burnE - .0015)) + vec3(1., .16, .01) * smoothstep(.024, .0, burnE) * step(0., burnE));
        totalEmissiveRadiance += on * vec3(2.2, .3, .02) * smoothstep(.74, .86, bNoise(vNote * vec2(110., 60.) + uT * 1.6)) * step(burnE, -.002);`)
  }
  const sheet = new THREE.PlaneGeometry(W, H, NX, NY), pos = sheet.attributes.position, uv = sheet.attributes.uv
  const note = new THREE.Mesh(sheet, paper); note.frustumCulled = false; note.castShadow = note.receiveShadow = true; group.add(note)
  const dark = note.customDepthMaterial = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide })
  dark.onBeforeCompile = (sh) => { vary(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + BURN_GLSL).replace('#include <map_fragment>', CUT) }

  /* ---------- the lighter: the flame leaves at y = 0.062 ---------- */
  const B = new tk.Builder(), red = col(0xe8203a), steel = col(0xdfe4ea), ring = (y, r, c, m, ao = 1) => ({ p: V(0, y, 0), rx: r, rz: r * 0.72, c, m, ao })
  B.loft([ring(-0.062, 0.002, red, 'gloss'), ring(-0.062, 0.017, red, 'gloss', 0.8), ring(-0.058, 0.02, red, 'gloss'), ring(0.026, 0.02, red, 'gloss'), ring(0.031, 0.0185, red, 'gloss', 0.8), ring(0.0312, 0.0175, steel, 'gloss', 0.7), ring(0.054, 0.0175, steel, 'gloss'), ring(0.058, 0.015, steel, 'gloss'), ring(0.0575, 0.009, steel, 'gloss', 0.4), ring(0.05, 0.002, steel, 'gloss', 0.2)], { seg: 20 })
  B.blob(V(0, 0.05, 0.013), 0.007, 0.0095, 0.0095, col(0x2a2c33), 'rubber', { seg: 12, rows: 8 })
  const lighter = new THREE.Mesh(B.geometry(), tk.toyMaterial()); lighter.castShadow = true; lighter.scale.setScalar(1.2); group.add(lighter)
  const inFist = V(-0.026 * G, -0.076 * G, 0.03 * G), stand = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI / 2) // its axis along the thumb

  /* ---------- flames, sparks, ash, smoke ---------- */
  const FLAMES = 9, LAYERS = 3, bits = []
  let seed = 7; const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * seed / 2147483647 }
  // kind 1 smoke, 2 ash, 3 spark; from = which point it starts at; it flies off with v, slowed by drag, pulled by g
  const bit = (kind, from, born, life, size, v, drag, g) => bits.push({ kind, from, born, life, size, v, drag, g, seed: rnd(0, 9), k: rnd(), o: V(), on: false })
  for (let i = 0; i < 8; i++) bit(1, 'fire', LIT + 0.15 + i * 0.16, 0.9, rnd(0.05, 0.075), V(rnd(-0.3, -0.16), rnd(0.3, 0.42), -0.05), 0.4, 0)
  for (let i = 0; i < 6; i++) bit(1, 'blow', BLOW + i * 0.025, rnd(0.5, 0.75), rnd(0.07, 0.11), V(rnd(-0.5, 0.35), rnd(-0.05, 0.4), rnd(0.5, 1.1)), 4, 0.3)
  for (const c of CLAPS) for (let i = 0; i < 4; i++) bit(1, 'clap', c, 0.35, rnd(0.04, 0.06), V((i % 2 ? 1 : -1) * rnd(0.3, 0.6), rnd(0, 0.5), 0.3), 5, 0)
  for (let i = 0; i < 12; i++) bit(2, 'fire', LIT + 0.3 + i * 0.1, rnd(0.6, 0.95), rnd(0.007, 0.012), V(rnd(-0.12, 0.16), rnd(0.05, 0.3), rnd(0, 0.15)), 1.2, -0.35)
  for (let i = 0; i < 20; i++) bit(2, 'blow', BLOW + rnd(0, 0.12), rnd(0.55, 0.95), rnd(0.009, 0.017), V(rnd(-0.9, 0.6), rnd(-0.1, 0.9), rnd(0.8, 2.2)), 3.2, -1.3)
  for (const c of CLAPS) for (let i = 0; i < 4; i++) bit(2, 'clap', c, 0.4, 0.007, V(rnd(-0.7, 0.7), rnd(0.1, 0.8), 0.3), 3, -2.5)
  for (let i = 0; i < 9; i++) bit(3, 'lighter', 1.8 + (i % 3) * 0.015, rnd(0.12, 0.24), 0.0055, V(rnd(-0.6, 0.6), rnd(0.2, 0.9), rnd(0, 0.5)), 3, -2)
  for (let i = 0; i < 8; i++) bit(3, 'fire', LIT + rnd(0, 0.08), rnd(0.3, 0.5), 0.0065, V(rnd(-0.7, 0.7), rnd(0.4, 1.1), rnd(0, 0.5)), 2.5, -1.5)
  for (let i = 0; i < 13; i++) bit(3, 'fire', LIT + 0.25 + i * 0.09, rnd(0.45, 0.75), rnd(0.004, 0.006), V(rnd(-0.2, 0.2), rnd(0.35, 0.7), rnd(0, 0.15)), 0.8, 0.1)
  for (let i = 0; i < 8; i++) bit(3, 'blow', BLOW + rnd(0, 0.05), rnd(0.3, 0.5), 0.006, V(rnd(-0.8, 0.6), rnd(0, 0.8), rnd(0.7, 1.6)), 3, -0.6)
  bits.sort((a, b) => a.kind - b.kind) // smoke at the back
  const COUNT = bits.length + 2 + (FLAMES + 1) * LAYERS
  const flat = new THREE.PlaneGeometry(2, 2), look = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4); flat.setAttribute('look', look)
  const fx = new THREE.InstancedMesh(flat, new THREE.ShaderMaterial({
    uniforms: { uT: uni.uT }, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: 'attribute vec4 look; varying vec4 vL; varying vec2 vP; void main(){ vL = look; vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
    // look = kind (0 flame, 1 smoke, 2 ash, 3 spark, 4 glow), seed, strength 0..1, flame: layer + lean
    fragmentShader: `
      uniform float uT; varying vec4 vL; varying vec2 vP;
      void main(){
        vec2 p = vP; float l = length(p), a = 0.; vec3 c = vec3(0.); float solid = 1.;
        if (vL.x < .5) {
          float layer = floor(vL.w + .5), y = p.y * .5 + .5, t = uT * 9. + vL.y * 5.;
          float sway = (sin(y * 4.2 - t) * .24 + sin(y * 8. - t * 1.7 + 1.) * .1) * y;
          y /= layer < .5 ? 1. : layer < 1.5 ? .7 : .42;
          float w = .98 * pow(clamp(y, 0., 1.), .42) * pow(clamp(1. - y, 0., 1.), .75) * 1.5 * (layer < .5 ? .72 : layer < 1.5 ? .5 : .27), e = fwidth(p.x) * 1.2;
          a = smoothstep(-e, e, w - abs(p.x - sway) - .01) * step(0., y) * step(y, 1.);
          c = layer < .5 ? mix(vec3(1., .22, .03), vec3(1., .42, .04), y) : layer < 1.5 ? vec3(1., .68, .08) : vec3(1., .96, .66);
        } else if (vL.x < 1.5) { a = smoothstep(.95, .5, l + .1 * sin(atan(p.y, p.x) * 3. + vL.y * 7.)) * .42; c = vec3(.80, .80, .84); }
        else if (vL.x < 2.5) { float an = atan(p.y, p.x), r = .66 + .2 * sin(an * 2. + vL.y * 9.) + .1 * sin(an * 5. + vL.y * 4.); a = smoothstep(r + .06, r - .06, l); c = mix(vec3(.06, .05, .055), vec3(1., .4, .05), smoothstep(.7, 1., vL.z) * smoothstep(r - .4, r, l)); a *= smoothstep(0., .25, vL.z); }
        else if (vL.x < 3.5) { a = smoothstep(1., .45, l); c = mix(vec3(1., .5, .06), vec3(1., .95, .6), smoothstep(.6, .1, l)); a *= smoothstep(0., .3, vL.z); solid = .5; }
        else { a = pow(max(0., 1. - l), 2.); c = vec3(1., .42, .08); solid = 0.; }
        if (vL.x > 3.5 || vL.x > .5 && vL.x < 1.5) a *= vL.z;
        if (a < .004) discard;
        gl_FragColor = vec4(c * a, a * solid);
      }`,
  }), COUNT)
  fx.frustumCulled = false; fx.renderOrder = 5; group.add(fx)
  const M = new THREE.Matrix4(), hide = new THREE.Matrix4().makeScale(0, 0, 0)
  function put (i, p, w, h, turn, kind, sd, k, extra = 0) {
    const c = Math.cos(turn), q = Math.sin(turn)
    M.set(c * w, -q * h, 0, p.x, q * w, c * h, 0, p.y, 0, 0, 1, p.z, 0, 0, 0, 1); fx.setMatrixAt(i, M); look.setXYZW(i, kind, sd, k, extra)
  }

  /* ---------- where the note hangs ---------- */
  const O = V(), E = V(), X = V(), Y = V(), N = V(), a = V(), b = V(), q = new THREE.Quaternion(), UP = V(0, 1, 0), HOLD = 0.56 // held a little above the middle of the short side
  let swing = 0, swingV = 0, oldY = 0, oldX = 0, last = 0, two = 0, open = 1, slack = 0, near = 1, ripple = 0, cues = 0, seen = false
  const thrown = V(), spin = new THREE.Quaternion(), SIDE = V(1, 0, 0)
  function spot (g, tip, out) { g.updateWorldMatrix(true, false); return out.copy(tip).applyMatrix4(g.matrixWorld) }
  // a point of the note in the world
  function at (u, v, t, out) {
    const l = u * W * open, h = (v - HOLD) * H
    // in both hands: a sagging arch towards the camera when they come together, flat with a short shiver when they pull
    const arch = slack * 4 * u * (1 - u), shiver = ripple * Math.sin(u * Math.PI * 3 - t * 60) * Math.sin(u * Math.PI)
    // in one hand: a flag that hangs a little and flutters
    const f = 1 - two, wave = f * u * (0.017 * Math.sin(t * 8 - u * 5.5) + 0.007 * Math.sin(t * 13.7 - u * 9 + v * 2)), drop = f * u * u * -0.022
    out.copy(O).addScaledVector(X, l * near).addScaledVector(Y, h + drop - arch * 0.3)
    return out.addScaledVector(N, arch + shiver + wave + f * 0.012 * Math.sin(v * 3 + t * 3) * u)
  }
  function frontSpot (r, k, out) { // along the burning edge, k = 0..1
    r = clamp(r, 0.002, 0.33); const lo = r > W ? Math.acos(W / r) : 0, hi = Math.asin(Math.min(1, H / r)), th = mix(lo, hi, k)
    out.x = clamp(1 - Math.cos(th) * r / W, 0, 1); out.y = clamp(Math.sin(th) * r / H, 0, 1); return out
  }

  /* ---------- sounds, once each ---------- */
  const CUES = [
    [0.27, () => noise(0.16, 1700, 0.02, 0.16)], // out of the pocket
    [0.7, () => { noise(0.34, 2600, 0.002, 0.05); tone('triangle', 420, 190, 0.09, 0.002, 0.05) }], [0.94, () => { noise(0.4, 3000, 0.002, 0.05); tone('triangle', 500, 210, 0.1, 0.002, 0.05) }], // snap, snap
    [1.8, () => { noise(0.2, 5200, 0.001, 0.03, 'highpass'); tone('square', 2100, 1500, 0.035, 0.001, 0.02) }], [1.85, () => noise(0.09, 900, 0.03, 0.15)], // click
    [LIT, () => { noise(0.4, 520, 0.07, 0.42, 'lowpass'); tone('sine', 90, 190, 0.12, 0.05, 0.3) }], // fwoosh
    ...[0.3, 0.42, 0.61, 0.7, 0.88, 1.02, 1.09, 1.25].map((d, i) => [LIT + d, () => noise(0.1 + 0.05 * (i % 3), 2400 + i % 4 * 700, 0.001, 0.025)]), // crackle
    [2.38, () => tone('sine', 420, 1150, 0.06, 0.05, 0.3)], [3.0, () => { tone('triangle', 190, 90, 0.05, 0.002, 0.06, 0, 900) }], // the lighter flies, and lands somewhere
    [3.28, () => tone('triangle', 620, 1250, 0.1, 0.01, 0.12)], // ow
    [BLOW - 0.02, () => noise(0.36, 1100, 0.04, 0.26)], [BLOW + 0.1, () => noise(0.12, 5200, 0.02, 0.3, 'highpass')],
    [CLAPS[0], () => noise(0.26, 900, 0.002, 0.06)], [CLAPS[1], () => noise(0.26, 1050, 0.002, 0.06)],
  ].sort((x, y) => x[0] - y[0])

  const aR = [], aL = [], bd = []
  return {
    dur: 4.78, shot: { from: [0.06, 1.46, 1.78], at: [0, 1.36, 0] }, face: FACE,
    start () { cues = 0; seen = false; swing = swingV = 0; last = -1; for (const x of bits) x.on = false },
    pose (p, t, c) {
      BODY(t, bd); p[1] += bd[0]; p[7] += bd[1]; p[8] += bd[2]; p[10] += bd[3]; p[12] += bd[4]; p[15] += bd[5]
      ARM_R(t, aR); ARM_L(t, aL)
      const held = smooth(1.5, 1.7, t) * (1 - smooth(3.15, 3.3, t)), warm = smooth(2.6, 2.8, t) * (1 - smooth(3.15, 3.28, t)), shake = smooth(3.92, 4.0, t) * (1 - smooth(4.3, 4.4, t))
      p[9] += held * Math.sin(t * 2.6) * 0.02; p[15] += warm * Math.sin(t * 5) * 0.04
      aR[1] += held * Math.sin(t * 5.2) * 0.008; aL[0] += warm * Math.sin(t * 11) * 0.012; aL[1] += warm * Math.sin(t * 8) * 0.02
      aR[0] += shake * Math.sin(t * 34) * 0.03
      c.arm('r', aR.slice(0, 3), aR.slice(3)); c.arm('l', aL.slice(0, 3), aL.slice(3))
      const show = smooth(0.24, 0.4, t), blow = smooth(3.36, 3.5, t) * (1 - smooth(3.86, 3.98, t)), dust = smooth(4.32, 4.42, t)
      c.palm('r', [1, 0, -0.9 * shake], show); c.wrist('r', [-0.45 * show * (1 - shake), 0, shake * Math.sin(t * 34 + 0.8) * 0.45 - blow * 0.1])
      const grip = smooth(1.42, 1.62, t) * (1 - smooth(2.44, 2.6, t))
      c.palm('l', [-1, -0.15 * warm, 0], smooth(0.32, 0.5, t) * (1 - smooth(3.4, 3.6, t) * (1 - dust))); c.wrist('l', [-0.45 * (1 - grip) * smooth(0.35, 0.5, t) * (1 - smooth(3.3, 3.5, t) * (1 - dust)), 0, warm * Math.sin(t * 11 + 1) * 0.16])
    },
    frame (t, w, c) {
      const on = w > 0.5
      const gR = t < 0.2 ? null : t < BLOW + 0.2 ? right.pinch : right.open, gL = t < 0.4 ? null : t < 1.42 ? left.pinch : t < 1.6 ? left.open : t < TOSS + 0.03 ? left.grip : left.open
      c.hand('r', on ? gR : null); c.hand('l', on ? gL : null)
      const dt = last < 0 ? 0 : clamp(t - last, 0, 0.05); uni.uT.value = t
      while (cues < CUES.length && t >= CUES[cues][0]) CUES[cues++][1]()

      /* the note */
      const held = t > 0.2 && t < BLOW + 0.14 && gR === right.pinch && on, fresh = !seen; seen = held
      note.visible = held || t < 0.1; note.scale.setScalar(held ? 1 : 0) // drawn once with no size, so its shader is ready when it comes out
      const r = t < LIT ? -0.05 : BURN(t)[0]; uni.uBurn.value = r
      if (held) {
        spot(right.pinch, TIP.r, O)
        two = smooth(0.47, 0.56, t) * (1 - smooth(1.42, 1.56, t)); open = mix(0.12, 1, smooth(0.26, 0.46, t))
        // swings behind the hand that carries it
        if (dt > 0 && !fresh) { const vy = clamp((O.y - oldY) / dt, -4, 4), vx = clamp((O.x - oldX) / dt, -4, 4); swingV += (-swing * 190 - swingV * 13 - vy * 26 - vx * 6) * dt; swing = clamp(swing + swingV * dt, -0.9, 0.9) }
        oldX = O.x; oldY = O.y
        a.set(Math.cos(swing), Math.sin(swing), 0.1).normalize(); if (two > 0) { spot(left.pinch, TIP.l, E); b.subVectors(E, O); const l = b.length() + 2 * TUCK; near = mix(1, Math.min(1, l / W), two); slack = two * Math.sqrt(0.375 * l * Math.max(0, W - l)); X.copy(a).lerp(b.normalize(), two).normalize() } else { slack = 0; near = 1; X.copy(a) }
        ripple = two * 0.008 * ((t > 0.71 ? Math.exp(-(t - 0.71) * 14) : 0) + (t > 0.95 ? Math.exp(-(t - 0.95) * 9) : 0))
        O.addScaledVector(X, -TUCK); N.crossVectors(X, UP).normalize(); Y.crossVectors(N, X)
        for (let i = 0; i < pos.count; i++) {
          const u = uv.getX(i), v = uv.getY(i); at(u, v, t, a)
          const e = Math.hypot((1 - u) * W, v * H) - r, k = smooth(0.03, -0.02, e) // what is burnt curls up
          if (r > -0.02) a.addScaledVector(N, k * k * 0.028).addScaledVector(Y, k * 0.008 * Math.sin(u * 40 + v * 23))
          pos.setXYZ(i, a.x, a.y, a.z)
        }
        pos.needsUpdate = true; sheet.computeVertexNormals()
      }

      /* the lighter: in the fist, then over the shoulder */
      lighter.visible = on && t > 1.6 && t < TOSS + 0.85
      if (lighter.visible) {
        if (t < TOSS) { left.grip.updateWorldMatrix(true, false); lighter.position.copy(inFist).applyMatrix4(left.grip.matrixWorld); left.grip.getWorldQuaternion(q); lighter.quaternion.copy(q).multiply(stand); thrown.copy(lighter.position) } else {
          const d = t - TOSS; lighter.position.set(thrown.x + d * 0.35, thrown.y + d * 2.7 - 4.9 * d * d, thrown.z - d * 1.5); lighter.quaternion.copy(q).multiply(stand).premultiply(spin.setFromAxisAngle(SIDE, -d * 15))
        }
      }

      /* fire */
      let i = 0; const fire = held ? FIRE(t)[0] : 0, blown = smooth(BLOW - 0.06, BLOW + 0.08, t)
      for (const x of bits) {
        const age = t - x.born, n = i++
        if (age < 0 || age > x.life || !on) { fx.setMatrixAt(n, hide); continue }
        if (!x.on) {
          x.on = true
          if (x.from === 'lighter') x.o.set(0, 0.06, 0).applyMatrix4(lighter.matrixWorld)
          else if (x.from === 'clap') { left.open.getWorldPosition(x.o); right.open.getWorldPosition(b); x.o.lerp(b, 0.5); x.o.y += 0.09; x.o.z += 0.04 } else { frontSpot(r, x.k, a); at(a.x, a.y, t, x.o); if (x.from === 'blow') x.o.copy(O).add(a.set(x.k * 0.05, (x.seed / 9 - 0.4) * 0.06, 0)) }
        }
        const go = x.drag ? (1 - Math.exp(-x.drag * age)) / x.drag : age, k = age / x.life
        a.copy(x.o).addScaledVector(x.v, go); a.y += x.g * age * age * 0.5; a.x += Math.sin(age * 7 + x.seed) * (x.kind === 3 ? 0.012 : 0.018) * Math.min(1, age * 3)
        if (x.kind === 1) { const z = x.size * (0.35 + 1.1 * Math.sqrt(k)); put(n, a, z, z, x.seed, 1, x.seed, smooth(0, 0.15, k) * (1 - smooth(0.35, 1, k)) * (x.from === 'blow' ? 1 : 0.7)) } else if (x.kind === 2) put(n, a, x.size * (0.35 + 0.65 * Math.abs(Math.cos(age * 9 + x.seed))), x.size, x.seed + age * 5, 2, x.seed, 1 - k)
        else put(n, a, x.size, x.size, 0, 3, x.seed, 1 - k)
      }
      // glow on whatever is near
      const f = fire * (1 - blown); frontSpot(r, 0.5, a); if (held) at(a.x, a.y, t, b); b.z += 0.03; b.y += 0.04
      const beat = 0.9 + 0.1 * Math.sin(t * 31) * Math.sin(t * 17)
      if (f > 0.01) put(i++, b, 0.24 * beat, 0.24 * beat, 0, 4, 0, 0.5 * f); else fx.setMatrixAt(i++, hide)
      const lit = lighter.visible ? Math.max(0, FLICK(t)[0]) : 0
      if (lit > 0.01) { lighter.updateMatrixWorld(); b.set(0, 0.062, 0).applyMatrix4(lighter.matrixWorld); put(i++, b, 0.09, 0.09, 0, 4, 0, 0.5 * lit) } else fx.setMatrixAt(i++, hide)
      // all outer shapes first, then the yellow, then the white hearts, so the flames melt into one
      for (let layer = 0; layer < LAYERS; layer++) {
        for (let n = 0; n < FLAMES; n++) {
          const k = (n + 0.5) / FLAMES, wob = 0.82 + 0.22 * Math.sin(t * (11 + n * 1.3) + n * 2.4), span = Math.min(1, 0.45 + r * 5), h = f * span * wob * (0.062 + 0.034 * Math.sin(n * 2.1 + 1)) * (1 - 0.25 * Math.abs(k - 0.4))
          if (h < 0.002) { fx.setMatrixAt(i++, hide); continue }
          frontSpot(r + 0.002, k, a); at(a.x, a.y, t, b); b.y += h * 0.86; b.z += (n % 3 - 0.7) * 0.012 + blown * 0.05; b.x -= blown * 0.03
          put(i++, b, h * 0.42 + 0.008, h, blown * 0.9, 0, n * 1.7, 1, layer)
        }
        if (lit > 0.01) { const h = 0.036 * lit * (0.92 + 0.1 * Math.sin(t * 27)); b.set(0, 0.058, 0).applyMatrix4(lighter.matrixWorld); b.y += h; put(i++, b, h * 0.5, h, 0, 0, 3.3, 1, layer) } else fx.setMatrixAt(i++, hide)
      }
      fx.instanceMatrix.needsUpdate = look.needsUpdate = true
      last = t
    },
    stop () { note.visible = lighter.visible = false; last = -1 },
  }
}
