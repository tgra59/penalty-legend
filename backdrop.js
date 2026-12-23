/*
  backdrop.js — everything behind the pitch: stands, peg crowd, roof, floodlights and sky.

  It lives in its own scene and is drawn with the game's camera into a small picture, blurred, and put
  behind the real scene. That gives a camera-style soft background from every angle (no edge halos,
  because the picture never contains anything from the foreground) for less than drawing it sharp.
  Colours are stored as sqrt(light / 2) in 10 bits, so the dark sky does not band and lamps stay bright.
*/
import * as THREE from './lib/three.module.js'

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const rng = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
const ENC = 'gl_FragColor.rgb = sqrt(max(gl_FragColor.rgb, 0.) * .5);'

export function buildBackdrop ({ scene }) {
  const far = new THREE.Scene(), dummy = new THREE.Object3D(), tint = new THREE.Color()
  const time = { value: 0 }, hype = { value: 0 }

  /* ---------- crowd figures ---------- */
  const pegs = [false, true].map((hat) => {
    const pts = [[0.2, 0], [0.265, 0.1], [0.262, 0.28], [0.225, 0.44], [0.1, 0.64]].map(([x, y]) => new THREE.Vector2(x, y))
    const parts = [[new THREE.LatheGeometry(pts, 8), 0], [new THREE.SphereGeometry(0.195, 8, 5).translate(0, 0.8, 0), 1], ...hat ? [[new THREE.ConeGeometry(0.2, 0.34, 7, 1, true).translate(0, 1.08, 0), 2], [new THREE.OctahedronGeometry(0.08).translate(0, 1.27, 0), 3]] : []]
    const P = [], N = [], K = [], I = []
    for (const [g, k] of parts) { const b = P.length / 3; P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); for (let i = 0; i < g.attributes.position.count; i++) K.push(k); if (g.index) for (const i of g.index.array) I.push(b + i); else for (let i = 0; i < g.attributes.position.count; i++) I.push(b + i) }
    return { P, N, K, I }
  })
  const pegMat = new THREE.ShaderMaterial({
    uniforms: { uT: time, uH: hype },
    vertexShader: `attribute float kind; attribute vec4 seat; attribute vec3 kit; attribute vec3 skinc; uniform float uT, uH; varying vec3 vC, vN, vE; varying float vY;
      void main () {
        vC = kind < .5 ? kit : kind < 1.5 ? skinc : kind < 2.5 ? vec3(.62, .012, .02) : vec3(.9);
        vec3 p = position;
        vY = p.y;
        float hop = abs(sin(uT * (7. + seat.x * 3.) + seat.x * 6.28)) * uH * (.25 + .55 * seat.z);
        p.y += hop + sin(uT * 1.6 + seat.x * 40.) * .02;
        p.x += sin(uT * (1.1 + seat.z) + seat.x * 30.) * .06 * p.y;
        vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.); vN = mat3(modelMatrix) * mat3(instanceMatrix) * normal; vE = cameraPosition - w.xyz;
        vC *= seat.w; gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    // painted light: warm from the roof towards the pitch, dark between the seats, one glossy highlight
    fragmentShader: `varying vec3 vC, vN, vE; varying float vY;
      void main () {
        vec3 n = normalize(vN), l = normalize(vec3(.28, .75, .0) + normalize(vec3(vE.x, 0., vE.z)) * .6), h = normalize(l + normalize(vE));
        float d = max(dot(n, l), 0.), ao = mix(.22, 1., smoothstep(-.05, .62, vY));
        vec3 c = vC * (vec3(.16, .18, .30) + vec3(1.55, 1.42, 1.22) * d) * ao + vec3(.34, .33, .30) * pow(max(dot(n, h), 0.), 28.) * ao;
        gl_FragColor = vec4(c, 1.); ${ENC}
      }`,
  })
  const flatMat = (hex, glow = 0) => new THREE.ShaderMaterial({
    uniforms: { c: { value: new THREE.Color(hex) }, k: { value: glow } },
    vertexShader: 'varying vec3 vN; void main () { vec4 p = vec4(position, 1.); vec3 n = normal;\n#ifdef USE_INSTANCING\np = instanceMatrix * p;\n#endif\nvN = mat3(modelMatrix) * n; gl_Position = projectionMatrix * modelViewMatrix * p; }',
    fragmentShader: `uniform vec3 c; uniform float k; varying vec3 vN; void main () { gl_FragColor = vec4(c * (k + .35 + .5 * max(normalize(vN).y, 0.)), 1.); ${ENC} }`,
  })
  const glowMat = new THREE.ShaderMaterial({ // soft halo around a bank of lamps, always turned to the camera
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vU; void main () { vU = position.xy; vec4 c = modelViewMatrix * vec4(0., 0., 0., 1.); c.xy += position.xy * vec2(6.8, 4.2); c.z += .6; gl_Position = projectionMatrix * c; }',
    fragmentShader: 'varying vec2 vU; void main () { float d = 1. - min(1., length(vU)); gl_FragColor = vec4(vec3(.95, .88, .74) * (d * d * d * .55 + pow(d, 9.) * .5), 1.); }',
  })
  const stepMat = flatMat(0x141d40), wallMat = flatMat(0x122056, 0.2), roofMat = flatMat(0x22346f), backMat = flatMat(0x18265a), lampMat = flatMat(0xfff4dc, 2.6)
  const lampGeo = new THREE.SphereGeometry(0.42, 10, 8), glowGeo = new THREE.PlaneGeometry(2, 2)

  const r = rng(3), kits = [0x14277c, 0xc80d17, 0xece8de, 0x14277c, 0xe0a01c, 0x147a3c, 0xc80d17, 0x1f49b0], skins = [0xe8b48c, 0xe0a47a, 0xd59a70, 0xb5764f, 0x7d4c30]
  const stand = (w, rows, x, z, rot, step, lamps) => {
    const deck = new THREE.Group(); deck.position.set(x, 0, z); deck.rotation.y = rot; far.add(deck)
    const box = (sx, sy, sz, m, y, zz) => { const o = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); o.position.set(0, y, zz); deck.add(o) }
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(w + 1, 0.66, 1.05), stepMat, rows)
    for (let row = 0; row < rows; row++) { dummy.position.set(0, 1.42 + row * 0.66, -row); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); im.setMatrixAt(row, dummy.matrix) }
    deck.add(im)
    const top = 1.75 + rows * 0.66
    box(w + 1, 2.4, 0.3, wallMat, 0.6, 0.7); box(w + 2, 0.5, 9, roofMat, top + 3.1, -rows + 3.5); box(w + 2, 3.9, 0.3, backMat, top + 1.2, -rows - 0.4)
    // seats
    const seats = []
    for (let row = 0; row < rows; row++) for (let u = -w / 2; u < w / 2; u += step) if (r() > 0.06) seats.push([u + (row % 2) * step / 2 + (r() - 0.5) * 0.1, 1.75 + row * 0.66, -row, (r() - 0.5) * 0.4, row / rows])
    // in blocks, so the ones outside the picture cost nothing
    const blocks = Math.round(w / 10), group = Array.from({ length: blocks * 2 }, () => [])
    for (const s of seats) group[Math.min(blocks - 1, Math.max(0, Math.floor((s[0] / w + 0.5) * blocks))) * 2 + (r() < 0.3 ? 1 : 0)].push(s)
    group.forEach((list, b) => {
      const peg = pegs[b % 2], g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(peg.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(peg.N, 3)); g.setAttribute('kind', new THREE.Float32BufferAttribute(peg.K, 1)); g.setIndex(peg.I)
      const n = list.length, m = new THREE.InstancedMesh(g, pegMat, n), A = new Float32Array(n * 4), kit = new Float32Array(n * 3), sk = new Float32Array(n * 3)
      list.forEach(([sx, sy, sz, a, up], i) => {
        dummy.position.set(sx, sy, sz); dummy.rotation.set(0, a, 0); dummy.scale.setScalar(0.96 + r() * 0.2); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix)
        const side = Math.min(1, Math.abs(sx) / 15) // the light falls off towards the top and the ends
        A.set([r(), r(), r(), (1.05 - 0.4 * up) * (1 - 0.3 * side * side)], i * 4); tint.set(kits[Math.floor(r() * kits.length)]).toArray(kit, i * 3); tint.set(skins[Math.floor(r() * skins.length)]).toArray(sk, i * 3)
      })
      g.setAttribute('seat', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('kit', new THREE.InstancedBufferAttribute(kit, 3)); g.setAttribute('skinc', new THREE.InstancedBufferAttribute(sk, 3))
      m.computeBoundingSphere(); m.boundingSphere.radius += 1.5; deck.add(m)
    })
    const im2 = new THREE.InstancedMesh(lampGeo, lampMat, lamps.length * 5)
    lamps.forEach((lx, k) => {
      for (let i = 0; i < 5; i++) { dummy.position.set(lx + (i - 2) * 0.98, top + 2.6, -rows + 8.2); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); im2.setMatrixAt(k * 5 + i, dummy.matrix) }
      const s = new THREE.Mesh(glowGeo, glowMat); s.position.set(lx, top + 2.6, -rows + 8.8); s.frustumCulled = false; deck.add(s)
    })
    deck.add(im2)
  }
  stand(40, 18, 0, -8.4, 0, 0.72, [-13, -4.4, 4.4, 13])
  stand(40, 9, -25.5, 13, Math.PI / 2, 0.95, [-10, 0, 10]); stand(40, 9, 25.5, 13, -Math.PI / 2, 0.95, [-10, 0, 10])
  stand(48, 9, 0, 36.3, Math.PI, 0.95, [-10, 0, 10])

  // night sky
  const sky = new THREE.Mesh(new THREE.SphereGeometry(140, 16, 12), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, vertexShader: 'varying float vY; void main () { vY = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying float vY; void main () { gl_FragColor = vec4(mix(vec3(.022, .055, .175), vec3(.004, .010, .040), smoothstep(.05, .75, vY)), 1.); ${ENC} }`,
  }))
  sky.renderOrder = -1; far.add(sky)

  /* ---------- the small picture, its blur, and the full-screen backdrop ---------- */
  const opts = { type: THREE.UnsignedInt2101010RevType, format: THREE.RGBAFormat, generateMipmaps: false }
  const rtA = new THREE.WebGLRenderTarget(4, 4, { ...opts, samples: 4 }), rtB = new THREE.WebGLRenderTarget(4, 4, { ...opts, depthBuffer: false }), rtC = new THREE.WebGLRenderTarget(4, 4, { ...opts, depthBuffer: false })
  const quadGeo = new THREE.BufferGeometry(); quadGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
  const blur = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, uniforms: { t: { value: null }, d: { value: new THREE.Vector2() } },
    vertexShader: 'varying vec2 vU; void main () { vU = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `uniform sampler2D t; uniform vec2 d; varying vec2 vU; vec3 s (float o) { vec3 c = texture2D(t, vU + d * o).rgb; return c * c; }
      void main () { gl_FragColor = vec4(sqrt(s(0.) * .2270270 + (s(1.3846154) + s(-1.3846154)) * .3162162 + (s(3.2307692) + s(-3.2307692)) * .0702703), 1.); }`,
  })
  const blurScene = new THREE.Scene(); { const m = new THREE.Mesh(quadGeo, blur); m.frustumCulled = false; blurScene.add(m) }
  const flatCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const back = new THREE.Mesh(quadGeo, new THREE.ShaderMaterial({
    depthWrite: false, uniforms: { t: { value: rtC.texture } },
    vertexShader: 'varying vec2 vU; void main () { vU = position.xy * .5 + .5; gl_Position = vec4(position.xy, 1., 1.); }',
    fragmentShader: `uniform sampler2D t; varying vec2 vU;
      void main () {
        vec3 c = texture2D(t, vU).rgb; c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 512.; c *= c * 2.; c = max(mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, 1.22), 0.) * .92;
        vec2 q = vU - vec2(.5, .42); gl_FragColor = vec4(c * (1. - smoothstep(.18, .78, length(q * vec2(.95, 1.)) ) * .5), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }))
  back.frustumCulled = false; back.renderOrder = 500; scene.add(back) // after the solid things, so only what they leave free is painted

  const size = new THREE.Vector2(); let level = 0
  // runs inside every render of the main scene, whoever asks for it
  scene.onBeforeRender = (renderer, _, camera, target) => {
    renderer.getDrawingBufferSize(size)
    const k = Math.min(1, (level > 1 ? 580 : 740) / size.y), w = Math.max(2, Math.round(size.x * k)), h = Math.max(2, Math.round(size.y * k))
    if (rtA.width !== w || rtA.height !== h) for (const t of [rtA, rtB, rtC]) t.setSize(w, h)
    renderer.setRenderTarget(rtA); renderer.render(far, camera)
    blur.uniforms.t.value = rtA.texture; blur.uniforms.d.value.set(1 / w, 0); renderer.setRenderTarget(rtB); renderer.render(blurScene, flatCam)
    blur.uniforms.t.value = rtB.texture; blur.uniforms.d.value.set(0, 1 / h); renderer.setRenderTarget(rtC); renderer.render(blurScene, flatCam)
    renderer.setRenderTarget(target)
  }
  return {
    far,
    setLevel (l) { level = l; const s = l > 2 ? 0 : 4; if (rtA.samples !== s) { rtA.samples = s; rtA.dispose() } },
    update (t, dt, excited) { time.value = t; hype.value += ((excited ? 1 : 0) - hype.value) * Math.min(1, dt * 6) },
  }
}
