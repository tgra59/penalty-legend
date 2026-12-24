/*
  bulles.js — the speech bubbles, and what is said after a shot.

  const talk = createTalk({ heads: { luapoz, macwon }, camera })     heads: objects at the middle of each head
    talk.play([[who, text, options], …])   one after the other; options: { wait (seconds before it), low (a mumble), on () }
    talk.next()                            the player taps: straight to the next one
    talk.stop()
    talk.update(rdt)                       once per frame, real seconds, after the camera has moved
    talk.busy                              somebody is speaking or about to
    talk.who                               who spoke last ('luapoz' | 'macwon'), null before the first bubble

  react(kind, may, fast) → { title } | { lines: [[who, text], …] } | {}     see « L’esprit » in textes.js
*/
import * as THREE from './lib/three.module.js'
import { TXT, pick } from './textes.js'

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

/** seconds a bubble stays: time to find it, then about 16 signs a second */
export const tempsDeLecture = (text) => clamp(0.95 + text.length * 0.062, 1.4, 4.5)
const GAP = 0.3, MIN_TAP = 0.35

export function createTalk ({ heads, camera }) {
  const box = document.createElement('div'); box.id = 'bulle'
  const words = document.createElement('p'), tail = document.createElement('i'); box.append(words, tail)
  document.getElementById('banner').after(box)
  const mid = new THREE.Vector3(), top = new THREE.Vector3(), up = new THREE.Vector3()
  let queue = [], cur = null, t = 0, who = null, w = 0, h = 0, x = 0, y = 0, below = false, fresh = true

  function show (line) {
    cur = line; t = 0; who = line.who; fresh = true; below = false
    words.textContent = line.text; box.className = ''; void box.offsetWidth
    box.className = `on ${line.who}${line.low ? ' low' : ''}`; w = box.offsetWidth; h = box.offsetHeight
    line.on?.()
  }
  function hide () { cur = null; t = 0; box.classList.remove('on') }

  function place (rdt) {
    const W = window.innerWidth, H = window.innerHeight
    heads[cur.who].getWorldPosition(mid); up.setFromMatrixColumn(camera.matrixWorld, 1); mid.addScaledVector(up, 0.07)
    top.copy(mid).addScaledVector(up, 0.2).project(camera); mid.project(camera)
    const seen = mid.z < 1 && Math.abs(mid.x) < 1.1 && Math.abs(mid.y) < 1.1
    const px = seen ? (mid.x + 1) / 2 * W : W / 2, py = seen ? (1 - mid.y) / 2 * H : H * 0.3, r = seen ? Math.min(H * 0.3, Math.abs(top.y - mid.y) / 2 * H) : 0
    const safe = Math.max(84, document.getElementById('bars').classList.contains('on') ? H * 0.11 + 10 : 0), low = H - Math.max(24, H * 0.11 + 10)
    const over = py - r - 18 - h, under = py + r + 18
    if (!below && over < safe && under + h < low) below = true
    else if (below && over > safe + 24) below = false
    const tx = clamp(px - w / 2, 12, Math.max(12, W - w - 12)), ty = clamp(below ? under : over, safe, low - h)
    if (fresh || Math.hypot(tx - x, ty - y) > W * 0.3) { x = tx; y = ty; fresh = false } else { const k = 1 - Math.exp(-14 * rdt); x += (tx - x) * k; y += (ty - y) * k }
    box.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
    tail.style.left = `${clamp(px - x, 26, w - 26)}px`
    box.classList.toggle('below', below); box.classList.toggle('lost', !seen)
  }

  return {
    get busy () { return !!cur || queue.length > 0 }, get who () { return who }, get text () { return cur?.text || '' },
    play (lines) { this.stop(); queue = lines.map(([name, text, o = {}], i) => ({ who: name, text, wait: i ? GAP : 0, ...o })) },
    next () { if (cur && t > MIN_TAP) { hide(); if (queue.length) queue[0].wait = 0.05 } },
    stop () { queue = []; who = null; hide() },
    update (rdt) {
      t += rdt
      if (cur && t >= tempsDeLecture(cur.text)) hide()
      if (!cur && queue.length && t >= queue[0].wait) show(queue.shift())
      if (cur) place(rdt)
    },
  }
}

/** may = a bubble is allowed after this shot (game.js decides, so that the game keeps moving) */
export function react (kind, may, fast) {
  const d = TXT.tirs[kind], hard = TXT.patate[kind]
  if (may && fast && hard?.length) return { lines: [['macwon', pick(hard)]] }
  const said = may ? [...d.luapoz.map((t) => [['luapoz', t]]), ...d.macwon.map((t) => [['macwon', t]]), ...d.echanges.map(([a, b]) => [['luapoz', a], ['macwon', b]])] : []
  if (said.length) { const list = spoken[kind] ||= said; return { lines: pick(list) } }
  return Math.random() < 0.75 ? { title: pick(d.titres) } : {} // now and then the picture is enough
}
const spoken = {} // the same list every time, so that pick() remembers what has been heard
