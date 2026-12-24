/*
  taunts.js — El Macwon's provocations. Every gesture is a file of its own, taunt-<name>.js, loaded after the game has started:

    export function create (kit) → {
      dur                      length in seconds, without easing in and out (each about 0.3 s, done here)
      shot: { from, at }       camera and what it looks at, relative to the point on the grass below his hips ([x, y, z] metres, he faces +z)
      pose (p, t, c)           every frame, writes the pose for time t into p (44 numbers, see keeper.js; starts as him standing and breathing)
      frame (t, w, c)          every frame, after the body has moved (joints are up to date in the world): hands, props, sounds. w = 0..1 easing
      face                     optional: [[time, expression, seconds to get there, amount 0..1], …], names in keeper-face.js
      start (), stop ()        optional; stop must leave nothing behind and may come at any moment
    }
    kit = { THREE, V, tk (toykit.js), R (rig: R.j joints, R.dims), group (Group in the scene, only visible during the gesture),
            glove (side, options) → mesh, already in place on that arm (glove.js), tone, noise (sounds, see game.js), shake (amount) }
    c in pose:   arm (side, hand [x, y, z], elbow [x, y, z])    hand relative to the shoulder in chest axes (reach ≈ 0.56 m), and where the elbow points
                 palm (side, [x, y, z], weight = 1)             world direction the palm faces
                 wrist (side, [x, y, z])                        extra turn of the wrist (radians)
                 grab (side, Vector3, weight = 1)               wrist at a point in the world, instead of arm()
    c in frame:  hand (side, glove | null)                      the glove to show there; null = his ordinary hand
    side = 'l' | 'r', his own: his left hand is at +x.

  createTaunts(…): play(name?), stop(), update(dt) after the keeper's own update, shot(pos, look) for the camera, busy, over
*/
import * as THREE from './lib/three.module.js'
import * as tk from './toykit.js'
import { makeGlove } from './glove.js'

export const NAMES = ['doigt', 'flashball', 'poches', 'billet']

export function createTaunts ({ km, R, scene, face, tone, noise, shake }) {
  const defs = {}, wr = { l: R.j.lWr, r: R.j.rWr }, el = { l: R.j.lEl, r: R.j.rEl }, shown = { l: null, r: null }, at = tk.V()
  let cue = 0, cur = null, bag = [], last = ''

  const ready = Promise.all(NAMES.map(async (name) => {
    try {
      const group = new THREE.Group(); group.visible = false; scene.add(group)
      const glove = (side, o) => { const m = makeGlove(side, { s: R.dims.s, ...o }); el[side].add(m); return m }
      const { create } = await import(`./taunt-${name}.js`)
      defs[name] = { ...create({ THREE, V: tk.V, tk, R, group, glove, tone, noise, shake }), name, group }
    } catch (e) { console.error('taunt', name, e) } // the game goes on without this one
  }))

  function hand (side, glove) {
    if (shown[side] && shown[side] !== glove) shown[side].visible = false
    shown[side] = glove; wr[side].scale.setScalar(glove ? 0.001 : 1)
    if (glove) { glove.visible = true; glove.position.copy(wr[side].position); glove.quaternion.copy(wr[side].quaternion) }
  }
  function clean () {
    if (!cur) return
    hand('l', null); hand('r', null); cur.group.visible = false; cur.stop?.(); cur = null; face.to('neutral', 0.3)
  }
  // all of them once, in random order, before one comes back
  function next () {
    if (!bag.length) { bag = Object.keys(defs).sort(() => Math.random() - 0.5); if (bag.length > 1 && bag[0] === last) bag.push(bag.shift()) }
    return bag.shift()
  }
  return {
    ready, defs,
    get busy () { return !!cur }, get name () { return cur?.name },
    play (name = next()) {
      const d = defs[name]; if (!d) return false
      clean(); cur = d; last = name; cue = 0; d.start?.(); km.taunt(d); return true
    },
    stop () { km.stopTaunt() }, // eases out
    cancel () { km.stopTaunt(true); clean() },
    update () {
      if (!cur) return
      const s = km.tauntState
      if (s.now !== cur) return clean()
      if (s.w <= 0) return
      cur.group.visible = true
      R.root.updateWorldMatrix(true, true)
      while (cur.face && cue < cur.face.length && s.t >= cur.face[cue][0]) { const [, name, sec = 0.2, k = 1] = cur.face[cue++]; face.to(name, sec, k) }
      cur.frame?.(s.t, s.w, { hand })
    },
    shot (pos, look) {
      if (!cur) return false
      const f = cur.shot; at.set(km.debug.out[0], 0, km.debug.out[2])
      pos.set(...f.from).add(at); look.set(...f.at).add(at); return true
    },
  }
}
