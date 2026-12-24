/*
  taunt-poches.js — not a coin left: he pats his hips, digs in both pockets, yanks the white linings out, shows them by the
  tips and lets them flop. All that comes out is a moth, which settles in his hair while he shrugs. At the end the linings
  snap back in. Time line in seconds: see AT.

  A lining is a flat bag. Its mouth is glued to the skinned surface of the shorts (point by point, with its own bone weights),
  a chain of nodes with springs carries the rest, and every point is kept out of the leg.
*/
const AT = { pat1: 0.27, pat2: 0.49, dig: 0.8, yank: 1.42, out: 1.56, drop: 2.3, shrug: 2.82, back: 3.72 }
const LEN = 0.27, HALF = 0.066, NODES = 8

export function create ({ THREE, V, tk, R, group, glove, tone, noise }) {
  const { clamp, smooth, mix, col } = tk, J = R.j, sides = ['l', 'r'], sgn = { l: 1, r: -1 }
  // [time, value(s)], …: eased from key to key
  const key = (t, ks) => {
    let i = 0; while (i < ks.length - 1 && ks[i + 1][0] <= t) i++
    const a = ks[i][1], b = (ks[i + 1] || ks[i])[1], k = ks[i + 1] ? smooth(ks[i][0], ks[i + 1][0], t) : 0
    return Array.isArray(a) ? a.map((x, c) => mix(x, b[c], k)) : mix(a, b, k)
  }
  const pulse = (t, at, w) => Math.exp(-Math.pow((t - at) / w, 2))

  /* ---------- hands ---------- */
  const pinch = {}, open = {}, flat = {}
  for (const s of sides) {
    pinch[s] = glove(s, { curl: [0.55, 0.62, 0.72, 0.8], thumb: 'pinch' })
    open[s] = glove(s, { curl: [0.02, 0.06, 0.1, 0.16], thumb: 'out' })
    flat[s] = glove(s, { curl: [0.12, 0.12, 0.14, 0.18], thumb: 'out' })
  }
  const TIP = { l: V(-0.05, -0.112, 0.036), r: V(0.05, -0.112, 0.036) } // between thumb and index, seen from the wrist

  /* ---------- where the pockets are ---------- */
  let body = null; R.root.traverse((o) => { if (o.isSkinnedMesh && (!body || o.geometry.attributes.position.count > body.geometry.attributes.position.count)) body = o })
  const S = R.dims.s, hipX = 0.078 * S, hipsY = R.hipH, MOUTH = 7 // points along the opening
  function glue (sd) {
    const P = body.geometry.attributes.position, I = body.geometry.index, C = body.geometry.attributes.color, ray = new THREE.Ray(), a = V(), b = V(), c = V(), hit = V(), out = []
    for (let k = 0; k < MOUTH; k++) {
      const f = k / (MOUTH - 1), ang = mix(66, 22, f) * Math.PI / 180, y = hipsY + mix(-0.098, -0.168, f)
      ray.direction.set(-sd * Math.cos(ang), 0, -Math.sin(ang)); ray.origin.set(sd * hipX, y, 0).addScaledVector(ray.direction, -0.3)
      let best = 9, tri = null
      for (let i = 0; i < I.count; i += 3) {
        if (C.getX(I.getX(i)) + C.getY(I.getX(i)) > 0.12) continue // only the black cloth
        a.fromBufferAttribute(P, I.getX(i)); if (Math.abs(a.y - y) > 0.12 || a.x * sd < -0.02 || Math.abs(a.x) > 0.22) continue
        b.fromBufferAttribute(P, I.getX(i + 1)); c.fromBufferAttribute(P, I.getX(i + 2))
        if (!ray.intersectTriangle(a, b, c, true, hit)) continue
        const d = hit.distanceTo(ray.origin); if (d < best) { best = d; const w = THREE.Triangle.getBarycoord(hit, a, b, c, V()); tri = [I.getX(i), I.getX(i + 1), I.getX(i + 2)].map((q, n) => [q, w.getComponent(n)]) }
      }
      // per bone: the point as that bone sees it, and its share
      const G = body.geometry.attributes, list = []
      for (const [q, share] of tri) for (let n = 0; n < 4; n++) {
        const weight = G.skinWeight.getComponent(q, n) * share, bone = G.skinIndex.getComponent(q, n)
        if (weight > 0.001) list.push([body.skeleton.bones[bone], V().fromBufferAttribute(P, q).applyMatrix4(body.bindMatrix).applyMatrix4(body.skeleton.boneInverses[bone]), weight])
      }
      out.push(list)
    }
    return out
  }

  /* ---------- the linings ---------- */
  const ACROSS = [-1, -0.93, -0.85, -0.825, -0.79, -0.76, -0.45, -0.17, 0.17, 0.45, 0.76, 0.79, 0.825, 0.85, 0.93, 1], ALONG = [0, 0.03, 0.09, 0.17, 0.26, 0.36, 0.46, 0.56, 0.66, 0.75, 0.82, 0.862, 0.873, 0.884, 0.895, 0.95, 0.985, 1]
  const loop = [...ACROSS.map((v) => [v, 1]), ...ACROSS.slice(1, -1).reverse().map((v) => [v, -1])], cloth = col(0xfffaf0), thread = col(0xcfa873)
  const mat = tk.toyMaterial(), white = tk.toyMaterial(), v1 = V(), v2 = V(), v3 = V(), v4 = V(), v5 = V(), F = V()
  white.emissive.set(0xfff3dc); white.emissiveIntensity = 0.16 // stays bright on the side away from the lamps
  const wide = (u) => HALF * mix(0.8, 1, smooth(0, 0.5, u)) * Math.sqrt(Math.max(0.0004, 1 - Math.pow(clamp((u - 0.62) / 0.38, 0, 1), 2.6)))
  const inv = new THREE.Matrix4(), wrist = V(), out = V(), fwd = V(), UP = V(0, 1, 0), REST = [0, 0.12, 0.42, 0.85, 1.22, 1.42, 1.5, 1.5]
  function makeLining (s) {
    const B = new tk.Builder(), rows = [], mids = []
    for (const u of ALONG) {
      const seamRow = u === 0.873 || u === 0.884
      rows.push(loop.map(([v, f]) => {
        const a = Math.abs(v), seam = u > 0.03 && (((a === 0.79 || a === 0.825) && u < 0.89) || (seamRow && a < 0.83))
        return B.vert(V(v * wide(u), -u * LEN, f * 0.008 * Math.sqrt(1 - v * v)), seam ? thread : cloth, 'sock', (seam ? 0.72 : 1) * mix(0.45, 1, smooth(0, 0.14, u)))
      })); mids.push(V(0, -u * LEN, 0))
    }
    B.strip(rows, mids)
    const mesh = new THREE.Mesh(B.geometry(), white); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; group.add(mesh)
    const arr = () => Array.from({ length: NODES }, () => V())
    return { s, sd: sgn[s], mesh, tris: glue(sgn[s]), mouth: Array.from({ length: MOUTH }, () => V()), mid: V(), nrm: V(), line: V(), x: arr(), a: [...REST], f: REST.map(() => 0), va: REST.map(() => 0), vf: REST.map(() => 0), long: 1, vl: 0, vel: V(), acc: V(), was: V(), pinched: 0, held: false }
  }
  const bags = sides.map(makeLining)

  // the mouth in the world, as the body stands now
  function findMouth (b) {
    b.mid.set(0, 0, 0)
    b.tris.forEach((t, k) => {
      const q = b.mouth[k].set(0, 0, 0)
      for (const [bone, p, w] of t) q.addScaledVector(v1.copy(p).applyMatrix4(bone.matrixWorld), w)
      b.mid.addScaledVector(q, 1 / MOUTH)
    })
    b.line.subVectors(b.mouth[MOUTH - 1], b.mouth[0]).normalize()
    b.nrm.set(b.sd * 0.74, 0, 0.67).transformDirection(J.hips.matrixWorld)
  }
  // how the hips are thrown about, a little smoothed
  function feel (b, dt, first) {
    if (first) { b.acc.set(0, 0, 0); b.vel.set(0, 0, 0) } else if (dt > 0) { v2.subVectors(b.mid, b.was).divideScalar(dt); b.acc.lerp(v3.subVectors(v2, b.vel).divideScalar(dt), 0.4); b.vel.copy(v2) }
    b.was.copy(b.mid)
  }
  // pushes a point out of the leg of the shorts
  function keepOut (q, b, inv, back, extra) {
    v5.copy(q).applyMatrix4(inv); if (v5.y > 0.01 || v5.y < -0.42) return
    const r = mix(0.1, 0.122, smooth(-0.05, -0.22, v5.y)) - 0.034 * smooth(-0.24, -0.3, v5.y) + extra, z = v5.z / 1.07, d = Math.hypot(v5.x, z)
    if (d >= r) return
    const k = r / Math.max(d, 1e-4); v5.x *= k; v5.z *= k; q.copy(v5.applyMatrix4(back))
  }
  function moveBag (b, t, dt, size, hold) {
    const n = NODES - 1
    if (hold) {
      const wr = J[b.s + 'Wr']; wrist.copy(TIP[b.s]).applyQuaternion(wr.quaternion).add(wr.position).applyMatrix4(J[b.s + 'El'].matrixWorld) // the joint itself is scaled away
      const d = wrist.distanceTo(b.mid), sag = 0.05 * clamp(1 - d / (LEN * 1.12), 0, 0.5)
      b.x.forEach((q, i) => {
        const u = i / n; q.copy(b.mid).lerp(wrist, u * 1.04); q.y -= Math.sin(u * Math.PI) * sag; q.y += Math.sin(u * Math.PI * 2) * 0.012 * Math.sin((t - AT.out) * 34) * Math.exp(-(t - AT.out) * 5) * (t > AT.out ? 1 : 0)
      })
      b.held = true; return
    }
    // free: every link has an angle, 0 = straight out, a quarter turn = straight down, and a sideways one. Springs pull them to
    // the shape of a rabbit's ear, the movement of the hips throws them about
    out.copy(b.nrm).addScaledVector(v2.set(b.sd, 0, 0), 0.55); out.y = 0; out.normalize(); fwd.set(-out.z * b.sd, 0, out.x * b.sd)
    if (b.held) { // just let go: they start from the line they were stretched in, at that length
      v2.subVectors(b.x[n], b.x[0]); b.long = v2.length() / LEN; v2.normalize(); const a = Math.atan2(-v2.y, v2.dot(out))
      for (let i = 1; i <= n; i++) { b.a[i] = a; b.f[i] = Math.asin(clamp(v2.dot(fwd), -0.7, 0.7)); b.va[i] = 2; b.vf[i] = 0 }
      b.held = false; b.vl = 0
    }
    const ax = clamp(b.acc.dot(out), -14, 14), ay = clamp(b.acc.y, -14, 14), az = clamp(b.acc.dot(fwd), -14, 14)
    for (let left = dt; left > 1e-5; left -= 1 / 240) {
      const h = Math.min(left, 1 / 240)
      b.vl += ((1 - b.long) * 900 - b.vl * 20) * h; b.long += b.vl * h
      for (let i = 1; i <= n; i++) {
        const u = (i - 1) / (n - 1), k = mix(620, 170, u), damp = mix(13, 5.2, u), lag = i > 1 ? 150 : 0, near = lag && (b.a[i - 1] - REST[i - 1]) - (b.a[i] - REST[i])
        b.va[i] += (k * (REST[i] - b.a[i]) + lag * near - damp * b.va[i] + (ax * Math.sin(b.a[i]) + ay * Math.cos(b.a[i])) * mix(3, 9, u)) * h
        b.vf[i] += (-k * b.f[i] + (lag && lag * (b.f[i - 1] - b.f[i])) - damp * b.vf[i] - az * mix(3, 9, u)) * h
        b.a[i] += b.va[i] * h; b.f[i] = clamp(b.f[i] + b.vf[i] * h, -0.8, 0.8)
        const most = REST[i] + 0.3; if (b.a[i] > most) { b.a[i] = most; b.va[i] *= -0.45 } // slaps against the leg
      }
    }
    b.x[0].copy(b.mid)
    for (let i = 1; i <= n; i++) b.x[i].copy(b.x[i - 1]).addScaledVector(v2.copy(out).multiplyScalar(Math.cos(b.a[i])).addScaledVector(fwd, Math.sin(b.f[i])).addScaledVector(UP, -Math.sin(b.a[i])).normalize(), LEN * size * b.long / n)
  }
  const c = V(), d = V(), W = V(), N = V(), q = V()
  function drawBag (b, t, size) {
    const P = b.mesh.geometry.attributes.position, n = NODES - 1, back = J[b.s + 'Hip'].matrixWorld; inv.copy(back).invert()
    const thin = smooth(0, 0.25, size), at = (u, o) => {
      const f = clamp(u, 0, 1) * n, i = Math.min(n - 1, Math.floor(f)), k = f - i, p1 = b.x[i], p2 = b.x[i + 1], p0 = b.x[Math.max(0, i - 1)], p3 = b.x[Math.min(n, i + 2)], k2 = k * k, k3 = k2 * k
      return o.set(0, 0, 0).addScaledVector(p0, -0.5 * k3 + k2 - 0.5 * k).addScaledVector(p1, 1.5 * k3 - 2.5 * k2 + 1).addScaledVector(p2, -1.5 * k3 + 2 * k2 + 0.5 * k).addScaledVector(p3, 0.5 * k3 - 0.5 * k2)
    }
    F.set(b.sd * 0.42, 0.1, 0.9).transformDirection(J.hips.matrixWorld)
    let o = 0
    ALONG.forEach((u, r) => {
      at(u, c); at(u + 0.04, d); d.sub(at(u - 0.04, v4)).normalize()
      W.crossVectors(d, F).multiplyScalar(b.sd).normalize(); N.crossVectors(W, d).multiplyScalar(b.sd).normalize()
      const root = 1 - smooth(0.02, 0.3, u), grip = b.pinched * smooth(0.3, 1, u), w = wide(u) * mix(1, 0.3, grip) * mix(0.35, 1, thin), puff = mix(0.004, 0.0125, smooth(0.05, 0.5, u)) * mix(1, 1.25, grip) * Math.min(1, wide(u) / HALF * 1.3)
      for (const [v, f] of loop) {
        const round = Math.sqrt(1 - v * v), fold = (Math.sin(v * 7.5 + b.sd) * 0.0035 + Math.sin(v * 13 + 2) * 0.0015) * (1 - Math.abs(v)) * mix(1, 0.25, smooth(0.1, 0.75, u)) * (1 + b.pinched * 1.2)
        const dent = (Math.abs(v) === 0.79 || Math.abs(v) === 0.825) && u < 0.89 ? 0.8 : 1
        q.copy(c).addScaledVector(W, v * w).addScaledVector(N, f * puff * round * dent + fold)
        if (root > 0) {
          // near the pocket it follows the opening
          const g = (v * 0.5 + 0.5) * (MOUTH - 1), i = Math.min(MOUTH - 2, Math.floor(g)); v1.copy(b.mouth[i]).lerp(b.mouth[i + 1], g - i)
          v2.copy(b.nrm).multiplyScalar(r === 0 ? -0.012 : u * LEN * size); v1.add(v2).addScaledVector(v3.crossVectors(b.line, b.nrm).normalize(), -b.sd * f * (0.004 * round + 0.0015))
          q.lerp(v1, root)
        }
        if (r > 1) keepOut(q, b, inv, back, 0.002 + 0.002 * (f + 1))
        P.setXYZ(o++, q.x, q.y, q.z)
      }
    })
    P.needsUpdate = true; b.mesh.geometry.computeVertexNormals()
  }

  /* ---------- the moth ---------- */
  const moth = new THREE.Group(), wings = []
  {
    const fur = col(0x8a7358), pale = col(0xe9d9b4), spot = col(0x6b5238), B = new tk.Builder()
    B.blob(V(0, 0, 0.012), 0.0085, 0.0085, 0.012, fur, 'fur', { seg: 12, rows: 8 }); B.blob(V(0, -0.001, -0.012), 0.0065, 0.0065, 0.02, pale, 'fur', { seg: 12, rows: 8 }); B.blob(V(0, 0.002, 0.027), 0.0065, 0.006, 0.006, fur, 'fur', { seg: 10, rows: 6 })
    for (const x of [-1, 1]) B.rod([V(x * 0.003, 0.005, 0.031), V(x * 0.011, 0.013, 0.043), V(x * 0.02, 0.016, 0.047)], [0.0013, 0.0013, 0.002], fur, 'felt', null, { seg: 6 })
    moth.add(new THREE.Mesh(B.geometry(), mat))
    for (const x of [-1, 1]) {
      const W = new tk.Builder(), tint = (r, c) => { for (let i = r[0]; i < r[1]; i++) W.c[i] = W.p[i].x * x > c ? spot : pale }
      tint(W.blob(V(x * 0.036, 0, 0.012), 0.036, 0.0022, 0.023, pale, 'felt', { seg: 18, rows: 10, fix: (q) => { q.z *= 0.55 + 0.45 * smooth(-0.036, 0.02, q.x * x); q.z += 0.012 * smooth(-0.02, 0.036, q.x * x) } }), 0.062)
      tint(W.blob(V(x * 0.025, -0.001, -0.02), 0.026, 0.002, 0.02, pale, 'felt', { seg: 16, rows: 8 }), 0.044)
      W.blob(V(x * 0.044, 0.0012, 0.016), 0.0075, 0.0024, 0.0075, spot, 'felt', { seg: 10, rows: 6 })
      const g = new THREE.Mesh(W.geometry(), mat); moth.add(g); wings.push(g)
    }
    group.add(moth)
  }
  const seat = V(), WAY = [[-0.2, 0.05, 0.27], [-0.1, 0.22, 0.33], [0.12, 0.36, 0.34], [0.1, 0.62, 0.36], [-0.1, 0.8, 0.34]], path = new THREE.CatmullRomCurve3(Array.from({ length: WAY.length + 2 }, () => V()))
  function moveMoth (t, w) {
    const a = AT.out + 0.06, land = 3.05, up = AT.back - 0.04; moth.visible = t > a && w > 0.02; if (!moth.visible) return
    seat.set(0.025, 0.3, 0.135).applyMatrix4(J.head.matrixWorld)
    const k = clamp((t - a) / (land - a), 0, 1), e = mix(k, smooth(0, 1, k), 0.6), fly = 1 - smooth(0.88, 1, k), away = smooth(up, up + 0.45, t)
    // out of his right pocket, across the shirt, past his nose and into the hair
    path.points[0].copy(bags[1].mid); WAY.forEach((q, i) => path.points[i + 1].fromArray(q).applyMatrix4(J.hips.matrixWorld)); path.points[WAY.length + 1].copy(seat)
    path.getPoint(e, moth.position); moth.position.x += Math.sin(t * 17) * 0.014 * fly; moth.position.y += Math.sin(t * 23) * 0.022 * fly * Math.min(1, k * 5)
    if (away > 0) moth.position.add(v1.set(0.18 * away, 0.45 * away, 0.12 * away))
    const air = Math.max(fly, smooth(up - 0.05, up, t)), beat = air > 0.3 ? Math.sin(t * 62) * 0.95 + 0.25 : 0.45 + 0.4 * Math.sin(t * 9)
    wings[0].rotation.z = -beat; wings[1].rotation.z = beat
    moth.rotation.set(mix(1.05, 0.95, air), Math.sin(t * 6) * 0.5 * air + 0.25, Math.sin(t * 8.3) * 0.45 * air, 'YXZ')
    moth.scale.setScalar(1.45 * smooth(a, a + 0.12, t) * (1 - smooth(0.7, 1, away)) * smooth(0, 0.4, w))
  }

  /* ---------- acting ---------- */
  // wrist, seen from the hips; x = outwards
  const HAND = [
    [0, [0.27, -0.06, 0.08]], [0.15, [0.345, 0.06, 0.1]], [AT.pat1, [0.232, -0.005, 0.07]], [0.38, [0.32, 0.055, 0.09]], [AT.pat2, [0.232, -0.005, 0.07]],
    [0.66, [0.30, 0.13, 0.15]], [0.74, [0.235, 0.05, 0.1]], [AT.dig, [0.2, -0.035, 0.04]], [AT.yank - 0.08, [0.198, -0.045, 0.035]], [AT.yank, [0.198, -0.05, 0.035]],
    [AT.out, [0.385, 0.075, 0.155]], [AT.out + 0.12, [0.352, 0.05, 0.15]], [AT.drop, [0.352, 0.05, 0.15]], [AT.drop + 0.12, [0.385, 0.1, 0.17]], [2.62, [0.375, 0.09, 0.18]],
    [AT.shrug, [0.365, 0.36, 0.22]], [AT.shrug + 0.13, [0.355, 0.32, 0.22]], [AT.back, [0.355, 0.315, 0.22]], [AT.back + 0.3, [0.30, 0.0, 0.1]],
  ]
  const ELBOW = [[0, [0.8, -0.2, -0.6]], [AT.dig, [1, 0.1, -0.2]], [AT.yank, [1, 0.1, -0.2]], [AT.out, [0.9, 0.1, -0.5]], [AT.drop, [0.9, 0.1, -0.5]], [AT.shrug, [0.45, -0.8, -0.4]], [AT.back + 0.3, [0.45, -0.8, -0.4]]]
  const PALM = [[0, [-1, 0, 0]], [AT.yank, [-1, 0, 0]], [AT.out, [-0.6, -0.1, 0.5]], [AT.drop, [-0.6, -0.1, 0.5]], [2.66, [-0.2, 0.3, 0.9]], [AT.shrug, [0.05, 1, 0.25]], [AT.back, [0.05, 1, 0.25]], [AT.back + 0.3, [-1, 0, 0]]]
  const DOWN = [[0, 0], [0.15, 0.012], [AT.pat1, -0.03], [0.38, 0], [AT.pat2, -0.03], [0.66, 0.012], [AT.dig, -0.035], [1.28, -0.035], [AT.yank, -0.085], [AT.out, 0.022], [1.72, 0], [AT.drop, 0], [2.4, 0.008], [2.64, -0.055], [AT.shrug, 0.02], [2.97, 0.008], [AT.back, 0.008], [AT.back + 0.2, 0]]
  const LEAN = [[0, 0], [AT.pat1, 0.06], [AT.pat2, 0.06], [0.66, -0.03], [AT.dig, 0.1], [1.28, 0.1], [AT.yank, 0.24], [AT.out, -0.14], [1.74, -0.05], [AT.drop, -0.04], [2.64, 0.13], [AT.shrug, -0.1], [2.98, -0.05], [AT.back, -0.05], [AT.back + 0.25, 0]]
  const ROLL = [[0, 0], [AT.pat1, 0.09], [AT.pat2, -0.09], [AT.dig, 0], [AT.yank, 0], [1.75, 0.13], [2.2, 0.13], [2.64, -0.06], [AT.shrug + 0.05, -0.26], [2.99, -0.2], [AT.back, -0.2], [AT.back + 0.25, 0]]

  const done = {}, once = (name, t, at, fn) => { if (!done[name] && t >= at) { done[name] = true; if (t < at + 0.2) fn() } }
  let last = 0
  const at = V()
  return {
    dur: 3.95, shot: { from: [0.16, 1.3, 2.3], at: [0, 1.19, 0] },
    face: [[0.05, 'smug', 0.2, 0.7], [0.7, 'aim', 0.15, 0.8], [AT.yank, 'shock', 0.12, 0.8], [1.85, 'smug', 0.2], [AT.shrug - 0.1, 'fakeSad', 0.15], [AT.back + 0.05, 'smug', 0.15]],
    start () { for (const k in done) delete done[k]; last = 0; moth.visible = false; for (const b of bags) { b.mesh.visible = b.held = false; b.pinched = 0 } },
    pose (p, t, c) {
      const dig = smooth(AT.dig - 0.03, AT.dig + 0.06, t) * (1 - smooth(1.27, 1.36, t)), show = smooth(1.7, 1.8, t) * (1 - smooth(2.12, 2.22, t)), wig = Math.sin((t - AT.dig) * 27), jig = Math.sin((t - 1.7) * 25)
      const lean = key(t, LEAN)
      p[1] += key(t, DOWN) + dig * 0.008 * Math.abs(wig); p[7] += lean * 0.6; p[10] += lean * 0.5; p[15] += key(t, ROLL) + dig * wig * 0.05
      p[4] += dig * wig * 0.035; p[9] -= dig * wig * 0.05; p[11] += dig * wig * 0.09; p[12] -= show * jig * 0.02
      const into = smooth(AT.dig - 0.12, AT.dig, t) * (1 - smooth(AT.yank, AT.yank + 0.06, t)), h = key(t, HAND), e = key(t, ELBOW), q = key(t, PALM)
      for (const s of sides) {
        const sd = sgn[s], shake = show * jig
        c.arm(s, [sd * 0.1, -0.4, 0.15], [sd * e[0], e[1], e[2]]); c.palm(s, [sd * q[0], q[1], q[2]]); if (into > 0) c.wrist(s, [0, 0, -sd * 0.75 * into])
        at.set(sd * (h[0] + dig * 0.006 * wig * sd), h[1] + dig * wig * sd * 0.017 + shake * 0.017, h[2]).applyMatrix4(J.hips.matrixWorld); c.grab(s, at)
      }
    },
    frame (t, w, c) {
      const dt = clamp(t - last, 0, 0.05); last = t
      for (const s of sides) c.hand(s, w < 0.45 || t < 0.1 ? null : t < AT.yank + 0.02 ? flat[s] : t < AT.drop ? pinch[s] : t < AT.back + 0.12 ? open[s] : null)
      const leave = t > AT.drop ? 1 : 0, back = 1 - smooth(AT.back, AT.back + 0.16, t) + 0.1 * pulse(t, AT.back - 0.05, 0.04), size = Math.min(back, smooth(0, 0.8, w)), hold = t >= AT.yank && t < AT.drop && w > 0.9
      for (const b of bags) {
        const first = !b.mesh.visible, on = t >= AT.yank + 0.035 && size > 0.04 && (hold || leave || b.mesh.visible); b.mesh.visible = on; if (!on) continue
        findMouth(b); feel(b, dt, first); b.pinched += ((hold ? 1 : 0) - b.pinched) * (1 - Math.exp(-dt * 22)); if (hold && t < AT.out) b.pinched = 1
        moveBag(b, t, dt, size, hold); drawBag(b, t, size)
      }
      moveMoth(t, w)
      once('p1', t, AT.pat1, () => noise(0.3, 420, 0.003, 0.07)); once('p2', t, AT.pat2, () => noise(0.3, 520, 0.003, 0.07))
      for (let i = 0; i < 3; i++) once('d' + i, t, AT.dig + 0.05 + i * 0.17, () => noise(0.13, 2300 + i * 350, 0.02, 0.09))
      once('y', t, AT.yank + 0.05, () => { tone('sine', 240, 980, 0.16, 0.01, 0.13); noise(0.22, 1800, 0.01, 0.1) })
      once('m', t, AT.out + 0.12, () => { for (let i = 0; i < 9; i++) noise(0.045, 3200, 0.004, 0.02, 'bandpass', i * 0.05) })
      once('f', t, AT.drop + 0.09, () => { tone('triangle', 250, 95, 0.16, 0.005, 0.16, 0, 900); tone('triangle', 210, 90, 0.1, 0.005, 0.14, 0.17, 800) })
      once('s', t, AT.shrug, () => { tone('triangle', 330, 311, 0.13, 0.02, 0.2, 0, 1100); tone('triangle', 247, 208, 0.14, 0.02, 0.4, 0.24, 1000) })
      once('b', t, AT.back, () => { tone('sine', 760, 170, 0.14, 0.01, 0.13); noise(0.12, 900, 0.005, 0.05, 'bandpass', 0.12) })
    },
    stop () { moth.visible = false; for (const b of bags) { b.mesh.visible = b.held = false } },
  }
}
